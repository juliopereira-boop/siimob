-- =============================================================================
-- PROVA DA SENHA RECUPERÁVEL E DO 2FA (2026-12-24_senha_e_2fa.sql e
-- 2026-12-28_recuperar_senha_pelo_cadastro.sql)
--
-- A tela roda como anon com o token no cabeçalho; a Edge Function acesso-conta,
-- como service_role. Pessoas da prova da revisão: Ana (corretora) e o gestor.
-- Desfaz tudo no fim.
-- =============================================================================
\set ON_ERROR_STOP on
\set T1 11111111-1111-1111-1111-111111111111
truncate prova;
begin;
update a1_tenants set status = 'active', max_users = 50 where id = :'T1';
update a1_partners set name = 'Ana', is_active = true, approved = true, type = 'corretor', email = 'cadastro@x.com', cpf = '11111111111',
  password_hash = a1_senha_interna('senha-da-ana') where id = 'b0000000-0000-0000-0000-000000000001';
delete from a1_sessions where tenant_id = :'T1';
delete from a1_users where tenant_id = :'T1' and cpf in ('11111111111', '90000000001', '90000000002', '90000000003');
insert into a1_users (id, tenant_id, name, cpf, password_hash, role, is_active) values
  ('ac000000-0000-0000-0000-000000000001', :'T1', 'Dona',  '90000000001', a1_senha_interna('senha-dona'),  'owner', true),
  ('ac000000-0000-0000-0000-000000000002', :'T1', 'Admin', '90000000002', a1_senha_interna('senha-admin'), 'admin', true);
delete from a1_login_tentativas; delete from a1_presence;
create temp table v (k text primary key, j json);
grant all on v to anon, service_role;
create function slug() returns text language sql stable security definer as $$ select slug from a1_tenants where id = '11111111-1111-1111-1111-111111111111' $$;
create function g(p text) returns json language sql volatile as $$ select j from v where k = p $$;
create function poe(p text, pj json) returns json language sql as $$ insert into v values (p, pj) on conflict (k) do update set j = excluded.j returning j $$;
create function sessao(t text) returns void language sql as $$ select set_config('request.headers', case when t is null then '{"x-forwarded-for":"1.1.1.1"}' else json_build_object('x-session-token', t, 'x-forwarded-for', '1.1.1.1')::text end, true) $$;
-- O app autenticador: código do segredo daqui a n passos.
create function app(hex text, n int default 0) returns text language sql security definer as $$ select a1_sa_totp_codigo(decode(hex, 'hex'), a1_sa_passo_agora() + n) $$;
create function login_ana(p_cod text default null, s text default 'senha-da-ana') returns json language sql as
  $$ select case when p_cod is null then a1_partner_login(slug(), '11111111111', s) else a1_login_2fa(slug(), '11111111111', s, p_cod, true) end $$;
create function login_dona(p_cod text default null, s text default 'senha-dona') returns json language sql as
  $$ select case when p_cod is null then a1_login(slug(), '90000000001', s) else a1_login_2fa(slug(), '90000000001', s, p_cod, false) end $$;
-- Zera a janela do anti-reuso: no teste o relógio não anda.
create function anda() returns void language sql security definer as $$ update a1_acesso set totp_passo = 0 $$;
create function limpa() returns void language sql security definer as $$ delete from a1_login_tentativas $$;
create function sessoes(p text) returns bigint language sql security definer as
  $$ select count(*) from a1_sessions s join a1_users u on u.id = s.user_id where u.cpf = p and u.tenant_id = '11111111-1111-1111-1111-111111111111' $$;
\o /dev/null

-- ── Ninguém sente a mudança ──────────────────────────────────────────────────
set local role anon; select sessao(null);
select checa('Sem 2FA, o parceiro entra como sempre', poe('ana', login_ana())->>'token' is not null and g('ana')->>'name' = 'Ana', g('ana')::text);
select checa('E o gestor também', poe('dona', login_dona())->>'token' is not null and g('dona')->>'role' = 'owner', g('dona')::text);
select checa('Senha errada segue recusada', login_ana(null, 'x')->>'error' = 'invalid_credentials');
select checa('Código sobrando não atrapalha quem não tem 2FA', login_ana('123456')->>'token' is not null);
select checa('A chave pública não lê as tabelas', tenta('select 1 from a1_acesso') is not null and tenta('select 1 from a1_acesso_codigos') is not null
  and tenta('select 1 from a1_acesso_regra') is not null and tenta('select 1 from a1_acesso_log') is not null and tenta('select 1 from a1_email_envios') is not null);
select checa('Nem chama o que devolve segredo de e-mail', tenta($$select a1_senha_pedir('x','1','1')$$) like '%permission%'
  and tenta($$select a1_senha_trocar('x','12345678')$$) like '%permission%' and tenta($$select a1_email_pedir('a@b.co','x')$$) like '%permission%'
  and tenta($$select a1_email_confirmar('1')$$) like '%permission%' and tenta($$select a1_sa_2fa_remover('11111111-1111-1111-1111-111111111111','1')$$) like '%permission%');
select checa('Nem as peças internas', tenta($$select a1_2fa_conferir('11111111-1111-1111-1111-111111111111','1','1')$$) like '%permission%'
  and tenta($$select a1_2fa_apagar('11111111-1111-1111-1111-111111111111','1','1')$$) like '%permission%'
  and tenta($$select a1_2fa_gerar_reserva('11111111-1111-1111-1111-111111111111','1')$$) like '%permission%'
  and tenta($$select * from a1_acesso_quem(null)$$) like '%permission%'
  and tenta($$select a1_acesso_email('11111111-1111-1111-1111-111111111111','1')$$) like '%permission%');
select checa('Sem sessão, Minha conta não responde', a1_acesso_meu()->>'error' = 'sem_sessao');

-- ── E-mail de recuperação ────────────────────────────────────────────────────
select sessao(g('ana')->>'token');
select checa('Minha conta sugere o e-mail do cadastro, sem dar por confirmado',
  a1_acesso_meu()->>'sugestao' = 'cadastro@x.com' and a1_acesso_meu()->>'link_para' = 'cadastro@x.com' and a1_acesso_meu()->>'email' is null and (a1_acesso_meu()->>'dois_fatores') = 'false');
reset role; set local role service_role;
select checa('Pedir o código exige a senha', a1_email_pedir('ana@x.com', 'errada')->>'error' = 'senha_incorreta');
select checa('E um e-mail de verdade', a1_email_pedir('ana@x', 'senha-da-ana')->>'error' = 'email_invalido'
  and a1_email_pedir('ana@x.com,outro@y.com', 'senha-da-ana')->>'error' = 'email_invalido'
  and a1_email_pedir(E'ana@x.com\nBcc: z@z.com', 'senha-da-ana')->>'error' = 'email_invalido');
select checa('O código sai com seis dígitos', poe('cod', a1_email_pedir(' Ana@X.com ', 'senha-da-ana'))->>'codigo' ~ '^\d{6}$' and g('cod')->>'email' = 'ana@x.com', g('cod')::text);
select checa('Código errado é recusado', a1_email_confirmar(lpad((((g('cod')->>'codigo')::int + 1) % 1000000)::text, 6, '0'))->>'error' = 'codigo_errado');
select checa('O certo confirma', a1_email_confirmar(g('cod')->>'codigo')->>'email' = 'ana@x.com');
select checa('E vale uma vez só', a1_email_confirmar(g('cod')->>'codigo')->>'error' = 'codigo_vencido');
select poe('cod', a1_email_pedir('outro@x.com', 'senha-da-ana'));
select a1_email_confirmar('x') from generate_series(1, 5);
select checa('Cinco erros matam o código, mesmo o certo', a1_email_confirmar(g('cod')->>'codigo')->>'error' = 'codigo_vencido');
reset role; set local role anon;
select checa('O e-mail antigo continua até o novo ser confirmado', a1_acesso_meu()->>'email' = 'ana@x.com');
reset role; set local role service_role;
select a1_email_pedir('outro@x.com', 'senha-da-ana') from generate_series(1, 3);
select checa('Cinco envios por dia por pessoa', a1_email_pedir('outro@x.com', 'senha-da-ana')->>'error' = 'limite_de_envios');

-- ── Esqueci a senha ──────────────────────────────────────────────────────────
select sessao(null);
select checa('Quem não existe não recebe nada', a1_senha_pedir(slug(), '99999999999', 'o2')->>'enviar' = 'false' and a1_senha_pedir('nao-existe', '11111111111', 'o2')->>'enviar' = 'false');
select checa('Quem confirmou recebe o link', poe('l1', a1_senha_pedir(slug(), '111.111.111-11', 'o2'))->>'email' = 'ana@x.com' and length(g('l1')->>'token') = 64, g('l1')::text);
-- Antes de qualquer link bom, de propósito: na primeira chamada da conexão, o
-- caminho do link ruim quebrava, e depois de um bom ele passava.
set role anon;
select checa('Link inventado, na primeira chamada da conexão', a1_senha_link('chute')->>'error' = 'link_vencido');
set role service_role;
select checa('Um pedido novo mata o link anterior', poe('l2', a1_senha_pedir(slug(), '11111111111', 'o2'))->>'enviar' = 'true' and a1_senha_trocar(g('l1')->>'token', 'nova-senha-1')->>'error' = 'link_vencido');
reset role; set local role anon;
select checa('A tela sabe de quem é o link', a1_senha_link(g('l2')->>'token')->>'nome' = 'Ana' and a1_senha_link('chute')->>'error' = 'link_vencido');
reset role;
select checa('O banco não guarda o link, só o hash', not exists (select 1 from a1_acesso_codigos where hash = g('l2')->>'token'));
insert into a1_sessions (token, tenant_id, user_id, role, origem) select 'tk-suporte', tenant_id, id, 'partner', 'suporte' from a1_users where cpf = '11111111111' and tenant_id = :'T1';
set local role service_role;
select checa('Senha curta ou igual ao CPF não passa, e o link continua valendo', a1_senha_trocar(g('l2')->>'token', '1234567')->>'error' = 'senha_curta'
  and a1_senha_trocar(g('l2')->>'token', '111.111.111-11')->>'error' = 'senha_igual_cpf');
select checa('Troca a senha', a1_senha_trocar(g('l2')->>'token', 'nova-senha-1')->>'ok' = 'true');
select checa('O link vale uma vez só', a1_senha_trocar(g('l2')->>'token', 'nova-senha-2')->>'error' = 'link_vencido');
select checa('As sessões abertas caem; a do suporte fica', sessoes('11111111111') = 1);
reset role; set local role anon;
select checa('A senha nova entra e a antiga não', poe('ana', login_ana(null, 'nova-senha-1'))->>'token' is not null and login_ana()->>'error' = 'invalid_credentials');
reset role;
select checa('A senha fica em bcrypt, igual no cadastro e na sombra', (select p.password_hash = u.password_hash and p.password_hash like '$2%'
  from a1_partners p join a1_users u using (tenant_id, cpf) where p.id = 'b0000000-0000-0000-0000-000000000001'));
select checa('Ninguém mais teve a senha mexida', (select password_hash from a1_users where cpf = '90000000002') = a1_senha_interna('senha-admin'));
set local role service_role;
select poe('l3', a1_senha_pedir(slug(), '11111111111', 'o3'));
select checa('Três links por hora por pessoa', g('l3')->>'enviar' = 'true' and a1_senha_pedir(slug(), '11111111111', 'o3')->>'motivo' = 'limite');
select a1_senha_pedir(slug(), '99999999999', 'o4') from generate_series(1, 10);
select checa('Dez pedidos por hora por origem', a1_senha_pedir(slug(), '11111111111', 'o4')->>'motivo' = 'origem');
reset role; update a1_partners set is_active = false where id = 'b0000000-0000-0000-0000-000000000001'; set local role service_role;
select checa('Quem foi desligado não volta pelo link', a1_senha_trocar(g('l3')->>'token', 'nova-senha-3')->>'error' = 'link_vencido');
reset role; update a1_partners set is_active = true where id = 'b0000000-0000-0000-0000-000000000001';
update a1_acesso_codigos set expira_em = now() - interval '1 second' where tipo = 'senha' and usado_em is null; set local role service_role;
select checa('Link vencido não troca', a1_senha_trocar(g('l3')->>'token', 'nova-senha-3')->>'error' = 'link_vencido');
reset role; update a1_acesso_codigos set criado_em = criado_em - interval '2 days';

-- ── Ligar o 2FA ──────────────────────────────────────────────────────────────
select sessao('tk-suporte'); set local role anon;
select checa('O suporte não mexe no acesso da pessoa', a1_2fa_iniciar('nova-senha-1')->>'error' = 'sessao_de_suporte');
select poe('ana2', login_ana(null, 'nova-senha-1'));
select sessao(g('ana')->>'token');
select checa('Ligar exige a senha', a1_2fa_iniciar('errada')->>'error' = 'senha_incorreta');
select checa('Começa e devolve o segredo', poe('seg', a1_2fa_iniciar('nova-senha-1'))->>'segredo' ~ '^[0-9a-f]{40}$');
select checa('Antes de confirmar, nada muda no login', login_ana(null, 'nova-senha-1')->>'token' is not null);
select checa('Código errado não liga', a1_2fa_confirmar('000')->>'error' = '2fa_codigo' and a1_acesso_meu()->>'dois_fatores' = 'false');
select checa('O código do app liga e entrega dez de reserva', json_array_length(poe('res', a1_2fa_confirmar(app(g('seg')->>'segredo')))->'reserva') = 10, g('res')::text);
select checa('Derruba as outras sessões da pessoa e mantém esta', sessoes('11111111111') = 2 and a1_acesso_meu()->>'dois_fatores' = 'true');
select checa('Começar de novo com ele ligado não troca o segredo', a1_2fa_iniciar('nova-senha-1')->>'error' = 'ja_ligado');

-- ── Entrar com 2FA ───────────────────────────────────────────────────────────
select sessao(null);
select checa('Só a senha não entra mais', login_ana(null, 'nova-senha-1')->>'error' = '2fa' and login_ana(null, 'nova-senha-1')->>'token' is null);
select checa('Nem pelo login de gestor, que acha o usuário-sombra', a1_login(slug(), '11111111111', 'nova-senha-1')->>'error' = '2fa');
select checa('Senha errada não revela que há 2FA', login_ana(null, 'x')->>'error' = 'invalid_credentials');
select checa('O código que ligou não serve de novo', login_ana(app(g('seg')->>'segredo'), 'nova-senha-1')->>'error' = '2fa_codigo');
select anda();
select checa('Senha e código entram', login_ana(app(g('seg')->>'segredo'), 'nova-senha-1')->>'token' is not null);
select checa('O mesmo código não entra duas vezes', login_ana(app(g('seg')->>'segredo'), 'nova-senha-1')->>'error' = '2fa_codigo');
select checa('Código de reserva entra', login_ana(upper(g('res')->'reserva'->>0), 'nova-senha-1')->>'token' is not null);
select checa('E é gasto', login_ana(g('res')->'reserva'->>0, 'nova-senha-1')->>'error' = '2fa_codigo');
select login_ana('000000', 'nova-senha-1') from generate_series(1, 5); select anda();
select checa('Cinco erros travam, mesmo com o código certo', login_ana(app(g('seg')->>'segredo'), 'nova-senha-1')->>'error' = '2fa_bloqueado');
select limpa(); reset role;
insert into a1_login_tentativas (chave, em) select '2|11111111-1111-1111-1111-111111111111|11111111111', now() - interval '3 hours' from generate_series(1, 30);
set local role anon;
select checa('Trinta erros no dia travam até o dia seguinte', login_ana(app(g('seg')->>'segredo'), 'nova-senha-1')->>'error' = '2fa_bloqueado');
select limpa();
reset role; set local role service_role;
select poe('l4', a1_senha_pedir(slug(), '11111111111', 'o5'));
select checa('Com 2FA, o link do e-mail sozinho não troca a senha', a1_senha_trocar(g('l4')->>'token', 'nova-senha-4')->>'error' = '2fa_codigo');
reset role; set local role anon;
select checa('E a tela já pede o código', a1_senha_link(g('l4')->>'token')->>'dois_fatores' = 'true');
reset role; set local role service_role;
select checa('Com o código, troca', a1_senha_trocar(g('l4')->>'token', 'nova-senha-4', g('res')->'reserva'->>1)->>'ok' = 'true');
reset role; set local role anon; select anda();
select poe('ana', login_ana(app(g('seg')->>'segredo'), 'nova-senha-4')); select sessao(g('ana')->>'token'); select anda();
select checa('Novos códigos de reserva aposentam os antigos', poe('res2', a1_2fa_novos_codigos('nova-senha-4', app(g('seg')->>'segredo')))->>'ok' = 'true'
  and a1_2fa_novos_codigos('nova-senha-4', g('res')->'reserva'->>2)->>'error' = '2fa_codigo', g('res2')::text);

-- ── A empresa exige ──────────────────────────────────────────────────────────
select checa('Parceiro não vê a equipe nem muda a regra', a1_acesso_equipe()->>'error' = 'sem_permissao' and a1_acesso_regra_salvar('todos')->>'error' = 'sem_permissao'
  and a1_2fa_remover('90000000001')->>'error' = 'sem_permissao');
select sessao(null); select poe('dona', login_dona()); select sessao(g('dona')->>'token');
select checa('O dono vê quem tem 2FA', (select x->>'dois_fatores' = 'true' and x->>'email' = 'true' from json_array_elements(a1_acesso_equipe()->'pessoas') x where x->>'cpf' = '11111111111')
  and a1_acesso_equipe()->>'exigir' = 'ninguem');
select checa('Só gente da empresa aparece', (select count(*) from json_array_elements(a1_acesso_equipe()->'pessoas') x where x->>'nome' = 'Dona') = 1);
select checa('Regra inventada não entra', a1_acesso_regra_salvar('talvez')->>'error' = 'regra_invalida');
select checa('Exige dos gestores', a1_acesso_regra_salvar('gestores')->>'ok' = 'true');
select checa('E a pessoa fica sabendo', a1_acesso_meu()->>'exigido' = 'true');
select checa('Quem já está dentro continua', a1_acesso_equipe()->>'exigir' = 'gestores');
select sessao(null);
select checa('No próximo login a pessoa cadastra antes de entrar', poe('pas', login_dona())->>'error' = '2fa_cadastrar' and g('pas')->>'token' is null and length(g('pas')->>'passe') = 64, g('pas')::text);
select checa('O passe não abre mais nada', a1_acesso_meu()->>'error' = 'sem_sessao' and a1_2fa_iniciar(null, 'inventado')->>'error' = 'passe_vencido');
select checa('Com o passe, cadastra sem sessão', poe('segd', a1_2fa_iniciar(null, g('pas')->>'passe'))->>'ok' = 'true');
select checa('E confirma', json_array_length(a1_2fa_confirmar(app(g('segd')->>'segredo'), g('pas')->>'passe')->'reserva') = 10);
select checa('O mesmo código abre a sessão em seguida', poe('dona', login_dona(app(g('segd')->>'segredo')))->>'token' is not null, g('dona')::text);
select checa('O passe morre depois de usado', a1_2fa_iniciar(null, g('pas')->>'passe')->>'error' = 'passe_vencido');
select sessao(g('dona')->>'token'); select anda();
select checa('Com a empresa exigindo, não dá para desligar', a1_2fa_desligar('senha-dona', app(g('segd')->>'segredo'))->>'error' = 'exigido_pela_empresa');

-- ── Perdeu o celular ─────────────────────────────────────────────────────────
reset role;
update a1_partners set cpf = '11111111112' where id = 'b0000000-0000-0000-0000-000000000001';
set local role anon;
select checa('CPF corrigido no cadastro leva o 2FA junto', a1_partner_login(slug(), '11111111112', 'nova-senha-4')->>'error' = '2fa');
select checa('E os códigos de reserva', a1_login_2fa(slug(), '11111111112', 'nova-senha-4', g('res2')->'reserva'->>0, true)->>'token' is not null);
reset role;
update a1_partners set cpf = '11111111111' where id = 'b0000000-0000-0000-0000-000000000001';
set local role anon;
select checa('O dono não tira o próprio por aqui', a1_2fa_remover('90000000001')->>'error' = 'use_minha_conta');
select checa('O dono tira o da Ana', a1_2fa_remover('11111111111')->>'ok' = 'true' and a1_2fa_remover('11111111111')->>'error' = 'nao_tem');
select checa('E ela volta a entrar só com a senha', login_ana(null, 'nova-senha-4')->>'token' is not null);
select a1_acesso_regra_salvar('ninguem');
select poe('adm', a1_login(slug(), '90000000002', 'senha-admin')); select sessao(g('adm')->>'token');
select checa('Administrador não tira o 2FA do dono', a1_2fa_remover('90000000001')->>'error' = 'so_o_dono');
select sessao(g('dona')->>'token');
select checa('Sem exigência, desligar pede senha e código', a1_2fa_desligar('senha-dona', '000000')->>'error' = '2fa_codigo'
  and a1_2fa_desligar('errada', app(g('segd')->>'segredo'))->>'error' = 'senha_incorreta');
reset role; set local role service_role;
select checa('O superadmin socorre a empresa de um dono só', a1_sa_2fa_remover(:'T1', '90000000001') and not a1_sa_2fa_remover(:'T1', '90000000001'));
select a1_email_registrar('senha', true, null, 77);
reset role;
select checa('Tudo fica no registro, com quem fez', (select count(*) = 2 from a1_acesso_log where o_que = 'desligou o 2FA' and por in ('Dona', 'suporte SIIMOB')));

-- ── Sem e-mail confirmado, vale o do cadastro ───────────────────────────────
create function de_novo() returns void language sql security definer as $$ update a1_acesso_codigos set criado_em = criado_em - interval '2 days'; delete from a1_login_tentativas $$;
create function pede(p_cpf text default '11111111111') returns json language sql security definer as $$ select a1_senha_pedir(slug(), p_cpf, 'oc') $$;
create function cadastro(p text) returns void language sql security definer as
  $$ update a1_partners set email = p where id = 'b0000000-0000-0000-0000-000000000001'; select de_novo() $$;
select de_novo();
select checa('Com e-mail confirmado, o do cadastro não recebe nada', pede()->>'email' = 'ana@x.com');
update a1_acesso set email = null, email_em = null where cpf = '11111111111'; delete from a1_acesso where cpf = '90000000001';
select cadastro(' Cadastro@X.com ');
select checa('Sem confirmado, o link vai para o do cadastro', poe('c1', pede())->>'email' = 'cadastro@x.com' and g('c1')->>'enviar' = 'true', g('c1')::text);
select cadastro('mudou@x.com');
select checa('Mudou o cadastro, o link que tinha saído morre', a1_senha_link(g('c1')->>'token')->>'error' = 'link_vencido'
  and a1_senha_trocar(g('c1')->>'token', 'nova-senha-5')->>'error' = 'link_vencido');
select checa('Endereço vazio ou torto não recebe', bool_and((select pede() from cadastro(e))->>'motivo' = 'sem_email'))
  from (values (null), (''), ('sem-arroba'), ('a@b.co,c@d.co'), ('a@b')) x(e);
update a1_users set email = 'caixa@x.com' where cpf = '90000000002' and tenant_id = :'T1';
select cadastro('Caixa@x.com');
select checa('Caixa dividida com outra pessoa não recebe o link de ninguém', pede()->>'motivo' = 'sem_email' and pede('90000000002')->>'motivo' = 'sem_email');
update a1_users set email = 'dona@x.com' where cpf = '90000000001' and tenant_id = :'T1';
select checa('O gestor também recupera pelo cadastro', pede('90000000001')->>'email' = 'dona@x.com');
insert into a1_acesso (tenant_id, cpf, email) values (:'T1', '90000000002', 'mudou@x.com') on conflict (tenant_id, cpf) do update set email = excluded.email;
select cadastro('mudou@x.com');
select checa('Nem o endereço que outra pessoa confirmou', pede()->>'motivo' = 'sem_email');
select cadastro('cadastro@x.com');
select checa('O link do cadastro troca a senha', a1_senha_trocar(poe('c2', pede())->>'token', 'nova-senha-5')->>'ok' = 'true');
select checa('E deixa esse e-mail confirmado', (select email = 'cadastro@x.com' and email_em is not null from a1_acesso where cpf = '11111111111' and tenant_id = :'T1'));
select sessao(null); set local role anon;
select checa('E a senha nova entra', login_ana(null, 'nova-senha-5')->>'token' is not null);
reset role;
select cadastro('outro@x.com');
select checa('Daí em diante, mexer no cadastro não desvia o link', pede()->>'email' = 'cadastro@x.com');

-- ── Um cliente não alcança o outro ───────────────────────────────────────────
select checa('O mesmo CPF em outra empresa é outra conta', not exists (select 1 from a1_acesso where tenant_id <> :'T1'));
update a1_tenants set status = 'suspended' where id = :'T1'; update a1_acesso_codigos set criado_em = criado_em - interval '2 days'; delete from a1_login_tentativas;
set local role service_role;
select checa('Empresa suspensa não recupera senha', a1_senha_pedir(slug(), '11111111111', 'o9')->>'motivo' = 'sem_acesso');
reset role;
\o
\pset format aligned
select n, descr, detalhe from prova where not passou;
do $$ begin
  if exists (select 1 from prova where not passou) or (select count(*) from prova) < 60 then
    raise exception 'PROVA DA SENHA E DO 2FA REPROVADA: % de % falharam', (select count(*) from prova where not passou), (select count(*) from prova);
  end if;
  raise notice 'PROVA DA SENHA E DO 2FA APROVADA: % checagens', (select count(*) from prova);
end $$;
rollback;
