-- ════════════════════════════════════════════════════════════════════════════
-- PRAZO DO PRIMEIRO ATENDIMENTO (Central de atendimento, módulo ATENDIMENTO)
--
-- POR QUE ESTE ARQUIVO EXISTE
--   A roleta entrega o lead ao corretor da vez e não olha mais para trás: se ele
--   não liga, o lead morre com ele e o gestor só descobre depois. E ninguém sabe
--   quanto tempo cada corretor leva para dar o primeiro contato.
--
-- O QUE ELE FAZ
--   1. a1_lead_prazo: a regra de cada empresa (minutos, passar ou só avisar,
--      quantas vezes passar, horário de atendimento). NASCE DESLIGADA: sem linha
--      nesta tabela, nada abaixo acontece. Quem liga é o gestor, em
--      Configurações › Leads › Roleta de distribuição.
--   2. a1_lead_distribuicoes: uma linha por entrega de lead a um corretor, com a
--      hora em que o prazo vence, quem fez o contato e quando.
--   3. Um gatilho na conversa abre o prazo. Fica ali, e não nas funções, porque
--      são três os caminhos que entregam lead (finalizar, vínculo manual e
--      ELIA) e nenhum deles precisou mudar.
--   4. O que para o relógio: mensagem ao lead pela Central, WhatsApp aberto ou
--      interação registrada em Leads, contato registrado na Central, ou o corretor
--      mover o lead de etapa.
--   5. a1_prazo_rodar (a cada minuto): vencido o prazo, o lead passa para o
--      próximo da roleta que ainda não o recebeu. Sem ninguém sobrando, fica com
--      quem está e o gestor vê "ninguém atendeu".
--   6. a1_lead_prazo_resumo: tempo e aproveitamento por corretor, para o gestor.
--
-- O QUE ELE NÃO MUDA
--   Nenhum lead, conversa ou roleta existente. Lead entregue ANTES de o gestor
--   ligar a regra não ganha prazo e nunca é repassado. Lead entregue a um
--   corretor escolhido A DEDO só recebe o aviso de vencido: não troca de dono.
--   Se algo falhar no cálculo do prazo, a distribuição do lead segue normal.
--
-- ORDEM
--   Roda ANTES da tela nova. Precisa já existir: Central (2026-11-21), ELIA
--   (2026-11-22_elia.sql e 2026-11-22_elia_acoes_conversa.sql).
--
-- Idempotente: pode rodar de novo. Como conferir, no fim do arquivo.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. A regra de cada empresa ──────────────────────────────────────────────
create table if not exists public.a1_lead_prazo (
  tenant_id uuid primary key references public.a1_tenants(id) on delete cascade,
  ligado boolean not null default false,
  minutos int not null default 30 check (minutos between 5 and 2880),
  -- false: só avisa que venceu, o lead não troca de corretor
  repassar boolean not null default true,
  max_repasses int not null default 3 check (max_repasses between 1 and 15),
  -- sem horário (nulos): o relógio corre o tempo todo
  dias int[],
  inicio time,
  fim time,
  fuso text not null default 'America/Sao_Paulo',
  atualizado_em timestamptz not null default now(),
  atualizado_por text,
  check ((inicio is null and fim is null and dias is null)
      or (inicio is not null and fim is not null and dias is not null
          and fim - inicio >= interval '1 hour' and cardinality(dias) > 0
          and dias <@ array[1,2,3,4,5,6,7]))
);
alter table public.a1_lead_prazo enable row level security;
revoke all on public.a1_lead_prazo from public, anon, authenticated;
grant select on public.a1_lead_prazo to anon, authenticated;
drop policy if exists a1_lead_prazo_ler on public.a1_lead_prazo;
create policy a1_lead_prazo_ler on public.a1_lead_prazo for select using (
  tenant_id = (select public.a1_tenant()) and (select public.a1_e_gestor())
  and (select public.a1_tem_modulo('ATENDIMENTO')));

-- ── 2. Cada entrega de lead a um corretor ───────────────────────────────────
create table if not exists public.a1_lead_distribuicoes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  atendimento_id uuid not null references public.a1_atendimentos(id) on delete cascade,
  case_id uuid not null references public.a1_cases(id) on delete cascade,
  -- as entregas do mesmo lead, uma atrás da outra, dividem a rodada: é o que
  -- diz quem já o recebeu e quantas vezes ele já passou de mão
  rodada uuid not null,
  ordem int not null default 1,
  corretor_id uuid references public.a1_partners(id) on delete set null,
  corretor_nome text,
  origem text not null check (origem in ('roleta', 'manual')),
  distribuido_em timestamptz not null default now(),
  conta_de timestamptz not null,
  prazo_em timestamptz not null,
  -- esperando: o relógio corre. parado: venceu e ficou com ele.
  -- atendido: ele fez contato (contato_em diz se foi no prazo).
  -- repassado: venceu e foi para outro. encerrado: saiu da conta (motivo diz).
  estado text not null default 'esperando'
    check (estado in ('esperando', 'parado', 'atendido', 'repassado', 'encerrado')),
  motivo text,
  contato_em timestamptz,
  encerrado_em timestamptz
);
-- Uma entrega em aberto por conversa, garantido aqui e não só no gatilho.
create unique index if not exists a1_lead_distribuicoes_aberta_uidx
  on public.a1_lead_distribuicoes (atendimento_id) where estado in ('esperando', 'parado');
create index if not exists a1_lead_distribuicoes_vence_idx
  on public.a1_lead_distribuicoes (prazo_em) where estado = 'esperando';
create index if not exists a1_lead_distribuicoes_tenant_idx
  on public.a1_lead_distribuicoes (tenant_id, distribuido_em desc);
create index if not exists a1_lead_distribuicoes_case_idx on public.a1_lead_distribuicoes (case_id);
create index if not exists a1_lead_distribuicoes_rodada_idx on public.a1_lead_distribuicoes (rodada);
create index if not exists a1_lead_distribuicoes_corretor_idx on public.a1_lead_distribuicoes (corretor_id);

alter table public.a1_lead_distribuicoes enable row level security;
revoke all on public.a1_lead_distribuicoes from public, anon, authenticated;
grant select on public.a1_lead_distribuicoes to anon, authenticated;
-- O gestor vê todas; o corretor, só as dele.
drop policy if exists a1_lead_distribuicoes_ler on public.a1_lead_distribuicoes;
create policy a1_lead_distribuicoes_ler on public.a1_lead_distribuicoes for select using (
  tenant_id = (select public.a1_tenant()) and (select public.a1_tem_modulo('ATENDIMENTO'))
  and ((select public.a1_e_gestor()) or corretor_id = (select public.a1_ator())));

-- ── 3. Quando vence ─────────────────────────────────────────────────────────
-- Soma os minutos só dentro do horário de atendimento. Lead que cai às 22h com
-- atendimento a partir das 8h começa a contar às 8h.
create or replace function public.a1_prazo_somar(
  p_de timestamptz, p_minutos int, p_dias int[], p_inicio time, p_fim time, p_fuso text,
  out conta_de timestamptz, out vence timestamptz)
language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_local timestamp := p_de at time zone p_fuso;
  v_resta interval := make_interval(mins => p_minutos);
  v_a timestamp; v_b timestamp; v_dia date;
begin
  if p_inicio is null then
    conta_de := p_de; vence := p_de + v_resta; return;
  end if;
  for i in 0..400 loop
    v_dia := v_local::date + i;
    continue when not (extract(isodow from v_dia)::int = any (p_dias));
    v_a := greatest(v_dia + p_inicio, v_local);
    v_b := v_dia + p_fim;
    continue when v_a >= v_b;
    conta_de := coalesce(conta_de, v_a at time zone p_fuso);
    if v_a + v_resta <= v_b then
      vence := (v_a + v_resta) at time zone p_fuso; return;
    end if;
    v_resta := v_resta - (v_b - v_a);
  end loop;
  conta_de := coalesce(conta_de, p_de); vence := p_de + make_interval(mins => p_minutos);
end $$;
revoke all on function public.a1_prazo_somar(timestamptz, int, int[], time, time, text) from public, anon, authenticated;

-- ── 4. O lead foi entregue (ou saiu da mão do corretor) ─────────────────────
create or replace function public.a1_prazo_da_conversa()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_com_corretor boolean := new.status = 'distribuida' and new.corretor_id is not null and new.elia_ativa is not true;
  v_nova boolean;
  v_regra public.a1_lead_prazo;
  v_rodada uuid;
  v_id uuid := gen_random_uuid();
  v_q record;
begin
  v_nova := v_com_corretor and (old.status is distinct from 'distribuida' or old.corretor_id is distinct from new.corretor_id);
  if v_nova or not v_com_corretor then
    update a1_lead_distribuicoes set estado = 'encerrado', encerrado_em = now(),
           motivo = case when v_nova then 'trocou de corretor' else 'saiu do corretor' end
     where atendimento_id = new.id and estado in ('esperando', 'parado');
  end if;
  if not v_nova then return null; end if;

  select * into v_regra from a1_lead_prazo where tenant_id = new.tenant_id and ligado;
  if not found or not exists (select 1 from a1_tenant_modules m
      where m.tenant_id = new.tenant_id and m.module_key = 'ATENDIMENTO'
        and (m.expires_at is null or m.expires_at > now())) then
    return null;
  end if;
  select * into v_q from a1_prazo_somar(now(), v_regra.minutos, v_regra.dias, v_regra.inicio, v_regra.fim, v_regra.fuso);
  -- Quem passa o lead adiante (a1_prazo_rodar) diz de que rodada ele vem.
  v_rodada := nullif(current_setting('a1.prazo_rodada', true), '')::uuid;
  insert into a1_lead_distribuicoes (id, tenant_id, atendimento_id, case_id, rodada, ordem,
                                     corretor_id, corretor_nome, origem, conta_de, prazo_em)
  values (v_id, new.tenant_id, new.id, new.case_id, coalesce(v_rodada, v_id),
          1 + (select count(*) from a1_lead_distribuicoes where rodada = v_rodada),
          new.corretor_id, new.corretor_nome,
          -- Quem distribui pela roleta grava o "último" na mesma transação, e
          -- now() é o mesmo do começo ao fim dela. Escolha a dedo não grava.
          case when exists (select 1 from a1_lead_roleta r where r.tenant_id = new.tenant_id
                             and r.ultimo = new.corretor_id and r.atualizado_em = now())
               then 'roleta' else 'manual' end,
          v_q.conta_de, v_q.vence);
  return null;
exception when others then
  -- O prazo é acessório: distribuir o lead não pode falhar por causa dele.
  raise warning 'prazo do atendimento %: %', new.id, sqlerrm;
  return null;
end $$;
revoke all on function public.a1_prazo_da_conversa() from public, anon, authenticated;
drop trigger if exists a1_prazo_da_conversa_t on public.a1_atendimentos;
create trigger a1_prazo_da_conversa_t
  after update of status, corretor_id, elia_ativa on public.a1_atendimentos
  for each row when (old.status is distinct from new.status or old.corretor_id is distinct from new.corretor_id
                     or old.elia_ativa is distinct from new.elia_ativa)
  execute function public.a1_prazo_da_conversa();

-- ── 5. O contato aconteceu ──────────────────────────────────────────────────
-- Feito pelo corretor, conta para ele. Feito por outra pessoa (o gestor, o
-- celular da empresa), o relógio para do mesmo jeito, mas sai da conta dele.
create or replace function public.a1_prazo_contato(p_id uuid, p_do_corretor boolean, p_motivo text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update a1_lead_distribuicoes
     set estado = case when p_do_corretor then 'atendido' else 'encerrado' end,
         motivo = left(p_motivo, 120), contato_em = now(), encerrado_em = now()
   where id = p_id and estado in ('esperando', 'parado');
$$;
revoke all on function public.a1_prazo_contato(uuid, boolean, text) from public, anon, authenticated;

-- ORDEM DAS TRAVAS, igual em todo lugar: conversa, depois lead, depois entrega.
-- Fora dela, o corretor respondendo no minuto em que o prazo vence travaria
-- contra o repasse.
create or replace function public.a1_prazo_de_mensagem()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_d public.a1_lead_distribuicoes;
begin
  select * into v_d from a1_lead_distribuicoes
   where atendimento_id = new.atendimento_id and estado in ('esperando', 'parado');
  -- 'Financeiro' é o lembrete automático de parcela: ninguém atendeu ninguém.
  if v_d.id is null or new.autor_nome = 'Financeiro' then return null; end if;
  perform 1 from a1_atendimentos where id = new.atendimento_id for no key update;
  perform a1_prazo_contato(v_d.id,
    lower(btrim(coalesce(new.autor_nome, ''))) = lower(btrim(coalesce(v_d.corretor_nome, ''))),
    'mensagem de ' || coalesce(new.autor_nome, 'atendente'));
  return null;
exception when others then
  raise warning 'contato do atendimento %: %', new.atendimento_id, sqlerrm;
  return null;
end $$;
revoke all on function public.a1_prazo_de_mensagem() from public, anon, authenticated;
drop trigger if exists a1_prazo_de_mensagem_t on public.a1_atendimento_mensagens;
create trigger a1_prazo_de_mensagem_t
  after insert on public.a1_atendimento_mensagens
  for each row when (new.tipo = 'mensagem' and new.autor_tipo = 'atendente')
  execute function public.a1_prazo_de_mensagem();

-- "Registrar interação" e o botão do WhatsApp no funil de Leads.
create or replace function public.a1_prazo_de_interacao()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_d public.a1_lead_distribuicoes;
begin
  select * into v_d from a1_lead_distribuicoes where case_id = new.case_id and estado in ('esperando', 'parado');
  if v_d.id is null then return null; end if;
  perform a1_prazo_contato(v_d.id, coalesce(a1_ator() = v_d.corretor_id, false), coalesce(new.description, 'interação'));
  return null;
exception when others then
  raise warning 'interação do lead %: %', new.case_id, sqlerrm;
  return null;
end $$;
revoke all on function public.a1_prazo_de_interacao() from public, anon, authenticated;
drop trigger if exists a1_prazo_de_interacao_t on public.a1_events;
create trigger a1_prazo_de_interacao_t
  after insert on public.a1_events
  for each row when (new.type = 'interaction' and new.case_id is not null)
  execute function public.a1_prazo_de_interacao();

-- O lead andou no funil ou trocou de corretor fora da Central.
create or replace function public.a1_prazo_do_lead()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_d public.a1_lead_distribuicoes;
begin
  select * into v_d from a1_lead_distribuicoes where case_id = new.id and estado in ('esperando', 'parado');
  if v_d.id is null then return null; end if;
  if lower(btrim(coalesce(new.broker_name, ''))) is distinct from lower(btrim(coalesce(v_d.corretor_nome, ''))) then
    update a1_lead_distribuicoes set estado = 'encerrado', motivo = 'trocou de corretor', encerrado_em = now()
     where id = v_d.id and estado in ('esperando', 'parado');
  elsif new.stage_id is distinct from old.stage_id then
    perform a1_prazo_contato(v_d.id, coalesce(a1_ator() = v_d.corretor_id, false),
                             'moveu para ' || coalesce(new.stage_name, 'outra etapa'));
  end if;
  return null;
exception when others then
  raise warning 'prazo do lead %: %', new.id, sqlerrm;
  return null;
end $$;
revoke all on function public.a1_prazo_do_lead() from public, anon, authenticated;
drop trigger if exists a1_prazo_do_lead_t on public.a1_cases;
create trigger a1_prazo_do_lead_t
  after update of stage_id, broker_name on public.a1_cases
  for each row when (new.module_key = 'crm' and (old.stage_id is distinct from new.stage_id
                     or old.broker_name is distinct from new.broker_name))
  execute function public.a1_prazo_do_lead();

-- Contato registrado na Central: ligação e visita não passam por mensagem.
create or replace function public.a1_atend_registrar_contato(p_atendimento uuid, p_meio text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_a public.a1_atendimentos;
  v_d public.a1_lead_distribuicoes;
  v_nome text := a1_atend_nome_ator();
  v_meio text := case p_meio when 'ligacao' then 'ligação' when 'whatsapp' then 'WhatsApp'
                             when 'pessoalmente' then 'pessoalmente' when 'outro' then 'outro meio' end;
begin
  if a1_tenant() is null then raise exception 'sem_sessao'; end if;
  if not a1_tem_modulo('ATENDIMENTO') then raise exception 'modulo_desabilitado'; end if;
  if v_meio is null then raise exception 'meio_invalido'; end if;
  select * into v_a from a1_atendimentos where id = p_atendimento and tenant_id = a1_tenant() for no key update;
  if v_a.id is null then raise exception 'conversa_nao_encontrada'; end if;
  select * into v_d from a1_lead_distribuicoes where atendimento_id = v_a.id and estado in ('esperando', 'parado');
  if not a1_e_gestor() and v_a.corretor_id is distinct from a1_ator() then raise exception 'sem_permissao'; end if;
  if v_d.id is null then raise exception 'sem_prazo_aberto'; end if;
  perform a1_prazo_contato(v_d.id, coalesce(a1_ator() = v_d.corretor_id, false), 'contato por ' || v_meio);
  insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo)
  values (v_a.tenant_id, v_a.id, 'sistema', 'SIIMOB', 'evento', left('Contato registrado por ' || v_nome || ': ' || v_meio || '.', 4000));
  insert into a1_events (tenant_id, case_id, type, description, actor_name)
  values (v_a.tenant_id, v_a.case_id, 'interaction', '[Central] Contato registrado: ' || v_meio, v_nome);
  update a1_atendimentos set ultima_em = now(), pendente = false,
         ultima_previa = left('Contato registrado: ' || v_meio, 140) where id = v_a.id;
  return json_build_object('ok', true);
end $$;
revoke all on function public.a1_atend_registrar_contato(uuid, text) from public;
grant execute on function public.a1_atend_registrar_contato(uuid, text) to anon, authenticated;

-- ── 6. O prazo venceu ───────────────────────────────────────────────────────
-- O próximo da roleta, na ordem salva, pulando quem já teve este lead.
create or replace function public.a1_roleta_proximo_fora(p_tenant uuid, p_fora uuid[])
returns uuid language sql stable security definer set search_path = public, extensions, pg_temp as $$
  with r as (select participantes, array_position(participantes, ultimo) as pos from a1_lead_roleta where tenant_id = p_tenant)
  select t.x from r, unnest(r.participantes) with ordinality t(x, o)
    join a1_partners p on p.id = t.x and p.tenant_id = p_tenant and p.type = 'corretor'
     and coalesce(p.is_active, true) and coalesce(p.approved, true)
   where not (t.x = any (coalesce(p_fora, '{}')))
   order by (t.o <= coalesce(r.pos, 0)), t.o limit 1;
$$;
revoke all on function public.a1_roleta_proximo_fora(uuid, uuid[]) from public, anon, authenticated;

create or replace function public.a1_prazo_rodar()
returns int language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_t uuid; v_alvo record; v_n int := 0;
  v_regra public.a1_lead_prazo; v_a public.a1_atendimentos; v_c public.a1_cases;
  v_d public.a1_lead_distribuicoes; v_p public.a1_partners;
  v_imob text; v_imob_nome text; v_texto text;
begin
  for v_t in select distinct d.tenant_id from a1_lead_distribuicoes d
              where d.estado = 'esperando' and d.prazo_em <= now() order by 1 loop
    -- A mesma trava da distribuição: dois leads não pegam o mesmo "próximo".
    perform pg_advisory_xact_lock(hashtext('atend-roleta:' || v_t::text));
    select r.* into v_regra from a1_lead_prazo r
      join a1_tenants t on t.id = r.tenant_id and coalesce(t.status, 'active') in ('active', 'trial')
     where r.tenant_id = v_t and r.ligado
       and exists (select 1 from a1_tenant_modules m where m.tenant_id = v_t and m.module_key = 'ATENDIMENTO'
                    and (m.expires_at is null or m.expires_at > now()));

    for v_alvo in select id, atendimento_id, case_id from a1_lead_distribuicoes
                   where tenant_id = v_t and estado = 'esperando' and prazo_em <= now()
                   order by prazo_em, id limit 100 loop
      begin
        select * into v_a from a1_atendimentos where id = v_alvo.atendimento_id for update;
        select * into v_c from a1_cases where id = v_alvo.case_id for update;
        -- Relê depois das travas: o corretor pode ter respondido agora.
        select * into v_d from a1_lead_distribuicoes where id = v_alvo.id and estado = 'esperando' for update;
        continue when not found;

        if v_regra.tenant_id is null or coalesce(v_c.payload->>'archived', 'false') = 'true' then
          update a1_lead_distribuicoes set estado = 'encerrado', encerrado_em = now(),
                 motivo = case when v_regra.tenant_id is null then 'regra desligada' else 'lead arquivado' end
           where id = v_d.id;
          continue;
        end if;

        v_p := null;
        -- Vencido há mais de um dia é rotina que ficou parada: não sai trocando
        -- dono de lead antigo de uma vez, só avisa.
        if v_regra.repassar and v_d.origem = 'roleta' and v_d.ordem <= v_regra.max_repasses
           and v_d.prazo_em > now() - interval '1 day' then
          select * into v_p from a1_partners where id = a1_roleta_proximo_fora(v_t,
            (select array_agg(x.corretor_id) from a1_lead_distribuicoes x
              where x.rodada = v_d.rodada and x.corretor_id is not null));
        end if;

        if v_p.id is null then
          update a1_lead_distribuicoes set estado = 'parado' where id = v_d.id;
          v_texto := 'Prazo vencido: ' || coalesce(v_d.corretor_nome, 'o corretor') || ' não fez o primeiro contato'
                     || case when v_d.ordem > 1 then ', nem os ' || (v_d.ordem - 1) || ' antes dele' else '' end
                     || '. O lead continua com ele.';
          update a1_atendimentos set ultima_em = now(), ultima_previa = left(v_texto, 140) where id = v_a.id;
        else
          v_imob := nullif(v_p.extra->>'imobiliaria_id', '');
          select name into v_imob_nome from a1_partners where id::text = v_imob and tenant_id = v_t;
          v_texto := 'Prazo vencido: ' || coalesce(v_d.corretor_nome, 'o corretor')
                     || ' não fez o primeiro contato. O lead passou para ' || v_p.name || ' pela roleta.';
          update a1_lead_distribuicoes set estado = 'repassado', encerrado_em = now() where id = v_d.id;
          update a1_cases set broker_name = v_p.name, real_estate_name = v_imob_nome,
                 payload = jsonb_set(coalesce(payload, '{}'::jsonb), '{crm_refs}',
                   (coalesce(payload->'crm_refs', '{}'::jsonb) - 'imobiliaria_id')
                   || jsonb_build_object('corretor_id', v_p.id::text)
                   || case when v_imob is not null then jsonb_build_object('imobiliaria_id', v_imob) else '{}'::jsonb end)
           where id = v_c.id;
          update a1_lead_roleta set ultimo = v_p.id, atualizado_em = now() where tenant_id = v_t;
          perform set_config('a1.prazo_rodada', v_d.rodada::text, true);
          update a1_atendimentos set corretor_id = v_p.id, corretor_nome = v_p.name, versao = versao + 1,
                 ultima_em = now(), ultima_previa = left(v_texto, 140) where id = v_a.id;
          perform set_config('a1.prazo_rodada', '', true);
        end if;
        insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo)
        values (v_t, v_a.id, 'sistema', 'SIIMOB', 'evento', left(v_texto, 4000));
        insert into a1_events (tenant_id, case_id, type, description, actor_name)
        values (v_t, v_c.id, 'distribuicao', left(v_texto, 300), 'SIIMOB');
        v_n := v_n + 1;
      exception when others then
        -- Um lead com problema não segura os outros.
        raise warning 'prazo da entrega %: %', v_alvo.id, sqlerrm;
      end;
    end loop;
  end loop;
  return v_n;
end $$;
revoke all on function public.a1_prazo_rodar() from public, anon, authenticated;
grant execute on function public.a1_prazo_rodar() to service_role;

-- ── 7. O gestor define a regra ──────────────────────────────────────────────
create or replace function public.a1_lead_prazo_salvar(
  p_ligado boolean, p_minutos int, p_repassar boolean, p_max_repasses int,
  p_dias int[] default null, p_inicio time default null, p_fim time default null, p_fuso text default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_fuso text := coalesce(nullif(btrim(p_fuso), ''), 'America/Sao_Paulo');
begin
  if not coalesce(a1_e_gestor(), false) then raise exception 'sem_permissao'; end if;
  if not a1_tem_modulo('ATENDIMENTO') then raise exception 'modulo_desabilitado'; end if;
  if p_ligado is null or p_repassar is null or p_minutos is null or p_minutos not between 5 and 2880
     or p_max_repasses is null or p_max_repasses not between 1 and 15 then
    raise exception 'prazo_invalido';
  end if;
  if not (p_inicio is null and p_fim is null and p_dias is null)
     and not coalesce(p_fim - p_inicio >= interval '1 hour' and cardinality(p_dias) > 0
                      and p_dias <@ array[1,2,3,4,5,6,7], false) then
    raise exception 'horario_invalido';
  end if;
  if not exists (select 1 from pg_timezone_names where name = v_fuso) then v_fuso := 'America/Sao_Paulo'; end if;
  insert into a1_lead_prazo (tenant_id, ligado, minutos, repassar, max_repasses, dias, inicio, fim, fuso, atualizado_em, atualizado_por)
  values (a1_tenant(), p_ligado, p_minutos, p_repassar, p_max_repasses, p_dias, p_inicio, p_fim, v_fuso, now(), a1_atend_nome_ator())
  on conflict (tenant_id) do update set ligado = excluded.ligado, minutos = excluded.minutos, repassar = excluded.repassar,
    max_repasses = excluded.max_repasses, dias = excluded.dias, inicio = excluded.inicio, fim = excluded.fim,
    fuso = excluded.fuso, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
  -- Desligou: o que estava correndo para na hora. Ninguém perde lead depois disso.
  if not p_ligado then
    update a1_lead_distribuicoes set estado = 'encerrado', motivo = 'regra desligada', encerrado_em = now()
     where tenant_id = a1_tenant() and estado in ('esperando', 'parado');
  end if;
  return json_build_object('ok', true);
end $$;
revoke all on function public.a1_lead_prazo_salvar(boolean, int, boolean, int, int[], time, time, text) from public;
grant execute on function public.a1_lead_prazo_salvar(boolean, int, boolean, int, int[], time, time, text) to anon, authenticated;

-- ── 8. Os números do gestor ─────────────────────────────────────────────────
-- 'encerrado' fica fora: não foi o corretor que deixou de atender. O tempo conta
-- de quando o relógio começou, então a noite não pesa contra ninguém.
create or replace function public.a1_lead_prazo_resumo(p_dias int default 30)
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v json;
begin
  if not coalesce(a1_e_gestor(), false) then raise exception 'sem_permissao'; end if;
  if not a1_tem_modulo('ATENDIMENTO') then raise exception 'modulo_desabilitado'; end if;
  with base as (
    select d.corretor_id, d.corretor_nome, d.estado, d.contato_em <= d.prazo_em as no_prazo,
           extract(epoch from greatest(d.contato_em - d.conta_de, interval '0')) / 60 as levou
      from a1_lead_distribuicoes d
     where d.tenant_id = a1_tenant() and d.estado <> 'encerrado'
       and (coalesce(p_dias, 0) <= 0 or d.distribuido_em >= now() - make_interval(days => least(p_dias, 3650)))
  ), soma as (
    select grouping(corretor_id) = 1 as geral, max(corretor_nome) as nome, count(*) as recebidos,
           count(*) filter (where estado = 'atendido' and no_prazo) as no_prazo,
           count(*) filter (where estado = 'atendido' and not no_prazo) as atrasados,
           count(*) filter (where estado = 'repassado') as repassados,
           count(*) filter (where estado = 'parado') as parados,
           count(*) filter (where estado = 'esperando') as esperando,
           round((percentile_cont(0.5) within group (order by levou) filter (where estado = 'atendido'))::numeric) as mediana_min
      from base group by grouping sets ((), (corretor_id))
  )
  select json_build_object(
    'ligado', coalesce((select ligado from a1_lead_prazo where tenant_id = a1_tenant()), false),
    'geral', (select to_json(s) from soma s where geral),
    'corretores', coalesce((select json_agg(to_json(s) order by s.recebidos desc, s.nome) from soma s where not geral), '[]'::json))
    into v;
  return v;
end $$;
revoke all on function public.a1_lead_prazo_resumo(int) from public;
grant execute on function public.a1_lead_prazo_resumo(int) to anon, authenticated;

commit;

-- ── 9. O relógio ────────────────────────────────────────────────────────────
-- A cada minuto. Sem nada vencido é uma busca num índice vazio.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'a1-lead-prazo';
    perform cron.schedule('a1-lead-prazo', '* * * * *', 'select public.a1_prazo_rodar()');
  end if;
end $$;

-- ── COMO CONFERIR ───────────────────────────────────────────────────────────
--   select count(*) from a1_lead_prazo;           -- 0: ninguém ligado
--   select count(*) from a1_lead_distribuicoes;   -- 0: nenhum lead antigo entrou
--   select jobname, schedule from cron.job where jobname = 'a1-lead-prazo';   -- 1 linha
--   select has_function_privilege('anon', 'a1_prazo_rodar()', 'execute');     -- false
--
-- PARA DESFAZER SEM PERDER HISTÓRICO
--   select cron.unschedule('a1-lead-prazo');
--   update a1_lead_prazo set ligado = false;
