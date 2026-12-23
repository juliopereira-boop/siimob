-- ANDAIME DA REVISÃO DE SEGURANÇA (23/12): o que produção tem e a base falsa
-- não tinha. As políticas aqui são as ABERTAS, copiadas de produção como estavam
-- antes da correção: se o andaime já nascesse trancado, a prova não provaria nada.
alter table a1_tenants add column if not exists plan_key text;
alter table a1_tenants add column if not exists trial_ends_at timestamptz;
alter table a1_users add column if not exists password_hash text;
alter table a1_users add column if not exists last_seen timestamptz;
alter table a1_partners add column if not exists password_hash text;
alter table a1_partners add column if not exists email text;
alter table a1_partners add column if not exists phone text;
alter table a1_partners add column if not exists developments jsonb;
alter table a1_partners add column if not exists region text;
alter table a1_cases add column if not exists analista_id uuid;

create table if not exists a1_presence (
  user_key text primary key, tenant_id uuid not null, name text not null, role text not null,
  module text, last_seen timestamptz not null default now());
create table if not exists a1_avisos (
  id uuid primary key default gen_random_uuid(), titulo text not null, corpo text,
  publicos text[] not null default '{}', tenants uuid[] not null default '{}',
  publicado boolean not null default false, fixado boolean not null default false,
  publicado_em timestamptz, expira_em timestamptz, criado_em timestamptz not null default now());
create table if not exists a1_avisos_lidos (
  aviso_id uuid not null, user_key text not null, lido_em timestamptz not null default now(),
  primary key (aviso_id, user_key));
create table if not exists a1_indicadores (
  id uuid primary key default gen_random_uuid(), token text not null default gen_random_uuid()::text,
  nome text not null, documento text not null unique, email text, telefone text, chave_pix text,
  criado_em timestamptz not null default now());
create table if not exists a1_indicacoes (
  id uuid primary key default gen_random_uuid(), indicador_id uuid not null references a1_indicadores(id),
  empresa text not null, contato_nome text, contato_email text, contato_fone text, cidade text,
  uf char(2), porte text, observacoes text, status text not null default 'nova',
  criado_em timestamptz not null default now());

do $$
declare t text;
begin
  foreach t in array array['a1_presence', 'a1_config', 'a1_stages'] loop
    execute format('alter table %I enable row level security', t);
    if not exists (select 1 from pg_policies where tablename = t and permissive = 'PERMISSIVE') then
      execute format('create policy %I on %I for all using (tenant_id = (select a1_tenant()))', t || '_iso', t);
    end if;
    execute format('grant select, insert, update, delete on %I to anon, authenticated', t);
  end loop;
end $$;
alter table a1_avisos enable row level security;
alter table a1_avisos_lidos enable row level security;
drop policy if exists avisos_leitura on a1_avisos;
create policy avisos_leitura on a1_avisos for select using (publicado and (expira_em is null or expira_em > now()));
drop policy if exists avisos_lidos_ler on a1_avisos_lidos;
create policy avisos_lidos_ler on a1_avisos_lidos for select using (true);
drop policy if exists avisos_lidos_marcar on a1_avisos_lidos;
create policy avisos_lidos_marcar on a1_avisos_lidos for insert with check (true);
grant select on a1_avisos to anon, authenticated;
grant select, insert on a1_avisos_lidos to anon, authenticated;
grant delete on a1_cases to anon, authenticated;

-- Storage: a política de produção só confere a primeira pasta (o cliente).
create schema if not exists storage;
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(), bucket_id text, name text);
create or replace function storage.foldername(name text) returns text[] language sql immutable as
  $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema storage to anon, authenticated;
grant select, insert, update, delete on storage.objects to anon, authenticated;
alter table storage.objects enable row level security;
drop policy if exists case_documents_tudo on storage.objects;
create policy case_documents_tudo on storage.objects for all
  using (bucket_id = 'case-documents' and (storage.foldername(name))[1] = a1_tenant()::text)
  with check (bucket_id = 'case-documents' and (storage.foldername(name))[1] = a1_tenant()::text);

-- Senha: as duas funções de produção.
create or replace function a1_senha_interna(p_senha text) returns text language sql immutable
set search_path = public, extensions, pg_temp as
  $$ select encode(digest(coalesce(p_senha, '') || '::a1', 'sha256'), 'hex') $$;
create or replace function a1_senha_ok(p_senha text, p_hash text) returns boolean language sql stable
set search_path = public, extensions, pg_temp as $$
  select case when p_hash is null or p_senha is null then false
              when p_hash like '$2%' then p_hash = crypt(a1_senha_interna(p_senha), p_hash)
              else p_hash = a1_senha_interna(p_senha) end $$;

-- Leitura de processos como está em produção desde 14/09: por cliente, com o
-- recorte por pessoa só no Repasse e em Leads. O Registro ficava aberto a todo
-- parceiro do cliente, e a política antiga deste andaime esconderia isso.
drop policy if exists a1_cases_ler on a1_cases;
create policy a1_cases_ler on a1_cases for select using (tenant_id = (select a1_tenant()));
drop policy if exists a1_cases_repasse_scope_select on a1_cases;
create policy a1_cases_repasse_scope_select on a1_cases as restrictive for select
  using (module_key <> 'repasse' or (select a1_e_gestor()) or analista_id = (select a1_ator())
    or exists (select 1 from a1_partners p where p.id = (select a1_ator()) and p.tenant_id = a1_cases.tenant_id
                 and p.type = 'corretor' and lower(trim(p.name)) = lower(trim(coalesce(a1_cases.broker_name, '')))));

-- Conta: a política que deixava cada um editar a própria linha inteira.
alter table a1_users enable row level security;
drop policy if exists users_editar_o_seu on a1_users;
create policy users_editar_o_seu on a1_users for all using (tenant_id = a1_tenant() and id = a1_usuario());
grant select, update on a1_users to anon, authenticated;

-- Site: a regra de produção, que só aceitava a página inicial.
create table if not exists a1_leads (
  id uuid primary key default gen_random_uuid(), name text, company text, email text, phone text, segment text,
  volume text, message text, source text, status text default 'novo', notes text,
  created_at timestamptz default now(), updated_at timestamptz default now());
alter table a1_leads enable row level security;
drop policy if exists leads_public_insert on a1_leads;
create policy leads_public_insert on a1_leads for insert to anon, authenticated
  with check (source = 'landing' and name is not null and email like '%@%.%');
grant insert on a1_leads to anon, authenticated;

create table if not exists a1_precad_links (
  token text primary key, tenant_id uuid not null, imobiliaria_id uuid, imobiliaria_nome text, criado_por text,
  expires_at timestamptz not null, revoked boolean not null default false, usos int not null default 0,
  created_at timestamptz not null default now());
insert into a1_precad_links (token, tenant_id, expires_at)
  values ('tk-precad', '11111111-1111-1111-1111-111111111111', now() + interval '1 day') on conflict do nothing;

-- A assinatura que está em produção (com valores padrão). "create or replace" não
-- pode tirá-los: o arquivo da revisão foi recusado lá por isso, e passava aqui.
create or replace function a1_atualizar_meu_perfil(p_nome text, p_email text default null,
  p_telefone text default null, p_senha text default null)
returns boolean language sql as $$ select false $$;
