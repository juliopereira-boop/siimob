-- ════════════════════════════════════════════════════════════════════════════
-- REVISÃO GERAL: segurança, histórico que não gravava e consultas da abertura
--
-- POR QUE ESTE ARQUIVO EXISTE
--   Revisão pedida pelo dono em 23/12. O que foi encontrado em produção:
--   1. A linha do tempo do Repasse NUNCA foi gravada. A tela manda o evento, a
--      etapa e a presença sem tenant_id; a coluna não tinha valor padrão e o RLS
--      recusava em silêncio (418 recusas num único dia). A The Cred tem 300
--      registros de criação e nenhum de mudança de etapa.
--   2. Um corretor podia trocar o próprio nome para o de um colega e enxergar a
--      carteira dele: a posse do processo é pelo nome.
--   3. Qualquer parceiro logado podia, chamando a API direto, alterar
--      configurações, etapas e cadastros do cliente, e listar e baixar os
--      documentos (RG, CPF, renda) de todos os processos.
--   4. O login não tinha limite de tentativas.
--   5. O formulário da página /contato era recusado pelo banco desde o começo.
--   6. No IndicaSII, quem soubesse o CPF de um indicador recebia o link do
--      painel dele e trocava a chave Pix da comissão.
--
-- O QUE ELE FAZ (cada item comentado no lugar)
--   Valor padrão de tenant_id; políticas RESTRITIVAS (só somam travas às que já
--   existem); limite de tentativas no login; nome do parceiro só pelo gestor;
--   documentos pela visibilidade do processo; funções internas fora do alcance
--   do anônimo; a1_acessos_tela (uma ida ao banco em vez de até 27); limpeza da
--   agenda (355 MB de registro de execuções) e índices repetidos.
--
-- O QUE ELE NÃO MUDA
--   Nenhuma linha de cliente. Gestor continua podendo tudo o que podia. Parceiro
--   com a permissão "gerente" continua mexendo nos cadastros. O histórico que
--   se perdeu não é inventado.
--
-- EFEITO QUE PRECISA SER CONHECIDO
--   O limite de acessos simultâneos do plano conta a presença. Como ela não era
--   gravada, o limite quase não valia; passa a valer.
-- ════════════════════════════════════════════════════════════════════════════
begin;

-- ── 1. tenant_id padrão ─────────────────────────────────────────────────────
-- Vale para toda tabela que a tela pode inserir. Quem já manda o tenant_id não
-- muda; a chave de serviço, sem sessão, continua recebendo nulo como antes.
-- O RLS segue conferindo: o padrão é o cliente da própria sessão.
do $$
declare t text;
begin
  for t in
    select c.relname
      from pg_attribute a
      join pg_class c on c.oid = a.attrelid
     where a.attname = 'tenant_id' and not a.attisdropped and not a.atthasdef
       and a.atttypid = 'uuid'::regtype
       and c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       and exists (select 1 from pg_policies p
                    where p.schemaname = 'public' and p.tablename = c.relname
                      and p.cmd in ('ALL', 'INSERT')
                      and coalesce(p.with_check, p.qual, '') like '%a1_tenant()%')
  loop
    execute format('alter table public.%I alter column tenant_id set default public.a1_tenant()', t);
  end loop;
end $$;

-- ── 2. Cadastros e configurações: escrever é de gestor (ou "gerente") ───────
-- a1_perm('gerente') é verdadeiro para todo gestor e para o parceiro que tem a
-- marca. RESTRICTIVE = soma à política que já existe; ler continua igual.
do $$
declare t text; c text;
begin
  foreach t in array array['a1_config', 'a1_stages', 'a1_stage_edges', 'a1_stage_flags',
    'a1_corr_empresas', 'a1_bancos', 'a1_cartorios', 'a1_despachantes', 'a1_goals',
    'a1_mappings', 'a1_emails', 'a1_precad_links'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    foreach c in array array['insert', 'update', 'delete'] loop
      execute format('drop policy if exists %I on public.%I', t || '_so_gestor_' || c, t);
      execute format('create policy %I on public.%I as restrictive for %s %s',
        t || '_so_gestor_' || c, t, c,
        case c when 'insert' then 'with check ((select public.a1_perm(''gerente'')))'
               when 'update' then 'using ((select public.a1_perm(''gerente''))) with check ((select public.a1_perm(''gerente'')))'
               else 'using ((select public.a1_perm(''gerente'')))' end);
    end loop;
  end loop;
end $$;

-- Empreendimento: quem cria repasse cadastra um na hora (importação do PDF),
-- então incluir segue aberto a quem cria. Editar é do gestor ou de quem
-- configura a Disposição.
do $$ begin
  if to_regclass('public.a1_developments') is null then return; end if;
  drop policy if exists a1_developments_criar_quem_pode on a1_developments;
  create policy a1_developments_criar_quem_pode on a1_developments as restrictive for insert
    with check ((select a1_perm('gerente')) or (select a1_perm('criar_repasses')) or (select a1_perm('disp_configurar')));
  drop policy if exists a1_developments_editar_quem_pode on a1_developments;
  create policy a1_developments_editar_quem_pode on a1_developments as restrictive for update
    using ((select a1_perm('gerente')) or (select a1_perm('disp_configurar')))
    with check ((select a1_perm('gerente')) or (select a1_perm('disp_configurar')));
  drop policy if exists a1_developments_apagar_quem_pode on a1_developments;
  create policy a1_developments_apagar_quem_pode on a1_developments as restrictive for delete
    using ((select a1_perm('gerente')));
end $$;

-- A chave 'billing' continua legível por todos de propósito: a tarja de cobrança
-- manual aparece para a equipe inteira (soGestor: false em cobranca-aviso.js).

-- ── 3. Linha do tempo: só acrescenta, e só no processo que a pessoa vê ──────
-- Ninguém edita nem apaga pela API (as funções do banco e a exclusão em cascata
-- não passam por aqui). O exists roda com o RLS de a1_cases de quem chama.
do $$
declare t text;
begin
  foreach t in array array['a1_events', 'a1_stage_history'] loop
    execute format('drop policy if exists %I on public.%I', t || '_ver_do_processo', t);
    execute format('create policy %I on public.%I as restrictive for select
      using ((select public.a1_e_gestor()) or exists (select 1 from public.a1_cases c where c.id = case_id))',
      t || '_ver_do_processo', t);
    execute format('drop policy if exists %I on public.%I', t || '_incluir_no_processo', t);
    execute format('create policy %I on public.%I as restrictive for insert
      with check (exists (select 1 from public.a1_cases c where c.id = case_id))',
      t || '_incluir_no_processo', t);
    execute format('drop policy if exists %I on public.%I', t || '_nao_edita', t);
    execute format('create policy %I on public.%I as restrictive for update using (false)', t || '_nao_edita', t);
    execute format('drop policy if exists %I on public.%I', t || '_nao_apaga', t);
    execute format('create policy %I on public.%I as restrictive for delete using (false)', t || '_nao_apaga', t);
  end loop;
end $$;

-- Presença: cada um só escreve a própria. Sem isto, uma pessoa apagava a dos
-- outros e furava o limite de acessos do plano.
do $$
declare c text; regra text := '(user_key in (tenant_id::text || ''::'' || (select public.a1_ator())::text, tenant_id::text || ''::'' || (select public.a1_usuario())::text))';
begin
  foreach c in array array['insert', 'update', 'delete'] loop
    execute format('drop policy if exists %I on public.a1_presence', 'a1_presence_propria_' || c);
    execute format('create policy %I on public.a1_presence as restrictive for %s %s', 'a1_presence_propria_' || c, c,
      case c when 'insert' then 'with check ' || regra when 'update' then 'using ' || regra || ' with check ' || regra
             else 'using ' || regra end);
  end loop;
end $$;

-- ── 4. Processos: apagar é do gestor; Registro também respeita a carteira ───
drop policy if exists a1_cases_apagar_gestor on a1_cases;
create policy a1_cases_apagar_gestor on a1_cases as restrictive for delete
  using ((select a1_perm('gerente')));

-- "Corretor e analista enxergam apenas o que está vinculado a eles" valia para
-- Leads e Repasse; o Registro tinha ficado de fora.
do $$
declare c text; regra text := '(coalesce(module_key, '''') <> ''registro'' or not (select public.a1_ator_so_ve_o_seu())
  or analista_id = (select public.a1_ator())
  or exists (select 1 from public.a1_partners p where p.id = (select public.a1_ator()) and p.tenant_id = a1_cases.tenant_id
      and lower(btrim(p.name)) in (lower(btrim(coalesce(a1_cases.broker_name, ''''))), lower(btrim(coalesce(a1_cases.manager_name, ''''))))))';
begin
  foreach c in array array['select', 'update'] loop
    execute format('drop policy if exists %I on public.a1_cases', 'a1_cases_registro_carteira_' || c);
    execute format('create policy %I on public.a1_cases as restrictive for %s using %s%s', 'a1_cases_registro_carteira_' || c, c, regra,
      case c when 'update' then ' with check ' || regra else '' end);
  end loop;
end $$;

-- ── 5. Documentos: a mesma visibilidade do processo ─────────────────────────
-- Antes bastava ser do cliente: um corretor listava a pasta inteira. Caminhos:
--   {cliente}/{processo}/...            Repasse e Registro
--   {cliente}/pre-analise/{id}/...      {cliente}/comercial/{id}/...
--   {cliente}/locacao/...
-- INVOKER de propósito: os exists respeitam o RLS de quem está pedindo.
create or replace function a1_doc_visivel(p_nome text)
returns boolean language plpgsql stable security invoker
set search_path = public, extensions, pg_temp as $$
declare v text[] := string_to_array(coalesce(p_nome, ''), '/'); u constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if a1_tenant() is null or v[1] is distinct from a1_tenant()::text then return false; end if;
  if a1_e_gestor() then return true; end if;
  if v[2] ~ u then return exists (select 1 from a1_cases c where c.id = v[2]::uuid); end if;
  if v[2] = 'pre-analise' and v[3] ~ u then return exists (select 1 from a1_pre_analises x where x.id = v[3]::uuid); end if;
  if v[2] = 'comercial' and v[3] ~ u then return exists (select 1 from a1_comerciais x where x.id = v[3]::uuid); end if;
  if v[2] = 'locacao' then return a1_lc_pode(); end if;
  return false;
end $$;
grant execute on function a1_doc_visivel(text) to anon, authenticated;

do $$
declare c text;
begin
  if to_regclass('storage.objects') is null then return; end if;
  foreach c in array array['select', 'insert', 'update', 'delete'] loop
    execute format('drop policy if exists %I on storage.objects', 'case_documents_do_processo_' || c);
    execute format('create policy %I on storage.objects as restrictive for %s %s', 'case_documents_do_processo_' || c, c,
      case c when 'insert' then 'with check (bucket_id <> ''case-documents'' or public.a1_doc_visivel(name))'
             when 'update' then 'using (bucket_id <> ''case-documents'' or public.a1_doc_visivel(name)) with check (bucket_id <> ''case-documents'' or public.a1_doc_visivel(name))'
             else 'using (bucket_id <> ''case-documents'' or public.a1_doc_visivel(name))' end);
  end loop;
end $$;

-- ── 6. Login: limite de tentativas ──────────────────────────────────────────
-- 10 erros em 15 minutos por pessoa e origem; 30 por pessoa somando todas as
-- origens. Só erro conta, e acertar limpa. A chave leva a origem para um
-- estranho não conseguir travar o login de alguém com facilidade.
create table if not exists a1_login_tentativas (
  chave text not null,
  origem text not null default '',
  em timestamptz not null default now()
);
create index if not exists a1_login_tentativas_chave on a1_login_tentativas (chave, em);
alter table a1_login_tentativas enable row level security;
revoke all on a1_login_tentativas from public, anon, authenticated;

create or replace function a1_login_origem()
returns text language sql stable set search_path = public, pg_temp as $$
  select left(coalesce(h->>'cf-connecting-ip', split_part(coalesce(h->>'x-forwarded-for', ''), ',', 1), ''), 64)
    from (select nullif(current_setting('request.headers', true), '')::json as h) x;
$$;
create or replace function a1_login_travado(p_chave text)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select count(*) >= 30 or count(*) filter (where origem = coalesce(a1_login_origem(), '')) >= 10
    from a1_login_tentativas where chave = p_chave and em > now() - interval '15 minutes';
$$;
create or replace function a1_login_errou(p_chave text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from a1_login_tentativas where em < now() - interval '1 day';
  insert into a1_login_tentativas (chave, origem) values (left(p_chave, 160), coalesce(a1_login_origem(), ''));
end $$;
revoke all on function a1_login_origem() from public, anon, authenticated;
revoke all on function a1_login_travado(text) from public, anon, authenticated;
revoke all on function a1_login_errou(text) from public, anon, authenticated;

-- As duas entradas são as mesmas de produção; mudou só o que está marcado.
create or replace function a1_login(p_tenant_slug text, p_cpf text, p_password text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_tenant a1_tenants%rowtype;
  v_user   a1_users%rowtype;
  v_token  text;
  v_online int;
  v_chave  text := 'g|' || lower(coalesce(p_tenant_slug, '')) || '|' || coalesce(p_cpf, ''); -- novo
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

-- ── 7. Nome do parceiro: só o gestor muda, e corretor ativo não se repete ───
-- A carteira é ligada pelo nome (broker_name). Trocar o próprio nome dava a
-- carteira do colega; e, sem má-fé, fazia a pessoa perder a dela.
-- Os valores padrão são os de produção: sem eles o Postgres recusa a troca.
create or replace function a1_atualizar_meu_perfil(p_nome text, p_email text default null, p_telefone text default null, p_senha text default null)
returns boolean language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_partner public.a1_partners%rowtype;
  v_hash text;
begin
  select * into v_partner
  from public.a1_partners
  where id = public.a1_ator()
    and tenant_id = public.a1_tenant()
    and is_active = true
    and approved = true
  limit 1;

  if v_partner.id is null then raise exception 'perfil_nao_autorizado'; end if;
  if nullif(btrim(coalesce(p_nome,'')),'') is null then raise exception 'nome_obrigatorio'; end if;
  -- Mudar só maiúscula ou espaço nas pontas não muda a carteira.
  if lower(btrim(p_nome)) is distinct from lower(btrim(v_partner.name)) then raise exception 'nome_so_o_gestor_altera'; end if;

  if nullif(p_senha,'') is not null then
    if length(p_senha) < 6 then raise exception 'senha_muito_curta'; end if;
    v_hash := crypt(public.a1_senha_interna(p_senha), gen_salt('bf',12));
  end if;

  update public.a1_partners
  set name = btrim(p_nome),
      email = nullif(btrim(coalesce(p_email,'')),''),
      phone = nullif(btrim(coalesce(p_telefone,'')),''),
      password_hash = coalesce(v_hash, password_hash)
  where id = v_partner.id;

  update public.a1_users
  set name = btrim(p_nome),
      email = nullif(btrim(coalesce(p_email,'')),''),
      password_hash = coalesce(v_hash, password_hash)
  where tenant_id = v_partner.tenant_id and cpf = v_partner.cpf and role = 'partner';

  -- Trocou a senha: quem estava dentro com a antiga, em outro aparelho, sai.
  if v_hash is not null then
    delete from public.a1_sessions s using public.a1_users u
     where u.id = s.user_id and u.tenant_id = v_partner.tenant_id and u.cpf = v_partner.cpf
       and s.token is distinct from (public.a1_sessao()).token;
  end if;
  return true;
end $$;

create or replace function a1_corretor_nome_unico()
returns trigger language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
begin
  if new.type = 'corretor' and coalesce(new.is_active, true) and coalesce(new.approved, true)
     and (tg_op = 'INSERT' or new.name is distinct from old.name or new.is_active is distinct from old.is_active
          or new.approved is distinct from old.approved or new.type is distinct from old.type)
     and exists (select 1 from a1_partners p
                  where p.tenant_id = new.tenant_id and p.id <> new.id and p.type = 'corretor'
                    and coalesce(p.is_active, true) and coalesce(p.approved, true)
                    and lower(btrim(p.name)) = lower(btrim(new.name))) then
    raise exception 'Já existe um corretor ativo com o nome "%". Use o nome completo: a carteira de cada um é ligada pelo nome.', btrim(new.name)
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
drop trigger if exists a1_partners_nome_unico on a1_partners;
create trigger a1_partners_nome_unico before insert or update of name, is_active, approved, type on a1_partners
  for each row execute function a1_corretor_nome_unico();

-- ── 8. IndicaSII: o CPF de alguém não abre o painel nem troca o Pix ─────────
-- Indicador já cadastrado só tem os dados atualizados e só recebe o token se
-- informar o e-mail ou o telefone que já estão no cadastro.
do $$ begin
  if to_regclass('public.a1_indicadores') is null then return; end if;
  execute $f$
create or replace function a1_indica_enviar(p_nome text, p_documento text, p_email text, p_telefone text, p_pix text,
  p_empresa text, p_contato_nome text, p_contato_email text, p_contato_fone text, p_cidade text, p_uf text, p_porte text, p_obs text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $b$
declare
  v_doc text;
  v_ind a1_indicadores%rowtype;
  v_dono boolean := true;
  v_fone text := regexp_replace(coalesce(p_telefone, ''), '\D', '', 'g');
begin
  if coalesce(btrim(p_nome),'')    = '' then return json_build_object('error','nome_vazio');    end if;
  if coalesce(btrim(p_empresa),'') = '' then return json_build_object('error','empresa_vazia'); end if;

  v_doc := regexp_replace(coalesce(p_documento,''), '\D', '', 'g');
  if length(v_doc) not in (11, 14) then return json_build_object('error','documento_invalido'); end if;

  select * into v_ind from a1_indicadores where documento = v_doc;
  if not found then
    insert into a1_indicadores (nome, documento, email, telefone, chave_pix)
    values (btrim(p_nome), v_doc,
            nullif(btrim(coalesce(p_email,'')),''),
            nullif(btrim(coalesce(p_telefone,'')),''),
            nullif(btrim(coalesce(p_pix,'')),''))
    returning * into v_ind;
  else
    v_dono := (nullif(btrim(coalesce(v_ind.email, '')), '') is not null
               and lower(btrim(v_ind.email)) = lower(btrim(coalesce(p_email, ''))))
           or (length(v_fone) >= 10
               and right(regexp_replace(coalesce(v_ind.telefone, ''), '\D', '', 'g'), 10) = right(v_fone, 10));
    if v_dono then
      update a1_indicadores set
        email     = coalesce(nullif(btrim(coalesce(p_email,'')),''),    email),
        telefone  = coalesce(nullif(btrim(coalesce(p_telefone,'')),''), telefone),
        chave_pix = coalesce(nullif(btrim(coalesce(p_pix,'')),''),      chave_pix)
      where id = v_ind.id
      returning * into v_ind;
    end if;
  end if;

  if exists (select 1 from a1_indicacoes
              where indicador_id = v_ind.id
                and lower(btrim(empresa)) = lower(btrim(p_empresa))) then
    return json_build_object('error','ja_indicada', 'token', case when v_dono then v_ind.token end);
  end if;

  insert into a1_indicacoes
    (indicador_id, empresa, contato_nome, contato_email, contato_fone, cidade, uf, porte, observacoes)
  values
    (v_ind.id, btrim(p_empresa),
     nullif(btrim(coalesce(p_contato_nome,'')),''),
     nullif(btrim(coalesce(p_contato_email,'')),''),
     nullif(btrim(coalesce(p_contato_fone,'')),''),
     nullif(btrim(coalesce(p_cidade,'')),''),
     nullif(upper(btrim(coalesce(p_uf,''))),''),
     nullif(btrim(coalesce(p_porte,'')),''),
     nullif(btrim(coalesce(p_obs,'')),''));

  return json_build_object('ok', true, 'token', case when v_dono then v_ind.token end,
                           'nome', case when v_dono then v_ind.nome end);
end $b$;
  $f$;
end $$;

-- ── 9. Mural: aviso dirigido a um cliente não aparece para os outros ────────
do $$ begin
  if to_regclass('public.a1_avisos') is null then return; end if;
  drop policy if exists avisos_so_do_cliente on a1_avisos;
  create policy avisos_so_do_cliente on a1_avisos as restrictive for select
    using (cardinality(tenants) = 0 or (select a1_tenant()) = any (tenants));
  -- Quem leu o quê: cada um a sua linha (antes, qualquer visitante lia todas).
  drop policy if exists avisos_lidos_proprio on a1_avisos_lidos;
  create policy avisos_lidos_proprio on a1_avisos_lidos as restrictive for all
    using (user_key like (select a1_tenant())::text || '::%')
    with check (user_key like (select a1_tenant())::text || '::%');
end $$;

-- ── 10. Funções internas fora do alcance de quem não tem sessão ─────────────
-- Função de gatilho não precisa de execute para disparar.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
              and (p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype)
                   or p.proname in ('a1_roleta_proximo', 'a1_ativos', 'a1_semear_esteira_leads')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', f);
    end if;
  end loop;
  -- search_path fixo nas que faltavam (aviso do verificador do Supabase).
  for f in select p.oid::regprocedure from pg_proc p
            where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' and p.proname like 'a1\_%'
              and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')
              and p.proname in ('a1_agenda_toca', 'a1_cob_hoje', 'a1_cob_status_fatura', 'a1_doc_valido', 'a1_fin_grupo_dre',
                'a1_fin_num', 'a1_lc_lancamento_trava', 'a1_sa_passo_agora', 'a1_site_tocar') loop
    execute format('alter function %s set search_path = public, extensions, pg_temp', f);
  end loop;
end $$;

-- TRUNCATE ignora o RLS. A API não o expõe, mas ninguém de fora precisa dele.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- ── 11. Uma ida ao banco para licenças e permissões da tela ─────────────────
-- A abertura do Repasse fazia 27 chamadas só para isto, e cada ida custa uns
-- 130 ms (o banco fica nos EUA). Só reúne as funções que já existem.
create or replace function a1_acessos_tela(p_modulos text[], p_perms text[])
returns jsonb language sql stable security invoker
set search_path = public, extensions, pg_temp as $$
  select jsonb_build_object(
    'modulos', (select coalesce(jsonb_object_agg(k, a1_has_module(k)), '{}'::jsonb)
                  from (select distinct x k from unnest(p_modulos[1:40]) x where x is not null) m),
    'perms',   (select coalesce(jsonb_object_agg(k, a1_perm(k)), '{}'::jsonb)
                  from (select distinct x k from unnest(p_perms[1:40]) x where x is not null) p));
$$;
grant execute on function a1_acessos_tela(text[], text[]) to anon, authenticated;

-- A política da própria sessão relia o cabeçalho a cada linha.
do $$ begin
  if exists (select 1 from pg_policies where tablename = 'a1_sessions' and policyname = 'a1_sessions_propria') then
    alter policy a1_sessions_propria on a1_sessions
      using (token = (select nullif(current_setting('request.headers', true), '')::json ->> 'x-session-token'));
  end if;
end $$;

-- ── 12. Índices repetidos (cada gravação atualizava os dois) ────────────────
drop index if exists a1_comerciais_resumo_idx;     -- igual a idx_co_tenant_sit
drop index if exists a1_pre_analises_resumo_idx;   -- igual a idx_pa_tenant_sit
drop index if exists idx_cases_cpf;                -- contido em idx_a1_cases_tenant_cpf

-- ── 13. Contas do sistema: parceiro não edita a1_users ──────────────────────
-- A política deixava cada um alterar a própria linha inteira, inclusive o CPF,
-- que é a ligação com o cadastro de parceiro: trocar o CPF era virar outra
-- pessoa. O perfil do parceiro é salvo por a1_atualizar_meu_perfil, que não
-- passa por aqui.
drop policy if exists a1_users_editar_gestor on a1_users;
create policy a1_users_editar_gestor on a1_users as restrictive for update
  using ((select a1_e_gestor())) with check ((select a1_e_gestor()));

-- ── 14. Formulários do site ─────────────────────────────────────────────────
-- /contato manda source 'contato' e a regra só aceitava 'landing': toda
-- mensagem da página era recusada. E um limite por origem, para um robô não
-- encher a caixa: 6 por hora de cada endereço, 200 por hora no total.
do $$ begin
  if to_regclass('public.a1_leads') is null then return; end if;
  drop policy if exists leads_public_insert on a1_leads;
  create policy leads_public_insert on a1_leads for insert to anon, authenticated
    with check (source in ('landing', 'contato')
      and name is not null and length(btrim(name)) between 2 and 200
      and email is not null and length(btrim(email)) between 5 and 200 and email like '%@%.%'
      and coalesce(length(message), 0) <= 4000 and coalesce(length(company), 0) <= 200
      and coalesce(length(phone), 0) <= 40 and coalesce(length(segment), 0) <= 200 and coalesce(length(volume), 0) <= 200
      and notes is null);
end $$;
create or replace function a1_leads_limite()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if current_setting('role', true) not in ('anon', 'authenticated') then return new; end if;
  if (select count(*) from a1_login_tentativas where chave = 'site' and em > now() - interval '1 hour') >= 200
     or (select count(*) from a1_login_tentativas where chave = 'site' and origem = coalesce(a1_login_origem(), '')
            and em > now() - interval '1 hour') >= 6 then
    raise exception 'muitos_envios' using errcode = 'check_violation';
  end if;
  perform a1_login_errou('site');
  return new;
end $$;
revoke all on function a1_leads_limite() from public, anon, authenticated;
do $$ begin
  if to_regclass('public.a1_leads') is null then return; end if;
  drop trigger if exists a1_leads_limite_t on a1_leads;
  create trigger a1_leads_limite_t before insert on a1_leads for each row execute function a1_leads_limite();
end $$;

-- ── 15. Pré-cadastro grava a senha com bcrypt ───────────────────────────────
-- Era sha256 sem sal até o primeiro login. Só muda a linha do password_hash.
do $$ begin
  if to_regclass('public.a1_precad_links') is null then return; end if;
  execute $f$
create or replace function a1_precad_enviar(p_token text, p_nome text, p_cpf text, p_email text, p_fone text, p_senha text)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $b$
declare
  l     a1_precad_links%rowtype;
  v_cpf text;
begin
  select * into l from a1_precad_links where token = p_token;
  if not found or l.revoked or l.expires_at < now() then
    return json_build_object('error','link_invalido');
  end if;

  if coalesce(btrim(p_nome),'') = '' then return json_build_object('error','nome_vazio'); end if;

  v_cpf := regexp_replace(coalesce(p_cpf,''), '\D', '', 'g');
  if length(v_cpf) <> 11 then return json_build_object('error','cpf_invalido'); end if;
  if length(coalesce(p_senha,'')) < 6 then return json_build_object('error','senha_curta'); end if;

  if exists (select 1 from a1_partners where tenant_id = l.tenant_id and cpf = v_cpf) then
    return json_build_object('error','cpf_duplicado');
  end if;

  insert into a1_partners
    (tenant_id, type, name, cpf, email, phone, password_hash, is_active, approved, permissions, extra)
  values
    (l.tenant_id, 'corretor', btrim(p_nome), v_cpf, nullif(btrim(coalesce(p_email,'')),''),
     nullif(btrim(coalesce(p_fone,'')),''),
     crypt(a1_senha_interna(p_senha), gen_salt('bf', 12)),
     true,
     false,                                   -- SEM acesso até o gestor validar
     '{}'::jsonb,
     jsonb_build_object(
       'origem','pre-cadastro',
       'imobiliaria_id',   l.imobiliaria_id,
       'imobiliaria_nome', l.imobiliaria_nome,
       'enviado_em',       now()
     ));

  update a1_precad_links set usos = usos + 1 where token = p_token;
  return json_build_object('ok', true);
end $b$;
  $f$;
end $$;

-- ── 16. Políticas que chamavam a mesma função em cada linha ─────────────────
-- a1_unidades levava 408 ms em média: cada unidade refazia a pergunta "de que
-- cliente é a sessão?". Com (select ...) o banco pergunta uma vez por consulta.
-- A condição é a mesma; só muda quantas vezes é avaliada.
do $$
declare p record; q text; c text;
  alvo constant text := '\y(a1_(?:tenant|disp_pode|tem_modulo|e_gestor|perm|ator)\((?:''[^'']*''::text)?\))';
begin
  for p in select * from pg_policies
            where schemaname = 'public'
              and coalesce(qual, '') || coalesce(with_check, '') ~ alvo
              and coalesce(qual, '') || coalesce(with_check, '') !~* 'select a1_' loop
    q := regexp_replace(p.qual, alvo, '(select \1)', 'g');
    c := regexp_replace(p.with_check, alvo, '(select \1)', 'g');
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || case when q is not null then ' using (' || q || ')' else '' end
      || case when c is not null then ' with check (' || c || ')' else '' end;
  end loop;
end $$;

-- Leads: gestor vê todas as etapas; não precisa perguntar lead por lead.
do $$
declare p record; regra text;
begin
  for p in select policyname, cmd from pg_policies
            where schemaname = 'public' and tablename = 'a1_cases' and policyname like 'a1\_crm\_etapas\_%' loop
    regra := format('(module_key is distinct from ''crm'' or (select a1_e_gestor()) or a1_crm_etapa_permitida(stage_id, %s))',
                    case p.cmd when 'SELECT' then 'false' else 'true' end);
    execute format('alter policy %I on public.a1_cases ', p.policyname)
      || case p.cmd when 'INSERT' then 'with check ' || regra
                    when 'UPDATE' then 'using ' || regra || ' with check ' || regra
                    else 'using ' || regra end;
  end loop;
end $$;

commit;

-- ── 17. Registro de execuções da agenda: guarda 3 dias ──────────────────────
-- A fila da ELIA roda a cada 10 segundos e cada execução deixa uma linha: eram
-- 291 mil linhas e 355 MB. Fora da transação: só existe onde há pg_cron.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('a1-limpa-agenda', '23 6 * * *',
      $j$delete from cron.job_run_details where start_time < now() - interval '3 days'$j$);
  end if;
end $$;

-- COMO CONFERIR
--   select count(*) from a1_events where type = 'stage_change' and created_at > now() - interval '1 day';
--   (mover um cartão no Repasse e ver a linha nascer)
