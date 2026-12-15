-- ════════════════════════════════════════════════════════════════════════════
-- COBRANÇA DOS CLIENTES DO SIIMOB (Asaas): assinatura, faturas, régua e bloqueio
--
-- POR QUE ESTE ARQUIVO EXISTE
--   "eu preciso vincular o siimob a uma plataforma financeira, para quem quiser
--   pagar por cartao, pix, que ele faça o controle automatico de quem nao
--   pagar, bloquear". Escolhas do dono: Asaas; bloqueio gradual (aviso, alerta,
--   bloqueio, com os dias configuráveis no superadmin e desbloqueio sozinho ao
--   pagar); valor = plano + módulos, com valor negociado por cliente; clientes
--   atuais ligados um a um pelo superadmin, cada um com a data da 1ª fatura.
--
-- O QUE ELE FAZ
--   1. a1_cob_config (linha única): dias da régua (3 aviso, 7 alerta, 10
--      bloqueio) e a hora da última conferência com o Asaas.
--   2. a1_cob_assinaturas: uma por cliente, NASCE DESLIGADA. Guarda os dados de
--      cobrança, o valor (sugerido e o cobrado), o dia de vencimento, os ids do
--      Asaas, a situação na régua, prazo extra (carência) e isenção.
--   3. a1_cob_faturas: espelho das cobranças do Asaas (webhook + conferência).
--   4. a1_cob_eventos: cada evento do webhook, pelo id do Asaas (o Asaas entrega
--      "pelo menos uma vez": o mesmo id nunca é processado duas vezes).
--   5. a1_cob_historico: quem ligou, bloqueou, desbloqueou, deu prazo.
--   6. a1_cob_reavaliar(cliente): a régua. Dias de atraso = hoje (Brasília) menos
--      o vencimento da fatura em aberto mais antiga (PENDING/OVERDUE). Chegando
--      em dias_bloqueio, o cliente vai para 'suspended' (o gatilho que já existe
--      derruba as sessões); pagou, volta ao status que tinha. Só desbloqueia o
--      que a própria cobrança bloqueou: suspensão feita à mão não é tocada.
--   7. Agenda diária: conferência com o Asaas (função cobranca, código de uso
--      único, sem segredo guardado) e reavaliação de todos.
--   8. a1_cob_minha(): a assinatura vista pelo gestor (faixa de aviso, alerta,
--      página Minha assinatura). a1_cob_pagar_bloqueado(): na tela de login de
--      um cliente bloqueado pela cobrança, quem acerta a senha recebe os links
--      das faturas em aberto (com limite de tentativas).
--
-- TRAVAS DE SEGURANÇA
--   * Ninguém é cobrado nem bloqueado sem o superadmin ligar a assinatura.
--   * Bloqueio só acontece se a última conferência com o Asaas tiver menos de
--     36 h: se o webhook ou a conferência pararem, ninguém é bloqueado por um
--     pagamento que não chegou até aqui. Desbloqueio nunca espera.
--   * Só PENDING e OVERDUE contam como atraso. Estorno e chargeback aparecem
--     para o superadmin, mas não bloqueiam sozinhos.
--   * Tabelas sem acesso para anon/authenticated; o cliente só enxerga o que as
--     funções devolvem, e só gestor (owner/admin) vê valores e links.
--
-- O QUE ELE NÃO MUDA
--   Nenhum dado existente é alterado. Nenhum cliente ganha assinatura. a1_login
--   e a1_partner_login ficam iguais: o bloqueio reaproveita o status
--   'suspended' e as travas de 2026-09-19_suspensao_conta_imediata.sql.
--
-- COMO CONFERIR
--   select count(*) from a1_cob_assinaturas where ativa;                          -- 0
--   select has_table_privilege('anon', 'a1_cob_faturas', 'select');               -- false
--   select has_function_privilege('anon', 'a1_cob_evento(jsonb)', 'execute');     -- false
--   select jobname, schedule from cron.job where jobname like 'a1-cob-%';
-- ════════════════════════════════════════════════════════════════════════════
begin;

-- ── 1. Configuração ─────────────────────────────────────────────────────────
create table if not exists a1_cob_config (
  id boolean primary key default true check (id),
  dias_aviso int not null default 3 check (dias_aviso between 1 and 60),
  dias_alerta int not null default 7 check (dias_alerta between 1 and 90),
  dias_bloqueio int not null default 10 check (dias_bloqueio between 1 and 120),
  ultima_sincronizacao timestamptz,
  atualizado_em timestamptz not null default now(),
  constraint a1_cob_config_ordem check (dias_aviso <= dias_alerta and dias_alerta <= dias_bloqueio)
);
insert into a1_cob_config (id) values (true) on conflict (id) do nothing;

-- ── 2. Assinatura por cliente ───────────────────────────────────────────────
create table if not exists a1_cob_assinaturas (
  tenant_id uuid primary key references a1_tenants(id) on delete cascade,
  ativa boolean not null default false,
  isento boolean not null default false,
  nome text,
  cpf_cnpj text,
  email text,
  telefone text,
  valor_tabela numeric(12,2),
  valor numeric(12,2) check (valor is null or valor >= 0),
  observacao text,
  dia_vencimento int check (dia_vencimento between 1 and 28),
  primeira_fatura date,
  asaas_customer_id text,
  asaas_subscription_id text unique,
  situacao text not null default 'em_dia' check (situacao in ('em_dia', 'aviso', 'alerta', 'bloqueado')),
  dias_atraso int not null default 0,
  vencida_desde date,
  carencia_ate date,
  bloqueado_pela_cobranca boolean not null default false,
  bloqueado_em timestamptz,
  status_antes_bloqueio text,
  reavaliado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists a1_cob_assinaturas_customer on a1_cob_assinaturas (asaas_customer_id);

-- ── 3. Faturas (espelho do Asaas) ───────────────────────────────────────────
create table if not exists a1_cob_faturas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references a1_tenants(id) on delete cascade,
  asaas_id text not null unique,
  asaas_subscription_id text,
  avulsa boolean not null default false,
  descricao text,
  valor numeric(12,2),
  valor_liquido numeric(12,2),
  vencimento date,
  vencimento_original date,
  status text not null,
  forma text,
  pago_em date,
  link_fatura text,
  link_boleto text,
  removida boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists a1_cob_faturas_tenant on a1_cob_faturas (tenant_id, vencimento desc);

-- ── 4. Eventos do webhook (idempotência) ────────────────────────────────────
create table if not exists a1_cob_eventos (
  id text primary key,
  evento text not null,
  tenant_id uuid,
  payload jsonb not null,
  recebido_em timestamptz not null default now(),
  processado_em timestamptz,
  erro text
);
create index if not exists a1_cob_eventos_recebido on a1_cob_eventos (recebido_em desc);

-- ── 5. Histórico ────────────────────────────────────────────────────────────
create table if not exists a1_cob_historico (
  id bigserial primary key,
  tenant_id uuid not null references a1_tenants(id) on delete cascade,
  acao text not null,
  detalhe jsonb not null default '{}'::jsonb,
  em timestamptz not null default now()
);
create index if not exists a1_cob_historico_tenant on a1_cob_historico (tenant_id, em desc);

-- Tentativas de senha na tela de pagamento do cliente bloqueado.
create table if not exists a1_cob_tentativas (
  chave text not null,
  em timestamptz not null default now()
);
create index if not exists a1_cob_tentativas_chave on a1_cob_tentativas (chave, em);

-- Códigos de uso único da agenda diária (mesmo desenho do fin-lembretes).
create table if not exists a1_cob_chamadas (
  codigo text primary key,
  criado_em timestamptz not null default now()
);

do $$
declare t text;
begin
  foreach t in array array['a1_cob_config', 'a1_cob_assinaturas', 'a1_cob_faturas', 'a1_cob_eventos',
                           'a1_cob_historico', 'a1_cob_tentativas', 'a1_cob_chamadas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant select, insert, update, delete on %I to service_role', t);
    end if;
  end loop;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage, select on sequence a1_cob_historico_id_seq to service_role;
  end if;
end $$;

-- ── 6. Régua ────────────────────────────────────────────────────────────────
create or replace function a1_cob_hoje()
returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date;
$$;

create or replace function a1_cob_reavaliar(p_tenant uuid)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  a a1_cob_assinaturas%rowtype;
  c a1_cob_config%rowtype;
  v_hoje date := a1_cob_hoje();
  v_venc date;
  v_dias int := 0;
  v_sit text := 'em_dia';
  v_status text;
  v_pode_bloquear boolean;
begin
  select * into a from a1_cob_assinaturas where tenant_id = p_tenant for update;
  if not found then return json_build_object('ok', true, 'situacao', null); end if;
  select * into c from a1_cob_config where id;
  select status into v_status from a1_tenants where id = p_tenant for update;

  if a.ativa and not a.isento then
    select min(vencimento) into v_venc
      from a1_cob_faturas
     where tenant_id = p_tenant and not removida
       and status in ('PENDING', 'OVERDUE') and vencimento < v_hoje;
    if v_venc is not null then v_dias := v_hoje - v_venc; end if;
    v_sit := case when v_dias >= c.dias_bloqueio then 'bloqueado'
                  when v_dias >= c.dias_alerta then 'alerta'
                  when v_dias >= c.dias_aviso then 'aviso'
                  else 'em_dia' end;
    -- Prazo extra: avisa, mas não passa do aviso até a data combinada.
    if a.carencia_ate is not null and a.carencia_ate >= v_hoje and v_sit in ('alerta', 'bloqueado') then
      v_sit := 'aviso';
    end if;
  end if;

  v_pode_bloquear := c.ultima_sincronizacao is not null
                     and c.ultima_sincronizacao > now() - interval '36 hours';

  if v_sit = 'bloqueado' and v_status in ('active', 'trial') then
    if v_pode_bloquear then
      update a1_cob_assinaturas
         set bloqueado_pela_cobranca = true,
             bloqueado_em = now(),
             status_antes_bloqueio = case when a.bloqueado_pela_cobranca then coalesce(status_antes_bloqueio, v_status) else v_status end
       where tenant_id = p_tenant;
      update a1_tenants set status = 'suspended' where id = p_tenant;
      insert into a1_cob_historico (tenant_id, acao, detalhe)
      values (p_tenant, 'bloqueou', json_build_object('dias_atraso', v_dias, 'vencida_desde', v_venc, 'status_anterior', v_status)::jsonb);
      a.bloqueado_pela_cobranca := true;
    else
      -- Sem conferência recente com o Asaas: segura no alerta.
      v_sit := 'alerta';
    end if;
  elsif v_sit <> 'bloqueado' and a.bloqueado_pela_cobranca then
    if v_status = 'suspended' then
      update a1_tenants set status = coalesce(a.status_antes_bloqueio, 'active') where id = p_tenant;
    end if;
    update a1_cob_assinaturas
       set bloqueado_pela_cobranca = false, bloqueado_em = null, status_antes_bloqueio = null
     where tenant_id = p_tenant;
    insert into a1_cob_historico (tenant_id, acao, detalhe)
    values (p_tenant, 'desbloqueou', json_build_object('situacao', v_sit, 'status_volta', coalesce(a.status_antes_bloqueio, 'active'),
            'status_encontrado', v_status)::jsonb);
  end if;

  update a1_cob_assinaturas
     set situacao = v_sit, dias_atraso = v_dias, vencida_desde = v_venc, reavaliado_em = now()
   where tenant_id = p_tenant;
  return json_build_object('ok', true, 'situacao', v_sit, 'dias_atraso', v_dias, 'pode_bloquear', v_pode_bloquear);
end $$;

create or replace function a1_cob_reavaliar_todos()
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare r record; v_n int := 0;
begin
  for r in select tenant_id from a1_cob_assinaturas where ativa or bloqueado_pela_cobranca or situacao <> 'em_dia' loop
    perform a1_cob_reavaliar(r.tenant_id);
    v_n := v_n + 1;
  end loop;
  return json_build_object('ok', true, 'reavaliados', v_n);
end $$;

-- ── 7. Faturas e eventos ────────────────────────────────────────────────────
-- Grava/atualiza uma cobrança do Asaas (objeto "payment"). Descobre o cliente
-- pela assinatura, pelo cliente do Asaas ou pela referência externa (o id do
-- cliente no SIIMOB, que a função cobranca manda em toda cobrança).
create or replace function a1_cob_fatura_gravar(p_pag jsonb, p_evento text default null, p_tenant uuid default null)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_t uuid := p_tenant;
  v_ref text := p_pag->>'externalReference';
  v_removida boolean;
begin
  if coalesce(p_pag->>'id', '') = '' then raise exception 'cobranca_sem_id'; end if;
  if v_t is null and coalesce(p_pag->>'subscription', '') <> '' then
    select tenant_id into v_t from a1_cob_assinaturas where asaas_subscription_id = p_pag->>'subscription';
  end if;
  if v_t is null and coalesce(p_pag->>'customer', '') <> '' then
    select tenant_id into v_t from a1_cob_assinaturas where asaas_customer_id = p_pag->>'customer' limit 1;
  end if;
  if v_t is null and v_ref ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    select id into v_t from a1_tenants where id = v_ref::uuid;
  end if;
  if v_t is null then raise exception 'cliente_desconhecido'; end if;

  v_removida := coalesce((p_pag->>'deleted')::boolean, false) or coalesce(p_evento, '') = 'PAYMENT_DELETED';
  if p_evento = 'PAYMENT_RESTORED' then v_removida := false; end if;

  insert into a1_cob_faturas as f (tenant_id, asaas_id, asaas_subscription_id, avulsa, descricao, valor, valor_liquido,
         vencimento, vencimento_original, status, forma, pago_em, link_fatura, link_boleto, removida)
  values (v_t, p_pag->>'id', nullif(p_pag->>'subscription', ''), coalesce(p_pag->>'subscription', '') = '',
          left(p_pag->>'description', 500),
          nullif(p_pag->>'value', '')::numeric, nullif(p_pag->>'netValue', '')::numeric,
          nullif(p_pag->>'dueDate', '')::date, nullif(p_pag->>'originalDueDate', '')::date,
          coalesce(nullif(p_pag->>'status', ''), 'PENDING'), nullif(p_pag->>'billingType', ''),
          coalesce(nullif(p_pag->>'clientPaymentDate', ''), nullif(p_pag->>'paymentDate', ''), nullif(p_pag->>'confirmedDate', ''))::date,
          nullif(p_pag->>'invoiceUrl', ''), nullif(p_pag->>'bankSlipUrl', ''), v_removida)
  on conflict (asaas_id) do update
     set asaas_subscription_id = excluded.asaas_subscription_id,
         avulsa = excluded.avulsa,
         descricao = excluded.descricao,
         valor = excluded.valor,
         valor_liquido = excluded.valor_liquido,
         vencimento = excluded.vencimento,
         vencimento_original = excluded.vencimento_original,
         status = excluded.status,
         forma = excluded.forma,
         pago_em = excluded.pago_em,
         link_fatura = coalesce(excluded.link_fatura, f.link_fatura),
         link_boleto = coalesce(excluded.link_boleto, f.link_boleto),
         removida = excluded.removida,
         atualizado_em = now()
   where f.tenant_id = excluded.tenant_id;
  return v_t;
end $$;

-- Webhook: grava o evento pelo id (repetido = ignorado) e aplica. Erro ao
-- aplicar fica registrado no próprio evento; o evento nunca se perde.
create or replace function a1_cob_evento(p_evento jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_id text := p_evento->>'id';
  v_ev text := coalesce(p_evento->>'event', '');
  v_t uuid;
begin
  if coalesce(v_id, '') = '' then return json_build_object('ok', false, 'erro', 'evento_sem_id'); end if;
  insert into a1_cob_eventos (id, evento, payload) values (v_id, v_ev, p_evento) on conflict (id) do nothing;
  if not found then return json_build_object('ok', true, 'duplicado', true); end if;
  begin
    if v_ev like 'PAYMENT\_%' and jsonb_typeof(p_evento->'payment') = 'object' then
      v_t := a1_cob_fatura_gravar(p_evento->'payment', v_ev);
      perform a1_cob_reavaliar(v_t);
    elsif v_ev like 'SUBSCRIPTION\_%' and jsonb_typeof(p_evento->'subscription') = 'object' then
      select tenant_id into v_t from a1_cob_assinaturas where asaas_subscription_id = p_evento->'subscription'->>'id';
      if v_t is not null then
        insert into a1_cob_historico (tenant_id, acao, detalhe)
        values (v_t, 'asaas_' || lower(v_ev), jsonb_build_object('status', p_evento->'subscription'->>'status'));
      end if;
    end if;
    update a1_cob_eventos set processado_em = now(), tenant_id = v_t where id = v_id;
  exception when others then
    update a1_cob_eventos set erro = left(sqlerrm, 500) where id = v_id;
    return json_build_object('ok', true, 'erro', sqlerrm);
  end;
  return json_build_object('ok', true, 'tenant', v_t);
end $$;

-- Conferência (função cobranca): grava a lista de cobranças de uma assinatura.
-- p_completa = a lista veio inteira: cobrança em aberto que sumiu do Asaas
-- (removida lá sem o webhook chegar) é marcada como removida aqui.
create or replace function a1_cob_sincronizar(p_tenant uuid, p_pagamentos jsonb, p_completa boolean default false)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare e jsonb; v_n int := 0; v_ids text[] := '{}'; v_sub text; v_sumiram int := 0;
begin
  if jsonb_typeof(p_pagamentos) <> 'array' then raise exception 'lista_invalida'; end if;
  select asaas_subscription_id into v_sub from a1_cob_assinaturas where tenant_id = p_tenant;
  for e in select * from jsonb_array_elements(p_pagamentos) loop
    perform a1_cob_fatura_gravar(e, null, p_tenant);
    v_ids := v_ids || (e->>'id');
    v_n := v_n + 1;
  end loop;
  if p_completa and v_sub is not null then
    update a1_cob_faturas set removida = true, atualizado_em = now()
     where tenant_id = p_tenant and asaas_subscription_id = v_sub and not removida
       and status in ('PENDING', 'OVERDUE') and not (asaas_id = any (v_ids));
    get diagnostics v_sumiram = row_count;
  end if;
  return json_build_object('ok', true, 'gravadas', v_n, 'sumiram', v_sumiram);
end $$;

create or replace function a1_cob_sincronizado()
returns void language sql security definer
set search_path = public, pg_temp as $$
  update a1_cob_config set ultima_sincronizacao = now() where id;
$$;

-- ── 8. Superadmin (chave de serviço, pela sa-proxy ou pela função cobranca) ─
create or replace function a1_cob_sa_lista()
returns json language sql stable security definer
set search_path = public, extensions, pg_temp as $$
  select json_build_object(
    'config', (select row_to_json(c) from a1_cob_config c where id),
    'clientes', coalesce((
      select json_agg(json_build_object(
               'tenant_id', t.id, 'nome', t.name, 'slug', t.slug, 'status', t.status, 'plano', t.plan_key,
               'cnpj', t.cnpj, 'email', t.email, 'telefone', t.phone,
               'assinatura', (select row_to_json(a) from a1_cob_assinaturas a where a.tenant_id = t.id),
               'abertas', (select count(*) from a1_cob_faturas f where f.tenant_id = t.id and not f.removida and f.status in ('PENDING', 'OVERDUE')),
               'valor_aberto', (select coalesce(sum(valor), 0) from a1_cob_faturas f where f.tenant_id = t.id and not f.removida and f.status in ('PENDING', 'OVERDUE')),
               'proximo_vencimento', (select min(vencimento) from a1_cob_faturas f where f.tenant_id = t.id and not f.removida and f.status in ('PENDING', 'OVERDUE')),
               'ultimo_pagamento', (select max(pago_em) from a1_cob_faturas f where f.tenant_id = t.id and not f.removida))
             order by t.name)
        from a1_tenants t), '[]'::json));
$$;

-- Salva os dados de cobrança de um cliente. Não liga nem desliga (isso é da
-- função cobranca, depois que o Asaas aceitar). Prazo extra e isenção valem na
-- hora: reavalia no fim.
create or replace function a1_cob_sa_salvar(p_tenant uuid, p jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_doc text; v_r json;
begin
  if not exists (select 1 from a1_tenants where id = p_tenant) then raise exception 'cliente_nao_encontrado'; end if;
  v_doc := nullif(regexp_replace(coalesce(p->>'cpf_cnpj', ''), '\D', '', 'g'), '');
  if v_doc is not null and length(v_doc) not in (11, 14) then raise exception 'cpf_cnpj_invalido'; end if;
  if p ? 'valor' and nullif(p->>'valor', '') is not null and (p->>'valor')::numeric < 0 then raise exception 'valor_invalido'; end if;
  if p ? 'dia_vencimento' and nullif(p->>'dia_vencimento', '') is not null
     and (p->>'dia_vencimento')::int not between 1 and 28 then raise exception 'dia_invalido'; end if;
  if nullif(p->>'email', '') is not null and (p->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalido'; end if;

  insert into a1_cob_assinaturas (tenant_id) values (p_tenant) on conflict (tenant_id) do nothing;
  update a1_cob_assinaturas set
    nome = case when p ? 'nome' then nullif(trim(p->>'nome'), '') else nome end,
    cpf_cnpj = case when p ? 'cpf_cnpj' then v_doc else cpf_cnpj end,
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    telefone = case when p ? 'telefone' then nullif(regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'), '') else telefone end,
    valor_tabela = case when p ? 'valor_tabela' then nullif(p->>'valor_tabela', '')::numeric else valor_tabela end,
    valor = case when p ? 'valor' then nullif(p->>'valor', '')::numeric else valor end,
    observacao = case when p ? 'observacao' then nullif(trim(p->>'observacao'), '') else observacao end,
    dia_vencimento = case when p ? 'dia_vencimento' then nullif(p->>'dia_vencimento', '')::int else dia_vencimento end,
    primeira_fatura = case when p ? 'primeira_fatura' then nullif(p->>'primeira_fatura', '')::date else primeira_fatura end,
    carencia_ate = case when p ? 'carencia_ate' then nullif(p->>'carencia_ate', '')::date else carencia_ate end,
    isento = case when p ? 'isento' then coalesce((p->>'isento')::boolean, false) else isento end,
    atualizado_em = now()
  where tenant_id = p_tenant;

  insert into a1_cob_historico (tenant_id, acao, detalhe)
  values (p_tenant, 'dados_salvos', p - 'cpf_cnpj' - 'email' - 'telefone');
  v_r := a1_cob_reavaliar(p_tenant);
  return (select row_to_json(a) from a1_cob_assinaturas a where tenant_id = p_tenant);
end $$;

-- Grava o que o Asaas devolveu ao ligar/desligar (chamada pela função cobranca).
-- Ao ligar, a função grava primeiro só o cliente do Asaas (desligado), para
-- uma nova tentativa não criar um segundo cliente lá.
create or replace function a1_cob_sa_vincular(p_tenant uuid, p_customer text, p_subscription text, p_ativa boolean)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_era boolean;
begin
  select ativa into v_era from a1_cob_assinaturas where tenant_id = p_tenant for update;
  if not found then raise exception 'assinatura_nao_encontrada'; end if;
  if p_ativa and coalesce(p_subscription, '') = '' then raise exception 'ligar_sem_assinatura'; end if;
  update a1_cob_assinaturas
     set asaas_customer_id = coalesce(nullif(p_customer, ''), asaas_customer_id),
         asaas_subscription_id = nullif(p_subscription, ''),
         ativa = p_ativa,
         atualizado_em = now()
   where tenant_id = p_tenant;
  insert into a1_cob_historico (tenant_id, acao, detalhe)
  values (p_tenant, case when p_ativa then 'ligou' when v_era then 'desligou' else 'cliente_asaas' end,
          jsonb_build_object('customer', p_customer, 'subscription', p_subscription));
  return a1_cob_reavaliar(p_tenant);
end $$;

create or replace function a1_cob_config_salvar(p jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  update a1_cob_config set
    dias_aviso = coalesce(nullif(p->>'dias_aviso', '')::int, dias_aviso),
    dias_alerta = coalesce(nullif(p->>'dias_alerta', '')::int, dias_alerta),
    dias_bloqueio = coalesce(nullif(p->>'dias_bloqueio', '')::int, dias_bloqueio),
    atualizado_em = now()
  where id;
  perform a1_cob_reavaliar_todos();
  return (select row_to_json(c) from a1_cob_config c where id);
end $$;

-- ── 9. Agenda diária ────────────────────────────────────────────────────────
create or replace function a1_cob_codigo_valido(p_codigo text)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  delete from a1_cob_chamadas where criado_em < now() - interval '1 day';
  delete from a1_cob_chamadas where codigo = p_codigo and criado_em > now() - interval '10 minutes';
  return found;
end $$;

create or replace function a1_cob_diario_disparar()
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_codigo text := encode(gen_random_bytes(24), 'hex'); v_id bigint;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return json_build_object('ok', false, 'erro', 'pg_net_ausente');
  end if;
  if not exists (select 1 from a1_cob_assinaturas where ativa and asaas_subscription_id is not null) then
    return json_build_object('ok', true, 'ignorado', 'ninguem_ligado');
  end if;
  insert into a1_cob_chamadas (codigo) values (v_codigo);
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 120000)' into v_id
    using 'https://hmedoyrxcqgkkasivbsn.supabase.co/functions/v1/cobranca',
          jsonb_build_object('Content-Type', 'application/json', 'x-cob-codigo', v_codigo),
          jsonb_build_object('acao', 'diario');
  return json_build_object('ok', true, 'pedido', v_id);
end $$;

-- 10h17 UTC (7h17 em Brasília): conferência com o Asaas, que reavalia todos no
-- fim. 10h47 UTC: reavalia de novo pelo banco, para a faixa de aviso andar
-- mesmo se a conferência falhar (sem conferência recente ninguém é bloqueado).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname in ('a1-cob-diario', 'a1-cob-reavaliar');
    perform cron.schedule('a1-cob-diario', '17 10 * * *', 'select public.a1_cob_diario_disparar()');
    perform cron.schedule('a1-cob-reavaliar', '47 10 * * *', 'select public.a1_cob_reavaliar_todos()');
  end if;
end $$;

-- ── 10. Cliente ─────────────────────────────────────────────────────────────
create or replace function a1_cob_status_fatura(p_status text, p_removida boolean, p_venc date)
returns text language sql stable as $$
  select case
    when p_removida then 'cancelada'
    when p_status in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED') then 'paga'
    when p_status in ('REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS') then 'estornada'
    when p_status in ('PENDING', 'OVERDUE') and p_venc < (now() at time zone 'America/Sao_Paulo')::date then 'vencida'
    when p_status in ('PENDING', 'OVERDUE') then 'aberta'
    else 'em_analise'
  end;
$$;

-- A assinatura vista pelo gestor (owner/admin). Corretor e parceiro não veem.
create or replace function a1_cob_minha()
returns json language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_t uuid := a1_tenant(); a a1_cob_assinaturas%rowtype; c a1_cob_config%rowtype;
begin
  if v_t is null or not a1_e_gestor() then return json_build_object('visivel', false); end if;
  select * into a from a1_cob_assinaturas where tenant_id = v_t;
  if not found or not a.ativa then return json_build_object('visivel', false); end if;
  select * into c from a1_cob_config where id;
  return json_build_object(
    'visivel', true,
    'isento', a.isento,
    'situacao', a.situacao,
    'dias_atraso', a.dias_atraso,
    'vencida_desde', a.vencida_desde,
    'carencia_ate', a.carencia_ate,
    'dias_para_bloqueio', case when a.situacao in ('aviso', 'alerta') and a.vencida_desde is not null
                               then greatest(0, c.dias_bloqueio - a.dias_atraso) end,
    'regua', json_build_object('aviso', c.dias_aviso, 'alerta', c.dias_alerta, 'bloqueio', c.dias_bloqueio),
    'valor', a.valor,
    'dia_vencimento', a.dia_vencimento,
    'faturas', coalesce((
      select json_agg(x order by x.vencimento desc) from (
        select f.vencimento, f.valor, f.descricao, f.forma, f.pago_em, f.avulsa,
               a1_cob_status_fatura(f.status, f.removida, f.vencimento) as situacao,
               case when not f.removida and f.status in ('PENDING', 'OVERDUE') then f.link_fatura end as link
          from a1_cob_faturas f
         where f.tenant_id = v_t and not (f.removida and f.pago_em is null)
         order by f.vencimento desc nulls last
         limit 24) x), '[]'::json));
end $$;

-- Tela de login de cliente suspenso: confere a senha (como o login) e, se a
-- suspensão foi da cobrança e quem entrou é gestor, devolve as faturas em
-- vencidas com o link de pagamento. Limite: 10 tentativas erradas em 15 min.
create or replace function a1_cob_pagar_bloqueado(p_tenant_slug text, p_cpf text, p_password text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_tenant a1_tenants%rowtype;
  v_user a1_users%rowtype;
  v_chave text := lower(coalesce(p_tenant_slug, '')) || '|' || coalesce(p_cpf, '');
  a a1_cob_assinaturas%rowtype;
begin
  delete from a1_cob_tentativas where em < now() - interval '1 day';
  if (select count(*) from a1_cob_tentativas where chave = v_chave and em > now() - interval '15 minutes') >= 10 then
    return json_build_object('erro', 'muitas_tentativas');
  end if;
  select * into v_tenant from a1_tenants where slug = p_tenant_slug limit 1;
  if v_tenant.id is null or v_tenant.status <> 'suspended' then return json_build_object('erro', 'nao_aplica'); end if;
  select * into v_user from a1_users where tenant_id = v_tenant.id and cpf = p_cpf and is_active = true limit 1;
  if v_user.id is null or not a1_senha_ok(p_password, v_user.password_hash) then
    insert into a1_cob_tentativas (chave) values (v_chave);
    return json_build_object('erro', 'invalid_credentials');
  end if;
  select * into a from a1_cob_assinaturas where tenant_id = v_tenant.id;
  if not found or not a.bloqueado_pela_cobranca then return json_build_object('motivo', 'administrativo'); end if;
  if coalesce(v_user.role, '') in ('', 'partner') then return json_build_object('motivo', 'cobranca', 'gestor', false); end if;
  return json_build_object(
    'motivo', 'cobranca',
    'gestor', true,
    'cliente', v_tenant.name,
    'dias_atraso', a.dias_atraso,
    'faturas', coalesce((
      select json_agg(json_build_object('vencimento', f.vencimento, 'valor', f.valor, 'descricao', f.descricao,
                                        'link', f.link_fatura) order by f.vencimento)
        from a1_cob_faturas f
       where f.tenant_id = v_tenant.id and not f.removida and f.status in ('PENDING', 'OVERDUE')
         and f.vencimento < a1_cob_hoje()), '[]'::json));
end $$;

-- ── 11. Permissões das funções ──────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'a1_cob_reavaliar(uuid)', 'a1_cob_reavaliar_todos()', 'a1_cob_fatura_gravar(jsonb,text,uuid)',
    'a1_cob_evento(jsonb)', 'a1_cob_sincronizar(uuid,jsonb,boolean)', 'a1_cob_sincronizado()',
    'a1_cob_sa_lista()', 'a1_cob_sa_salvar(uuid,jsonb)', 'a1_cob_sa_vincular(uuid,text,text,boolean)',
    'a1_cob_config_salvar(jsonb)', 'a1_cob_codigo_valido(text)', 'a1_cob_diario_disparar()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
  revoke all on function a1_cob_minha() from public;
  grant execute on function a1_cob_minha() to anon, authenticated;
  revoke all on function a1_cob_pagar_bloqueado(text, text, text) from public, authenticated;
  grant execute on function a1_cob_pagar_bloqueado(text, text, text) to anon;
end $$;

commit;
