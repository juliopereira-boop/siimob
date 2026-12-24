-- =============================================================================
-- PROVA: ASSINATURA ELETRÔNICA (2026-12-25_assinatura_eletronica.sql)
-- THE CRED (gestor, Ana, Bruno) e a outra empresa da prova de segurança.
-- Confere: nasce desligada; só gestor conecta; chave nunca sai pela API; quem
-- vende não envia; arquivo é só o do próprio contrato; um pedido por vez; só
-- vira ASSINADO quando todos assinam; aviso de uma empresa não toca na outra.
-- =============================================================================
\set ON_ERROR_STOP on
reset role;
truncate prova;
\o /dev/null
\set cred '11111111-1111-1111-1111-111111111111'
\set outro '22222222-2222-2222-2222-222222222222'

create table asn (k text primary key, v json);
grant all on asn to anon, service_role;
create function asn(p text) returns json language sql as $$ select v from asn where k = p $$;
create function asn_erro(p text) returns text language plpgsql as $$
begin execute p; return 'passou'; exception when others then return sqlerrm; end $$;
create function asn_p(p_mais jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('origem', 'comercial', 'contrato_id', md5('asn-ct')::uuid, 'provedor', 'clicksign',
    'titulo', 'Contrato da unidade 101', 'prazo_dias', 30, 'pessoas', jsonb_build_array(
      jsonb_build_object('nome', 'Maria  Souza', 'email', 'Maria@Exemplo.com', 'papel', 'comprador'),
      jsonb_build_object('nome', 'João Lima', 'email', 'joao@exemplo.com', 'papel', 'vendedor'))) || p_mais $$;
create function asn_ct() returns a1_co_contratos language sql security definer as $$
  select c from a1_co_contratos c where id = md5('asn-ct')::uuid $$;
create function asn_l(p_id json) returns a1_assinaturas language sql security definer as $$
  select a from a1_assinaturas a where id = (p_id->>'id')::uuid $$;
grant execute on function asn(text), asn_erro(text), asn_p(jsonb), asn_ct(), asn_l(json) to anon, service_role;

insert into a1_tenant_modules (tenant_id, module_key) values
  (:'cred', 'COMERCIAL'), (:'cred', 'LOCACAO'), (:'outro', 'COMERCIAL') on conflict do nothing;
insert into a1_comerciais (id, tenant_id, unidade, situacao_id, corretor_id)
  select md5('asn-co')::uuid, :'cred', '101', s.id, 'b0000000-0000-0000-0000-000000000001'
    from a1_co_situacoes s where s.tenant_id = :'cred' limit 1;
insert into a1_co_contratos (id, tenant_id, comercial_id, versao, status, storage_key)
  values (md5('asn-ct')::uuid, :'cred', md5('asn-co')::uuid, 1, 'GERADO', :'cred' || '/comercial/' || md5('asn-co')::uuid || '/1_contrato.pdf');
update a1_partners set perfil_id = null, permissions = (permissions - 'co_contrato' - 'gerente') || '{"co_ver":true,"co_editar":true}' where id = 'b0000000-0000-0000-0000-000000000001';

-- ─── Nasce desligada, chave trancada ────────────────────────────────────────
select checa('nenhuma empresa nasce com conta conectada', (select count(*) from a1_assinatura_conexoes) = 0);
set role anon;
select teste_entrar('tk-gestor');
select checa('gestor vê lista vazia', a1_assinatura_contas()::text = '[]' and a1_assinatura_opcoes()::text = '[]');
select checa('a chave pública não lê as tabelas',
  asn_erro('select * from a1_assinatura_conexoes') like 'permission denied%' and asn_erro('select * from a1_assinaturas') like 'permission denied%'
  and asn_erro('select * from a1_assinatura_pessoas') like 'permission denied%' and asn_erro('select * from a1_assinatura_oauth') like 'permission denied%'
  and asn_erro('select * from vault.decrypted_secrets') like 'permission denied%');
select checa('a chave pública não chama as funções internas',
  asn_erro($$select a1_assinatura_minha_conexao('clicksign')$$) like 'permission denied%'
  and asn_erro($$select a1_assinatura_conexao(a1_tenant(), 'clicksign')$$) like 'permission denied%'
  and asn_erro($$select a1_assinatura_criar(asn_p())$$) like 'permission denied%'
  and asn_erro($$select a1_assinatura_aplicar(gen_random_uuid(), '{}')$$) like 'permission denied%'
  and asn_erro($$select a1_assinatura_receptor('x')$$) like 'permission denied%'
  and asn_erro($$select a1_assinatura_disparar()$$) like 'permission denied%');

set role service_role;
select checa('sem conta conectada o envio é recusado', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'conta_nao_conectada');
select teste_entrar('tk-ana');
select checa('corretor não conecta, não vê contas e não desconecta',
  asn_erro($$select a1_assinatura_conectar('clicksign', 'producao', 'x', repeat('a', 48), '{}')$$) = 'sem_permissao'
  and asn_erro('select a1_assinatura_contas()') = 'sem_permissao' and asn_erro($$select a1_assinatura_desconectar('clicksign')$$) = 'sem_permissao'
  and asn_erro($$select a1_assinatura_definir_padrao('clicksign')$$) = 'sem_permissao'
  and asn_erro($$select a1_assinatura_oauth_abrir(repeat('a', 64))$$) = 'sem_permissao');
select teste_entrar(null);
select checa('sem sessão ninguém conecta nem envia',
  asn_erro($$select a1_assinatura_conectar('clicksign', 'producao', 'x', repeat('a', 48), '{}')$$) = 'sem_permissao'
  and asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'sem_permissao');

select teste_entrar('tk-gestor');
select a1_assinatura_conectar('clicksign', 'teste', 'Conta CS', repeat('a', 48), '{"token":"SEGREDO-CS","aviso_segredo":"hm1"}');
select a1_assinatura_conectar('zapsign', 'producao', 'Conta ZS', repeat('b', 48), '{"token":"SEGREDO-ZS","aviso_segredo":"hm2"}');
insert into asn select 'contas', a1_assinatura_contas();
select checa('duas contas, a primeira é a padrão', json_array_length(asn('contas')) = 2
  and asn('contas')->0->>'provedor' = 'clicksign' and (asn('contas')->0->>'padrao')::boolean and not (asn('contas')->1->>'padrao')::boolean);
select checa('a lista de contas não leva a chave', asn('contas')::text not like '%SEGREDO%' and asn('contas')::text not like '%hm1%');
select checa('a função lê a chave do cofre', a1_assinatura_minha_conexao('clicksign')->'credencial'->>'token' = 'SEGREDO-CS');
select a1_assinatura_conectar('clicksign', 'producao', 'Conta CS2', repeat('c', 48), '{"token":"NOVO-CS","aviso_segredo":"hm3"}');
select checa('conectar de novo troca a chave e o endereço, sem duplicar',
  json_array_length(a1_assinatura_contas()) = 2 and a1_assinatura_minha_conexao('clicksign')->'credencial'->>'token' = 'NOVO-CS'
  and a1_assinatura_receptor(repeat('a', 48)) is null and a1_assinatura_receptor(repeat('c', 48))->>'segredo' = 'hm3');
select a1_assinatura_definir_padrao('zapsign');
select checa('troca a conta padrão', a1_assinatura_opcoes()->0->>'provedor' = 'zapsign');
select checa('padrão em conta que não existe é recusado', asn_erro($$select a1_assinatura_definir_padrao('docusign')$$) = 'conta_nao_conectada');
select teste_entrar('tk-outro');
select checa('a outra empresa não vê nada disso', a1_assinatura_contas()::text = '[]' and a1_assinatura_minha_conexao('clicksign') is null);
select checa('nem envia o contrato alheio', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'sem_permissao');
select a1_assinatura_conectar('clicksign', 'producao', 'Outra', repeat('d', 48), '{"token":"T","aviso_segredo":"hm4"}');

-- ─── Quem envia, e o que envia ──────────────────────────────────────────────
select teste_entrar('tk-ana');
select checa('quem vende não envia o próprio contrato', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'sem_permissao'
  and a1_assinatura_opcoes()::text = '[]');
select teste_entrar('tk-gestor');
select checa('nome sem sobrenome é recusado e diz qual', asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":[{"nome":"Maria","email":"a@b.com"}]}'))$$) = 'nome_invalido:1');
select checa('e-mail inválido é recusado', asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":[{"nome":"Maria Souza","email":"a@b.com"},{"nome":"Zé Lima","email":"ze"}]}'))$$) = 'email_invalido:2');
select checa('duas pessoas no mesmo e-mail são recusadas', asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":[{"nome":"Maria Souza","email":"a@b.com"},{"nome":"Zé Lima","email":"A@B.com"}]}'))$$) = 'email_repetido:2');
select checa('sem signatário, prazo ou papel inválido é recusado',
  asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":[]}'))$$) = 'sem_signatarios'
  and asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":"x"}'))$$) = 'sem_signatarios'
  and asn_erro($$select a1_assinatura_criar(asn_p('{"prazo_dias":200}'))$$) = 'prazo_invalido'
  and asn_erro($$select a1_assinatura_criar(asn_p('{"prazo_dias":"abc"}'))$$) = 'dados_invalidos'
  and asn_erro($$select a1_assinatura_criar(asn_p('{"pessoas":[{"nome":"Maria Souza","email":"a@b.com","papel":"rei"}]}'))$$) = 'dados_invalidos');
select checa('recusado não deixa pedido pela metade', (select count(*) from (select a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid]) x) q where x::text = '[]') = 1);
reset role;
update a1_co_contratos set storage_key = :'outro' || '/comercial/' || md5('asn-co')::uuid || '/1_contrato.pdf' where id = md5('asn-ct')::uuid;
set role service_role;
select checa('contrato apontando para a pasta de outra empresa é recusado', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'arquivo_invalido');
reset role;
update a1_co_contratos set storage_key = :'cred' || '/comercial/' || md5('asn-co')::uuid || '/../x.pdf' where id = md5('asn-ct')::uuid;
set role service_role;
select checa('caminho com subida de pasta é recusado', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'arquivo_invalido');
reset role;
update a1_co_contratos set storage_key = :'cred' || '/comercial/' || md5('asn-co')::uuid || '/1_foto.png' where id = md5('asn-ct')::uuid;
set role service_role;
select checa('foto não vai para assinatura', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'arquivo_nao_pdf');
reset role;
update a1_co_contratos set storage_key = null where id = md5('asn-ct')::uuid;
set role service_role;
select checa('contrato sem arquivo é recusado', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'contrato_sem_arquivo');
reset role;
update a1_co_contratos set storage_key = :'cred' || '/comercial/' || md5('asn-co')::uuid || '/1_contrato.pdf' where id = md5('asn-ct')::uuid;
set role service_role;

-- ─── Envio ──────────────────────────────────────────────────────────────────
insert into asn select 'a1', a1_assinatura_criar(asn_p());
insert into asn select 'l1', a1_assinatura_ler((asn('a1')->>'id')::uuid);
select checa('pedido criado com nome e e-mail arrumados', asn('l1')->>'situacao' = 'preparando'
  and asn('l1')->'pessoas'->0->>'nome' = 'Maria Souza' and asn('l1')->'pessoas'->0->>'email' = 'maria@exemplo.com', asn('l1')::text);
select checa('segundo pedido para o mesmo contrato é recusado', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'ja_em_assinatura');
select checa('o contrato ainda não mudou', (asn_ct()).status = 'GERADO');
select a1_assinatura_externo((asn('a1')->>'id')::uuid, '{"envelope":"env-1"}');
select a1_assinatura_enviada((asn('a1')->>'id')::uuid, '{"documento":"doc-1"}', json_build_array(
  json_build_object('id', asn('l1')->'pessoas'->0->>'id', 'externo_id', 's1', 'link', 'https://x/s1'),
  json_build_object('id', asn('l1')->'pessoas'->1->>'id', 'externo_id', 's2', 'link', 'https://x/s2'))::jsonb);
select checa('enviado: contrato aguardando, com o provedor', (asn_ct()).status = 'AGUARDANDO_ASSINATURA' and (asn_ct()).provedor = 'Clicksign'
  and (asn_l(asn('a1'))).externo = '{"envelope":"env-1","documento":"doc-1"}');
set role anon;
select teste_entrar('tk-ana');
insert into asn select 'vana', a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid]);
select checa('quem vende acompanha, mas sem o link de assinar', json_array_length(asn('vana')) = 1
  and not (asn('vana')->0->>'pode_mexer')::boolean and asn('vana')::text not like '%https://x/s1%');
select teste_entrar('tk-bruno');
select checa('corretor de outra carteira não vê', a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid])::text = '[]');
select teste_entrar('tk-outro');
select checa('a outra empresa não vê', a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid])::text = '[]');
select teste_entrar('tk-gestor');
select checa('o gestor vê o link', a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid])::text like '%https://x/s1%');

-- ─── Avisos ─────────────────────────────────────────────────────────────────
set role service_role;
select teste_entrar(null);
select checa('aviso com o código de outra empresa não acha o pedido',
  not (a1_assinatura_aviso(repeat('d', 48), (asn('a1')->>'id')::uuid, null, true)->>'achou')::boolean
  and not (a1_assinatura_aviso(repeat('d', 48), null, 'doc-1', true)->>'achou')::boolean);
select checa('aviso com código inventado não acha', not (a1_assinatura_aviso('x', (asn('a1')->>'id')::uuid, null, true)->>'achou')::boolean);
select checa('aviso certo pede a conferência e não muda a situação',
  (a1_assinatura_aviso(repeat('c', 48), null, 'doc-1', false)->>'agora')::boolean and (asn_l(asn('a1'))).situacao = 'enviada');
select checa('sem sessão ninguém autoriza mexer', asn_erro(format('select a1_assinatura_autorizar(%L)', asn('a1')->>'id')) = 'sem_permissao');
select teste_entrar('tk-ana');
select checa('quem vende não cancela', asn_erro(format('select a1_assinatura_autorizar(%L)', asn('a1')->>'id')) = 'sem_permissao');
select teste_entrar(null);

-- ─── Andamento: só vira assinado com todos ──────────────────────────────────
select a1_assinatura_aplicar((asn('a1')->>'id')::uuid, '{"situacao":"enviada","pessoas":[{"externo_id":"s1","situacao":"assinou","quando":"2026-12-24T10:00:00Z"}]}');
select a1_assinatura_aplicar((asn('a1')->>'id')::uuid, '{"situacao":"enviada","pessoas":[{"externo_id":"s1","situacao":"pendente"}]}');
select checa('uma assinou: contrato segue aguardando e quem assinou não volta', (asn_ct()).status = 'AGUARDANDO_ASSINATURA'
  and a1_assinatura_ler((asn('a1')->>'id')::uuid)->'pessoas'->0->>'situacao' = 'assinou');
select checa('arquivo assinado na pasta de outra empresa é recusado', asn_erro(format('select a1_assinatura_aplicar(%L, %L)', asn('a1')->>'id',
  '{"situacao":"assinada","arquivo":"22222222-2222-2222-2222-222222222222/x.pdf"}')) = 'arquivo_invalido');
insert into asn select 'ap1', a1_assinatura_aplicar((asn('a1')->>'id')::uuid, '{"situacao":"assinada","quando":"2026-12-24T12:00:00Z"}');
select checa('todos assinaram: contrato ASSINADO sozinho, com a data do provedor', (asn_ct()).status = 'ASSINADO'
  and (asn_ct()).assinado_em = '2026-12-24T12:00:00Z' and (asn('ap1')->>'falta_arquivo')::boolean);
select checa('sem o PDF, fica na agenda para buscar', (asn_l(asn('a1'))).conferir_em is not null and (asn_ct()).storage_key like '%/1_contrato.pdf');
insert into asn select 'arq', to_json(:'cred' || '/comercial/' || md5('asn-co')::uuid || '/assinado.pdf');
select a1_assinatura_aplicar((asn('a1')->>'id')::uuid, jsonb_build_object('situacao', 'assinada', 'arquivo', asn('arq')#>>'{}'));
select checa('com o PDF, o contrato abre o assinado e o original fica guardado', (asn_ct()).storage_key like '%/assinado.pdf'
  and (asn_l(asn('a1'))).arquivo like '%/1_contrato.pdf' and (asn_l(asn('a1'))).conferir_em is null);
select a1_assinatura_aplicar((asn('a1')->>'id')::uuid, '{"situacao":"cancelada"}');
select checa('depois de assinada nada desfaz', (asn_l(asn('a1'))).situacao = 'assinada' and (asn_ct()).status = 'ASSINADO');
select teste_entrar('tk-gestor');
select checa('contrato assinado não vai de novo', asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'contrato_encerrado');

-- ─── A trava continua para o navegador ──────────────────────────────────────
reset role;
insert into a1_co_contratos (id, tenant_id, comercial_id, versao, status, storage_key)
  values (md5('asn-ct2')::uuid, :'cred', md5('asn-co')::uuid, 2, 'GERADO', :'cred' || '/comercial/' || md5('asn-co')::uuid || '/2_contrato.pdf');
set role anon;
select teste_entrar('tk-ana');
select checa('quem vende continua sem marcar assinado',
  asn_erro($$update a1_co_contratos set status = 'ASSINADO' where id = md5('asn-ct2')::uuid$$) = 'sem_permissao_para_marcar_contrato_assinado');

-- ─── Recusa, prazo com gente faltando, erro e novo envio ────────────────────
set role service_role;
select teste_entrar('tk-gestor');
reset role;
create function asn_st2() returns text language sql security definer as $$ select status from a1_co_contratos where id = md5('asn-ct2')::uuid $$;
grant execute on function asn_st2() to anon, service_role;
set role service_role;
create function pg_temp.manda(p_k text) returns void language plpgsql as $$
begin
  insert into asn values (p_k, a1_assinatura_criar(asn_p(jsonb_build_object('contrato_id', md5('asn-ct2')::uuid))));
  perform a1_assinatura_enviada((asn(p_k)->>'id')::uuid, jsonb_build_object('documento', p_k), '[]');
end $$;
select pg_temp.manda('r1');
select a1_assinatura_aplicar((asn('r1')->>'id')::uuid, '{"situacao":"recusada","motivo":"valor errado","pessoas":[{"email":"JOAO@exemplo.com","situacao":"recusou"}]}');
select checa('recusa devolve o contrato e guarda o motivo', asn_st2() = 'GERADO' and (asn_l(asn('r1'))).motivo = 'valor errado');
select pg_temp.manda('i1');
select a1_assinatura_aplicar((asn('i1')->>'id')::uuid, '{"situacao":"incompleta"}');
select checa('encerrado sem todos NÃO marca assinado', asn_st2() = 'GERADO' and (asn_l(asn('i1'))).situacao = 'incompleta');
insert into asn select 'e1', a1_assinatura_criar(asn_p(jsonb_build_object('contrato_id', md5('asn-ct2')::uuid)));
select a1_assinatura_falhou((asn('e1')->>'id')::uuid, 'nome recusado');
select checa('envio que falhou libera o contrato', (asn_l(asn('e1'))).situacao = 'erro' and asn_st2() = 'GERADO');
insert into asn select 'p1', a1_assinatura_criar(asn_p(jsonb_build_object('contrato_id', md5('asn-ct2')::uuid)));
reset role;
update a1_assinaturas set criado_em = now() - interval '11 minutes' where id = (asn('p1')->>'id')::uuid;
set role service_role;
select pg_temp.manda('p2');
select checa('envio interrompido deixa de segurar depois de 10 minutos', (asn_l(asn('p1'))).situacao = 'erro' and (asn_l(asn('p2'))).situacao = 'enviada');

-- ─── Agenda ─────────────────────────────────────────────────────────────────
select teste_entrar(null);
select checa('nada a conferir: a agenda não chama ninguém', a1_assinatura_disparar()->>'ignorado' = 'nada_a_conferir');
reset role; update a1_assinaturas set conferir_em = now() - interval '1 minute' where id = (asn('p2')->>'id')::uuid; set role service_role;
insert into asn select 'pend', a1_assinatura_pendentes();
select checa('a agenda entrega o pedido uma vez só', json_array_length(asn('pend')->'conferir') = 1
  and asn('pend')->'conferir'->>0 = asn('p2')->>'id' and json_array_length(a1_assinatura_pendentes()->'conferir') = 0);
select a1_assinatura_adiar((asn('p2')->>'id')::uuid);
select checa('provedor fora do ar: tenta mais tarde', (asn_l(asn('p2'))).tentativas = 1 and (asn_l(asn('p2'))).conferir_em > now());
select a1_assinatura_problema(:'cred', 'clicksign', 'credencial_recusada');
select teste_entrar('tk-gestor');
select checa('conta com problema some do envio e aparece para o gestor', a1_assinatura_opcoes()::text not like '%clicksign%'
  and a1_assinatura_contas()::text like '%credencial_recusada%');
select a1_assinatura_credencial(:'cred', 'clicksign', '{"token":"T3"}', null);
select checa('chave nova limpa o problema', a1_assinatura_contas()::text not like '%credencial_recusada%');

-- ─── DocuSign: volta da autorização e limite de consulta ────────────────────
select a1_assinatura_oauth_abrir(repeat('e', 64));
select teste_entrar('tk-outro');
select checa('a volta da autorização não vale para outra pessoa', not a1_assinatura_oauth_fechar(repeat('e', 64)));
select teste_entrar('tk-gestor');
select checa('vale uma vez para quem começou', a1_assinatura_oauth_fechar(repeat('e', 64)) and not a1_assinatura_oauth_fechar(repeat('e', 64)));
select a1_assinatura_conectar('docusign', 'producao', 'DS', repeat('f', 48), '{"acesso":"x"}', now() - interval '1 hour');
select checa('autorização perto de vencer entra na agenda', a1_assinatura_pendentes()->'renovar'->>0 = :'cred');

-- ─── Locação ────────────────────────────────────────────────────────────────
reset role;
insert into a1_lc_pessoas (id, tenant_id, nome) values (md5('asn-inq')::uuid, :'cred', 'Inquilino Asn');
insert into a1_lc_imoveis (id, tenant_id, logradouro) values (md5('asn-im')::uuid, :'cred', 'Rua Asn');
insert into a1_lc_contratos (id, tenant_id, imovel_id, inquilino_id, data_inicio, valor_aluguel)
  values (md5('asn-lc')::uuid, :'cred', md5('asn-im')::uuid, md5('asn-inq')::uuid, '2026-12-01', 1000);
create function asn_plc(p_mais jsonb default '{}') returns jsonb language sql as $$
  select asn_p(jsonb_build_object('origem', 'locacao', 'contrato_id', md5('asn-lc')::uuid, 'provedor', 'docusign', 'documento', 'contrato_residencial',
    'arquivo', '11111111-1111-1111-1111-111111111111/locacao/assinaturas/' || md5('asn-lc')::uuid || '/doc.pdf') || p_mais) $$;
grant execute on function asn_plc(jsonb) to service_role;
set role service_role;
select checa('locação: arquivo de outro lugar é recusado',
  asn_erro($$select a1_assinatura_criar(asn_plc('{"arquivo":"22222222-2222-2222-2222-222222222222/locacao/assinaturas/x/doc.pdf"}'))$$) = 'arquivo_invalido'
  and asn_erro($$select a1_assinatura_criar(asn_plc('{"documento":"../x"}'))$$) = 'dados_invalidos');
insert into asn select 'lc1', a1_assinatura_criar(asn_plc());
select checa('locação: o termo pode ir enquanto o contrato está aberto',
  asn_erro($$select a1_assinatura_criar(asn_plc())$$) = 'ja_em_assinatura' and asn_erro($$select a1_assinatura_criar(asn_plc('{"documento":"entrega_chaves"}'))$$) = 'passou');
select a1_assinatura_enviada((asn('lc1')->>'id')::uuid, '{"documento":"ds-1"}', '[]');
select a1_assinatura_aplicar((asn('lc1')->>'id')::uuid, '{"situacao":"enviada"}');
select checa('DocuSign: andamento espera 16 minutos, conclusão não',
  not (a1_assinatura_aviso(repeat('f', 48), (asn('lc1')->>'id')::uuid, null, false)->>'agora')::boolean
  and (a1_assinatura_aviso(repeat('f', 48), (asn('lc1')->>'id')::uuid, null, true)->>'agora')::boolean);
select a1_assinatura_aplicar((asn('lc1')->>'id')::uuid, '{"situacao":"assinada"}');
select checa('locação assinada', (asn_l(asn('lc1'))).situacao = 'assinada'
  and (select count(*) from json_array_elements(a1_assinatura_ler((asn('lc1')->>'id')::uuid)->'pessoas') p where p->>'situacao' = 'assinou') = 2);
select teste_entrar('tk-ana');
select checa('locação é só do gestor', a1_assinaturas_lista('locacao', array[md5('asn-lc')::uuid])::text = '[]');

-- ─── O PDF assinado não se troca pela tela ──────────────────────────────────
reset role;
\set pasta '11111111-1111-1111-1111-111111111111/comercial/'
create function asn_arq(p_nome text) returns text language sql as $$
  select format('insert into storage.objects (bucket_id, name) values (%L, %L)', 'case-documents',
    '11111111-1111-1111-1111-111111111111/comercial/' || md5('asn-co')::uuid || '/' || p_nome) $$;
grant execute on function asn_arq(text) to anon;
insert into storage.objects (bucket_id, name) select 'case-documents', :'pasta' || md5('asn-co')::uuid || '/' || n
  from unnest(array['assinado_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d.pdf', '1_c.pdf']) n;
set role anon;
select teste_entrar('tk-gestor');
select checa('o gestor abre os dois arquivos da pasta', (select count(*) from storage.objects where name like :'pasta' || md5('asn-co')::uuid || '%') = 2);
with u as (update storage.objects set name = name where name like :'pasta' || md5('asn-co')::uuid || '%' returning name)
  select checa('sobrescrever: o assinado não, nem pelo gestor', (select string_agg(name, ',') from u) like '%/1_c.pdf');
with d as (delete from storage.objects where name like :'pasta' || md5('asn-co')::uuid || '%' returning name)
  select checa('apagar: o assinado também não', (select string_agg(name, ',') from d) like '%/1_c.pdf');
select checa('criar com o nome do assinado é recusado, outro nome passa',
  asn_erro(asn_arq('assinado_9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6e.pdf')) like '%row-level security%' and asn_erro(asn_arq('2_c.pdf')) = 'passou');
reset role;
delete from storage.objects where name like :'pasta' || md5('asn-co')::uuid || '%';

-- ─── Sem licença e desconectar ──────────────────────────────────────────────
select teste_entrar('tk-gestor');
select a1_assinatura_desconectar('zapsign');
select checa('desconectar passa o padrão para a próxima conta', (a1_assinatura_opcoes()->0->>'padrao')::boolean);
reset role;
select checa('a chave da conta desconectada saiu do cofre', not exists (select 1 from vault.secrets where secret like '%SEGREDO-ZS%')
  and (select count(*) from vault.secrets) = 3);
delete from a1_tenant_modules where tenant_id = :'cred' and module_key in ('COMERCIAL', 'LOCACAO');
set role service_role;
select checa('sem licença nada funciona', asn_erro('select a1_assinatura_contas()') = 'modulo_desabilitado'
  and a1_assinatura_opcoes()::text = '[]' and a1_assinaturas_lista('comercial', array[md5('asn-ct')::uuid])::text = '[]'
  and asn_erro($$select a1_assinatura_criar(asn_p())$$) = 'sem_permissao');
reset role;
insert into a1_tenant_modules (tenant_id, module_key) values (:'cred', 'COMERCIAL'), (:'cred', 'LOCACAO') on conflict do nothing;
select teste_entrar(null);

drop function asn_arq(text), asn_plc(jsonb), asn_st2(), asn_l(json), asn_ct(), asn_p(jsonb), asn_erro(text), asn(text);
drop table asn;

\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe,'') as detalhe from prova order by n;
do $$ declare f int; t int; begin
  select count(*) filter (where not passou), count(*) into f, t from prova;
  if f > 0 then raise exception 'PROVA DA ASSINATURA REPROVADA: % de %', f, t; end if;
  raise notice 'PROVA DA ASSINATURA APROVADA (%)', t;
end $$;
