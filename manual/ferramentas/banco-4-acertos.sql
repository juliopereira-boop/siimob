-- Diferenças conhecidas entre rodar as migrações em sequência e o que está em
-- produção hoje: gatilhos aposentados e uma função criada direto no painel.
drop trigger if exists trg_a1_cases_guarda_documento on a1_cases; drop trigger if exists a1_users_senha_com_sal on a1_users; drop trigger if exists a1_partners_senha_com_sal on a1_partners;
create or replace function a1_public_tenant_info(p_slug text) returns json language plpgsql security definer set search_path=public,extensions as $$
declare v uuid; m text[]; begin select id into v from a1_tenants where slug=p_slug; if v is null then return json_build_object('error','not_found'); end if;
select array_agg(module_key) into m from a1_tenant_modules where tenant_id=v; return json_build_object('modules',coalesce(m,array[]::text[])); end $$;
grant execute on all functions in schema public to anon, authenticated, service_role;
grant usage on schema net,cron to service_role;
