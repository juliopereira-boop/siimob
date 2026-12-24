-- ─── Locação ─────────────────────────────────────────────────────────────────
-- Pessoas e imóveis à mão; contrato, cobrança, repasse e vistoria pelas funções
-- do sistema, para os números saírem como na tela.
insert into a1_lc_pessoas (id, tenant_id, tipo_pessoa, nome, documento, email, telefone, endereco, pix, banco, papeis)
select demo.id('lp-'||n), demo.t(), t, n, case when t = 'pj' then '00000500000100' else demo.cpf(500+i) end, m||'@exemplo.com', '9890000'||lpad((3000+i)::text,4,'0'), e,
  case when 'proprietario' = any (p::text[]) then m||'@exemplo.com' end, case when 'proprietario' = any (p::text[]) then 'Banco Horizonte / 0001 / 1000'||i||'-0' end, p::text[]
from (values
  (1,'pf','Marta Figueira','marta.figueira','Rua das Acácias, 210','{proprietario}'),
  (2,'pf','Otávio Bragança','otavio.braganca','Avenida dos Ventos, 88','{proprietario}'),
  (3,'pf','Célia Bragança','celia.braganca','Avenida dos Ventos, 88','{proprietario}'),
  (4,'pj','Maré Alta Participações','contato.marealta','Rua do Porto, 45','{proprietario}'),
  (5,'pf','Rafael Quintino','rafael.quintino','Rua dos Pinheiros, 77','{inquilino}'),
  (6,'pf','Joana Saldanha','joana.saldanha','Rua do Farol, 19','{inquilino}'),
  (7,'pf','Igor Valadão','igor.valadao','Rua da Lagoa, 330','{inquilino}'),
  (8,'pf','Lívia Tavares','livia.tavares','Rua das Palmeiras, 12','{inquilino}'),
  (9,'pf','Sérgio Campelo','sergio.campelo','Rua do Sol, 501','{inquilino}'),
  (10,'pf','Paula Rezende','paula.rezende','Rua das Dunas, 64','{inquilino}'),
  (11,'pf','Augusto Saldanha','augusto.saldanha','Rua do Farol, 21','{fiador}')) x(i,t,n,m,e,p);

insert into a1_lc_imoveis (id, tenant_id, tipo, finalidade, cep, logradouro, numero, complemento, bairro, cidade, uf, area_m2, quartos, vagas, valor_aluguel, valor_condominio, valor_iptu, situacao, criado_em)
select demo.id('li-'||i), demo.t(), t, f, '65000'||lpad(i::text,3,'0'), l, n, c, b, 'São Luís', 'MA', a, q, g, v, co, ip, s, now() - make_interval(days => 500 - i)
from (values
  (1,'apartamento','residencial','Rua das Gaivotas','120','Apto 302','Ponta do Farol',68,2,1,1800,420,95,'disponivel'),
  (2,'sala','comercial','Avenida dos Holandeses do Porto','900','Sala 11','Renascença',42,0,1,2400,380,130,'disponivel'),
  (3,'casa','residencial','Rua dos Manacás','45',null,'Cohama',140,3,2,2600,0,110,'disponivel'),
  (4,'apartamento','residencial','Rua das Marés','77','Apto 1104','Calhau',84,3,2,3100,650,160,'disponivel'),
  (5,'loja','comercial','Rua do Comércio Novo','18','Loja B','Centro',55,0,0,1900,0,85,'disponivel'),
  (6,'apartamento','residencial','Rua das Gaivotas','120','Apto 501','Ponta do Farol',68,2,1,1850,420,95,'disponivel'),
  (7,'casa','residencial','Rua dos Ipês','9',null,'Turu',110,3,1,1700,0,70,'manutencao'),
  (8,'apartamento','residencial','Rua das Marés','77','Apto 602','Calhau',84,3,2,3000,650,160,'disponivel')) x(i,t,f,l,n,c,b,a,q,g,v,co,ip,s);
insert into a1_lc_imovel_donos (tenant_id, imovel_id, pessoa_id, percentual)
select demo.t(), demo.id('li-'||i), demo.id('lp-'||p), v from (values (1,'Marta Figueira',100),(2,'Maré Alta Participações',100),(3,'Otávio Bragança',60),(3,'Célia Bragança',40),
  (4,'Marta Figueira',100),(5,'Maré Alta Participações',100),(6,'Marta Figueira',100),(7,'Otávio Bragança',100),(8,'Maré Alta Participações',100)) x(i,p,v);

-- Variação mensal dos índices (números inventados), até o mês passado.
insert into a1_lc_indices (indice, mes, valor)
select i, (date_trunc('month', current_date) - make_interval(months => g))::date, round((b + ((g * 7) % 5) * 0.06)::numeric, 2)
from (values ('IGPM',0.31),('IPCA',0.28),('INPC',0.27)) x(i,b), generate_series(1, 18) g on conflict do nothing;

select demo.entrar('demo-helena');
insert into a1_lc_contratos (id, tenant_id, imovel_id, inquilino_id, finalidade, data_inicio, prazo_meses, dia_vencimento, valor_aluguel, indice_reajuste, garantia_tipo, garantia_valor, fiador_id, garantia_detalhe, encargos, criado_em)
select demo.id('lk-'||k), demo.t(), demo.id('li-'||im), demo.id('lp-'||iq), f, (date_trunc('month', current_date) + make_interval(months => ini))::date + d, pz, dv, v, ix, g, gv, case when g = 'fiador' then demo.id('lp-Augusto Saldanha') end, gd, e::jsonb, now() - make_interval(days => 400 - k)
from (values
  (1,1,'Rafael Quintino','residencial',-12,0,30,5,1800,'IPCA','caucao',5400,'Depósito em conta poupança','[{"descricao":"Condomínio","valor":"420.00","destino":"terceiro"},{"descricao":"IPTU","valor":"95.00","destino":"proprietario"}]'),
  (2,2,'Joana Saldanha','comercial',-8,4,36,10,2400,'IGPM','fiador',null,null,'[{"descricao":"Condomínio","valor":"380.00","destino":"terceiro"}]'),
  (3,3,'Igor Valadão','residencial',-5,9,30,28,2600,'IPCA','seguro_fianca',null,'Apólice 2026-118','[{"descricao":"IPTU","valor":"110.00","destino":"proprietario"}]'),
  (4,4,'Lívia Tavares','residencial',-28,19,30,15,3100,'INPC','caucao',6200,null,'[{"descricao":"Condomínio","valor":"650.00","destino":"terceiro"}]'),
  (5,5,'Sérgio Campelo','comercial',-14,0,24,8,1900,'IGPM','nenhuma',null,null,'[]'),
  (6,6,'Paula Rezende','residencial',1,0,30,10,1850,'IPCA','caucao',3700,null,'[{"descricao":"Condomínio","valor":"420.00","destino":"terceiro"}]')) x(k,im,iq,f,ini,d,pz,dv,v,ix,g,gv,gd,e);
select a1_lc_ativar_contrato(demo.id('lk-'||k)) from generate_series(1, 5) k;

-- Três meses de cobrança: tudo pago, menos o que está em aberto neste mês.
select a1_lc_gerar_cobrancas((date_trunc('month', current_date) - make_interval(months => g))::date) from generate_series(3, 0, -1) g;
select a1_lc_baixar_cobranca(b.id, least(current_date, case when b.contrato_id = demo.id('lk-2') and b.competencia = (date_trunc('month', current_date) - interval '2 months')::date then b.vencimento + 6 else b.vencimento - 1 end), 'pix', b.versao)
from a1_lc_cobrancas b where b.tenant_id = demo.t() and b.contrato_id <> demo.id('lk-5')
  and (b.competencia < date_trunc('month', current_date) or b.contrato_id in (demo.id('lk-1'), demo.id('lk-4'))) order by b.competencia;
select a1_lc_baixar_cobranca(b.id, b.vencimento, 'boleto', b.versao) from a1_lc_cobrancas b where b.contrato_id = demo.id('lk-5') and b.competencia < date_trunc('month', current_date) - interval '1 month';
select a1_lc_pagar_repasse(r.id, r.previsto_para) from a1_lc_repasses r join a1_lc_cobrancas b on b.id = r.cobranca_id where r.tenant_id = demo.t() and b.competencia < date_trunc('month', current_date);
insert into a1_lc_lancamentos (tenant_id, contrato_id, descricao, valor, data) values (demo.t(), demo.id('lk-3'), 'Troca da torneira da cozinha', 180, current_date - 4);

-- O quinto contrato saiu antes do fim.
select a1_lc_cancelar_cobranca(b.id, b.versao, 'Contrato rescindido') from a1_lc_cobrancas b where b.contrato_id = demo.id('lk-5') and b.competencia = date_trunc('month', current_date)::date and b.status = 'aberta';
select a1_lc_rescindir_contrato(demo.id('lk-5'), greatest(current_date - 12, date_trunc('month', current_date)::date), null, true, current_date + 8, 'Inquilino mudou de cidade');

-- Vistorias: entrada concluída, entrada e saída do contrato rescindido e uma em andamento.
insert into a1_lc_vistorias (id, tenant_id, imovel_id, contrato_id, tipo, data, responsavel)
select demo.id('lv-'||i), demo.t(), demo.id('li-'||im), demo.id('lk-'||k), t, d, r from (values
  (1,1,1,'entrada',(date_trunc('month', current_date) - interval '12 months')::date,'Marcelo Pinho'), (2,5,5,'entrada',(date_trunc('month', current_date) - interval '14 months')::date,'Marcelo Pinho'),
  (3,5,5,'saida',current_date - 10,'Ingrid Lopes'), (4,3,3,'periodica',current_date - 1,'Ingrid Lopes')) x(i,im,k,t,d,r);
insert into a1_lc_vistoria_itens (tenant_id, vistoria_id, ordem, comodo, item, estado, observacao)
select demo.t(), demo.id('lv-'||v), o, c, i, e, ob from (values
  (1,1,'Sala','Paredes e pintura','novo',null),(1,2,'Sala','Piso','bom',null),(1,3,'Sala','Janelas e vidros','bom',null),(1,4,'Cozinha','Pia e torneira','bom',null),(1,5,'Cozinha','Armários','regular','Uma porta desalinhada'),(1,6,'Banheiro','Chuveiro','novo',null),
  (2,1,'Loja','Paredes e pintura','novo',null),(2,2,'Loja','Piso','bom',null),(2,3,'Loja','Porta de enrolar','bom',null),(2,4,'Banheiro','Louças e metais','bom',null),
  (3,1,'Loja','Paredes e pintura','regular','Furos de prateleira na parede do fundo'),(3,2,'Loja','Piso','bom',null),(3,3,'Loja','Porta de enrolar','ruim','Trava quebrada'),(3,4,'Banheiro','Louças e metais','bom',null),
  (4,1,'Sala','Paredes e pintura','bom',null),(4,2,'Sala','Piso','bom',null),(4,3,'Cozinha','Pia e torneira','novo','Torneira trocada neste mês')) x(v,o,c,i,e,ob);
select a1_lc_concluir_vistoria(demo.id('lv-'||i)) from generate_series(1, 3) i;
