-- ════════════════════════════════════════════════════════════════════════════
-- ESQUECI A SENHA: SEM E-MAIL CONFIRMADO, VALE O DO CADASTRO
--
-- POR QUE ESTE ARQUIVO EXISTE
--   O link só saía para o e-mail que a pessoa tivesse confirmado em Segurança da
--   conta. Ninguém confirmou, então pedir o link não mandava nada a ninguém, e a
--   tela, que não pode dizer isso, parecia quebrada.
--
-- O QUE ELE FAZ
--   1. a1_acesso_email: para onde vai o link. O confirmado primeiro; sem ele, o do
--      cadastro, desde que seja um endereço válido e só desta pessoa na empresa
--      (caixa dividida deixaria um trocar a senha do outro).
--   2. Quem troca a senha por um link do cadastro fica com aquele e-mail
--      confirmado: abriu o link, a caixa é dela.
--   3. Segurança da conta passa a dizer para onde o link iria.
--
-- O RISCO QUE ISTO ACEITA
--   Endereço digitado errado no cadastro recebe o link, se alguém pedir com o CPF
--   e a empresa certos. Quem escreve esse campo é o gestor ou a própria pessoa, e os
--   dois já podem trocar a senha hoje. Quem tem 2FA continua precisando do código.
--
-- O QUE ELE NÃO MUDA
--   Nenhuma senha, sessão ou cadastro, nenhum login. Limites de pedido, validade do
--   link e resposta igual para todos seguem os mesmos.
--
-- ORDEM: depois de 2026-12-24_senha_e_2fa.sql e antes da tela.
-- Idempotente. Como conferir, no fim.
-- ════════════════════════════════════════════════════════════════════════════

begin;

create or replace function public.a1_acesso_email(p_tenant uuid, p_cpf text)
returns text language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(
    (select a.email from a1_acesso a where a.tenant_id = p_tenant and a.cpf = p_cpf),
    (select c.e from (
        select lower(btrim(u.email)) as e, 0 as o from a1_users u
         where u.tenant_id = p_tenant and u.cpf = p_cpf and u.role <> 'partner' and u.is_active
        union all
        select lower(btrim(p.email)), 1 from a1_partners p
         where p.tenant_id = p_tenant and p.cpf = p_cpf and p.is_active and p.approved
      ) c
      where length(c.e) <= 200 and c.e ~ '^[^@[:space:]<>",;]+@[^@[:space:]<>",;]+\.[a-z0-9-]{2,}$'
        and not exists (select 1 from a1_partners o where o.tenant_id = p_tenant and o.cpf is distinct from p_cpf and lower(btrim(o.email)) = c.e)
        and not exists (select 1 from a1_users o where o.tenant_id = p_tenant and o.cpf is distinct from p_cpf and lower(btrim(o.email)) = c.e)
        and not exists (select 1 from a1_acesso o where o.tenant_id = p_tenant and o.cpf <> p_cpf and o.email = c.e)
      order by c.o limit 1));
$$;

create or replace function public.a1_senha_pedir(p_slug text, p_cpf text, p_origem text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_t uuid; v_email text; v_p record; v_token text := encode(gen_random_bytes(32), 'hex');
  v_o text := 'r|' || left(coalesce(p_origem, ''), 100); v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
begin
  if (select count(*) >= 10 from a1_login_tentativas where chave = v_o and em > now() - interval '1 hour') then
    return json_build_object('enviar', false, 'motivo', 'origem');
  end if;
  perform a1_login_errou(v_o);
  delete from a1_acesso_codigos where criado_em < now() - interval '7 days';
  select id into v_t from a1_tenants where slug = lower(btrim(coalesce(p_slug, '')));
  v_email := a1_acesso_email(v_t, v_cpf);
  if v_email is null then return json_build_object('enviar', false, 'motivo', 'sem_email'); end if;
  select * into v_p from a1_acesso_pessoa(v_t, v_cpf);
  if v_p.nome is null then return json_build_object('enviar', false, 'motivo', 'sem_acesso'); end if;
  perform pg_advisory_xact_lock(hashtext('a1-acesso:' || v_t || v_cpf));
  if (select count(*) >= 6 or count(*) filter (where criado_em > now() - interval '1 hour') >= 3 from a1_acesso_codigos
       where tenant_id = v_t and cpf = v_cpf and tipo = 'senha' and criado_em > now() - interval '1 day') or not a1_acesso_cota() then
    return json_build_object('enviar', false, 'motivo', 'limite');
  end if;
  update a1_acesso_codigos set usado_em = now() where tenant_id = v_t and cpf = v_cpf and tipo = 'senha' and usado_em is null;
  insert into a1_acesso_codigos (hash, tenant_id, cpf, tipo, email, expira_em)
  values (a1_acesso_hash(v_token), v_t, v_cpf, 'senha', v_email, now() + interval '30 minutes');
  return json_build_object('enviar', true, 'token', v_token, 'email', v_email, 'nome', v_p.nome, 'empresa', v_p.empresa, 'slug', v_p.slug);
end $$;

create or replace function public.a1_senha_do_link(p_token text)
returns public.a1_acesso_codigos language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select c.* from a1_acesso_codigos c
   where c.hash = a1_acesso_hash(p_token) and c.tipo = 'senha' and c.usado_em is null and c.expira_em > now()
     and c.email = a1_acesso_email(c.tenant_id, c.cpf);
$$;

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
  -- Abriu o link que foi para o e-mail do cadastro: a caixa é da pessoa, então
  -- ele passa a ser o confirmado. Quem já tinha um confirmado fica com o dele.
  insert into a1_acesso (tenant_id, cpf, email, email_em) values (v_c.tenant_id, v_c.cpf, v_c.email, now())
  on conflict (tenant_id, cpf) do update set email = excluded.email, email_em = now() where a1_acesso.email is null;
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
    'link_para', a1_acesso_email(q.tenant, q.cpf),
    'dois_fatores', v_a.totp is not null, 'desde', v_a.totp_em,
    'reserva', coalesce(cardinality(v_a.reserva), 0), 'exigido', a1_acesso_exigido(q.tenant, q.papel));
end $$;

-- O Supabase dá execute a todo mundo em função nova: aqui só a acesso-conta e as
-- funções daqui chamam. Devolve e-mail.
revoke all on function public.a1_acesso_email(uuid, text) from public, anon, authenticated;

commit;

-- ── COMO CONFERIR ───────────────────────────────────────────────────────────
--   select has_function_privilege('anon', 'a1_acesso_email(uuid,text)', 'execute');   -- false
--   select has_function_privilege('anon', 'a1_senha_pedir(text,text,text)', 'execute');  -- false
--   Depois de pedir um link na tela de login:
--   select tipo, ok, erro, em from a1_email_envios order by em desc limit 5;
--
-- PARA DESFAZER: rodar de novo a1_senha_pedir, a1_senha_do_link, a1_senha_trocar e
-- a1_acesso_meu de 2026-12-24_senha_e_2fa.sql.
