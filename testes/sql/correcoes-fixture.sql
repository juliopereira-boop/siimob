-- Andaime da prova das correções: o que produção já tem e os arquivos do Ciclo
-- de Distribuição esperam encontrar. Nada disto vai para produção.
create table if not exists a1_user_permissions (
  user_id uuid not null, permission text not null, primary key (user_id, permission)
);
create or replace function a1_current_user_id() returns uuid
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select (a1_sessao()).user_id
$$;
grant execute on function a1_current_user_id() to anon, authenticated;
create table if not exists a1_plan_modules (plan_key text not null, module_key text not null, primary key (plan_key, module_key));
alter table a1_cases add column if not exists assigned_user_id uuid;
alter table a1_tenants add column if not exists plan_key text;
