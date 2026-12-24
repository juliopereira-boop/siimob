-- ════════════════════════════════════════════════════════════════════════════
-- SENHA RECUPERÁVEL E 2FA (código do app autenticador)
--
-- POR QUE ESTE ARQUIVO EXISTE
--   Quem esquecia a senha dependia do gestor, e o gestor que esquecia a dele
--   dependia do suporte. E bastava descobrir CPF e senha para entrar.
--
-- O QUE ELE FAZ
--   1. a1_acesso: por pessoa (empresa + CPF), o e-mail de recuperação que ELA
--      confirmou, o segredo do autenticador e os códigos de reserva. Uma linha
--      só vale para os dois logins (gestor e parceiro): por tipo, quem ligasse o
--      2FA num deles entraria pelo outro sem código.
--   2. Esqueci a senha: link de uso único, 30 minutos, só para o e-mail
--      confirmado. O e-mail do cadastro NÃO serve: quem digitou foi o gestor, e
--      um endereço errado mandaria a conta para um estranho.
--   3. 2FA opcional, e a empresa pode exigir (a1_acesso_regra). Quem precisa e
--      ainda não tem cadastra ANTES de a sessão nascer (o "passe" do login).
--   4. a1_login e a1_partner_login ganham UMA conferência, depois da senha certa.
--
-- O QUE ELE NÃO MUDA
--   Nenhuma senha, sessão ou cadastro. Sem 2FA ligado e sem exigência, que é
--   como todo mundo nasce, o login responde exatamente o que respondia.
--
-- SEGURANÇA
--   Tabelas sem política e sem grant: só as funções daqui leem. Link, código de
--   e-mail, passe e códigos de reserva são guardados como hash. O que devolve
--   segredo de e-mail (a1_email_*, a1_senha_pedir, a1_senha_trocar) só a
--   service_role executa: é a Edge Function acesso-conta. Erro de senha ou de
--   código volta como json, e não como exceção: exceção desfaria a contagem.
--   A sessão do suporte (superadmin "Acessar como") não mexe em nada disto.
--
-- ORDEM
--   Depois de 2026-12-23_revisao_seguranca.sql e de
--   2026-11-12_superadmin_autenticador.sql. Antes da função e das telas.
-- Idempotente. Como conferir, no fim.
-- ════════════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.a1_acesso (
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  cpf text not null,
  email text, email_em timestamptz,
  totp bytea, totp_passo bigint not null default 0, totp_em timestamptz,
  totp_novo bytea, totp_novo_em timestamptz,
  reserva text[] not null default '{}',
  primary key (tenant_id, cpf)
);
create table if not exists public.a1_acesso_codigos (
  id uuid primary key default gen_random_uuid(),
  hash text not null,
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  cpf text not null,
  tipo text not null check (tipo in ('email', 'senha', 'passe')),
  email text, papel text, erros int not null default 0,
  criado_em timestamptz not null default now(), expira_em timestamptz not null, usado_em timestamptz
);
create index if not exists a1_acesso_codigos_pessoa_idx on public.a1_acesso_codigos (tenant_id, cpf, tipo, criado_em desc);
create index if not exists a1_acesso_codigos_hash_idx on public.a1_acesso_codigos (hash);
create index if not exists a1_acesso_codigos_dia_idx on public.a1_acesso_codigos (criado_em);
create table if not exists public.a1_acesso_regra (
  tenant_id uuid primary key references public.a1_tenants(id) on delete cascade,
  exigir text not null default 'ninguem' check (exigir in ('ninguem', 'gestores', 'todos')),
  atualizado_em timestamptz not null default now(), atualizado_por text
);
-- Quem ligou, desligou ou removeu, e quando: é a primeira pergunta de um acesso suspeito.
create table if not exists public.a1_acesso_log (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  cpf text not null, o_que text not null, por text, em timestamptz not null default now()
);
create index if not exists a1_acesso_log_idx on public.a1_acesso_log (tenant_id, em desc);
-- Sem endereço: serve para ver se o carteiro parou e quanto resta da cota do dia.
create table if not exists public.a1_email_envios (
  id bigint generated always as identity primary key,
  tipo text not null, ok boolean not null, erro text, restante int, em timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['a1_acesso', 'a1_acesso_codigos', 'a1_acesso_regra', 'a1_acesso_log', 'a1_email_envios'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

-- ── Peças internas ──────────────────────────────────────────────────────────
create or replace function public.a1_acesso_hash(p text)
returns text language sql immutable set search_path = public, extensions, pg_temp as $$
  select encode(digest('siimob-acesso:' || coalesce(p, ''), 'sha256'), 'hex');
$$;

create or replace function public.a1_acesso_exigido(p_tenant uuid, p_papel text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select exigir = 'todos' or (exigir = 'gestores' and p_papel <> 'partner')
                     from a1_acesso_regra where tenant_id = p_tenant), false);
$$;

-- 'ok', 'codigo' (errado) ou 'bloqueado'. Aceita o do app (três janelas de 30 s,
-- cada um vale uma vez) ou um de reserva, que é gasto. O limite não zera no
-- acerto: senão, a cada login da pessoa, quem tem a senha dela ganharia chutes.
create or replace function public.a1_2fa_conferir(p_tenant uuid, p_cpf text, p_codigo text)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_a public.a1_acesso; v_chave text := '2|' || p_tenant || '|' || p_cpf; v_passo bigint; v_h text;
  v_c text := lower(regexp_replace(coalesce(p_codigo, ''), '[^0-9a-zA-Z]', '', 'g'));
begin
  select * into v_a from a1_acesso where tenant_id = p_tenant and cpf = p_cpf for update;
  if v_a.totp is null then return 'codigo'; end if;
  if (select count(*) >= 30 or count(*) filter (where em > now() - interval '15 minutes') >= 5
        from a1_login_tentativas where chave = v_chave and em > now() - interval '1 day') then
    return 'bloqueado';
  end if;
  if v_c ~ '^[0-9]{6}$' then
    select p into v_passo from generate_series(a1_sa_passo_agora() - 1, a1_sa_passo_agora() + 1) p
     where p > v_a.totp_passo and a1_sa_totp_codigo(v_a.totp, p) = v_c limit 1;
    if v_passo is not null then
      update a1_acesso set totp_passo = v_passo where tenant_id = p_tenant and cpf = p_cpf;
      return 'ok';
    end if;
  elsif length(v_c) = 10 then
    v_h := a1_acesso_hash(p_tenant || v_c);
    if v_h = any (v_a.reserva) then
      update a1_acesso set reserva = array_remove(reserva, v_h) where tenant_id = p_tenant and cpf = p_cpf;
      insert into a1_acesso_log (tenant_id, cpf, o_que) values (p_tenant, p_cpf, 'usou código de reserva');
      return 'ok';
    end if;
  end if;
  perform a1_login_errou(v_chave);
  return 'codigo';
end $$;

-- A conferência do login. null = pode entrar.
create or replace function public.a1_2fa_porta(p_tenant uuid, p_cpf text, p_papel text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_cod text := nullif(current_setting('a1.codigo_2fa', true), ''); v_r text; v_passe text;
begin
  if exists (select 1 from a1_acesso where tenant_id = p_tenant and cpf = p_cpf and totp is not null) then
    if v_cod is null then return json_build_object('error', '2fa'); end if;
    v_r := a1_2fa_conferir(p_tenant, p_cpf, v_cod);
    return case v_r when 'ok' then null else json_build_object('error', '2fa_' || v_r) end;
  end if;
  if not a1_acesso_exigido(p_tenant, p_papel) then return null; end if;
  -- A empresa exige e a pessoa ainda não tem: cadastra antes, com este passe.
  v_passe := encode(gen_random_bytes(32), 'hex');
  insert into a1_acesso_codigos (hash, tenant_id, cpf, tipo, papel, expira_em)
  values (a1_acesso_hash(v_passe), p_tenant, p_cpf, 'passe', p_papel, now() + interval '20 minutes');
  return json_build_object('error', '2fa_cadastrar', 'passe', v_passe);
end $$;

-- ── Login: as duas funções de sempre, com a conferência ─────────────────────
create or replace function a1_login(p_tenant_slug text, p_cpf text, p_password text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_tenant a1_tenants%rowtype;
  v_user   a1_users%rowtype;
  v_token  text;
  v_online int;
  v_chave  text := 'g|' || lower(coalesce(p_tenant_slug, '')) || '|' || coalesce(p_cpf, ''); -- novo
  v_2fa json; -- 2FA
begin
  if a1_manutencao_ativa() then
    return json_build_object('error','em_manutencao',
      'mensagem',(select mensagem from a1_manutencao where id),
      'ate',(select ate from a1_manutencao where id));
  end if;
  if a1_login_travado(v_chave) then return json_build_object('error','muitas_tentativas'); end if; -- novo
  select * into v_tenant from a1_tenants where slug=p_tenant_slug limit 1;
  if v_tenant.id is null then return json_build_object('error','tenant_not_found'); end if;
  if v_tenant.status='suspended' then return json_build_object('error','tenant_suspended'); end if;
  if v_tenant.status='cancelled' then return json_build_object('error','tenant_cancelled'); end if;
  select * into v_user from a1_users where tenant_id=v_tenant.id and cpf=p_cpf and is_active=true limit 1;
  if v_user.id is null or not a1_senha_ok(p_password,v_user.password_hash) then
    perform a1_login_errou(v_chave); -- novo
    return json_build_object('error','invalid_credentials');
  end if;
  delete from a1_login_tentativas where chave = v_chave; -- novo

  if v_user.password_hash not like '$2%' then
    update a1_users set password_hash=crypt(a1_senha_interna(p_password),gen_salt('bf',12))
    where id=v_user.id;
  end if;

  v_2fa := a1_2fa_porta(v_tenant.id, v_user.cpf, v_user.role); -- 2FA
  if v_2fa is not null then return v_2fa; end if; -- 2FA

  perform pg_advisory_xact_lock(hashtext(v_tenant.id::text));
  if coalesce(v_tenant.max_users,0)>0 then
    select count(distinct user_key) into v_online from a1_presence
    where tenant_id=v_tenant.id and last_seen>=now()-interval '90 seconds'
      and user_key<>(v_tenant.id::text||'::'||v_user.id::text);
    if v_online>=v_tenant.max_users then return json_build_object('error','max_concurrent','limit',v_tenant.max_users); end if;
  end if;
  delete from a1_sessions where user_id=v_user.id and expires_at<now();
  v_token:=gen_random_uuid()::text;
  insert into a1_sessions(token,tenant_id,user_id,role) values(v_token,v_tenant.id,v_user.id,v_user.role);
  update a1_users set last_seen=now() where id=v_user.id;
  insert into a1_presence(user_key,tenant_id,name,role,module,last_seen)
  values(v_tenant.id::text||'::'||v_user.id::text,v_tenant.id,v_user.name,v_user.role,null,now())
  on conflict(user_key) do update set last_seen=now();
  return json_build_object('token',v_token,'tenant_id',v_tenant.id,'tenant_name',v_tenant.name,
    'user_id',v_user.id,'name',v_user.name,'role',v_user.role,'plan',v_tenant.plan_key,
    'max_users',v_tenant.max_users,'status',v_tenant.status,'trial_ends_at',v_tenant.trial_ends_at);
end $$;

create or replace function a1_partner_login(p_tenant_slug text, p_cpf text, p_password text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_tenant public.a1_tenants%rowtype;
  v_partner public.a1_partners%rowtype;
  v_token text;
  v_online int;
  v_uid uuid;
  v_chave text := 'p|' || lower(coalesce(p_tenant_slug, '')) || '|' || coalesce(p_cpf, ''); -- novo
  v_2fa json; -- 2FA
begin
  if public.a1_manutencao_ativa() then
    return json_build_object('error','em_manutencao',
      'mensagem',(select mensagem from public.a1_manutencao where id),
      'ate',(select ate from public.a1_manutencao where id));
  end if;
  if a1_login_travado(v_chave) then return json_build_object('error','muitas_tentativas'); end if; -- novo

  select * into v_tenant from public.a1_tenants where slug=p_tenant_slug limit 1;
  if v_tenant.id is null then return json_build_object('error','tenant_not_found'); end if;
  if v_tenant.status='suspended' then return json_build_object('error','tenant_suspended'); end if;
  if v_tenant.status='cancelled' then return json_build_object('error','tenant_cancelled'); end if;

  select * into v_partner from public.a1_partners
   where tenant_id=v_tenant.id and cpf=p_cpf and is_active=true and approved=true limit 1;
  if v_partner.id is null or not public.a1_senha_ok(p_password,v_partner.password_hash) then
    perform a1_login_errou(v_chave); -- novo
    return json_build_object('error','invalid_credentials');
  end if;
  delete from a1_login_tentativas where chave = v_chave; -- novo

  if v_partner.password_hash not like '$2%' then
    v_partner.password_hash:=crypt(public.a1_senha_interna(p_password),gen_salt('bf',12));
    update public.a1_partners set password_hash=v_partner.password_hash where id=v_partner.id;
    update public.a1_users set password_hash=v_partner.password_hash
      where tenant_id=v_tenant.id and cpf=p_cpf;
  end if;

  v_2fa := a1_2fa_porta(v_tenant.id, v_partner.cpf, 'partner'); -- 2FA
  if v_2fa is not null then return v_2fa; end if; -- 2FA

  perform pg_advisory_xact_lock(hashtext(v_tenant.id::text));
  if coalesce(v_tenant.max_users,0)>0 then
    select count(distinct user_key) into v_online from public.a1_presence
     where tenant_id=v_tenant.id and last_seen>=now()-interval '90 seconds'
       and user_key<>(v_tenant.id::text||'::'||v_partner.id::text);
    if v_online>=v_tenant.max_users then
      return json_build_object('error','max_concurrent','limit',v_tenant.max_users);
    end if;
  end if;

  select id into v_uid from public.a1_users
   where tenant_id=v_tenant.id and cpf=p_cpf limit 1;
  if v_uid is null then
    insert into public.a1_users(id,tenant_id,name,cpf,password_hash,role,is_active)
    values(gen_random_uuid(),v_tenant.id,v_partner.name,v_partner.cpf,v_partner.password_hash,'partner',true)
    on conflict(tenant_id,cpf) do nothing;
    select id into v_uid from public.a1_users
     where tenant_id=v_tenant.id and cpf=p_cpf limit 1;
  end if;
  if v_uid is null then return json_build_object('error','invalid_credentials'); end if;

  v_token:=gen_random_uuid()::text;
  insert into public.a1_sessions(token,tenant_id,user_id,role,expires_at)
  values(v_token,v_tenant.id,v_uid,'partner',now()+interval '12 hours');
  insert into public.a1_presence(user_key,tenant_id,name,role,module,last_seen)
  values(v_tenant.id::text||'::'||v_partner.id::text,v_tenant.id,v_partner.name,'partner',null,now())
  on conflict(user_key) do update set last_seen=now();

  return json_build_object('token',v_token,'tenant_id',v_tenant.id,'partner_id',v_partner.id,
    'name',v_partner.name,'type',v_partner.type,'role','partner','permissions',v_partner.permissions,
    'developments',v_partner.developments,'region',v_partner.region);
end $$;

-- Entrar com senha e código. Reaproveita os dois logins inteiros: o código vai
-- num parâmetro da transação, que o navegador não tem como ligar.
create or replace function public.a1_login_2fa(p_tenant_slug text, p_cpf text, p_password text, p_codigo text, p_parceiro boolean)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v json;
begin
  perform set_config('a1.codigo_2fa', left(coalesce(p_codigo, ''), 40), true);
  if p_parceiro then v := a1_partner_login(p_tenant_slug, p_cpf, p_password);
  else v := a1_login(p_tenant_slug, p_cpf, p_password); end if;
  perform set_config('a1.codigo_2fa', '', true);
  return v;
end $$;

-- ── A pessoa cuida do próprio acesso ────────────────────────────────────────
-- Quem está chamando: a sessão, ou o passe de quem precisa cadastrar o 2FA.
create or replace function public.a1_acesso_quem(p_passe text, out tenant uuid, out cpf text, out papel text, out erro text)
language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_s public.a1_sessions;
begin
  if p_passe is not null then
    select c.tenant_id, c.cpf, c.papel into tenant, cpf, papel from a1_acesso_codigos c
     where c.hash = a1_acesso_hash(p_passe) and c.tipo = 'passe' and c.usado_em is null and c.expira_em > now();
    if tenant is null then erro := 'passe_vencido'; end if;
    return;
  end if;
  if nullif(current_setting('request.headers', true), '') is not null then v_s := a1_sessao(); end if;
  if v_s.token is null then erro := 'sem_sessao'; return; end if;
  if v_s.origem = 'suporte' then erro := 'sessao_de_suporte'; return; end if;
  select u.tenant_id, u.cpf, v_s.role into tenant, cpf, papel from a1_users u where u.id = v_s.user_id;
  if tenant is null then erro := 'sem_sessao'; end if;
end $$;

-- null = senha certa. Conta erro como o login: sessão roubada não vira chute livre.
create or replace function public.a1_acesso_senha(p_tenant uuid, p_cpf text, p_papel text, p_senha text)
returns text language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_chave text := 's|' || p_tenant || '|' || p_cpf; v_hash text;
begin
  if a1_login_travado(v_chave) then return 'muitas_tentativas'; end if;
  if p_papel = 'partner' then select password_hash into v_hash from a1_partners where tenant_id = p_tenant and cpf = p_cpf;
  else select password_hash into v_hash from a1_users where tenant_id = p_tenant and cpf = p_cpf; end if;
  if a1_senha_ok(p_senha, v_hash) then return null; end if;
  perform a1_login_errou(v_chave);
  return 'senha_incorreta';
end $$;

create or replace function public.a1_acesso_meu()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare q record; v_a public.a1_acesso; v_sug text;
begin
  select * into q from a1_acesso_quem(null);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  select * into v_a from a1_acesso where tenant_id = q.tenant and cpf = q.cpf;
  if q.papel = 'partner' then select email into v_sug from a1_partners where tenant_id = q.tenant and cpf = q.cpf;
  else select email into v_sug from a1_users where tenant_id = q.tenant and cpf = q.cpf; end if;
  return json_build_object('email', v_a.email, 'sugestao', nullif(btrim(v_sug), ''),
    'dois_fatores', v_a.totp is not null, 'desde', v_a.totp_em,
    'reserva', coalesce(cardinality(v_a.reserva), 0), 'exigido', a1_acesso_exigido(q.tenant, q.papel));
end $$;

create or replace function public.a1_2fa_iniciar(p_senha text default null, p_passe text default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v_erro text; v_seg bytea := gen_random_bytes(20);
begin
  select * into q from a1_acesso_quem(p_passe);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  if p_passe is null then
    v_erro := a1_acesso_senha(q.tenant, q.cpf, q.papel, p_senha);
    if v_erro is not null then return json_build_object('error', v_erro); end if;
  end if;
  insert into a1_acesso (tenant_id, cpf, totp_novo, totp_novo_em) values (q.tenant, q.cpf, v_seg, now())
  on conflict (tenant_id, cpf) do update set totp_novo = excluded.totp_novo, totp_novo_em = now() where a1_acesso.totp is null;
  if not found then return json_build_object('error', 'ja_ligado'); end if;
  return json_build_object('ok', true, 'segredo', encode(v_seg, 'hex'));
end $$;

-- Dez códigos de 40 bits, mostrados uma vez.
create or replace function public.a1_2fa_gerar_reserva(p_tenant uuid, p_cpf text)
returns text[] language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v text[];
begin
  select array_agg(encode(gen_random_bytes(5), 'hex')) into v from generate_series(1, 10);
  update a1_acesso set reserva = (select array_agg(a1_acesso_hash(p_tenant || c)) from unnest(v) c)
   where tenant_id = p_tenant and cpf = p_cpf;
  return (select array_agg(left(c, 5) || '-' || right(c, 5)) from unnest(v) c);
end $$;

-- Só liga se o código lido no app conferir: QR lido errado não tranca ninguém.
create or replace function public.a1_2fa_confirmar(p_codigo text, p_passe text default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v_a public.a1_acesso; v_passo bigint; v_chave text; v_eu text;
begin
  select * into q from a1_acesso_quem(p_passe);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  select * into v_a from a1_acesso where tenant_id = q.tenant and cpf = q.cpf for update;
  if v_a.totp is not null then return json_build_object('error', 'ja_ligado'); end if;
  if v_a.totp_novo is null or v_a.totp_novo_em < now() - interval '30 minutes' then
    return json_build_object('error', 'comece_de_novo');
  end if;
  v_chave := 'c|' || q.tenant || '|' || q.cpf;
  if a1_login_travado(v_chave) then return json_build_object('error', '2fa_bloqueado'); end if;
  select p into v_passo from generate_series(a1_sa_passo_agora() - 1, a1_sa_passo_agora() + 1) p
   where a1_sa_totp_codigo(v_a.totp_novo, p) = regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g') limit 1;
  if v_passo is null then
    perform a1_login_errou(v_chave);
    return json_build_object('error', '2fa_codigo');
  end if;
  -- Pelo passe, este mesmo código ainda vai abrir a sessão logo em seguida.
  update a1_acesso set totp = totp_novo, totp_novo = null, totp_novo_em = null, totp_em = now(),
         totp_passo = case when p_passe is null then v_passo else v_passo - 1 end
   where tenant_id = q.tenant and cpf = q.cpf;
  if p_passe is not null then
    update a1_acesso_codigos set usado_em = now() where tenant_id = q.tenant and cpf = q.cpf and tipo = 'passe';
  else
    v_eu := (a1_sessao()).token;
  end if;
  delete from a1_sessions s using a1_users u where u.id = s.user_id and u.tenant_id = q.tenant and u.cpf = q.cpf
     and s.token is distinct from v_eu and s.origem is distinct from 'suporte';
  insert into a1_acesso_log (tenant_id, cpf, o_que, por) values (q.tenant, q.cpf, 'ligou o 2FA', 'a própria pessoa');
  return json_build_object('ok', true, 'reserva', a1_2fa_gerar_reserva(q.tenant, q.cpf));
end $$;

create or replace function public.a1_2fa_novos_codigos(p_senha text, p_codigo text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v text;
begin
  select * into q from a1_acesso_quem(null);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  v := a1_acesso_senha(q.tenant, q.cpf, q.papel, p_senha);
  if v is not null then return json_build_object('error', v); end if;
  v := a1_2fa_conferir(q.tenant, q.cpf, p_codigo);
  if v <> 'ok' then return json_build_object('error', '2fa_' || v); end if;
  insert into a1_acesso_log (tenant_id, cpf, o_que, por) values (q.tenant, q.cpf, 'gerou novos códigos de reserva', 'a própria pessoa');
  return json_build_object('ok', true, 'reserva', a1_2fa_gerar_reserva(q.tenant, q.cpf));
end $$;

create or replace function public.a1_2fa_apagar(p_tenant uuid, p_cpf text, p_por text)
returns void language sql security definer set search_path = public, pg_temp as $$
  update a1_acesso set totp = null, totp_em = null, totp_passo = 0, totp_novo = null, totp_novo_em = null, reserva = '{}'
   where tenant_id = p_tenant and cpf = p_cpf;
  insert into a1_acesso_log (tenant_id, cpf, o_que, por) values (p_tenant, p_cpf, 'desligou o 2FA', p_por);
$$;

create or replace function public.a1_2fa_desligar(p_senha text, p_codigo text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v text;
begin
  select * into q from a1_acesso_quem(null);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  if a1_acesso_exigido(q.tenant, q.papel) then return json_build_object('error', 'exigido_pela_empresa'); end if;
  v := a1_acesso_senha(q.tenant, q.cpf, q.papel, p_senha);
  if v is not null then return json_build_object('error', v); end if;
  v := a1_2fa_conferir(q.tenant, q.cpf, p_codigo);
  if v <> 'ok' then return json_build_object('error', '2fa_' || v); end if;
  perform a1_2fa_apagar(q.tenant, q.cpf, 'a própria pessoa');
  return json_build_object('ok', true);
end $$;

-- ── O dono e o administrador cuidam da equipe ───────────────────────────────
create or replace function public.a1_acesso_equipe()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_t uuid := a1_tenant();
begin
  if v_t is null or coalesce(a1_papel(), '') not in ('owner', 'admin') then return json_build_object('error', 'sem_permissao'); end if;
  return json_build_object(
    'exigir', coalesce((select exigir from a1_acesso_regra where tenant_id = v_t), 'ninguem'),
    'pessoas', coalesce((select json_agg(json_build_object('cpf', x.cpf, 'nome', x.nome, 'tipo', x.tipo,
        'email', a.email is not null, 'dois_fatores', a.totp is not null) order by x.gestor desc, lower(x.nome))
      from (select u.cpf, u.name as nome, u.role as tipo, true as gestor from a1_users u
             where u.tenant_id = v_t and u.role <> 'partner' and u.is_active
            union all
            select p.cpf, p.name, p.type, false from a1_partners p
             where p.tenant_id = v_t and coalesce(p.is_active, true) and coalesce(p.approved, true)
               and p.cpf ~ '^[0-9]{11}$' and nullif(p.password_hash, '') is not null) x
      left join a1_acesso a on a.tenant_id = v_t and a.cpf = x.cpf), '[]'::json));
end $$;

create or replace function public.a1_acesso_regra_salvar(p_exigir text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if a1_tenant() is null or coalesce(a1_papel(), '') not in ('owner', 'admin') then return json_build_object('error', 'sem_permissao'); end if;
  if coalesce(p_exigir, '') not in ('ninguem', 'gestores', 'todos') then return json_build_object('error', 'regra_invalida'); end if;
  insert into a1_acesso_regra (tenant_id, exigir, atualizado_por)
  values (a1_tenant(), p_exigir, (select name from a1_users where id = (a1_sessao()).user_id))
  on conflict (tenant_id) do update set exigir = excluded.exigir, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
  return json_build_object('ok', true);
end $$;

-- Perdeu o celular e os códigos: o gestor tira o 2FA. O do dono, só outro dono
-- (ou o suporte); o próprio, só com senha e código, em Minha conta.
create or replace function public.a1_2fa_remover(p_cpf text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_t uuid := a1_tenant(); v_eu public.a1_users; v_papel text := a1_papel();
begin
  if v_t is null or coalesce(v_papel, '') not in ('owner', 'admin') then return json_build_object('error', 'sem_permissao'); end if;
  select * into v_eu from a1_users where id = (a1_sessao()).user_id;
  if v_eu.cpf = p_cpf then return json_build_object('error', 'use_minha_conta'); end if;
  if v_papel <> 'owner' and exists (select 1 from a1_users where tenant_id = v_t and cpf = p_cpf and role = 'owner') then
    return json_build_object('error', 'so_o_dono');
  end if;
  if not exists (select 1 from a1_acesso where tenant_id = v_t and cpf = p_cpf and totp is not null) then
    return json_build_object('error', 'nao_tem');
  end if;
  perform a1_2fa_apagar(v_t, p_cpf, coalesce(v_eu.name, 'gestor'));
  return json_build_object('ok', true);
end $$;

-- Empresa de um dono só: quem socorre é o superadmin (service_role).
create or replace function public.a1_sa_2fa_remover(p_tenant uuid, p_cpf text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  if not exists (select 1 from a1_acesso where tenant_id = p_tenant and cpf = p_cpf and totp is not null) then return false; end if;
  perform a1_2fa_apagar(p_tenant, p_cpf, 'suporte SIIMOB');
  return true;
end $$;

-- ── E-mail de recuperação e troca de senha (só a Edge Function chama) ───────
-- Quem consegue entrar hoje. Suspenso, desligado ou não aprovado não recupera.
create or replace function public.a1_acesso_pessoa(p_tenant uuid, p_cpf text, out nome text, out empresa text, out slug text)
language sql stable security definer set search_path = public, pg_temp as $$
  select x.name, t.name, t.slug from a1_tenants t join (
      select u.name, u.tenant_id, 0 as o from a1_users u where u.tenant_id = p_tenant and u.cpf = p_cpf and u.role <> 'partner' and u.is_active
      union all
      select p.name, p.tenant_id, 1 from a1_partners p where p.tenant_id = p_tenant and p.cpf = p_cpf and p.is_active and p.approved
    ) x on x.tenant_id = t.id
   where t.status in ('active', 'trial') order by x.o limit 1;
$$;

-- A conta de e-mail tem cota diária (100 na conta comum): sobra uma folga.
create or replace function public.a1_acesso_cota()
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) < 80 from a1_acesso_codigos where tipo <> 'passe' and criado_em > now() - interval '1 day';
$$;

create or replace function public.a1_email_pedir(p_email text, p_senha text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v text; v_p record; v_email text := lower(btrim(coalesce(p_email, '')));
  v_cod text := lpad(((('x' || encode(gen_random_bytes(4), 'hex'))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  select * into q from a1_acesso_quem(null);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  if length(v_email) > 200 or v_email !~ '^[^@[:space:]<>",;]+@[^@[:space:]<>",;]+\.[a-z0-9-]{2,}$' then return json_build_object('error', 'email_invalido'); end if;
  v := a1_acesso_senha(q.tenant, q.cpf, q.papel, p_senha);
  if v is not null then return json_build_object('error', v); end if;
  perform pg_advisory_xact_lock(hashtext('a1-acesso:' || q.tenant || q.cpf));
  if (select count(*) >= 5 from a1_acesso_codigos where tenant_id = q.tenant and cpf = q.cpf and tipo = 'email' and criado_em > now() - interval '1 day')
     or not a1_acesso_cota() then
    return json_build_object('error', 'limite_de_envios');
  end if;
  update a1_acesso_codigos set usado_em = now() where tenant_id = q.tenant and cpf = q.cpf and tipo = 'email' and usado_em is null;
  insert into a1_acesso_codigos (hash, tenant_id, cpf, tipo, email, expira_em)
  values (a1_acesso_hash(q.tenant || q.cpf || v_cod), q.tenant, q.cpf, 'email', v_email, now() + interval '15 minutes');
  select * into v_p from a1_acesso_pessoa(q.tenant, q.cpf);
  return json_build_object('ok', true, 'codigo', v_cod, 'email', v_email, 'nome', v_p.nome, 'empresa', v_p.empresa);
end $$;

create or replace function public.a1_email_confirmar(p_codigo text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare q record; v_c public.a1_acesso_codigos; v_antigo text; v_p record;
begin
  select * into q from a1_acesso_quem(null);
  if q.erro is not null then return json_build_object('error', q.erro); end if;
  select * into v_c from a1_acesso_codigos where tenant_id = q.tenant and cpf = q.cpf and tipo = 'email'
     and usado_em is null and expira_em > now() order by criado_em desc limit 1 for update;
  if v_c.id is null or v_c.erros >= 5 then return json_build_object('error', 'codigo_vencido'); end if;
  if v_c.hash <> a1_acesso_hash(q.tenant || q.cpf || regexp_replace(coalesce(p_codigo, ''), '\D', '', 'g')) then
    update a1_acesso_codigos set erros = erros + 1 where id = v_c.id;
    return json_build_object('error', 'codigo_errado');
  end if;
  update a1_acesso_codigos set usado_em = now() where id = v_c.id;
  select email into v_antigo from a1_acesso where tenant_id = q.tenant and cpf = q.cpf;
  insert into a1_acesso (tenant_id, cpf, email, email_em) values (q.tenant, q.cpf, v_c.email, now())
  on conflict (tenant_id, cpf) do update set email = excluded.email, email_em = now();
  -- Link que já tinha saído para o endereço anterior deixa de valer.
  update a1_acesso_codigos set usado_em = now() where tenant_id = q.tenant and cpf = q.cpf and tipo = 'senha' and usado_em is null;
  insert into a1_acesso_log (tenant_id, cpf, o_que, por) values (q.tenant, q.cpf, 'confirmou e-mail de recuperação', 'a própria pessoa');
  select * into v_p from a1_acesso_pessoa(q.tenant, q.cpf);
  return json_build_object('ok', true, 'email', v_c.email, 'antigo', case when v_antigo <> v_c.email then v_antigo end,
                           'nome', v_p.nome, 'empresa', v_p.empresa);
end $$;

-- Quem chama responde sempre igual para fora; aqui dentro, enviar diz a verdade.
create or replace function public.a1_senha_pedir(p_slug text, p_cpf text, p_origem text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_t uuid; v_a public.a1_acesso; v_p record; v_token text := encode(gen_random_bytes(32), 'hex');
  v_o text := 'r|' || left(coalesce(p_origem, ''), 100); v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
begin
  if (select count(*) >= 10 from a1_login_tentativas where chave = v_o and em > now() - interval '1 hour') then
    return json_build_object('enviar', false, 'motivo', 'origem');
  end if;
  perform a1_login_errou(v_o);
  delete from a1_acesso_codigos where criado_em < now() - interval '7 days';
  select id into v_t from a1_tenants where slug = lower(btrim(coalesce(p_slug, '')));
  select * into v_a from a1_acesso where tenant_id = v_t and cpf = v_cpf;
  if v_a.email is null then return json_build_object('enviar', false, 'motivo', 'sem_email'); end if;
  select * into v_p from a1_acesso_pessoa(v_t, v_cpf);
  if v_p.nome is null then return json_build_object('enviar', false, 'motivo', 'sem_acesso'); end if;
  perform pg_advisory_xact_lock(hashtext('a1-acesso:' || v_t || v_cpf));
  if (select count(*) >= 6 or count(*) filter (where criado_em > now() - interval '1 hour') >= 3 from a1_acesso_codigos
       where tenant_id = v_t and cpf = v_cpf and tipo = 'senha' and criado_em > now() - interval '1 day') or not a1_acesso_cota() then
    return json_build_object('enviar', false, 'motivo', 'limite');
  end if;
  update a1_acesso_codigos set usado_em = now() where tenant_id = v_t and cpf = v_cpf and tipo = 'senha' and usado_em is null;
  insert into a1_acesso_codigos (hash, tenant_id, cpf, tipo, email, expira_em)
  values (a1_acesso_hash(v_token), v_t, v_cpf, 'senha', v_a.email, now() + interval '30 minutes');
  return json_build_object('enviar', true, 'token', v_token, 'email', v_a.email, 'nome', v_p.nome, 'empresa', v_p.empresa, 'slug', v_p.slug);
end $$;

create or replace function public.a1_senha_do_link(p_token text)
returns public.a1_acesso_codigos language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select c.* from a1_acesso_codigos c join a1_acesso a on a.tenant_id = c.tenant_id and a.cpf = c.cpf and a.email = c.email
   where c.hash = a1_acesso_hash(p_token) and c.tipo = 'senha' and c.usado_em is null and c.expira_em > now();
$$;

-- A tela pergunta antes de mostrar o formulário (o link é o segredo).
create or replace function public.a1_senha_link(p_token text)
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v_c public.a1_acesso_codigos := a1_senha_do_link(p_token); v_p record;
begin
  if v_c.id is null then return json_build_object('error', 'link_vencido'); end if;
  select * into v_p from a1_acesso_pessoa(v_c.tenant_id, v_c.cpf);
  if v_p.nome is null then return json_build_object('error', 'link_vencido'); end if;
  return json_build_object('ok', true, 'nome', v_p.nome, 'empresa', v_p.empresa, 'slug', v_p.slug,
    'dois_fatores', exists (select 1 from a1_acesso where tenant_id = v_c.tenant_id and cpf = v_c.cpf and totp is not null));
end $$;

create or replace function public.a1_senha_trocar(p_token text, p_senha text, p_codigo text default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_c public.a1_acesso_codigos; v_p record; v text; v_hash text;
begin
  -- Trava a linha do link: dois envios ao mesmo tempo, um só troca.
  perform 1 from a1_acesso_codigos where hash = a1_acesso_hash(p_token) for update;
  v_c := a1_senha_do_link(p_token);
  if v_c.id is null then return json_build_object('error', 'link_vencido'); end if;
  select * into v_p from a1_acesso_pessoa(v_c.tenant_id, v_c.cpf);
  if v_p.nome is null then return json_build_object('error', 'link_vencido'); end if;
  if length(coalesce(p_senha, '')) not between 8 and 200 then return json_build_object('error', 'senha_curta'); end if;
  if regexp_replace(p_senha, '\D', '', 'g') = v_c.cpf then return json_build_object('error', 'senha_igual_cpf'); end if;
  -- Quem invadiu o e-mail não passa daqui sem o celular.
  if exists (select 1 from a1_acesso where tenant_id = v_c.tenant_id and cpf = v_c.cpf and totp is not null) then
    v := a1_2fa_conferir(v_c.tenant_id, v_c.cpf, p_codigo);
    if v <> 'ok' then return json_build_object('error', '2fa_' || v); end if;
  end if;
  update a1_acesso_codigos set usado_em = now() where id = v_c.id;
  v_hash := crypt(a1_senha_interna(p_senha), gen_salt('bf', 12));
  -- O CPF é da mesma pessoa nos dois cadastros, e o usuário-sombra acompanha.
  update a1_users set password_hash = v_hash where tenant_id = v_c.tenant_id and cpf = v_c.cpf;
  update a1_partners set password_hash = v_hash where tenant_id = v_c.tenant_id and cpf = v_c.cpf;
  delete from a1_sessions s using a1_users u where u.id = s.user_id and u.tenant_id = v_c.tenant_id and u.cpf = v_c.cpf
     and s.origem is distinct from 'suporte';
  delete from a1_login_tentativas where chave in ('g|' || lower(v_p.slug) || '|' || v_c.cpf, 'p|' || lower(v_p.slug) || '|' || v_c.cpf,
                                                  's|' || v_c.tenant_id || '|' || v_c.cpf);
  insert into a1_acesso_log (tenant_id, cpf, o_que, por) values (v_c.tenant_id, v_c.cpf, 'trocou a senha pelo e-mail', 'a própria pessoa');
  return json_build_object('ok', true, 'email', v_c.email, 'nome', v_p.nome, 'empresa', v_p.empresa, 'slug', v_p.slug);
end $$;

create or replace function public.a1_email_registrar(p_tipo text, p_ok boolean, p_erro text, p_restante int)
returns void language sql security definer set search_path = public, pg_temp as $$
  delete from a1_email_envios where em < now() - interval '90 days';
  insert into a1_email_envios (tipo, ok, erro, restante) values (left(p_tipo, 40), p_ok, left(p_erro, 200), p_restante);
$$;

-- A proteção acompanha a pessoa quando o CPF dela é corrigido no cadastro. Sem
-- isto, trocar o CPF de alguém seria um jeito de tirar o 2FA sem registro.
create or replace function public.a1_acesso_segue_cpf()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from a1_acesso where tenant_id = new.tenant_id and cpf = old.cpf and totp is not null) then
    delete from a1_acesso where tenant_id = new.tenant_id and cpf = new.cpf;
  end if;
  update a1_acesso set cpf = new.cpf where tenant_id = new.tenant_id and cpf = old.cpf
     and not exists (select 1 from a1_acesso where tenant_id = new.tenant_id and cpf = new.cpf);
  update a1_acesso_codigos set usado_em = now() where tenant_id = new.tenant_id and cpf = old.cpf and usado_em is null;
  return null;
end $$;
drop trigger if exists trg_a1_acesso_cpf on public.a1_users;
create trigger trg_a1_acesso_cpf after update of cpf on public.a1_users for each row
  when (old.cpf is distinct from new.cpf and old.cpf is not null and new.cpf is not null) execute function public.a1_acesso_segue_cpf();
drop trigger if exists trg_a1_acesso_cpf on public.a1_partners;
create trigger trg_a1_acesso_cpf after update of cpf on public.a1_partners for each row
  when (old.cpf is distinct from new.cpf and old.cpf is not null and new.cpf is not null) execute function public.a1_acesso_segue_cpf();

-- ── Quem pode chamar o quê ──────────────────────────────────────────────────
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as assinatura, p.proname from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.proname = any (array[
              'a1_acesso_hash', 'a1_acesso_exigido', 'a1_2fa_conferir', 'a1_2fa_porta', 'a1_acesso_quem', 'a1_acesso_senha',
              'a1_2fa_gerar_reserva', 'a1_2fa_apagar', 'a1_acesso_segue_cpf', 'a1_acesso_pessoa', 'a1_acesso_cota', 'a1_senha_do_link',
              'a1_sa_2fa_remover', 'a1_email_pedir', 'a1_email_confirmar', 'a1_senha_pedir', 'a1_senha_trocar', 'a1_email_registrar',
              'a1_login_2fa', 'a1_acesso_meu', 'a1_2fa_iniciar', 'a1_2fa_confirmar', 'a1_2fa_novos_codigos', 'a1_2fa_desligar',
              'a1_acesso_equipe', 'a1_acesso_regra_salvar', 'a1_2fa_remover', 'a1_senha_link']) loop
    execute format('revoke all on function %s from public, anon, authenticated', f.assinatura);
    if f.proname in ('a1_login_2fa', 'a1_acesso_meu', 'a1_2fa_iniciar', 'a1_2fa_confirmar', 'a1_2fa_novos_codigos', 'a1_2fa_desligar',
                     'a1_acesso_equipe', 'a1_acesso_regra_salvar', 'a1_2fa_remover', 'a1_senha_link') then
      execute format('grant execute on function %s to anon, authenticated', f.assinatura);
    elsif f.proname in ('a1_sa_2fa_remover', 'a1_email_pedir', 'a1_email_confirmar', 'a1_senha_pedir', 'a1_senha_trocar', 'a1_email_registrar') then
      execute format('grant execute on function %s to service_role', f.assinatura);
    end if;
  end loop;
end $$;

commit;

-- ── COMO CONFERIR ───────────────────────────────────────────────────────────
--   select count(*) from a1_acesso;          -- 0: ninguém com 2FA nem e-mail
--   select count(*) from a1_acesso_regra;    -- 0: nenhuma empresa exige
--   select has_function_privilege('anon', 'a1_senha_trocar(text,text,text)', 'execute');  -- false
--   select has_table_privilege('anon', 'a1_acesso', 'select');                            -- false
--
-- PARA DESFAZER: rodar de novo os dois logins de 2026-12-23_revisao_seguranca.sql.
