-- =============================================================================
-- PROVA DE 2026-12-27_correcoes_venda_e_financeiro.sql
-- Roda depois das provas do Financeiro, no mesmo banco (THE CRED 111 com Venda,
-- Disposição, Repasse e Financeiro; Outro Cliente 222).
--
-- Cada verificação é um defeito visto na tela: valor 100 vezes maior no Repasse,
-- id no lugar do nome do empreendimento, venda de reserva que nunca concluía,
-- estorno que desfazia só um lado, etapa que não se excluía, ciclo sem desligar.
-- =============================================================================
\set ON_ERROR_STOP on
truncate prova;
\o /dev/null
reset role;
create temp table cv (k text primary key, v text);
grant all on cv to anon;
create or replace function pg_temp.g(p text) returns text language sql as $$ select v from cv where k = p $$;

select teste_entrar('tk-gestor');
delete from a1_config where tenant_id = '11111111-1111-1111-1111-111111111111' and key in ('geral', 'pa_regras');

-- ─── 1. Venda da pré-análise ────────────────────────────────────────────────
insert into a1_pa_pessoas (id, tenant_id, nome, documento) values
  ('7c000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'Marta Correções', '86288366757');
insert into a1_pre_analises (id, tenant_id, empreendimento_id, corretor_id, situacao_id, unidade) values
  ('8c000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'd1000000-0000-0000-0000-000000000002',
   'b0000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-000000000002', 'P-104');
insert into a1_pa_participantes (tenant_id, pre_analise_id, pessoa_id, papel, renda_declarada) values
  ('11111111-1111-1111-1111-111111111111', '8c000000-0000-0000-0000-000000000001', '7c000000-0000-0000-0000-000000000001', 'TITULAR', 450000);
insert into a1_pa_analises_credito (tenant_id, pre_analise_id, versao, status, valor_aprovado, valor_subsidio, valor_fgts, valor_total)
values ('11111111-1111-1111-1111-111111111111', '8c000000-0000-0000-0000-000000000001', 1, 'APROVADO', 18000000, 3000000, 1050050, 22050050);
insert into cv values ('pa', a1_criar_comercial('8c000000-0000-0000-0000-000000000001')::text);
select checa('a renda declarada aparece na fotografia quando não há analisada',
  (select origem_snapshot->'participantes'->0->>'renda_analisada' from a1_comerciais where id = pg_temp.g('pa')::uuid) = '450000');
update a1_comerciais set proposta = proposta || '{"valor_venda": 24100000}' where id = pg_temp.g('pa')::uuid;
insert into cv values ('capa', a1_criar_repasse_do_comercial(pg_temp.g('pa')::uuid)::text);
select checa('o Repasse recebe o NOME do empreendimento, não o id',
  (select development from a1_cases where id = pg_temp.g('capa')::uuid) = 'Parque das Águas',
  (select development from a1_cases where id = pg_temp.g('capa')::uuid));
select checa('e os valores em reais, no formato da aba Valores',
  (select payload->'valores' from a1_cases where id = pg_temp.g('capa')::uuid)
  = '{"valor_previsto":"241.000,00","valor_divida":"180.000,00","valor_subsidio":"30.000,00","valor_fgts":"10.500,50","valor_financiado":"220.500,50","saldo_devedor":"20.499,50"}'::jsonb,
  (select payload->>'valores' from a1_cases where id = pg_temp.g('capa')::uuid));
select checa('com o valor do contrato na coluna do processo',
  (select contract_value from a1_cases where id = pg_temp.g('capa')::uuid) = 241000);
select checa('chamar de novo devolve o mesmo cartão',
  a1_criar_repasse_do_comercial(pg_temp.g('pa')::uuid)::text = pg_temp.g('capa'));

-- ─── 2. Venda da reserva direta, sem pré-análise ────────────────────────────
insert into a1_reservas (id, tenant_id, empreendimento_id, unidade_id, codigo, status, cliente, fluxo, corretor_id, valor_unidade)
select '9c000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', u.empreendimento_id, u.id, 'RS-CORR', 'ATIVA',
  '{"titular":{"nome":"Rui Direto","cpf":"11144477735","renda":7600.5},"conjuge":{"nome":"Bia Direta","cpf":"39053344705","renda":3100},"associados":[{"nome":"Leo","cpf":"52998224725","renda":"1800"}]}',
  '[]', 'b0000000-0000-0000-0000-000000000001', 200000
  from a1_unidades u where u.codigo = 'B1-102';
insert into cv values ('rs', a1_reserva_criar_venda('9c000000-0000-0000-0000-000000000001')::text);
select checa('a renda da ficha entra em centavos para titular, cônjuge e associado',
  (select jsonb_agg((p->>'renda_analisada')::bigint) from a1_comerciais c, jsonb_array_elements(c.origem_snapshot->'participantes') p
    where c.id = pg_temp.g('rs')::uuid) = '[760050, 310000, 180000]',
  (select origem_snapshot->>'participantes' from a1_comerciais where id = pg_temp.g('rs')::uuid));
select checa('a venda da reserva pode ir para o Repasse', a1_co_pode_criar_repasse(pg_temp.g('rs')::uuid) is null,
  a1_co_pode_criar_repasse(pg_temp.g('rs')::uuid));
select checa('e o cartão nasce', tenta(format($$insert into cv values ('cars', a1_criar_repasse_do_comercial(%L)::text)$$, pg_temp.g('rs'))) is null);
select checa('com titular, CPF, empreendimento e unidade da reserva',
  (select client_name = 'Rui Direto' and regexp_replace(client_cpf, '\D', '', 'g') = '11144477735'
      and development = 'Residencial das Flores' and unit = 'B1-102' from a1_cases where id = pg_temp.g('cars')::uuid),
  (select concat_ws('|', client_name, client_cpf, development, unit) from a1_cases where id = pg_temp.g('cars')::uuid));

-- ─── 3. Venda avulsa ────────────────────────────────────────────────────────
select checa('com a regra desligada, a avulsa é recusada',
  tenta($$select a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => null, p_titular => 'X')$$) like '%venda_avulsa_desligada%');
insert into a1_config (tenant_id, key, value) values ('11111111-1111-1111-1111-111111111111', 'geral', '{"criar_venda_avulsa":true}');
set role anon;
select checa('CPF incompleto é recusado',
  tenta($$select a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => null, p_titular => 'X', p_titular_cpf => '123')$$) like '%cpf_invalido%');
select checa('CPF sem nome também',
  tenta($$select a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => null, p_titular_cpf => '111.444.777-35')$$) like '%titular_sem_nome%');
select checa('empreendimento de outro cliente é recusado',
  tenta($$select a1_criar_comercial_avulso(p_empreendimento => 'd2000000-0000-0000-0000-000000000001', p_unidade => null, p_titular => 'X')$$) like '%empreendimento_fora_do_cliente%');
insert into cv values ('av', tenta($$insert into cv values ('avid', a1_criar_comercial_avulso(p_empreendimento => 'd1000000-0000-0000-0000-000000000001',
  p_unidade => 'B1-001', p_valor_venda => 19990000, p_titular => ' Nina Avulsa ', p_titular_cpf => '111.444.777-35')::text)$$));
select checa('a avulsa nasce com o cliente', pg_temp.g('avid') is not null, pg_temp.g('av'));
select checa('corretor de outro cliente é recusado',
  tenta($$select a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => null, p_corretor => gen_random_uuid())$$) like '%pessoa_fora_do_cliente%');
reset role;
update a1_partners set permissions = permissions || '{"co_ver":true,"co_editar":true}' where id = 'b0000000-0000-0000-0000-000000000001';
set role anon;
select teste_entrar('tk-ana');
insert into cv values ('ana', a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => 'X1', p_titular => 'Cliente da Ana', p_corretor => 'b0000000-0000-0000-0000-000000000002')::text);
select checa('a corretora cria no próprio nome e enxerga a venda',
  (select corretor_id from a1_comerciais where id = pg_temp.g('ana')::uuid) = 'b0000000-0000-0000-0000-000000000001');
select teste_entrar('tk-gestor');
reset role;
insert into cv values ('caav', a1_criar_repasse_do_comercial(pg_temp.g('avid')::uuid)::text);
select checa('e conclui no Repasse com nome, CPF e valor',
  (select client_name = 'Nina Avulsa' and client_cpf = '11144477735' and payload->'valores' = '{"valor_previsto":"199.900,00"}'
     from a1_cases where id = pg_temp.g('caav')::uuid),
  (select concat_ws('|', client_name, client_cpf, payload->>'valores') from a1_cases where id = pg_temp.g('caav')::uuid));
insert into cv values ('sem', a1_criar_comercial_avulso(p_empreendimento => null, p_unidade => null)::text);
select checa('sem nome de cliente, o Repasse continua recusando', a1_co_pode_criar_repasse(pg_temp.g('sem')::uuid) like 'sem titular%');
select teste_entrar('tk-outro');
select checa('outro cliente não leva a venda de THE CRED ao Repasse',
  a1_co_pode_criar_repasse(pg_temp.g('sem')::uuid) = 'comercial não encontrado'
  and tenta(format($$select a1_criar_repasse_do_comercial(%L)$$, pg_temp.g('sem'))) like '%fora_do_cliente%');
select checa('ninguém de fora chama as funções internas',
  not has_function_privilege('anon', 'a1_co_titular(uuid)', 'execute') and not has_function_privilege('anon', 'a1_centavos(text)', 'execute'));

-- ─── 4. Estorno desfaz os dois lados ────────────────────────────────────────
select teste_entrar('tk-gestor');
insert into cv values ('conta', (select id::text from a1_fin_contas where tenant_id = '11111111-1111-1111-1111-111111111111' order by criado_em limit 1));
insert into a1_fin_carteiras (id, tenant_id, comercial_id, cliente_nome, status) values
  ('ec000000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', pg_temp.g('sem')::uuid, 'Cliente da Carteira', 'ativa');
insert into a1_fin_parcelas (id, tenant_id, carteira_id, serie, numero, vencimento, valor) values
  ('ec100000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'ec000000-0000-0000-0000-000000000001', 'ATO', 1, current_date, 500);
select a1_fin_parcela_baixar_int('ec100000-0000-0000-0000-000000000001', current_date,
  (a1_fin_parcela_calc('ec100000-0000-0000-0000-000000000001', current_date)->>'total')::numeric, pg_temp.g('conta')::uuid, 'pix', 0);
insert into cv values ('lp', (select lancamento_id::text from a1_fin_parcelas where id = 'ec100000-0000-0000-0000-000000000001'));
set role anon;
select checa('estorno da parcela com a versão velha é recusado',
  tenta(format($$select a1_fin_estornar(%L, 99)$$, pg_temp.g('lp'))) like '%versao_desatualizada%');
insert into cv values ('e1', coalesce(tenta(format($$select a1_fin_estornar(%L, (select versao from a1_fin_lancamentos where id = %L))$$, pg_temp.g('lp'), pg_temp.g('lp'))), 'ok'));
reset role;
select checa('estornar o recebimento reabre a parcela e a carteira, sem lançamento solto',
  (select status = 'aberta' and lancamento_id is null and valor_pago is null from a1_fin_parcelas where id = 'ec100000-0000-0000-0000-000000000001')
  and (select status = 'ativa' from a1_fin_carteiras where id = 'ec000000-0000-0000-0000-000000000001')
  and not exists (select 1 from a1_fin_lancamentos where id = pg_temp.g('lp')::uuid), pg_temp.g('e1'));

insert into a1_fin_extratos (id, tenant_id, conta_id, arquivo) values
  ('ec200000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', pg_temp.g('conta')::uuid, 'c.ofx');
insert into a1_fin_extrato_itens (id, tenant_id, extrato_id, conta_id, fitid, data, valor, descricao) values
  ('ec300000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'ec200000-0000-0000-0000-000000000001', pg_temp.g('conta')::uuid, 'C1', current_date, -39.9, 'TARIFA'),
  ('ec300000-0000-0000-0000-000000000002', '11111111-1111-1111-1111-111111111111', 'ec200000-0000-0000-0000-000000000001', pg_temp.g('conta')::uuid, 'C2', current_date, -80, 'LUZ');
insert into a1_fin_lancamentos (id, tenant_id, tipo, descricao, valor, vencimento) values
  ('ec400000-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111', 'pagar', 'Conta de luz', 80, current_date);
set role anon;
insert into cv values ('lx', a1_fin_extrato_criar_lancamento('ec300000-0000-0000-0000-000000000001', 'Tarifa', null, null)->>'lancamento_id');
select a1_fin_extrato_conciliar('ec300000-0000-0000-0000-000000000002', 'ec400000-0000-0000-0000-000000000001', null);
select a1_fin_estornar(pg_temp.g('lx')::uuid, (select versao from a1_fin_lancamentos where id = pg_temp.g('lx')::uuid));
select a1_fin_estornar('ec400000-0000-0000-0000-000000000001', (select versao from a1_fin_lancamentos where id = 'ec400000-0000-0000-0000-000000000001'));
reset role;
select checa('estornar o lançamento criado pelo extrato devolve a linha a pendente e tira o lançamento',
  (select status = 'pendente' and lancamento_id is null from a1_fin_extrato_itens where id = 'ec300000-0000-0000-0000-000000000001')
  and not exists (select 1 from a1_fin_lancamentos where id = pg_temp.g('lx')::uuid));
select checa('estornar o que foi conciliado devolve a linha e reabre o lançamento, que continua lá',
  (select status = 'pendente' and lancamento_id is null from a1_fin_extrato_itens where id = 'ec300000-0000-0000-0000-000000000002')
  and (select status = 'aberto' and pago_em is null from a1_fin_lancamentos where id = 'ec400000-0000-0000-0000-000000000001'));

-- ─── 5. Workflow da Pré-análise ─────────────────────────────────────────────
insert into a1_pa_situacoes (id, tenant_id, nome, ordem) values
  ('5a000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', 'Sem uso', 90);
insert into a1_pa_transicoes (id, tenant_id, de_id, para_id) values
  ('5b000000-0000-0000-0000-0000000000e1', '11111111-1111-1111-1111-111111111111', '5a000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-0000000000e1');
set role anon;
select teste_entrar('tk-ana');
select tenta($$delete from a1_pa_situacoes where id = '5a000000-0000-0000-0000-0000000000e1'$$);
select teste_entrar('tk-outro');
select tenta($$delete from a1_pa_situacoes where id = '5a000000-0000-0000-0000-0000000000e1'$$);
reset role;
select checa('corretora e outro cliente não excluem a etapa',
  exists (select 1 from a1_pa_situacoes where id = '5a000000-0000-0000-0000-0000000000e1'));
set role anon;
select teste_entrar('tk-gestor');
select checa('etapa com pré-análise dentro não se exclui',
  tenta($$delete from a1_pa_situacoes where id = '5a000000-0000-0000-0000-000000000002'$$) like '%foreign key%');
insert into cv values ('dt', coalesce(tenta($$delete from a1_pa_transicoes where id = '5b000000-0000-0000-0000-0000000000e1'$$), 'ok'));
insert into cv values ('ds', coalesce(tenta($$delete from a1_pa_situacoes where id = '5a000000-0000-0000-0000-0000000000e1'$$), 'ok'));
reset role;
select checa('o gestor exclui a transição e a etapa sem uso',
  not exists (select 1 from a1_pa_situacoes where id = '5a000000-0000-0000-0000-0000000000e1')
  and not exists (select 1 from a1_pa_transicoes where id = '5b000000-0000-0000-0000-0000000000e1'), pg_temp.g('dt') || ' / ' || pg_temp.g('ds'));

-- ─── 6. Desligar o ciclo ────────────────────────────────────────────────────
insert into a1_pa_ciclo_config (tenant_id, nome, ativo, empresa_id, correspondente_id)
select t.id, 'Equipe', true, null, null from a1_tenants t where t.slug in ('thecred', 'outro');
set role anon;
select teste_entrar('tk-ana');
select checa('corretora não desliga o ciclo', tenta($$select a1_pa_ciclo_desativar()$$) like '%sem_permissao%');
select teste_entrar('tk-gestor');
insert into cv values ('cd', coalesce(tenta($$select a1_pa_ciclo_desativar()$$), 'ok'));
select checa('desligar de novo não é erro', tenta($$select a1_pa_ciclo_desativar()$$) is null);
reset role;
select checa('o gestor desliga o dele e só o dele',
  not exists (select 1 from a1_pa_ciclo_config where ativo and tenant_id = '11111111-1111-1111-1111-111111111111')
  and exists (select 1 from a1_pa_ciclo_config where ativo and tenant_id = '22222222-2222-2222-2222-222222222222'), pg_temp.g('cd'));
select checa('e fica na auditoria uma vez',
  (select count(*) from a1_pa_ciclo_auditoria where acao = 'CICLO_DESLIGADO') = 1);

-- =============================================================================
\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe,'') as detalhe from prova order by n;
do $$
declare f int; t int;
begin
  select count(*) filter (where not passou), count(*) into f, t from prova;
  if f > 0 then raise exception 'PROVA DAS CORREÇÕES DA VENDA REPROVADA: % de % falharam', f, t; end if;
  raise notice 'PROVA DAS CORREÇÕES DA VENDA APROVADA (%)', t;
end $$;
