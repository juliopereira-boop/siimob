-- =============================================================================
-- ANDAIME DA PROVA DA COBRANÇA (banco descartável próprio)
--
-- Recria só o que a migração de cobrança encontra em produção: papéis, clientes
-- (a1_tenants com status), usuários com senha bcrypt, sessões e presença, e as
-- travas de suspensão de verdade (2026-09-19_suspensao_conta_imediata.sql).
-- a1_tenant() e a1_e_gestor() iguais às de produção. Nada vai para produção.
-- =============================================================================
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin; end if;
end $$;
grant usage on schema public to anon, authenticated, service_role;
create schema if not exists extensions;
create extension if not exists pgcrypto with schema public;

create table a1_tenants (
  id uuid primary key default gen_random_uuid(),
  name text, slug text unique, cnpj text, email text, phone text, plan_key text,
  max_users int default 0, status text not null default 'active', trial_ends_at timestamptz,
  tipo_cliente text, notes text,
  created_at timestamptz default now(), updated_at timestamptz default now());

create table a1_users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references a1_tenants(id),
  name text, email text, cpf text, password_hash text, role text, is_active boolean default true,
  last_seen timestamptz, unique (tenant_id, cpf));

create table a1_partners (id uuid primary key default gen_random_uuid(), tenant_id uuid, cpf text);

create table a1_sessions (
  token text primary key, tenant_id uuid references a1_tenants(id), user_id uuid, role text,
  origem text, expires_at timestamptz, last_seen timestamptz default now(), created_at timestamptz default now());

create table a1_presence (
  user_key text primary key, tenant_id uuid, name text, role text, module text, last_seen timestamptz);

create or replace function a1_senha_interna(p text) returns text language sql immutable as $$ select p $$;
create or replace function a1_senha_ok(p_senha text, p_hash text) returns boolean language sql stable as $$
  select case when p_hash is null or p_senha is null then false
              when p_hash like '$2%' then p_hash = crypt(a1_senha_interna(p_senha), p_hash)
              else p_hash = a1_senha_interna(p_senha) end $$;

\i database/migrations/2026-09-19_suspensao_conta_imediata.sql

create or replace function a1_tenant() returns uuid language sql stable security definer
set search_path = public, pg_temp as $$ select (a1_sessao()).tenant_id $$;
create or replace function a1_e_gestor() returns boolean language sql stable security definer
set search_path = public, pg_temp as $$ select coalesce((a1_sessao()).role, '') not in ('', 'partner') $$;
grant execute on function a1_tenant(), a1_e_gestor() to anon, authenticated;

-- Clientes: Alfa (ativo), Beta (ativo, sem assinatura), Gama (suspenso à mão),
-- Delta (em teste).
insert into a1_tenants (id, name, slug, status) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Alfa Imóveis', 'alfa', 'active'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Beta Imóveis', 'beta', 'active'),
  ('cccccccc-0000-0000-0000-000000000003', 'Gama Imóveis', 'gama', 'suspended'),
  ('dddddddd-0000-0000-0000-000000000004', 'Delta Imóveis', 'delta', 'trial');
insert into a1_users (id, tenant_id, name, cpf, password_hash, role) values
  ('aaaaaaaa-1111-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Dona Alfa', '11111111111', crypt('senha-alfa', gen_salt('bf', 4)), 'owner'),
  ('aaaaaaaa-2222-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Corretor Alfa', '22222222222', crypt('senha-corretor', gen_salt('bf', 4)), 'partner'),
  ('bbbbbbbb-1111-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 'Dono Beta', '33333333333', crypt('senha-beta', gen_salt('bf', 4)), 'owner'),
  ('cccccccc-1111-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000003', 'Dono Gama', '44444444444', crypt('senha-gama', gen_salt('bf', 4)), 'owner');
insert into a1_sessions (token, tenant_id, user_id, role, origem) values
  ('sess-alfa-dona', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'owner', null),
  ('sess-alfa-corretor', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-2222-0000-0000-000000000001', 'partner', null),
  ('sess-alfa-suporte', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-1111-0000-0000-000000000001', 'owner', 'suporte'),
  ('sess-beta-dono', 'bbbbbbbb-0000-0000-0000-000000000002', 'bbbbbbbb-1111-0000-0000-000000000002', 'owner', null);

-- Para os planos do site (2026-12-16_planos_site.sql): módulos, licenças e config.
create table a1_modules (key text primary key, name text);
insert into a1_modules (key, name) values
  ('crm', 'Leads'), ('ATENDIMENTO', 'Central'), ('PRE_ANALISE', 'Pré-análise'), ('COMERCIAL', 'Venda'),
  ('DISPOSICAO', 'Disposição'), ('LOCACAO', 'Locação'), ('repasse', 'Repasse'), ('registro', 'Registro');
create table a1_tenant_modules (
  tenant_id uuid not null references a1_tenants(id) on delete cascade,
  module_key text not null references a1_modules(key) on delete cascade,
  unlocked_at timestamptz, expires_at timestamptz, unlocked_by text not null,
  primary key (tenant_id, module_key));
create table a1_config (tenant_id uuid not null, key text not null, value text, primary key (tenant_id, key));
