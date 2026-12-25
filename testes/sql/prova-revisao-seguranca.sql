-- PROVA DA REVISÃO DE SEGURANÇA (2026-12-23_revisao_seguranca.sql)
-- Roda como anon com token no cabeçalho, igual ao PostgREST. Usa a THE CRED e as
-- pessoas da prova-seguranca.sql (Ana e Bruno corretores, Carla analista).
\set ON_ERROR_STOP on
truncate prova;

\set T1 11111111-1111-1111-1111-111111111111
\set T2 22222222-2222-2222-2222-222222222222

insert into a1_cases (id, tenant_id, module_key, client_name, broker_name, analista_id) values
  ('ca000000-0000-0000-0000-0000000000a1', :'T1', 'repasse',  'Cliente da Ana',   'Ana',   null),
  ('ca000000-0000-0000-0000-0000000000b1', :'T1', 'repasse',  'Cliente do Bruno', 'Bruno', null),
  ('ca000000-0000-0000-0000-0000000000a2', :'T1', 'registro', 'Registro da Ana',  'Ana',   null),
  ('ca000000-0000-0000-0000-0000000000b2', :'T1', 'registro', 'Registro do Bruno','Bruno', null),
  ('ca000000-0000-0000-0000-0000000000c2', :'T1', 'registro', 'Registro da Carla', 'Bruno', 'b0000000-0000-0000-0000-000000000003');
insert into storage.objects (bucket_id, name) values
  ('case-documents', :'T1' || '/ca000000-0000-0000-0000-0000000000a1/rg.pdf'),
  ('case-documents', :'T1' || '/ca000000-0000-0000-0000-0000000000b1/rg.pdf'),
  ('case-documents', :'T1' || '/pre-analise/da000000-0000-0000-0000-000000000001/renda.pdf'),
  ('case-documents', :'T2' || '/ca000000-0000-0000-0000-0000000000a1/rg.pdf');
-- As provas anteriores mexem nestas pessoas; aqui elas voltam a um estado conhecido.
update a1_partners set name = 'Ana', is_active = true, approved = true, perfil_id = null, type = 'corretor',
  permissions = '{"criar_repasses":true,"editar_repasses":true}' where id = 'b0000000-0000-0000-0000-000000000001';
update a1_partners set name = 'Carla', is_active = true, approved = true, perfil_id = null, type = 'analista',
  permissions = '{"editar_repasses":true}' where id = 'b0000000-0000-0000-0000-000000000003';
select teste_login_parceiro('tk-ana', 'b0000000-0000-0000-0000-000000000001');
select teste_login_parceiro('tk-carla', 'b0000000-0000-0000-0000-000000000003');
update a1_sessions set expires_at = now() + interval '1 hour', role = 'partner' where token in ('tk-ana', 'tk-carla', 'tk-diego');
update a1_partners set permissions = permissions || '{"gerente":true}' where name = 'Diego' and tenant_id = :'T1';
update a1_partners set password_hash = a1_senha_interna('senha-da-ana') where name = 'Ana' and tenant_id = :'T1';
update a1_users set password_hash = a1_senha_interna('senha-gestor'), cpf = '90000000001', is_active = true where id = 'a0000000-0000-0000-0000-000000000001';
update a1_tenants set status = 'active', max_users = 50 where id = :'T1';
delete from a1_presence;
insert into a1_developments (tenant_id, name) values (:'T1', 'Sem unidades');
insert into a1_stages (tenant_id, module_key, name, position) values (:'T1', 'repasse', 'Etapa sem uso', 98);

-- ── Sessão da Ana (corretora) ────────────────────────────────────────────────
set role anon;
select teste_entrar('tk-ana');
select checa('Evento gravado SEM tenant_id (como a tela manda) entra', tenta($$insert into a1_events (case_id, type, description)
  values ('ca000000-0000-0000-0000-0000000000a1', 'stage_change', 'moveu')$$) is null,
  tenta($$insert into a1_events (case_id, type, description) values ('ca000000-0000-0000-0000-0000000000a1', 'stage_change', 'de novo')$$));
select checa('Histórico de etapa sem tenant_id entra', tenta($$insert into a1_stage_history (case_id, stage_name)
  values ('ca000000-0000-0000-0000-0000000000a1', 'Engenharia')$$) is null);
select checa('A presença de quem está na tela entra sem tenant_id', tenta(format(
  $$insert into a1_presence (user_key, name, role) values ('11111111-1111-1111-1111-111111111111::%s', 'Ana', 'partner')
    on conflict (user_key) do update set last_seen = now()$$, a1_ator())) is null);
select checa('Ela não grava presença em nome de outro', tenta($$insert into a1_presence (user_key, name, role)
  values ('11111111-1111-1111-1111-111111111111::b0000000-0000-0000-0000-000000000002', 'Bruno', 'partner')$$) is not null);
select checa('O evento nasceu no cliente certo',
  (select count(*) from a1_events where case_id = 'ca000000-0000-0000-0000-0000000000a1' and tenant_id = :'T1') >= 1);
select checa('Ela não grava evento no processo do Bruno', tenta($$insert into a1_events (case_id, type)
  values ('ca000000-0000-0000-0000-0000000000b1', 'x')$$) is not null);
with x as (update a1_events set description = 'apagado' returning 1) select checa('Ela não altera a linha do tempo', count(*) = 0) from x;
with x as (delete from a1_events returning 1) select checa('Ela não apaga a linha do tempo', count(*) = 0) from x;
with x as (delete from a1_cases where id = 'ca000000-0000-0000-0000-0000000000a1' returning 1) select checa('Ela não apaga processo', count(*) = 0) from x;

select checa('Corretora não cria configuração', tenta($$insert into a1_config (key, value) values ('wf_lock_repasse', 'x')$$) is not null);
select checa('Corretora não cria etapa', tenta($$insert into a1_stages (module_key, name, position) values ('repasse', 'Falsa', 99)$$) is not null);
with x as (update a1_stages set name = 'Trocada' returning 1) select checa('Corretora não renomeia etapa', count(*) = 0) from x;
with x as (delete from a1_stages where name = 'Etapa sem uso' returning 1) select checa('Corretora não apaga etapa', count(*) = 0) from x;
with x as (delete from a1_developments where name = 'Sem unidades' returning 1) select checa('Corretora não apaga empreendimento', count(*) = 0) from x;
select checa('Quem cria repasse ainda cadastra o empreendimento na hora', tenta($$insert into a1_developments (name) values ('Residencial do PDF')$$) is null);
select checa('Ler etapas continua igual', (select count(*) from a1_stages) > 0);

select checa('Registro: ela vê o dela', (select count(*) from a1_cases where id = 'ca000000-0000-0000-0000-0000000000a2') = 1);
select checa('Registro: não vê o do colega', (select count(*) from a1_cases where id = 'ca000000-0000-0000-0000-0000000000b2') = 0);

select checa('Documento do processo dela aparece', (select count(*) from storage.objects where name like '%/ca000000-0000-0000-0000-0000000000a1/%') = 1);
select checa('Documento do processo do colega não aparece', (select count(*) from storage.objects where name like '%/ca000000-0000-0000-0000-0000000000b1/%') = 0);
select checa('Documento de pré-análise que ela não vê não aparece', (select count(*) from storage.objects where name like '%/pre-analise/%') = 0);
with x as (delete from storage.objects where name like '%/ca000000-0000-0000-0000-0000000000b1/%' returning 1)
  select checa('Nem apaga o documento do colega', count(*) = 0) from x;
select checa('Ela anexa no processo dela', tenta($$insert into storage.objects (bucket_id, name) values ('case-documents',
  '11111111-1111-1111-1111-111111111111/ca000000-0000-0000-0000-0000000000a1/novo.pdf')$$) is null);

-- Nome: a carteira é pelo nome.
select checa('Ela não troca o nome para o do Bruno', tenta($$select a1_atualizar_meu_perfil('Bruno', null, null, null)$$) like '%nome_so_o_gestor_altera%',
  tenta($$select a1_atualizar_meu_perfil('Bruno', null, null, null)$$));
select checa('E segue sem ver o processo do Bruno', (select count(*) from a1_cases where id = 'ca000000-0000-0000-0000-0000000000b1') = 0);
select checa('Telefone e e-mail ela muda', tenta($$select a1_atualizar_meu_perfil('Ana', 'ana@x.com', '98999990000', null)$$) is null);
select checa('Senha curta é recusada', tenta($$select a1_atualizar_meu_perfil('Ana', null, null, '1234567')$$) like '%senha_muito_curta%');
reset role;
insert into a1_sessions (token, tenant_id, user_id, role)
  select 'tk-ana-celular', tenant_id, user_id, role from a1_sessions where token = 'tk-ana';
set role anon;
select teste_entrar('tk-ana');
select checa('Trocar a senha funciona', tenta($$select a1_atualizar_meu_perfil('Ana', null, null, 'senha-nova')$$) is null);
reset role;
select checa('A outra sessão dela caiu', not exists (select 1 from a1_sessions where token = 'tk-ana-celular'));
select checa('A sessão em uso ficou', exists (select 1 from a1_sessions where token = 'tk-ana'));

-- ── Carla (analista) e Diego (gerente) ───────────────────────────────────────
set role anon;
select teste_entrar('tk-carla');
select checa('Registro: a analista vê o que é dela', (select count(*) from a1_cases where id = 'ca000000-0000-0000-0000-0000000000c2') = 1);
select checa('Registro: a analista não vê o dos outros', (select count(*) from a1_cases where id = 'ca000000-0000-0000-0000-0000000000b2') = 0);
select teste_entrar('tk-diego');
select checa('Parceiro com "gerente" ainda configura', tenta($$insert into a1_config (key, value) values ('regionais', '[]') on conflict (tenant_id, key) do update set value = excluded.value$$) is null,
  tenta($$insert into a1_config (key, value) values ('regionais', '[]') on conflict (tenant_id, key) do update set value = excluded.value$$));

-- ── Gestor: nada mudou para ele ──────────────────────────────────────────────
select teste_entrar('tk-gestor');
select checa('Gestor configura', tenta($$insert into a1_config (key, value) values ('billing', '{}')$$) is null);
select checa('Gestor lê a mensalidade', (select count(*) from a1_config where key = 'billing') = 1);
select checa('Gestor cria etapa', tenta($$insert into a1_stages (module_key, name, position) values ('repasse', 'Etapa nova', 50)$$) is null);
select checa('Gestor vê todos os documentos do cliente dele', (select count(*) from storage.objects) >= 3
  and not exists (select 1 from storage.objects where name like '22222222%'));
select checa('Gestor vê todos os registros', (select count(*) from a1_cases where module_key = 'registro' and client_name like 'Registro%') >= 3);
with x as (update a1_events set description = 'x' returning 1) select checa('Linha do tempo é só acréscimo, até para o gestor', count(*) = 0) from x;
-- Em dois comandos: no mesmo select, a contagem usaria a foto de antes do delete.
select checa('Gestor exclui processo', tenta($$delete from a1_cases where id = 'ca000000-0000-0000-0000-0000000000a1'$$) is null);
select checa('E a linha do tempo dele vai junto', not exists (select 1 from a1_events where case_id = 'ca000000-0000-0000-0000-0000000000a1'));
select teste_entrar('tk-ana');
select checa('A tarja de cobrança segue aparecendo para a equipe', (select count(*) from a1_config where key = 'billing') = 1);
select teste_entrar('tk-outro');
select checa('Outro cliente não vê nada daqui', (select count(*) from a1_events where tenant_id = '11111111-1111-1111-1111-111111111111') = 0
  and (select count(*) from storage.objects where name like '11111111%') = 0);

-- ── a1_acessos_tela responde o mesmo que as funções de sempre ────────────────
select teste_entrar('tk-ana');
select checa('Uma chamada só, mesma resposta', a1_acessos_tela(array['repasse', 'NAO_TEM'], array['criar_repasses', 'gerente'])
  = '{"modulos":{"repasse":true,"NAO_TEM":false},"perms":{"criar_repasses":true,"gerente":false}}'::jsonb,
  a1_acessos_tela(array['repasse', 'NAO_TEM'], array['criar_repasses', 'gerente'])::text);
select teste_entrar(null);
select checa('Sem sessão, tudo negado', a1_acessos_tela(array['repasse'], array['gerente']) = '{"modulos":{"repasse":false},"perms":{"gerente":false}}'::jsonb);
select checa('Sem sessão, função interna não executa', tenta($$select a1_ativos('11111111-1111-1111-1111-111111111111', null)$$) like '%permission denied%');

-- ── Login: 10 erros travam por 15 minutos, só naquela origem ─────────────────
create or replace function pg_temp.de(p_ip text) returns void language sql as
  $$ select set_config('request.headers', json_build_object('cf-connecting-ip', p_ip)::text, false) $$;
select pg_temp.de('200.0.0.1');
select checa('Senha certa entra', (a1_login('thecred', '90000000001', 'senha-gestor') ->> 'token') is not null);
do $$ begin for i in 1..10 loop perform a1_login('thecred', '90000000001', 'errada' || i); end loop; end $$;
select checa('Depois de 10 erros, nem a senha certa entra', a1_login('thecred', '90000000001', 'senha-gestor') ->> 'error' = 'muitas_tentativas');
select pg_temp.de('200.0.0.2');
select checa('De outro lugar, a pessoa ainda entra', (a1_login('thecred', '90000000001', 'senha-gestor') ->> 'token') is not null);
do $$ begin for n in 1..4 loop
  perform set_config('request.headers', json_build_object('cf-connecting-ip', '10.0.0.' || n)::text, false);
  for i in 1..9 loop perform a1_partner_login('thecred', '10000000001', 'x' || i); end loop; end loop; end $$;
select pg_temp.de('10.0.0.99');
select checa('Trocar de IP não burla: 30 erros somados travam', a1_partner_login('thecred', '10000000001', 'senha-nova') ->> 'error' = 'muitas_tentativas');
select checa('Quem está de fora não lê as tentativas', tenta($$select 1 from a1_login_tentativas$$) like '%permission denied%');
reset role;
update a1_login_tentativas set em = now() - interval '16 minutes';
set role anon;
select checa('Passados 15 minutos, entra', (a1_partner_login('thecred', '10000000001', 'senha-nova') ->> 'token') is not null);

-- ── IndicaSII ────────────────────────────────────────────────────────────────
select checa('Primeira indicação devolve o link', (a1_indica_enviar('Zé', '52998224725', 'ze@x.com', '98988887777', 'pix-do-ze',
  'Construtora A', null, null, null, null, null, null, null) ->> 'token') is not null);
select checa('Com o CPF do Zé e outro contato: sem link e sem nome', (select r ->> 'ok' = 'true' and r ->> 'token' is null and r ->> 'nome' is null
  from a1_indica_enviar('Golpista', '52998224725', 'golpe@x.com', '11900000000', 'pix-do-golpista', 'Construtora B', null, null, null, null, null, null, null) r));
select checa('Repetir empresa também não entrega o link', (a1_indica_enviar('Golpista', '52998224725', 'golpe@x.com', null, 'pix-do-golpista',
  'Construtora A', null, null, null, null, null, null, null) ->> 'token') is null);
select checa('O próprio Zé troca o Pix informando o e-mail do cadastro', (a1_indica_enviar('Zé', '529.982.247-25', 'ZE@x.com', null, 'pix-novo-do-ze',
  'Construtora C', null, null, null, null, null, null, null) ->> 'token') is not null);
reset role;
select checa('O Pix é o que o Zé pôs, não o do golpista', (select chave_pix = 'pix-novo-do-ze' and lower(email) = 'ze@x.com' from a1_indicadores where documento = '52998224725'));

-- ── Cadastro de corretor com nome repetido ───────────────────────────────────
select checa('Outro corretor ativo com o mesmo nome é recusado', tenta($$insert into a1_partners (tenant_id, name, cpf, type)
  values ('11111111-1111-1111-1111-111111111111', ' ana ', '10000000099', 'corretor')$$) like 'Já existe um corretor ativo%');
select checa('O mesmo nome em outro cliente pode', tenta($$insert into a1_partners (tenant_id, name, cpf, type)
  values ('22222222-2222-2222-2222-222222222222', 'Ana', '10000000098', 'corretor')$$) is null);
select checa('Desligado não atrapalha', tenta($$insert into a1_partners (tenant_id, name, cpf, type, is_active)
  values ('11111111-1111-1111-1111-111111111111', 'Ana', '10000000097', 'corretor', false)$$) is null);

-- ── Mural ────────────────────────────────────────────────────────────────────
insert into a1_avisos (titulo, publicado, tenants) values ('Só da THE CRED', true, array[:'T1'::uuid]), ('Para todos', true, '{}');
insert into a1_avisos_lidos (aviso_id, user_key) select id, :'T1' || '::fulano' from a1_avisos;
set role anon;
select teste_entrar('tk-outro');
select checa('Aviso dirigido não aparece para outro cliente', (select count(*) from a1_avisos where titulo = 'Só da THE CRED') = 0
  and (select count(*) from a1_avisos where titulo = 'Para todos') = 1);
select checa('Nem quem leu o quê', (select count(*) from a1_avisos_lidos) = 0);
select teste_entrar('tk-ana');
select checa('Marcar como lido continua funcionando', tenta($$insert into a1_avisos_lidos (aviso_id, user_key)
  select id, '11111111-1111-1111-1111-111111111111::' || a1_ator() from a1_avisos where titulo = 'Para todos'$$) is null);
reset role;

-- ── Contas, site e pré-cadastro ─────────────────────────────────────────────
set role anon;
select teste_entrar('tk-ana');
select checa('Parceiro não troca o CPF da própria conta (viraria outra pessoa)', tenta($$update a1_users set cpf = '10000000004'$$) is not null
  or not exists (select 1 from a1_users where cpf = '10000000004' and name = 'Ana'));
reset role;
select checa('O CPF da conta dela ficou', (select u.cpf from a1_users u join a1_sessions s on s.user_id = u.id where s.token = 'tk-ana') = '10000000001');
set role anon;
select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.9"}', false);
select checa('/contato entra', tenta($$insert into a1_leads (name, email, source) values ('Maria', 'm@x.com', 'contato')$$) is null,
  tenta($$insert into a1_leads (name, email, source) values ('Maria', 'm@x.com', 'contato')$$));
select checa('A página inicial continua entrando', tenta($$insert into a1_leads (name, email, source) values ('Maria', 'm@x.com', 'landing')$$) is null);
select checa('Outra origem não', tenta($$insert into a1_leads (name, email, source) values ('Maria', 'm@x.com', 'qualquer')$$) is not null);
do $$ begin for i in 1..6 loop perform tenta($q$insert into a1_leads (name, email, source) values ('Robô', 'r@x.com', 'landing')$q$); end loop; end $$;
select checa('Robô no mesmo endereço é barrado', tenta($$insert into a1_leads (name, email, source) values ('Robô', 'r@x.com', 'landing')$$) = 'muitos_envios');
select set_config('request.headers', '{"cf-connecting-ip":"9.9.9.8"}', false);
select checa('E os outros seguem mandando', tenta($$insert into a1_leads (name, email, source) values ('João', 'j@x.com', 'contato')$$) is null);
select checa('Pré-cadastro com senha de sete é recusado, e nada é gravado',
  a1_precad_enviar('tk-precad', 'Corretor Novo', '529.982.247-25', null, null, '1234567') ->> 'error' = 'senha_curta'
  and not exists (select 1 from a1_partners where cpf = '52998224725'));
select checa('Pré-cadastro aceito', (a1_precad_enviar('tk-precad', 'Corretor Novo', '529.982.247-25', null, null, 'segredo1') ->> 'ok') = 'true');
reset role;
select checa('Pré-cadastro nasce com bcrypt e a senha confere', (select password_hash like '$2%' and a1_senha_ok('segredo1', password_hash)
  from a1_partners where cpf = '52998224725'));
select checa('Nenhuma política de módulo pergunta o cliente linha a linha', not exists (select 1 from pg_policies
  where schemaname = 'public' and coalesce(qual, '') || coalesce(with_check, '') ~ 'a1_tenant\(\)' and coalesce(qual, '') || coalesce(with_check, '') !~* 'select a1_'));

select n, case when passou then 'ok' else 'FALHOU' end r, descr, case when passou then '' else coalesce(detalhe, '') end det from prova order by n;
do $$ declare f int; begin
  select count(*) into f from prova where not passou;
  if f > 0 then raise exception '% provas da revisão falharam', f; end if;
  raise notice 'revisão de segurança: % provas ok', (select count(*) from prova);
end $$;
