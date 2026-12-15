-- ════════════════════════════════════════════════════════════════════════════
-- PLANOS NO SITE: o lead escolhe, paga a 1ª mensalidade e se cadastra sozinho
--
-- POR QUE ESTE ARQUIVO EXISTE
--   "o objetivo é o lead chegar no site, ver os planos, escolher os planos,
--   assinar o plano, pagar a primeira mensalidade, e ja ser redirecionado para
--   tela de cadastro do siimob ... quero deixar isso automatizado, sem eu ter
--   que falar com ninguem". Planos Start, Pro, Max, Business e Personalizado
--   (módulos e usuários à escolha, mínimo 3), com preço por tipo de cliente:
--   corretor, imobiliária, correspondente, despachante e construtora.
--
-- O QUE ELE FAZ
--   1. Tabela de preços do site (leitura pública, edição só pela chave de
--      serviço): a1_site_tipos (tipo, preço por usuário do Personalizado),
--      a1_site_planos (Start/Pro/Max/Business por tipo: usuários, preço,
--      módulos) e a1_site_modulos (módulos do Personalizado por tipo, preço e
--      dependências). Os valores semeados são uma PROPOSTA para o dono validar;
--      rodar de novo não sobrescreve preço editado.
--   2. a1_vendas_preco(): o preço oficial, calculado no banco. O navegador
--      mostra uma prévia, mas quem cobra é sempre este cálculo.
--   3. a1_vendas_pedidos: cada assinatura começada no site. Nasce aguardando
--      pagamento, com um código secreto (token) que leva ao cadastro.
--   4. Webhook: o pagamento da 1ª mensalidade (externalReference pedido:<id>)
--      marca o pedido como pago (a1_cob_evento passa por a1_vendas_evento).
--   5. a1_vendas_cadastrar(): com o pedido pago, cria o cliente (a1_tenants),
--      o usuário dono (senha bcrypt), as licenças dos módulos do plano e a
--      assinatura de cobrança (a1_cob_assinaturas); grava a 1ª fatura.
--      Quem chama é a função planos-checkout, que depois cria a assinatura
--      mensal no Asaas (a partir do mês seguinte) e a liga.
--
-- TRAVAS
--   * Pedido e cadastro só pela chave de serviço (função planos-checkout, com
--     limite por IP). O navegador só lê preços e o próprio pedido pelo token.
--   * Cadastro só com pedido pago, uma vez só (trava de linha + status).
--   * CPF e CNPJ conferidos pelo dígito verificador.
--
-- O QUE ELE NÃO MUDA
--   Nenhum cliente, usuário ou licença existente. a1_cob_evento ganha só o
--   desvio para pedido do site; o resto da função é o mesmo de
--   2026-12-15_cobranca_asaas.sql.
-- ════════════════════════════════════════════════════════════════════════════
begin;

-- ── 1. Tabela de preços do site ─────────────────────────────────────────────
create table if not exists a1_site_tipos (
  tipo text primary key check (tipo in ('corretor', 'imobiliaria', 'correspondente_bancario', 'despachante', 'construtora')),
  nome text not null,
  subtitulo text,
  preco_usuario numeric(10,2) not null check (preco_usuario >= 0),
  ordem int not null default 0,
  ativo boolean not null default true
);

create table if not exists a1_site_planos (
  tipo text not null references a1_site_tipos(tipo) on delete cascade,
  plano text not null check (plano in ('start', 'pro', 'max', 'business')),
  nome text not null,
  usuarios int not null check (usuarios between 1 and 1000),
  preco numeric(10,2) not null check (preco > 0),
  modulos text[] not null default '{}',
  destaque boolean not null default false,
  ordem int not null default 0,
  primary key (tipo, plano)
);

create table if not exists a1_site_modulos (
  tipo text not null references a1_site_tipos(tipo) on delete cascade,
  modulo_key text not null,
  nome text not null,
  descricao text,
  preco numeric(10,2) not null check (preco >= 0),
  depende text[] not null default '{}',
  ordem int not null default 0,
  primary key (tipo, modulo_key)
);

insert into a1_site_tipos (tipo, nome, subtitulo, preco_usuario, ordem) values
  ('corretor', 'Corretor', 'autônomo ou pequena equipe', 29, 1),
  ('imobiliaria', 'Imobiliária', 'leads, vendas e locação', 49, 2),
  ('correspondente_bancario', 'Correspondente', 'crédito, repasse e cartório', 45, 3),
  ('despachante', 'Despachante', 'registro em cartório', 35, 4),
  ('construtora', 'Construtora', 'da planta ao repasse', 69, 5)
on conflict (tipo) do nothing;

insert into a1_site_planos (tipo, plano, nome, usuarios, preco, modulos, destaque, ordem) values
  ('corretor', 'start', 'Start', 3, 149, '{crm}', false, 1),
  ('corretor', 'pro', 'Pro', 5, 297, '{crm,ATENDIMENTO}', true, 2),
  ('corretor', 'max', 'Max', 10, 497, '{crm,ATENDIMENTO,PRE_ANALISE}', false, 3),
  ('corretor', 'business', 'Business', 20, 897, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL}', false, 4),

  ('imobiliaria', 'start', 'Start', 3, 347, '{crm,ATENDIMENTO}', false, 1),
  ('imobiliaria', 'pro', 'Pro', 8, 697, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL}', true, 2),
  ('imobiliaria', 'max', 'Max', 20, 1397, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO}', false, 3),
  ('imobiliaria', 'business', 'Business', 50, 2697, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO,repasse,registro}', false, 4),

  ('correspondente_bancario', 'start', 'Start', 3, 297, '{PRE_ANALISE,repasse}', false, 1),
  ('correspondente_bancario', 'pro', 'Pro', 8, 597, '{PRE_ANALISE,repasse,registro,crm}', true, 2),
  ('correspondente_bancario', 'max', 'Max', 20, 1197, '{PRE_ANALISE,repasse,registro,crm,ATENDIMENTO,COMERCIAL}', false, 3),
  ('correspondente_bancario', 'business', 'Business', 50, 2297, '{PRE_ANALISE,repasse,registro,crm,ATENDIMENTO,COMERCIAL,LOCACAO}', false, 4),

  ('despachante', 'start', 'Start', 3, 197, '{registro}', false, 1),
  ('despachante', 'pro', 'Pro', 8, 397, '{registro,crm}', true, 2),
  ('despachante', 'max', 'Max', 20, 797, '{registro,crm,ATENDIMENTO}', false, 3),
  ('despachante', 'business', 'Business', 50, 1497, '{registro,crm,ATENDIMENTO}', false, 4),

  ('construtora', 'start', 'Start', 3, 497, '{crm,ATENDIMENTO,PRE_ANALISE}', false, 1),
  ('construtora', 'pro', 'Pro', 8, 997, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,DISPOSICAO}', true, 2),
  ('construtora', 'max', 'Max', 20, 1997, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,DISPOSICAO,repasse,registro}', false, 3),
  ('construtora', 'business', 'Business', 50, 3897, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,DISPOSICAO,repasse,registro,LOCACAO}', false, 4)
on conflict (tipo, plano) do nothing;

-- Módulos do Personalizado: preço por tipo (mais complexidade, mais valor).
with m(modulo_key, nome, descricao, base, depende, ordem) as (values
  ('crm', 'Leads', 'Funis, origem dos leads, tarefas e carteira de cada corretor.', 180, '{}'::text[], 1),
  ('ATENDIMENTO', 'Central de Atendimento com IA', 'WhatsApp oficial, Instagram e Facebook numa caixa só, com a ELIA respondendo.', 320, '{crm}'::text[], 2),
  ('PRE_ANALISE', 'Pré-análise de crédito', 'Análise de crédito antes da venda, com distribuição entre correspondentes.', 180, '{}'::text[], 3),
  ('COMERCIAL', 'Venda', 'Proposta, condições, contrato, documentos e checklist da venda.', 140, '{PRE_ANALISE}'::text[], 4),
  ('DISPOSICAO', 'Disposição de unidades', 'Planta em tempo real, mapa de preços e reserva com fluxo.', 180, '{}'::text[], 5),
  ('LOCACAO', 'Locação', 'Contratos, reajuste, vistoria, aditivos e rescisão.', 230, '{}'::text[], 6),
  ('repasse', 'Repasse', 'Financiamento etapa por etapa, dias parado e previsão de comissão.', 230, '{}'::text[], 7),
  ('registro', 'Registro em cartório', 'Cartório e despachante com quadro e workflow até a matrícula.', 140, '{}'::text[], 8)
), fator(tipo, f, permitidos) as (values
  ('corretor', 0.6, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO}'::text[]),
  ('despachante', 0.7, '{crm,ATENDIMENTO,registro}'::text[]),
  ('correspondente_bancario', 0.9, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO,repasse,registro}'::text[]),
  ('imobiliaria', 1.0, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO,repasse,registro}'::text[]),
  ('construtora', 1.3, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,DISPOSICAO,LOCACAO,repasse,registro}'::text[])
)
insert into a1_site_modulos (tipo, modulo_key, nome, descricao, preco, depende, ordem)
select fator.tipo, m.modulo_key, m.nome, m.descricao,
       -- arredonda para terminar em 9 (ex.: 179, 229, 419)
       greatest(29, (ceil(m.base * fator.f / 10) * 10) - 1),
       array(select d from unnest(m.depende) d where d = any (fator.permitidos)), m.ordem
  from m join fator on m.modulo_key = any (fator.permitidos)
on conflict (tipo, modulo_key) do nothing;

do $$
declare t text;
begin
  foreach t in array array['a1_site_tipos', 'a1_site_planos', 'a1_site_modulos'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    execute format('grant select on %I to anon, authenticated', t);
    execute format('drop policy if exists %I on %I', t || '_ler', t);
    execute format('create policy %I on %I for select to anon, authenticated using (true)', t || '_ler', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant select, insert, update, delete on %I to service_role', t);
    end if;
  end loop;
end $$;

-- ── 2. Pedidos ──────────────────────────────────────────────────────────────
create table if not exists a1_vendas_pedidos (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  tipo text not null,
  plano text not null check (plano in ('start', 'pro', 'max', 'business', 'personalizado')),
  usuarios int not null,
  modulos text[] not null,
  valor numeric(10,2) not null,
  descricao text not null,
  nome text not null,
  email text not null,
  cpf_cnpj text not null,
  telefone text,
  status text not null default 'aguardando_pagamento'
    check (status in ('aguardando_pagamento', 'pago', 'cadastrado', 'cancelado')),
  asaas_customer_id text,
  asaas_payment_id text unique,
  link_pagamento text,
  pagamento jsonb,
  pago_em timestamptz,
  tenant_id uuid references a1_tenants(id) on delete set null,
  cadastrado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists a1_vendas_pedidos_status on a1_vendas_pedidos (status, criado_em desc);

create table if not exists a1_vendas_tentativas (
  chave text not null,
  em timestamptz not null default now()
);
create index if not exists a1_vendas_tentativas_chave on a1_vendas_tentativas (chave, em);

do $$
declare t text;
begin
  foreach t in array array['a1_vendas_pedidos', 'a1_vendas_tentativas'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from public, anon, authenticated', t);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant select, insert, update, delete on %I to service_role', t);
    end if;
  end loop;
end $$;

-- ── 3. Conferências ─────────────────────────────────────────────────────────
create or replace function a1_doc_valido(p_doc text)
returns boolean language plpgsql immutable as $$
declare d text := regexp_replace(coalesce(p_doc, ''), '\D', '', 'g'); s int; r int; i int;
  pesos1 int[] := array[5,4,3,2,9,8,7,6,5,4,3,2]; pesos2 int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
begin
  if length(d) = 11 then
    if d ~ '^(\d)\1{10}$' then return false; end if;
    s := 0; for i in 1..9 loop s := s + substr(d, i, 1)::int * (11 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    if r <> substr(d, 10, 1)::int then return false; end if;
    s := 0; for i in 1..10 loop s := s + substr(d, i, 1)::int * (12 - i); end loop;
    r := (s * 10) % 11; if r = 10 then r := 0; end if;
    return r = substr(d, 11, 1)::int;
  elsif length(d) = 14 then
    if d ~ '^(\d)\1{13}$' then return false; end if;
    s := 0; for i in 1..12 loop s := s + substr(d, i, 1)::int * pesos1[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end;
    if r <> substr(d, 13, 1)::int then return false; end if;
    s := 0; for i in 1..13 loop s := s + substr(d, i, 1)::int * pesos2[i]; end loop;
    r := s % 11; r := case when r < 2 then 0 else 11 - r end;
    return r = substr(d, 14, 1)::int;
  end if;
  return false;
end $$;

-- ── 4. Preço oficial ────────────────────────────────────────────────────────
-- Plano fechado: usuários e módulos do plano. Personalizado: mínimo 3 usuários,
-- módulos do tipo (as dependências entram sozinhas), pelo menos um módulo.
create or replace function a1_vendas_preco(p_tipo text, p_plano text, p_usuarios int, p_modulos text[])
returns json language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare t a1_site_tipos%rowtype; pl a1_site_planos%rowtype; v_mods text[]; v_extra text[]; v_valor numeric;
  v_ok int; v_n int;
begin
  select * into t from a1_site_tipos where tipo = p_tipo and ativo;
  if not found then return json_build_object('ok', false, 'erro', 'tipo_invalido'); end if;
  if p_plano in ('start', 'pro', 'max', 'business') then
    select * into pl from a1_site_planos where tipo = p_tipo and plano = p_plano;
    if not found then return json_build_object('ok', false, 'erro', 'plano_invalido'); end if;
    return json_build_object('ok', true, 'tipo', p_tipo, 'plano', p_plano, 'nome', pl.nome,
      'usuarios', pl.usuarios, 'modulos', pl.modulos, 'valor', pl.preco,
      'descricao', format('SIIMOB %s · %s · até %s usuários', pl.nome, t.nome, pl.usuarios));
  elsif p_plano = 'personalizado' then
    if p_usuarios is null or p_usuarios < 3 then return json_build_object('ok', false, 'erro', 'minimo_3_usuarios'); end if;
    if p_usuarios > 500 then return json_build_object('ok', false, 'erro', 'maximo_500_usuarios'); end if;
    v_mods := array(select distinct x from unnest(coalesce(p_modulos, '{}')) x where x is not null);
    if cardinality(v_mods) = 0 then return json_build_object('ok', false, 'erro', 'escolha_um_modulo'); end if;
    select count(*) into v_ok from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods);
    if v_ok <> cardinality(v_mods) then return json_build_object('ok', false, 'erro', 'modulo_invalido'); end if;
    -- dependências (duas voltas bastam: a cadeia mais longa é Venda -> Pré-análise)
    for v_n in 1..3 loop
      v_extra := array(select distinct d from a1_site_modulos m, unnest(m.depende) d
                        where m.tipo = p_tipo and m.modulo_key = any (v_mods) and not (d = any (v_mods)));
      exit when cardinality(v_extra) = 0;
      v_mods := v_mods || v_extra;
    end loop;
    select t.preco_usuario * p_usuarios + coalesce(sum(preco), 0) into v_valor
      from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods);
    return json_build_object('ok', true, 'tipo', p_tipo, 'plano', 'personalizado', 'nome', 'Personalizado',
      'usuarios', p_usuarios,
      'modulos', (select array_agg(modulo_key order by ordem) from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods)),
      'valor', round(v_valor, 2),
      'descricao', format('SIIMOB Personalizado · %s · %s usuários', t.nome, p_usuarios));
  end if;
  return json_build_object('ok', false, 'erro', 'plano_invalido');
end $$;

-- ── 5. Pedido (função planos-checkout) ──────────────────────────────────────
-- Limite: 8 pedidos por hora por origem (IP, já embaralhado pela função).
create or replace function a1_vendas_tentativa(p_chave text)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  delete from a1_vendas_tentativas where em < now() - interval '1 day';
  if (select count(*) from a1_vendas_tentativas where chave = p_chave and em > now() - interval '1 hour') >= 8 then
    return false;
  end if;
  insert into a1_vendas_tentativas (chave) values (left(coalesce(p_chave, ''), 128));
  return true;
end $$;

create or replace function a1_vendas_pedido_criar(p jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_preco json; v_doc text := regexp_replace(coalesce(p->>'cpf_cnpj', ''), '\D', '', 'g');
  v_fone text := nullif(regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'), '');
  v_nome text := trim(coalesce(p->>'nome', '')); v_email text := lower(trim(coalesce(p->>'email', '')));
  v_id uuid; v_token text := encode(gen_random_bytes(24), 'hex');
begin
  if length(v_nome) < 3 or length(v_nome) > 120 then raise exception 'nome_invalido'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 160 then raise exception 'email_invalido'; end if;
  if not a1_doc_valido(v_doc) then raise exception 'cpf_cnpj_invalido'; end if;
  if v_fone is not null and length(v_fone) not in (10, 11) then raise exception 'telefone_invalido'; end if;
  v_preco := a1_vendas_preco(p->>'tipo', p->>'plano', nullif(p->>'usuarios', '')::int,
                             array(select jsonb_array_elements_text(coalesce(p->'modulos', '[]'::jsonb))));
  if not (v_preco->>'ok')::boolean then raise exception '%', v_preco->>'erro'; end if;
  insert into a1_vendas_pedidos (token, tipo, plano, usuarios, modulos, valor, descricao, nome, email, cpf_cnpj, telefone)
  values (v_token, v_preco->>'tipo', v_preco->>'plano', (v_preco->>'usuarios')::int,
          array(select json_array_elements_text(v_preco->'modulos')), (v_preco->>'valor')::numeric,
          v_preco->>'descricao', v_nome, v_email, v_doc, v_fone)
  returning id into v_id;
  return json_build_object('id', v_id, 'token', v_token, 'valor', v_preco->'valor', 'descricao', v_preco->>'descricao',
                           'nome', v_nome, 'email', v_email, 'cpf_cnpj', v_doc, 'telefone', v_fone);
end $$;

create or replace function a1_vendas_pedido_asaas(p_id uuid, p_customer text, p_payment text, p_link text)
returns void language sql security definer
set search_path = public, pg_temp as $$
  update a1_vendas_pedidos
     set asaas_customer_id = p_customer, asaas_payment_id = p_payment, link_pagamento = p_link, atualizado_em = now()
   where id = p_id and status = 'aguardando_pagamento';
$$;

-- Pagamento do pedido (webhook ou "Já paguei"). Não volta status para trás.
create or replace function a1_vendas_pagamento(p_id uuid, p_pag jsonb)
returns text language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_status text;
begin
  update a1_vendas_pedidos
     set pagamento = p_pag,
         status = case when status = 'aguardando_pagamento'
                        and p_pag->>'status' in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH') then 'pago' else status end,
         pago_em = case when pago_em is null
                         and p_pag->>'status' in ('RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH') then now() else pago_em end,
         atualizado_em = now()
   where id = p_id
   returning status into v_status;
  return v_status;
end $$;

-- Evento do webhook que é de um pedido do site ainda sem cliente: aplica no
-- pedido e responde true (a régua não entra). Com cliente já criado, false:
-- segue o caminho normal da cobrança.
create or replace function a1_vendas_evento(p_pag jsonb, p_evento text)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_ref text := coalesce(p_pag->>'externalReference', ''); v_p a1_vendas_pedidos%rowtype;
begin
  if v_ref ~* '^pedido:[0-9a-f-]{36}$' then
    select * into v_p from a1_vendas_pedidos where id = substr(v_ref, 8)::uuid for update;
  elsif coalesce(p_pag->>'id', '') <> '' then
    select * into v_p from a1_vendas_pedidos where asaas_payment_id = p_pag->>'id' for update;
  end if;
  if v_p.id is null or v_p.tenant_id is not null then return false; end if;
  perform a1_vendas_pagamento(v_p.id, p_pag);
  return true;
end $$;

-- O próprio pedido, pelo token (a página de cadastro). Token = 48 hex aleatórios.
create or replace function a1_vendas_status(p_token text)
returns json language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_p a1_vendas_pedidos%rowtype; v_tipo text;
begin
  if p_token !~ '^[0-9a-f]{48}$' then return json_build_object('erro', 'nao_encontrado'); end if;
  select * into v_p from a1_vendas_pedidos where token = p_token;
  if not found then return json_build_object('erro', 'nao_encontrado'); end if;
  select nome into v_tipo from a1_site_tipos where tipo = v_p.tipo;
  return json_build_object(
    'status', v_p.status, 'tipo', v_p.tipo, 'tipo_nome', v_tipo, 'plano', v_p.plano, 'descricao', v_p.descricao,
    'usuarios', v_p.usuarios, 'modulos', v_p.modulos, 'valor', v_p.valor,
    'nome', v_p.nome, 'email', v_p.email, 'cpf_cnpj', v_p.cpf_cnpj, 'telefone', v_p.telefone,
    'link', case when v_p.status = 'aguardando_pagamento' then v_p.link_pagamento end,
    'slug', case when v_p.status = 'cadastrado' then (select slug from a1_tenants where id = v_p.tenant_id) end);
end $$;

-- ── 6. Cadastro do cliente (função planos-checkout) ─────────────────────────
create or replace function a1_vendas_slug(p_base text)
returns text language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_base text; v text; i int := 1;
  reservados text[] := array['login', 'entrar', 'conheca', 'siimob', 'blog', 'links', 'contato', 'superadmin', 'indica',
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

create or replace function a1_vendas_cadastrar(p_token text, p jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_p a1_vendas_pedidos%rowtype; v_t uuid; v_slug text; v_cpf text; v_cnpj text; v_email text;
  v_fone text; v_empresa text; v_resp text; v_senha text := coalesce(p->>'senha', ''); v_venc date; m text;
begin
  select * into v_p from a1_vendas_pedidos where token = p_token for update;
  if not found then raise exception 'pedido_nao_encontrado'; end if;
  if v_p.status = 'cadastrado' then raise exception 'pedido_ja_cadastrado'; end if;
  if v_p.status <> 'pago' then raise exception 'pedido_nao_pago'; end if;

  v_empresa := trim(coalesce(p->>'empresa', ''));
  v_resp := trim(coalesce(p->>'responsavel', ''));
  v_cpf := regexp_replace(coalesce(p->>'responsavel_cpf', ''), '\D', '', 'g');
  v_cnpj := nullif(regexp_replace(coalesce(p->>'cnpj', ''), '\D', '', 'g'), '');
  v_email := lower(trim(coalesce(p->>'email', '')));
  v_fone := nullif(regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'), '');
  if length(v_empresa) < 3 or length(v_empresa) > 120 then raise exception 'empresa_invalida'; end if;
  if length(v_resp) < 3 or length(v_resp) > 120 then raise exception 'responsavel_invalido'; end if;
  if length(v_cpf) <> 11 or not a1_doc_valido(v_cpf) then raise exception 'cpf_invalido'; end if;
  if v_p.tipo in ('imobiliaria', 'construtora', 'correspondente_bancario') and v_cnpj is null then raise exception 'cnpj_obrigatorio'; end if;
  if v_cnpj is not null and (length(v_cnpj) <> 14 or not a1_doc_valido(v_cnpj)) then raise exception 'cnpj_invalido'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalido'; end if;
  if v_fone is not null and length(v_fone) not in (10, 11) then raise exception 'telefone_invalido'; end if;
  if length(v_senha) < 8 or length(v_senha) > 72 then raise exception 'senha_curta'; end if;

  v_slug := a1_vendas_slug(coalesce(nullif(trim(p->>'slug'), ''), v_empresa));
  insert into a1_tenants (name, slug, cnpj, email, phone, plan_key, tipo_cliente, max_users, status, notes)
  values (v_empresa, v_slug, v_cnpj, v_email, v_fone, 'site_' || v_p.plano, v_p.tipo, v_p.usuarios, 'active',
          format('Assinado pelo site em %s (%s).', to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), v_p.descricao))
  returning id into v_t;

  insert into a1_users (tenant_id, name, email, cpf, password_hash, role, is_active)
  values (v_t, v_resp, v_email, v_cpf, crypt(a1_senha_interna(v_senha), gen_salt('bf', 12)), 'owner', true);

  foreach m in array v_p.modulos loop
    if exists (select 1 from a1_modules where key = m) then
      insert into a1_tenant_modules (tenant_id, module_key, unlocked_at, unlocked_by)
      values (v_t, m, now(), 'site') on conflict do nothing;
    end if;
  end loop;

  insert into a1_config (tenant_id, key, value)
  values (v_t, 'cadastro_site', jsonb_build_object(
    'pedido', v_p.id, 'plano', v_p.plano, 'creci', nullif(trim(p->>'creci'), ''), 'cidade', nullif(trim(p->>'cidade'), ''),
    'uf', nullif(upper(trim(p->>'uf')), ''), 'razao_social', nullif(trim(p->>'razao_social'), ''))::text)
  on conflict do nothing;

  v_venc := coalesce(nullif(v_p.pagamento->>'dueDate', '')::date, (now() at time zone 'America/Sao_Paulo')::date);
  insert into a1_cob_assinaturas (tenant_id, ativa, nome, cpf_cnpj, email, telefone, valor_tabela, valor, observacao,
                                  dia_vencimento, primeira_fatura, asaas_customer_id)
  values (v_t, false, coalesce(nullif(trim(p->>'razao_social'), ''), v_empresa), coalesce(v_cnpj, v_p.cpf_cnpj), v_email, v_fone,
          v_p.valor, v_p.valor, 'Assinado pelo site: ' || v_p.descricao,
          case when extract(day from v_venc) <= 28 then extract(day from v_venc)::int end, v_venc, v_p.asaas_customer_id);
  insert into a1_cob_historico (tenant_id, acao, detalhe)
  values (v_t, 'assinou_site', jsonb_build_object('pedido', v_p.id, 'plano', v_p.plano, 'valor', v_p.valor));
  if v_p.pagamento is not null then
    perform a1_cob_fatura_gravar(v_p.pagamento, null, v_t);
  end if;

  update a1_vendas_pedidos set status = 'cadastrado', tenant_id = v_t, cadastrado_em = now(), atualizado_em = now()
   where id = v_p.id;
  return json_build_object('ok', true, 'tenant_id', v_t, 'slug', v_slug, 'cpf', v_cpf, 'valor', v_p.valor,
    'descricao', v_p.descricao, 'customer', v_p.asaas_customer_id, 'vencimento', v_venc,
    'cliente', json_build_object('nome', coalesce(nullif(trim(p->>'razao_social'), ''), v_empresa),
                                 'cpf_cnpj', coalesce(v_cnpj, v_p.cpf_cnpj), 'email', v_email, 'telefone', v_fone));
end $$;

-- ── 7. Webhook: desvio para pedido do site ──────────────────────────────────
-- Igual a 2026-12-15_cobranca_asaas.sql, com o desvio no começo do PAYMENT_.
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
    if v_ev like 'PAYMENT\_%' and jsonb_typeof(p_evento->'payment') = 'object'
       and a1_vendas_evento(p_evento->'payment', v_ev) then
      update a1_cob_eventos set processado_em = now() where id = v_id;
      return json_build_object('ok', true, 'pedido', true);
    end if;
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

-- ── 8. Permissões ───────────────────────────────────────────────────────────
do $$
declare f text;
begin
  foreach f in array array[
    'a1_vendas_tentativa(text)', 'a1_vendas_pedido_criar(jsonb)', 'a1_vendas_pedido_asaas(uuid,text,text,text)',
    'a1_vendas_pagamento(uuid,jsonb)', 'a1_vendas_evento(jsonb,text)', 'a1_vendas_slug(text)',
    'a1_vendas_cadastrar(text,jsonb)', 'a1_cob_evento(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
  revoke all on function a1_vendas_preco(text, text, int, text[]) from public;
  grant execute on function a1_vendas_preco(text, text, int, text[]) to anon, authenticated;
  revoke all on function a1_vendas_status(text) from public;
  grant execute on function a1_vendas_status(text) to anon, authenticated;
end $$;

commit;
