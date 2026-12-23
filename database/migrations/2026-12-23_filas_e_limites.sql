-- ════════════════════════════════════════════════════════════════════════════
-- FILAS E LIMITES: ELIA, LEMBRETES, CHECKOUT DO SITE, IA DA PLATAFORMA E META
--
-- POR QUE ESTE ARQUIVO EXISTE
--   A revisão de segurança de dezembro achou filas em que um cliente segura os
--   outros e limites que não limitavam:
--   - ELIA: um job por vez, numa fila só, pela ordem de chegada. Uma pessoa
--     mandando mil mensagens para uma empresa parava a ELIA de todas.
--   - Lembretes de parcela: 200 parcelas de um cliente com o WhatsApp caído
--     ocupavam a rodada inteira, em toda rodada, e ninguém mais recebia.
--   - Checkout do site: o limite por origem contava e gravava sem trava. Com 60
--     pedidos ao mesmo tempo, os 60 passavam (o limite é 8). E não havia teto
--     geral nem limite para o "Já paguei".
--   - Simulação da ELIA sem teto, na chave OpenAI da plataforma.
--   - Busca de leads da Meta (a cada 2 minutos) sem trava: uma rodada demorada
--     andava junto com a seguinte.
--   - Mensagem de WhatsApp que chega procurava o lead calculando o telefone de
--     todos os leads da empresa, sem índice.
--
-- O QUE ELE FAZ
--   1. a1_elia_claim (recriada, mesma assinatura): rodízio entre empresas,
--      resposta antes de campanha, descarte em lote do que já foi superado e no
--      máximo 12 jobs rodando ao mesmo tempo na plataforma.
--   2. a1_elia_queue_inbound (recriada): mensagem nova aposenta o job que ainda
--      esperava na mesma conversa. Fica um pendente por atendimento.
--   3. a1_fin_lembretes_devidos (recriada, mesma assinatura e colunas): só
--      empresa com canal pronto, e a rodada é dividida entre as empresas.
--   4. a1_vendas_tentativa (recriada): trava, 8 por hora por origem e 60 por
--      hora no total. a1_vendas_consulta (nova): limite do "Já paguei".
--   5. a1_ia_consumir (nova): uso diário por empresa da chave da plataforma.
--   6. siimob_meta_sync_travar / siimob_meta_sync_soltar (novas).
--   7. Índice do telefone dos leads.
--
-- O QUE ELE NÃO MUDA
--   Nenhum lead, conversa, parcela, pedido ou configuração. As tabelas novas
--   (a1_elia_rodizio, a1_ia_uso, siimob_meta_sync) nascem vazias e só o servidor
--   as lê. Nenhum agendamento muda.
--
-- ORDEM
--   Roda antes ou depois das Edge Functions: as publicadas hoje funcionam com
--   este arquivo (nenhuma assinatura mudou) e as novas funcionam sem ele (função
--   que ainda não existe é tratada como "sem limite", como era).
--   Precisa já existir: ELIA (2026-11-22_elia.sql), WhatsApp oficial, Financeiro
--   fase 2, planos do site e as tabelas da Meta.
--
-- Idempotente: pode rodar de novo. Como conferir, no fim do arquivo.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ── 1. ELIA: a fila ─────────────────────────────────────────────────────────
-- Quando cada empresa foi atendida pela última vez. É tabela, e não uma conta
-- sobre a1_elia_job, porque reagendar um job muda o run_at dele.
create table if not exists public.a1_elia_rodizio (
  tenant_id uuid primary key references public.a1_tenants(id) on delete cascade,
  ultimo timestamptz not null default now()
);
alter table public.a1_elia_rodizio enable row level security;
revoke all on public.a1_elia_rodizio from public, anon, authenticated;
grant select, insert, update, delete on public.a1_elia_rodizio to service_role;

-- O descarte de superados e o "um por atendimento" procuram pela conversa.
create index if not exists a1_elia_job_pendente_conversa
  on public.a1_elia_job (atendimento_id) where status = 'queued';

create or replace function public.a1_elia_claim() returns setof public.a1_elia_job
language plpgsql set search_path = '' as $$
declare
  picked public.a1_elia_job;
  t uuid;
begin
  -- Um claim de cada vez, e quem chega ESPERA (dura milissegundos). Antes quem
  -- chegava junto recebia "fila vazia" e ia embora; agora vários processam em
  -- paralelo, e desistir seria deixar trabalho parado.
  perform pg_advisory_xact_lock(71838104);
  update public.a1_elia_job set status = 'failed', detail = 'resultado_incerto', finished_at = now()
    where status = 'running' and run_at < now() - interval '5 minutes';
  -- O agendador chama a cada 10 s e as execuções se sobrepõem: o teto vale para
  -- a plataforma inteira, não por execução.
  if (select count(*) from public.a1_elia_job where status = 'running') >= 12 then return; end if;

  -- Superados: já há mensagem mais nova do lead, ou da equipe, na conversa. A
  -- função descartaria um a um, gastando uma vez da fila em cada. Lembrete e
  -- campanha não têm message_id e não entram aqui.
  update public.a1_elia_job j set status = 'skipped', detail = 'Conversa atualizada.', finished_at = now()
   where j.id in (
     select q.id
       from public.a1_elia_job q
       join public.a1_atendimento_mensagens m on m.id = q.message_id
      where q.status = 'queued' and q.run_at <= now()
        and exists (select 1 from public.a1_atendimento_mensagens n
                     where n.atendimento_id = q.atendimento_id and n.tenant_id = q.tenant_id
                       and n.tipo = 'mensagem' and n.autor_tipo in ('lead', 'atendente')
                       and n.criado_em > m.criado_em)
      limit 500
      -- quem está recebendo mensagem agora já aposenta os seus: não espera
      for update of q skip locked);

  -- Rodízio: primeiro quem está há mais tempo sem ser atendido. Um job por vez
  -- por empresa (a1_elia_one_running) mantém a ordem das conversas dela.
  for t in
    select j.tenant_id
      from public.a1_elia_job j
      left join public.a1_elia_rodizio r on r.tenant_id = j.tenant_id
     where j.status = 'queued' and j.run_at <= now()
     group by j.tenant_id, r.ultimo
     order by r.ultimo nulls first, min(j.run_at)
  loop
    continue when exists (select 1 from public.a1_elia_job x where x.tenant_id = t and x.status = 'running');
    continue when not public.a1_tenant_tem_modulo(t, 'ATENDIMENTO');
    select j.* into picked
      from public.a1_elia_job j
      left join public.a1_elia_campaign c on c.id = j.campaign_id
     where j.tenant_id = t and j.status = 'queued' and j.run_at <= now()
       and (j.campaign_id is null or (c.status = 'queued' and c.next_at <= now()))
     -- quem escreveu está esperando; a campanha espera a vez
     order by (j.campaign_id is not null), j.run_at, j.id
     limit 1 for update of j skip locked;
    if found then
      insert into public.a1_elia_rodizio (tenant_id, ultimo) values (t, clock_timestamp())
        on conflict (tenant_id) do update set ultimo = excluded.ultimo;
      return query update public.a1_elia_job set status = 'running', run_at = now()
        where id = picked.id returning *;
      return;
    end if;
  end loop;
end $$;
revoke all on function public.a1_elia_claim() from public, anon, authenticated;
grant execute on function public.a1_elia_claim() to service_role;

create or replace function public.a1_elia_queue_inbound() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_job uuid;
begin
  if new.autor_tipo = 'lead' and new.externo is not null and new.tipo = 'mensagem' then
    insert into public.a1_elia_job (tenant_id, case_id, atendimento_id, message_id)
      select a.tenant_id, a.case_id, a.id, new.id
      from public.a1_atendimentos a join public.a1_elia_config e on e.tenant_id = a.tenant_id
      where a.id = new.atendimento_id and a.tenant_id = new.tenant_id
        and a.status = 'aberta' and a.elia_ativa and e.enabled
        and e.config->'canais' ? 'whatsapp'
        and public.a1_tenant_tem_modulo(a.tenant_id, 'ATENDIMENTO')
      on conflict (message_id) do nothing
      returning id into v_job;
    -- A resposta é sempre para a última mensagem: o job que esperava pela
    -- anterior (inclusive o que aguardava o follow-up) não serve mais.
    if v_job is not null then
      update public.a1_elia_job set status = 'skipped', detail = 'Conversa atualizada.', finished_at = now()
       where atendimento_id = new.atendimento_id and tenant_id = new.tenant_id
         and status = 'queued' and message_id is not null and id <> v_job;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.a1_elia_queue_inbound() from public, anon, authenticated;

-- ── 2. Lembretes de parcela ─────────────────────────────────────────────────
-- Parcela de empresa sem canal não é registrada (tenta na próxima rodada). Por
-- isso ela não pode ocupar lugar na lista: ocuparia para sempre.
-- "Pausado" é proteção da Evolution; com o oficial ativo o lembrete sai por ele.
create or replace function a1_fin_lembretes_devidos(p_limite int default 200)
returns table (tenant_id uuid, parcela_id uuid, gatilho text, telefone text, cliente_nome text, empreendimento text,
               unidade text, vencimento date, total numeric, modelo jsonb, carteira_seq int)
language sql stable security definer
set search_path = public, extensions, pg_temp as $$
  with prontas as materialized (
    select cfg.tenant_id, cfg.lembrete_dias, cfg.lembrete_modelo
      from a1_fin_config cfg
     where cfg.lembrete_ativo and cfg.lembrete_modelo is not null
       and a1_fin_licenca(cfg.tenant_id)
       and (exists (select 1 from a1_wa_oficial o where o.tenant_id = cfg.tenant_id and o.status = 'active')
            or exists (select 1 from a1_whatsapp_conexoes w
                        where w.tenant_id = cfg.tenant_id and w.estado = 'conectado'
                          and (w.pausado_ate is null or w.pausado_ate <= now())))
  ), devidas as (
    select c.tenant_id, p.id,
           case when current_date - p.vencimento = 0 then 'D0'
                when current_date - p.vencimento > 0 then 'D+' || (current_date - p.vencimento)
                else 'D' || (current_date - p.vencimento) end as gatilho,
           c.telefone, c.cliente_nome, c.empreendimento, c.unidade, p.vencimento, cfg.lembrete_modelo, c.seq
      from a1_fin_parcelas p
      join a1_fin_carteiras c on c.id = p.carteira_id
      join prontas cfg on cfg.tenant_id = c.tenant_id
     where p.status = 'aberta' and p.quem_paga = 'CLIENTE' and c.status = 'ativa' and c.lembretes
       and c.telefone is not null
       and (current_date - p.vencimento) = any(cfg.lembrete_dias)
  ), fila as (
    -- a vez de cada parcela dentro da própria empresa: uma de cada empresa por
    -- volta, para o limite da rodada ser dividido entre elas
    select d.*, row_number() over (partition by d.tenant_id order by d.vencimento, d.id) as vez
      from devidas d
     where not exists (select 1 from a1_fin_lembretes l where l.parcela_id = d.id and l.gatilho = d.gatilho)
  ), rodada as (
    select f.* from fila f
     order by f.vez, f.vencimento, f.id
     limit greatest(1, least(coalesce(p_limite, 200), 1000))
  )
  -- juros e multa só do que vai sair agora
  select r.tenant_id, r.id, r.gatilho, r.telefone, r.cliente_nome, r.empreendimento, r.unidade, r.vencimento,
         (a1_fin_parcela_calc(r.id, current_date)->>'total')::numeric, r.lembrete_modelo, r.seq
    from rodada r
   order by r.vez, r.vencimento, r.id;
$$;
revoke all on function a1_fin_lembretes_devidos(int) from public, anon, authenticated;
grant execute on function a1_fin_lembretes_devidos(int) to service_role;

-- ── 3. Checkout do site ─────────────────────────────────────────────────────
-- A trava é uma só para todos porque o teto geral conta todo mundo. Dura o
-- tempo de duas contagens.
create or replace function a1_vendas_tentativa(p_chave text)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtext('a1-vendas-tentativa'));
  delete from a1_vendas_tentativas where em < now() - interval '1 day';
  if (select count(*) from a1_vendas_tentativas
       where chave = left(coalesce(p_chave, ''), 128) and em > now() - interval '1 hour') >= 8 then
    return false;
  end if;
  -- Teto geral: trocar de IP não pode encher a conta do Asaas de cobranças. As
  -- consultas do "Já paguei" ficam na mesma tabela e não contam aqui.
  if (select count(*) from a1_vendas_tentativas
       where em > now() - interval '1 hour' and chave not like 'conferir:%') >= 60 then
    return false;
  end if;
  insert into a1_vendas_tentativas (chave) values (left(coalesce(p_chave, ''), 128));
  return true;
end $$;
revoke all on function a1_vendas_tentativa(text) from public, anon, authenticated;
grant execute on function a1_vendas_tentativa(text) to service_role;
create index if not exists a1_vendas_tentativas_em on a1_vendas_tentativas (em);

-- "Já paguei" consulta o Asaas a cada clique. p_chave é o hash do token do
-- pedido (o token abre o cadastro: não se guarda). 30 por hora por pedido.
create or replace function a1_vendas_consulta(p_chave text)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v text := 'conferir:' || left(coalesce(p_chave, ''), 100);
begin
  perform pg_advisory_xact_lock(hashtextextended(v, 0));
  if (select count(*) from a1_vendas_tentativas where chave = v and em > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  insert into a1_vendas_tentativas (chave) values (v);
  return true;
end $$;
revoke all on function a1_vendas_consulta(text) from public, anon, authenticated;
grant execute on function a1_vendas_consulta(text) to service_role;

-- ── 4. Uso da chave OpenAI da plataforma ────────────────────────────────────
create table if not exists a1_ia_uso (
  tenant_id uuid not null references a1_tenants(id) on delete cascade,
  dia date not null,
  usos int not null default 0,
  primary key (tenant_id, dia)
);
alter table a1_ia_uso enable row level security;
revoke all on a1_ia_uso from public, anon, authenticated;
grant select, insert, update, delete on a1_ia_uso to service_role;

-- Conta um uso de hoje; false quando a empresa já chegou ao teto. Conta e
-- confere no mesmo comando: dois cliques juntos não passam do teto.
create or replace function a1_ia_consumir(p_tenant uuid, p_teto int)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_dia date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if p_tenant is null or coalesce(p_teto, 0) < 1 then return false; end if;
  insert into a1_ia_uso as u (tenant_id, dia, usos) values (p_tenant, v_dia, 1)
  on conflict (tenant_id, dia) do update set usos = u.usos + 1 where u.usos < p_teto;
  return found;
end $$;
revoke all on function a1_ia_consumir(uuid, int) from public, anon, authenticated;
grant execute on function a1_ia_consumir(uuid, int) to service_role;

-- ── 5. Meta: uma busca geral por vez ────────────────────────────────────────
-- A trava tem validade: se a função cair no meio, a próxima rodada assume.
create table if not exists public.siimob_meta_sync (
  id smallint primary key default 1 check (id = 1),
  dono uuid,
  ate timestamptz
);
alter table public.siimob_meta_sync enable row level security;
revoke all on public.siimob_meta_sync from public, anon, authenticated;
grant select, insert, update, delete on public.siimob_meta_sync to service_role;

-- Devolve a senha da trava, ou nulo quando outra busca ainda está rodando.
create or replace function public.siimob_meta_sync_travar(p_segundos int default 110)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_dono uuid := gen_random_uuid();
begin
  insert into public.siimob_meta_sync as s (id, dono, ate)
  values (1, v_dono, now() + make_interval(secs => greatest(10, least(coalesce(p_segundos, 110), 600))))
  on conflict (id) do update set dono = excluded.dono, ate = excluded.ate
    where s.ate is null or s.ate <= now();
  if not found then return null; end if;
  return v_dono;
end $$;

-- Só quem travou solta: quem passou da validade não derruba a trava do próximo.
create or replace function public.siimob_meta_sync_soltar(p_dono uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.siimob_meta_sync set dono = null, ate = null where id = 1 and dono = p_dono;
  return found;
end $$;
revoke all on function public.siimob_meta_sync_travar(int) from public, anon, authenticated;
revoke all on function public.siimob_meta_sync_soltar(uuid) from public, anon, authenticated;
grant execute on function public.siimob_meta_sync_travar(int) to service_role;
grant execute on function public.siimob_meta_sync_soltar(uuid) to service_role;

-- ── 6. Telefone do lead ─────────────────────────────────────────────────────
-- ATENÇÃO à permissão: a função de um índice roda com o papel de quem grava a
-- linha. Sem este grant, o navegador (anon) deixaria de conseguir criar ou
-- editar lead. Ela só formata texto; não lê nada.
grant execute on function a1_wa_chave(text) to anon, authenticated, service_role;
create index if not exists a1_cases_wa_chave_idx
  on a1_cases (tenant_id, a1_wa_chave(client_phone)) where module_key = 'crm';

commit;

-- ════════════════════════════════════════════════════════════════════════════
-- COMO CONFERIR (no SQL Editor, depois de rodar)
--
--   select proname from pg_proc where proname in ('a1_vendas_consulta', 'a1_ia_consumir',
--     'siimob_meta_sync_travar', 'siimob_meta_sync_soltar');                       -- 4 linhas
--   select indexname from pg_indexes where indexname in ('a1_cases_wa_chave_idx',
--     'a1_elia_job_pendente_conversa', 'a1_vendas_tentativas_em');                 -- 3 linhas
--   select status, count(*) from a1_elia_job group by 1;    -- "queued" cai em minutos
--   select prosrc like '%a1_elia_rodizio%' from pg_proc where proname = 'a1_elia_claim';   -- t
-- ════════════════════════════════════════════════════════════════════════════
