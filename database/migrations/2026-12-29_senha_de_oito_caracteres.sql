-- =============================================================================
-- SENHA NOVA: 8 CARACTERES TAMBÉM NO BANCO
-- =============================================================================
-- POR QUE EXISTE
--   Todas as telas pedem senha de 8 caracteres ou mais, e o banco confere isso na
--   recuperação de senha e no cadastro pelo site. Faltavam duas funções, que ainda
--   aceitavam 6 de quem chamasse a API direto: a de Meu perfil e a do link de
--   pré-cadastro de corretor.
--
-- O QUE MUDA
--   Uma linha em cada função: de 6 para 8. O resto é a cópia da versão em uso
--   (2026-12-23_revisao_seguranca.sql).
--
-- O QUE NÃO MUDA
--   Senha que já existe continua valendo, mesmo curta: o login não olha tamanho.
--   Nenhum dado é alterado, e quem pode chamar cada função é o mesmo de antes.
--
-- Não depende da tela nem ela dele: pode rodar antes ou depois de publicar.
-- PODE RODAR DE NOVO sem problema.
-- =============================================================================
begin;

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
    if length(p_senha) < 8 then raise exception 'senha_muito_curta'; end if;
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
  if length(coalesce(p_senha,'')) < 8 then return json_build_object('error','senha_curta'); end if;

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

commit;

-- =============================================================================
-- COMO CONFERIR
--   select proname, prosrc like '%< 8 then%' as pede_oito
--     from pg_proc where proname in ('a1_atualizar_meu_perfil', 'a1_precad_enviar');   -- t e t
-- Prova: testes/sql/prova-revisao-seguranca.sql
-- =============================================================================
