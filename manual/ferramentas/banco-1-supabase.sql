-- O que o Supabase já traz pronto e um Postgres puro não tem: papéis, schemas e
-- dublês de storage, vault, cron e pg_net. Só para o banco do manual.
do $$ begin
 if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
 if not exists(select 1 from pg_roles where rolname='supabase_admin') then create role supabase_admin nologin; end if;
end $$;
create schema extensions; create schema storage; create schema vault; create schema cron; create schema net;
create extension pgcrypto with schema extensions; create extension "uuid-ossp" with schema extensions; create extension if not exists unaccent with schema extensions; create extension if not exists pg_trgm with schema extensions;
grant usage on schema public, extensions, storage to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz default now(),owner uuid);
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name,'/') $$;
create table vault.secrets(id uuid primary key default gen_random_uuid(),name text unique,secret text);
create view vault.decrypted_secrets as select id,name,secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text,new_name text default null) returns uuid language sql as 'insert into vault.secrets(secret,name) values(new_secret,new_name) returning id';
create function vault.update_secret(secret_id uuid,new_secret text) returns void language sql as 'update vault.secrets set secret=new_secret where id=secret_id';
create table cron.job(jobid bigserial,jobname text,schedule text,command text);
create function cron.schedule(text,text,text) returns bigint language sql as 'insert into cron.job(jobname,schedule,command) values($1,$2,$3) returning jobid';
create function cron.unschedule(text) returns boolean language sql as 'delete from cron.job where jobname=$1; select true';
create function cron.unschedule(bigint) returns boolean language sql as 'delete from cron.job where jobid=$1; select true';
create table cron.job_run_details(jobid bigint,end_time timestamptz,status text,start_time timestamptz);
create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds int default 1000) returns bigint language sql as 'select 1::bigint';
create publication supabase_realtime;
