-- =============================================================================
-- LINK DO COMPRADOR: ELE ACOMPANHA O PRÓPRIO PROCESSO, SEM LOGIN
-- =============================================================================
-- POR QUE EXISTE
--   "Em que pé está o meu processo?" é a pergunta que a equipe do repasse mais
--   responde no WhatsApp. Agora quem cuida do processo gera um link, e o
--   comprador vê a fase em que está, o que falta entregar e o próximo passo.
--
-- O QUE FAZ
--   1. a1_comprador_links: um link valendo por processo. A equipe só alcança os
--      links dos processos que já enxerga (a política pergunta ao próprio
--      a1_cases, com as regras dele).
--   2. a1_comprador_link e a1_comprador_ver: o que a página pública chama. A
--      primeira só diz se o link vale e de que empresa é. A segunda pede os 4
--      últimos números do CPF e devolve a fase.
--   3. Reserva o endereço "acompanhar" (nenhuma empresa pode ficar com ele).
--
-- O QUE O COMPRADOR NUNCA RECEBE
--   CPF, telefone, e-mail, renda, valores, observações, nomes da equipe e o nome
--   interno da etapa. Só o texto que o gestor escreveu para ele.
--
-- SEGURANÇA
--   O link sozinho não abre nada: precisa dos números do CPF. Cinco erros em 15
--   minutos fazem esperar; quinze no total travam o link de vez, e a equipe gera
--   outro. O link vence, pode ser cancelado, e para de valer se o processo for
--   arquivado, se a empresa desligar o recurso, perder o Repasse ou for suspensa.
--
-- O QUE NÃO MUDA
--   Nasce DESLIGADO para todas as empresas: sem a configuração
--   'link_comprador' em a1_config, ninguém gera link. Nenhuma linha existente é
--   alterada, e nenhuma política de a1_cases muda.
--
-- ORDEM: antes de publicar a tela. PODE RODAR DE NOVO sem problema.
-- Como conferir, no fim.
-- =============================================================================
begin;

create table if not exists public.a1_comprador_links (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.a1_tenants(id) on delete cascade,
  case_id       uuid not null references public.a1_cases(id) on delete cascade,
  -- 122 bits sorteados: não se adivinha. Fica em texto porque a equipe precisa
  -- copiar de novo, e sozinho ele não abre nada.
  token         text not null unique default replace(gen_random_uuid()::text, '-', ''),
  pendentes     text[] not null default '{}',
  recado        text,
  expira_em     timestamptz not null,
  cancelado_em  timestamptz,
  criado_por    text,
  criado_em     timestamptz not null default now(),
  acessos       int not null default 0,
  ultimo_acesso timestamptz,
  erros         int not null default 0
);
create unique index if not exists a1_comprador_links_um_por_processo
  on public.a1_comprador_links (case_id) where cancelado_em is null;
create index if not exists a1_comprador_links_tenant_idx on public.a1_comprador_links (tenant_id);

alter table public.a1_comprador_links enable row level security;
revoke all on public.a1_comprador_links from public, anon, authenticated;
grant select on public.a1_comprador_links to anon, authenticated;
-- Por coluna: token, prazo, contadores e empresa ninguém escreve pela API.
grant insert (case_id, pendentes, recado) on public.a1_comprador_links to anon, authenticated;
grant update (pendentes, recado, cancelado_em) on public.a1_comprador_links to anon, authenticated;

drop policy if exists a1_comprador_links_ler on public.a1_comprador_links;
create policy a1_comprador_links_ler on public.a1_comprador_links for select
  using (tenant_id = (select a1_tenant()) and exists (select 1 from a1_cases c where c.id = case_id));
drop policy if exists a1_comprador_links_criar on public.a1_comprador_links;
create policy a1_comprador_links_criar on public.a1_comprador_links for insert
  with check (tenant_id = (select a1_tenant()) and (select a1_perm('editar_repasses'))
              and exists (select 1 from a1_cases c where c.id = case_id));
drop policy if exists a1_comprador_links_editar on public.a1_comprador_links;
create policy a1_comprador_links_editar on public.a1_comprador_links for update
  using (tenant_id = (select a1_tenant()) and (select a1_perm('editar_repasses'))
         and exists (select 1 from a1_cases c where c.id = case_id))
  with check (tenant_id = (select a1_tenant()));

-- ── A configuração da empresa ───────────────────────────────────────────────
-- null = desligado. Texto estragado, licença vencida e conta suspensa também.
create or replace function public.a1_comprador_config(p_tenant uuid)
returns jsonb language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare v jsonb;
begin
  select value::jsonb into v from a1_config where tenant_id = p_tenant and key = 'link_comprador' limit 1;
  if v is null or jsonb_typeof(v) <> 'object' or v ->> 'ligado' is distinct from 'true' then return null; end if;
  if not exists (
    select 1 from a1_tenants t where t.id = p_tenant and t.status in ('trial', 'active') and (
      exists (select 1 from a1_plan_modules pm where pm.plan_key = t.plan_key and pm.module_key = 'repasse')
      or exists (select 1 from a1_tenant_modules tm where tm.tenant_id = t.id and tm.module_key = 'repasse'
                    and (tm.expires_at is null or tm.expires_at > now())))
  ) then return null; end if;
  return v;
exception when invalid_text_representation then
  return null;
end $$;

-- ── Gerar, mudar e cancelar ─────────────────────────────────────────────────
create or replace function public.a1_comprador_link_confere()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_caso a1_cases%rowtype; v_cfg jsonb; v_dias int;
begin
  if tg_op = 'INSERT' then
    select * into v_caso from a1_cases where id = new.case_id;
    -- Processo de outra empresa responde igual a processo que não existe.
    if v_caso.id is null or v_caso.tenant_id is distinct from a1_tenant() then raise exception 'processo_nao_encontrado'; end if;
    v_cfg := a1_comprador_config(v_caso.tenant_id);
    if v_cfg is null then raise exception 'comprador_desligado'; end if;
    if v_caso.module_key is distinct from 'repasse' or coalesce(v_caso.archived, false) then raise exception 'comprador_processo_fechado'; end if;
    if length(regexp_replace(coalesce(v_caso.client_cpf, ''), '\D', '', 'g')) <> 11 then raise exception 'comprador_sem_cpf'; end if;
    v_dias := case when v_cfg ->> 'dias' ~ '^\d{1,3}$' then (v_cfg ->> 'dias')::int else 90 end;
    new.tenant_id := v_caso.tenant_id;
    new.criado_por := a1_auditoria_nome();
    new.expira_em := now() + make_interval(days => least(greatest(v_dias, 1), 365));
  elsif new.cancelado_em is not null or old.cancelado_em is not null then
    if old.cancelado_em is not null then raise exception 'comprador_link_cancelado'; end if;
    new.cancelado_em := now();
  end if;
  new.recado := nullif(btrim(coalesce(new.recado, '')), '');
  if length(new.recado) > 500 then raise exception 'comprador_recado_longo'; end if;
  new.pendentes := coalesce((select array_agg(x order by o) from (
    select left(btrim(p), 120) x, min(o) o from unnest(new.pendentes) with ordinality u(p, o)
     where btrim(coalesce(p, '')) <> '' group by 1) y), '{}');
  if cardinality(new.pendentes) > 30 then raise exception 'comprador_pendencias_demais'; end if;
  return new;
end $$;
drop trigger if exists a1_comprador_link_confere_t on public.a1_comprador_links;
create trigger a1_comprador_link_confere_t before insert or update of pendentes, recado, cancelado_em
  on public.a1_comprador_links for each row execute function public.a1_comprador_link_confere();

-- Quem gerou e quem cancelou entra no histórico do processo.
create or replace function public.a1_comprador_link_anota()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  if tg_op = 'INSERT' or (new.cancelado_em is not null and old.cancelado_em is null) then
    insert into a1_events (tenant_id, case_id, type, description, actor_name)
    values (new.tenant_id, new.case_id, 'edit',
            case when tg_op = 'INSERT' then 'Link do comprador gerado' else 'Link do comprador cancelado' end,
            a1_auditoria_nome());
  end if;
  return null;
end $$;
drop trigger if exists a1_comprador_link_anota_t on public.a1_comprador_links;
create trigger a1_comprador_link_anota_t after insert or update of cancelado_em
  on public.a1_comprador_links for each row execute function public.a1_comprador_link_anota();

-- Troca o link valendo por um novo, numa ida só. Sem "security definer" de
-- propósito: as políticas acima decidem quem pode.
create or replace function public.a1_comprador_gerar(p_case uuid, p_pendentes text[] default '{}', p_recado text default null)
returns json language plpgsql security invoker
set search_path = public, pg_temp as $$
declare v public.a1_comprador_links;
begin
  if not exists (select 1 from a1_cases where id = p_case) then raise exception 'processo_nao_encontrado'; end if;
  if not a1_perm('editar_repasses') then raise exception 'comprador_sem_permissao'; end if;
  update a1_comprador_links set cancelado_em = now() where case_id = p_case and cancelado_em is null;
  insert into a1_comprador_links (case_id, pendentes, recado) values (p_case, coalesce(p_pendentes, '{}'), p_recado)
  returning * into v;
  return row_to_json(v);
end $$;

-- ── A página do comprador ───────────────────────────────────────────────────
-- Por que o link não abre; null quando abre.
create or replace function public.a1_comprador_motivo(l public.a1_comprador_links)
returns text language sql stable security definer
set search_path = public, pg_temp as $$
  select case
    when l.id is null or l.cancelado_em is not null then 'invalido'
    when l.expira_em < now() then 'vencido'
    when l.erros >= 15 then 'travado'
    when a1_comprador_config(l.tenant_id) is null then 'indisponivel'
    when not exists (select 1 from a1_cases c where c.id = l.case_id and c.tenant_id = l.tenant_id
                        and c.module_key = 'repasse' and not coalesce(c.archived, false)) then 'encerrado'
  end;
$$;

create or replace function public.a1_comprador_link(p_token text)
returns json language plpgsql stable security definer
set search_path = public, pg_temp as $$
declare l a1_comprador_links; v_motivo text;
begin
  select * into l from a1_comprador_links where token = p_token;
  v_motivo := a1_comprador_motivo(l);
  if v_motivo is not null then return json_build_object('error', v_motivo); end if;
  return json_build_object('ok', true, 'empresa', (select name from a1_tenants where id = l.tenant_id));
end $$;

-- O erro de CPF volta como json, e não como exceção: exceção desfaria a contagem.
create or replace function public.a1_comprador_ver(p_token text, p_final text)
returns json language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  l a1_comprador_links; c a1_cases; v_cfg jsonb; v_motivo text; v_cpf text; v_chave text;
  v_fases jsonb; v_etapas jsonb; v_alvo text; v_desde timestamptz; v_atual int;
begin
  select * into l from a1_comprador_links where token = p_token for update;
  v_motivo := a1_comprador_motivo(l);
  if v_motivo is not null then return json_build_object('error', v_motivo); end if;
  v_chave := 'comprador|' || l.id;
  if (select count(*) from a1_login_tentativas where chave = v_chave and em > now() - interval '15 minutes') >= 5 then
    return json_build_object('error', 'espere');
  end if;
  select * into c from a1_cases where id = l.case_id;
  v_cpf := regexp_replace(coalesce(c.client_cpf, ''), '\D', '', 'g');
  if length(v_cpf) <> 11 then return json_build_object('error', 'indisponivel'); end if;
  if right(v_cpf, 4) is distinct from regexp_replace(coalesce(p_final, ''), '\D', '', 'g') then
    perform a1_login_errou(v_chave);
    update a1_comprador_links set erros = erros + 1 where id = l.id;
    return json_build_object('error', case when l.erros + 1 >= 15 then 'travado' else 'cpf' end);
  end if;
  update a1_comprador_links set acessos = acessos + 1, ultimo_acesso = now() where id = l.id;

  v_cfg := a1_comprador_config(l.tenant_id);
  v_fases := case when jsonb_typeof(v_cfg -> 'fases') = 'array' then v_cfg -> 'fases' else '[]' end;
  v_etapas := case when jsonb_typeof(v_cfg -> 'etapas') = 'object' then v_cfg -> 'etapas' else '{}' end;
  v_alvo := v_etapas ->> c.stage_id::text;
  v_desde := c.stage_entered_at;
  -- Etapa sem fase não diz nada ao comprador: vale a última fase por onde passou.
  if v_alvo is distinct from 'contato' and not exists (select 1 from jsonb_array_elements(v_fases) f where f ->> 'id' = v_alvo) then
    v_alvo := null; v_desde := null;
    select v_etapas ->> h.stage_id::text, h.entered_at into v_alvo, v_desde
      from a1_stage_history h
     where h.case_id = c.id and exists (select 1 from jsonb_array_elements(v_fases) f where f ->> 'id' = v_etapas ->> h.stage_id::text)
     order by h.entered_at desc limit 1;
  end if;
  select (o - 1)::int into v_atual from jsonb_array_elements(v_fases) with ordinality x(f, o) where f ->> 'id' = v_alvo limit 1;

  return json_build_object(
    'ok', true,
    'empresa', (select name from a1_tenants where id = l.tenant_id),
    'nome', initcap(split_part(btrim(coalesce(c.client_name, '')), ' ', 1)),
    'imovel', json_build_object('empreendimento', c.development, 'bloco', c.block, 'unidade', c.unit),
    'fases', (select coalesce(json_agg(f ->> 'nome' order by o), '[]') from jsonb_array_elements(v_fases) with ordinality x(f, o)),
    'atual', v_atual,
    'texto', v_fases -> v_atual ->> 'texto',
    'contato', v_alvo is not distinct from 'contato',
    'desde', v_desde,
    -- O documento que a equipe anexou depois sai da lista sozinho.
    'pendentes', (select coalesce(json_agg(p order by o), '[]') from unnest(l.pendentes) with ordinality u(p, o)
                   where not exists (select 1 from jsonb_array_elements(case when jsonb_typeof(c.documents) = 'array' then c.documents else '[]' end) d
                                      where btrim(d ->> 'type') = p)),
    'recado', l.recado,
    'whatsapp', nullif(regexp_replace(coalesce(v_cfg ->> 'whatsapp', ''), '\D', '', 'g'), ''));
end $$;

do $$ declare f text; begin
  foreach f in array array['a1_comprador_config(uuid)', 'a1_comprador_link_confere()', 'a1_comprador_link_anota()',
                           'a1_comprador_motivo(public.a1_comprador_links)', 'a1_comprador_gerar(uuid, text[], text)',
                           'a1_comprador_link(text)', 'a1_comprador_ver(text, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.a1_comprador_gerar(uuid, text[], text), public.a1_comprador_link(text),
  public.a1_comprador_ver(text, text) to anon, authenticated;

-- ── siimob.com/acompanhar não pode virar endereço de cliente ────────────────
-- A mesma função de 2026-12-26_manual_de_uso.sql, com "acompanhar" entre os reservados.
create or replace function a1_vendas_slug(p_base text)
returns text language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_base text; v text; i int := 1;
  reservados text[] := array['login', 'entrar', 'conheca', 'siimob', 'blog', 'links', 'contato', 'manual', 'acompanhar', 'superadmin', 'indica',
    'indicasii', 'cadastro-corretor', 'cadastro', 'planos', 'privacidade', 'termos', 'static', 'assets', 'images', 'src', 'api', 'admin'];
begin
  v_base := lower(translate(coalesce(p_base, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
                                                   'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'));
  v_base := trim(both '-' from regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'));
  v_base := left(v_base, 40);
  if length(v_base) < 3 then v_base := 'empresa'; end if;
  v := v_base;
  while v = any (reservados) or exists (select 1 from a1_tenants where slug = v) loop
    i := i + 1;
    v := left(v_base, 36) || '-' || i;
  end loop;
  return v;
end $$;

notify pgrst, 'reload schema';
commit;

-- =============================================================================
-- COMO CONFERIR
--   select count(*) from a1_comprador_links;                                        -- 0
--   select count(*) from a1_config where key = 'link_comprador';                    -- 0: desligado para todos
--   select count(*) from a1_tenants where slug = 'acompanhar';                      -- 0
--   select a1_comprador_link('nao-existe');                                         -- {"error" : "invalido"}
--   select has_function_privilege('anon', 'a1_comprador_config(uuid)', 'execute');  -- false
--   select has_column_privilege('anon', 'a1_comprador_links', 'token', 'update');   -- false
-- Prova: testes/sql/prova-link-comprador.sql
-- =============================================================================
