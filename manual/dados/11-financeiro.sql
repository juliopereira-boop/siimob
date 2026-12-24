-- ─── Financeiro ──────────────────────────────────────────────────────────────
-- Um ano de movimento: negócios com comissão em todas as situações, contas a
-- receber e a pagar, carteira de parcelas, extrato importado, orçamento e centros
-- de custo. Funciona só com 01, 02, 03 e 07; o que Venda e Locação já tiverem
-- lançado aqui (gatilhos do sistema) entra junto.
select demo.entrar('demo-helena');
select a1_fin_iniciar();

-- As comissões caem em "Comissão de venda", como numa imobiliária. O tipo da
-- empresa volta ao original no fim do arquivo.
create table demo.fin_tipo as select tipo_cliente from a1_tenants where id = demo.t();
update a1_tenants set tipo_cliente = 'imobiliaria' where id = demo.t();

-- ── Contas, categorias e centros de custo ────────────────────────────────────
insert into a1_fin_contas (id, tenant_id, nome, tipo, banco, agencia, conta, saldo_inicial, saldo_inicial_em, criado_em) values
  (demo.id('fc-horizonte'), demo.t(), 'Banco Horizonte PJ', 'banco', 'Banco Horizonte', '0001', '45210-7', 38500, (date_trunc('month', current_date) - interval '12 months')::date, now() - interval '3 hours'),
  (demo.id('fc-vale'), demo.t(), 'Banco do Vale', 'banco', 'Banco do Vale', '0002', '1180-3', 9200, (date_trunc('month', current_date) - interval '12 months')::date, now() - interval '2 hours'),
  (demo.id('fc-reserva'), demo.t(), 'Reserva aplicada', 'aplicacao', 'Banco Horizonte', '0001', '45210-7', 60000, (date_trunc('month', current_date) - interval '12 months')::date, now() - interval '1 hour');
update a1_fin_contas set saldo_inicial = 1500, saldo_inicial_em = (date_trunc('month', current_date) - interval '12 months')::date
 where tenant_id = demo.t() and tipo = 'caixa';
insert into a1_fin_categorias (id, tenant_id, nome, tipo, grupo_dre) values
  (demo.id('fk-rend'), demo.t(), 'Rendimento de aplicação', 'receita', 'financeira_receita'),
  (demo.id('fk-tarifa'), demo.t(), 'Tarifas bancárias', 'despesa', 'financeira_despesa');
insert into a1_fin_centros (id, tenant_id, nome, tipo, empreendimento_id) values
  (demo.id('ce-dunas'), demo.t(), 'Jardim das Dunas', 'empreendimento', demo.id('d-jardim')),
  (demo.id('ce-sede'), demo.t(), 'Sede', 'filial', null),
  (demo.id('ce-plantao'), demo.t(), 'Plantão de vendas', 'projeto', null);
update a1_fin_config set conta_padrao = demo.id('fc-horizonte'), prazo_receber_dias = 30,
  etapa_repasse = demo.id('st-repasse--Contrato assinado'), etapa_registro = demo.id('st-registro--Registrado'),
  carteira_ativa = true, lembrete_ativo = true, lembrete_dias = '{-3,0,1,7}',
  lembrete_modelo = '{"nome":"lembrete_parcela","idioma":"pt_BR","corpo":"Olá {{1}}, sua parcela de {{2}} vence em {{3}} ({{4}}). Se já pagou, desconsidere."}'
 where tenant_id = demo.t();

-- ── Regras de comissão ───────────────────────────────────────────────────────
insert into a1_fin_regras (id, tenant_id, nome, direcao, papel, origem, empreendimento, partner_id, base, tipo_calculo, percentual, valor_fixo, imposto_pct, liberacao, pagador, criado_em)
select demo.id('fr-'||i), demo.t(), n, d, p, o, e, case when par is not null then demo.p(par) end, b, case when fx is null then 'percentual' else 'fixo' end, pct, fx, imp, l, pag, now() - make_interval(mins => 60 - i)
from (values
  (1,'Comissão de venda: 6% do negócio','receber','empresa','todas',null,null,'valor',6::numeric,null::numeric,0,'recebimento','Incorporadora'),
  (2,'Corretor: 40% da comissão','pagar','corretor','todas',null,null,'comissao_empresa',40,null,0,'recebimento',null),
  (3,'Coordenador: 5% da comissão','pagar','coordenador','todas',null,null,'comissao_empresa',5,null,0,'recebimento',null),
  (4,'Captador: 10% da comissão','pagar','captador','todas',null,null,'comissao_empresa',10,null,0,'recebimento',null),
  (5,'Corretor no Residencial Farol: 2% da venda','pagar','corretor','todas','Residencial Farol',null,'valor',2,null,0,'assinatura',null),
  (6,'Larissa Mendes: 45% da comissão','pagar','corretor','todas',null,'Larissa Mendes','comissao_empresa',45,null,0,'recebimento',null),
  (7,'Indicação: R$ 500 por venda','pagar','indicador','todas',null,null,'valor',null,500,0,'venda',null),
  (8,'Comissão bancária: 1% do financiado','receber','empresa','repasse',null,null,'valor_financiado',1,null,0,'recebimento','Banco Horizonte'),
  (9,'Corretor no repasse: 20% da comissão','pagar','corretor','repasse',null,null,'comissao_empresa',20,null,0,'recebimento',null),
  (10,'Analista: R$ 150 por contrato','pagar','analista','repasse',null,null,'valor',null,150,0,'recebimento',null),
  (11,'Honorários do registro: R$ 1.500','receber','empresa','registro',null,null,'valor',null,1500,0,'recebimento','Cliente')
) v(i,n,d,p,o,e,par,b,pct,fx,imp,l,pag);

-- Negócios que a Venda já tiver mandado para cá antes de existirem as regras.
do $$ declare r record; begin
  for r in select id from a1_fin_negocios where tenant_id = demo.t() and status = 'ativo' loop
    perform a1_fin_recalcular(r.id);
  end loop;
end $$;

-- ── Negócios e comissões ─────────────────────────────────────────────────────
-- fim: PAGA (recebida e paga ao time), LIBERADA (recebida, falta pagar o time),
-- PARCIAL (metade recebida), ABERTA (a vencer), VENCIDA, CANCELADO.
do $$
declare
  r record; v_neg uuid; l a1_fin_lancamentos; v_rec date; v_partes jsonb; v_h uuid := demo.id('fc-horizonte'); c uuid;
begin
  for r in select * from (values
    (348,'Adauto Meireles','Parque dos Mangues','B2-101',284000,'Camila Rocha',null,'PAGA','comercial'),
    (331,'Brenda Falcão','Residencial Farol','B1-104',338000,'Diego Farias',null,'PAGA','comercial'),
    (309,'Célio Andrade','Parque dos Mangues','B2-203',291000,'Larissa Mendes','Paulo Siqueira','PAGA','comercial'),
    (292,'Denise Prates','Residencial Farol','B1-201',342000,'Camila Rocha',null,'PAGA','comercial'),
    (274,'Emerson Luz','Parque dos Mangues','B2-304',289000,'Thiago Barros',null,'PAGA','comercial'),
    (256,'Flávia Rocha Lins','Parque dos Mangues','B2-402',296000,'Diego Farias',null,'PAGA','comercial'),
    (239,'Gilson Pacheco','Residencial Farol','B1-303',351000,'Camila Rocha',null,'PAGA','comercial'),
    (221,'Helen Sarmento','Parque dos Mangues','B2-104',287000,'Larissa Mendes',null,'PAGA','comercial'),
    (203,'Igor Vasques','Residencial Farol','B1-404',355000,'Diego Farias',null,'PAGA','comercial'),
    (188,'Janaína Couto','Parque dos Mangues','B2-501',299000,'Thiago Barros','Camila Rocha','PAGA','comercial'),
    (170,'Kléber Moraes','Parque dos Mangues','B2-303',292000,'Camila Rocha',null,'PAGA','comercial'),
    (151,'Lorena Bastos','Residencial Farol','B1-502',358000,'Larissa Mendes',null,'PAGA','comercial'),
    (133,'Murilo Teixeira','Parque dos Mangues','B2-502',302000,'Diego Farias',null,'PAGA','comercial'),
    (118,'Neide Carvalhal','Residencial Farol','B1-603',361000,'Camila Rocha',null,'PAGA','comercial'),
    (101,'Osvaldo Peixoto','Parque dos Mangues','B2-201',290000,'Thiago Barros',null,'PAGA','comercial'),
    (84,'Patrícia Lemos','Parque dos Mangues','B2-404',298000,'Larissa Mendes',null,'PAGA','comercial'),
    (68,'Quirino Dantas','Residencial Farol','B1-701',366000,'Diego Farias',null,'PAGA','comercial'),
    (61,'Isabela Queiroz','Parque dos Mangues','B1-501',291000,'Diego Farias',null,'PAGA','repasse'),
    (58,'Olívia Freitas','Residencial Farol','B1-601',351000,null,null,'PAGA','registro'),
    (47,'Rosana Pires','Parque dos Mangues','B2-503',303000,'Camila Rocha',null,'LIBERADA','comercial'),
    (41,'Saulo Nogueira','Residencial Farol','B1-704',369000,'Larissa Mendes',null,'VENCIDA','comercial'),
    (36,'Tainá Moreira','Parque dos Mangues','B2-202',293000,'Thiago Barros',null,'PARCIAL','comercial'),
    (27,'Ulisses Coelho','Parque dos Mangues','B2-504',305000,'Diego Farias',null,'CANCELADO','comercial'),
    (24,'João Pedro Vaz','Jardim das Dunas','B1-202',209000,'Thiago Barros',null,'ABERTA','repasse'),
    (19,'Hugo Salviano','Residencial Farol','B1-802',352000,'Diego Farias',null,'ABERTA','comercial'),
    (11,'Nádia Cordeiro','Parque dos Mangues','B2-302',286000,'Camila Rocha','Larissa Mendes','ABERTA','comercial'),
    (4,'Valéria Assunção','Residencial Farol','B1-804',372000,'Camila Rocha',null,'ABERTA','comercial')
  ) v(dias, cli, emp, uni, valor, corr, capt, fim, origem) loop
    c := demo.p(r.corr);
    select coalesce(jsonb_agg(x), '[]') into v_partes from (
      select a1_fin_part(demo.t(), 'corretor', c, null) x where r.origem <> 'registro'
      union all select a1_fin_coord(demo.t(), c) where r.origem = 'comercial'
      union all select a1_fin_part(demo.t(), 'captador', demo.p(r.capt), null) where r.capt is not null
      union all select a1_fin_part(demo.t(), 'analista', demo.p('Ingrid Lopes'), null) where r.origem = 'repasse') s where x is not null;
    v_neg := a1_fin_registrar(demo.t(), r.origem,
      case when r.origem in ('repasse', 'registro') then demo.id(r.origem || '-' || r.cli) else demo.id('fv-' || r.cli) end,
      jsonb_build_object('descricao', concat_ws(' · ', r.cli, r.emp || ' ' || r.uni), 'cliente_nome', r.cli, 'empreendimento', r.emp,
        'unidade', r.uni, 'valor', r.valor, 'valor_financiado', round(r.valor * 0.8, -2), 'data', current_date - r.dias,
        'assinado_em', case when r.fim in ('PAGA', 'LIBERADA', 'VENCIDA') then current_date - r.dias + 20 end), v_partes);
    update a1_fin_negocios set criado_em = now() - make_interval(days => r.dias) where id = v_neg;
    update a1_fin_comissoes set criado_em = now() - make_interval(days => r.dias) where negocio_id = v_neg;
    if r.fim = 'CANCELADO' then
      perform a1_fin_cancelar_negocio(v_neg, 'Distrato: o cliente desistiu da compra');
      continue;
    end if;
    if r.fim in ('PAGA', 'LIBERADA', 'PARCIAL') then
      v_rec := least(current_date - r.dias + 28, current_date - 2);
      if r.fim = 'LIBERADA' then v_rec := current_date - 5; elsif r.fim = 'PARCIAL' then v_rec := current_date - 8; end if;
      select * into l from a1_fin_lancamentos where negocio_id = v_neg and tipo = 'receber';
      perform a1_fin_baixar(l.id, v_rec, case when r.fim = 'PARCIAL' then round(l.valor / 2, 2) else l.valor end, v_h, 'transferencia', l.versao);
      update a1_fin_lancamentos set vencimento = v_rec + 5 where negocio_id = v_neg and tipo = 'pagar';
    end if;
    if r.fim = 'PAGA' then
      for l in select * from a1_fin_lancamentos where negocio_id = v_neg and tipo = 'pagar' loop
        perform a1_fin_baixar(l.id, least(v_rec + 4, current_date - 1), l.valor, v_h, 'pix', l.versao);
      end loop;
    end if;
    if r.fim = 'VENCIDA' then
      update a1_fin_lancamentos set vencimento = current_date + 2 where negocio_id = v_neg and tipo = 'pagar';
    end if;
  end loop;
  -- O coordenador da venda já recebida ganhou primeiro.
  select x.* into l from a1_fin_lancamentos x where x.tipo = 'pagar' and x.status = 'aberto' and x.pessoa = 'Renata Moura' and x.tenant_id = demo.t() order by x.vencimento limit 1;
  if l.id is not null then perform a1_fin_baixar(l.id, current_date - 1, l.valor, v_h, 'pix', l.versao); end if;
end $$;

-- ── Despesas e outras receitas ───────────────────────────────────────────────
-- Do mês -11 ao mês +5. O que já venceu está pago, menos o que a lista de baixo
-- deixa em aberto de propósito.
insert into a1_fin_lancamentos (tenant_id, tipo, descricao, categoria_id, conta_id, valor, vencimento, competencia, status, pago_em, valor_pago, forma, pessoa, centro_id, criado_em)
select demo.t(), x.tp, x.d, coalesce(demo_cat.id, x.cat_id), case when x.pago then x.conta end, x.v, x.venc, date_trunc('month', x.venc)::date,
       case when x.pago then 'pago' else 'aberto' end, case when x.pago then x.venc end, case when x.pago then x.v end,
       case when x.pago then x.f end, x.pes, x.ce, now() - interval '1 day'
from (
  select k.tp, k.d, k.cat, k.cat_id, demo.id(k.conta) as conta, k.f, k.pes, demo.id(k.ce) as ce,
         round((k.v * (1 + k.osc * sin(m.n * 1.7 + k.dia)))::numeric, 2) as v,
         (date_trunc('month', current_date) + make_interval(months => m.n, days => k.dia - 1))::date as venc,
         (date_trunc('month', current_date) + make_interval(months => m.n, days => k.dia - 1))::date <= current_date - k.folga as pago
    from generate_series(-11, 5) m(n), (values
      ('pagar','Folha de pagamento','pessoal',null::uuid,'fc-horizonte','transferencia','Equipe administrativa','ce-sede',14800,0.02,5,0),
      ('pagar','Aluguel da sede','ocupacao',null,'fc-horizonte','boleto','Condomínio Atlântico','ce-sede',4200,0,10,0),
      ('pagar','Energia e internet','ocupacao',null,'fc-horizonte','boleto','Companhia de energia','ce-sede',870,0.18,12,0),
      ('pagar','Anúncios nos portais','marketing',null,'fc-horizonte','cartao','Portais imobiliários','ce-plantao',3100,0.12,15,0),
      ('pagar','Contabilidade','administrativas',null,'fc-horizonte','boleto','Contábil Maré','ce-sede',1250,0,18,0),
      ('pagar','Simples Nacional','impostos',null,'fc-horizonte','boleto','Receita Federal','ce-sede',2380,0.2,20,0),
      ('pagar','Tarifa do pacote de serviços',null,demo.id('fk-tarifa'),'fc-horizonte','outro','Banco Horizonte','ce-sede',89.9,0,2,0),
      ('pagar','Vigilância do canteiro','administrativas',null,'fc-horizonte','boleto','Ronda Leste Segurança','ce-dunas',1850,0.04,8,0),
      ('receber','Rendimento da reserva',null,demo.id('fk-rend'),'fc-reserva','outro','Banco Horizonte',null,540,0.08,1,0)
    ) k(tp,d,cat,cat_id,conta,f,pes,ce,v,osc,dia,folga)
) x left join a1_fin_categorias demo_cat on demo_cat.tenant_id = demo.t() and demo_cat.chave = x.cat;
delete from a1_fin_lancamentos where tenant_id = demo.t() and status = 'aberto' and descricao in ('Tarifa do pacote de serviços', 'Rendimento da reserva');

-- Taxa de administração dos aluguéis: só se a Locação ainda não lançou a dela.
insert into a1_fin_lancamentos (tenant_id, tipo, descricao, categoria_id, conta_id, valor, vencimento, competencia, status, pago_em, valor_pago, origem, origem_id)
select demo.t(), 'receber', 'Taxa de administração · ' || p, a1_fin_categoria(demo.t(), 'taxa_adm'), demo.id('fc-horizonte'), v, d, date_trunc('month', d)::date, 'pago', d, v, 'locacao', demo.id('lc-'||p||n)
from generate_series(-11, 0) n, (values ('Zilda Marques', 1180.00, 8), ('Otto Fialho', 940.00, 9), ('Regina Salles', 1520.00, 11)) k(p, v, dia),
  lateral (select (date_trunc('month', current_date) + make_interval(months => n, days => dia - 1))::date) q(d)
where d <= current_date and not exists (select 1 from a1_fin_lancamentos where tenant_id = demo.t() and origem = 'locacao');

insert into a1_fin_lancamentos (tenant_id, tipo, descricao, categoria_id, valor, vencimento, competencia, pessoa, centro_id, grupo_id, parcela, parcelas, conta_id, status, pago_em, valor_pago, forma)
select demo.t(), 'pagar', 'Móveis do plantão de vendas', a1_fin_categoria(demo.t(), 'administrativas'), 980, d, date_trunc('month', d)::date, 'Casa Norte Móveis', demo.id('ce-plantao'), demo.id('grupo-moveis'), i, 10,
  case when d < current_date then demo.id('fc-horizonte') end, case when d < current_date then 'pago' else 'aberto' end, case when d < current_date then d end, case when d < current_date then 980 end, case when d < current_date then 'boleto' end
from generate_series(1, 10) i, lateral (select (current_date + 6 + make_interval(months => i - 4))::date) q(d);

insert into a1_fin_lancamentos (id, tenant_id, tipo, descricao, categoria_id, valor, vencimento, competencia, pessoa, centro_id, observacao)
select demo.id('fl-'||d), demo.t(), t, d, a1_fin_categoria(demo.t(), c), v, current_date + q, date_trunc('month', current_date + q)::date, p, case when ce is not null then demo.id(ce) end, o
from (values
  ('pagar','Manutenção do ar-condicionado','administrativas',640.00,-6,'Clima Bom Serviços','ce-sede',null),
  ('pagar','Certidões para contratos','custas',312.50,-2,'2º Registro de Imóveis','ce-sede',null),
  ('pagar','Panfletos do feirão','marketing',1480.00,3,'Gráfica Maré','ce-plantao','Tiragem de 5 mil'),
  ('pagar','Manutenção do site','marketing',450.00,6,'Estúdio Orla','ce-sede',null),
  ('receber','Reembolso de custas de cartório','reembolso_custas',780.00,-9,'Neide Carvalhal',null,null),
  ('receber','Avaliação de imóvel','honorarios',900.00,4,'Regina Salles',null,'Laudo entregue'),
  ('receber','Aluguel do espaço para evento','outras_receitas',1200.00,7,'Associação do bairro','ce-sede',null)
) v(t,d,c,v,q,p,ce,o);
insert into a1_fin_lancamentos (tenant_id, tipo, descricao, categoria_id, conta_id, valor, vencimento, competencia, status, pago_em, valor_pago, forma, pessoa)
select demo.t(), 'receber', 'Honorários de registro', a1_fin_categoria(demo.t(), 'honorarios'), demo.id('fc-horizonte'), 1500, d, date_trunc('month', d)::date, 'pago', d, 1500, 'pix', p
from (values ('Karen Dourado', 75), ('Leandro Fontes', 128), ('Milena Castro', 196), ('Nelson Abrantes', 262)) k(p, q), lateral (select current_date - q) z(d);

-- ── Índices e carteira de clientes ───────────────────────────────────────────
insert into a1_lc_indices (indice, mes, valor)
select i, (date_trunc('month', current_date) - make_interval(months => n))::date, round((b + a * sin(n * 0.9 + f))::numeric, 2)
from generate_series(1, 30) n, (values ('INCC', 0.46, 0.21, 0.3), ('INCCM', 0.44, 0.2, 0.8), ('IGPM', 0.31, 0.42, 1.2), ('IPCA', 0.38, 0.17, 2.0), ('INPC', 0.36, 0.18, 2.6)) x(i, b, a, f)
on conflict do nothing;
insert into a1_fin_carteira_cfg (tenant_id, empreendimento_id, data_chaves, indice_obra, indice_pos, juros_pos_am)
values (demo.t(), demo.id('d-jardim'), (date_trunc('month', current_date) + interval '9 months')::date, 'INCC', 'IGPM', 0.5);

do $$
declare r record; v_id uuid; p record; v jsonb; v_base date; k jsonb; v_dia date;
begin
  -- pagas: mensais já recebidas (o resto das vencidas fica em atraso)
  for r in select * from (values
    ('Wanda Figueiredo', 501, '98900003001', 'B1-103', 13, 980, 36, 6500, 0, 9),
    ('Ximena Prado',     502, '98900003002', 'B1-304', 11, 1050, 30, 7200, 2, 9),
    ('Yuri Sampaio',     503, '98900003003', 'B2-201', 10, 890, 36, 6000, 1, 9),
    ('Zuleide Campos',   504, '98900003004', 'B2-303', 8, 1120, 24, 8000, 0, 9),
    ('Aldo Ferraz',      505, null,          'B3-102', 16, 960, 28, 6800, 0, -3),
    ('Bianca Tavares',   506, '98900003006', 'B3-204', 14, 2400, 12, 0, 0, 9),
    ('Cícero Amaral',    507, '98900003007', 'B3-401', 6, 940, 36, 5900, 0, 9)
  ) v(cli, doc, tel, uni, meses, mensal, qtd, inter, atraso, chaves) loop
    v_base := (current_date - make_interval(months => r.meses))::date;
    v := (select jsonb_agg(x) from (
      select jsonb_build_object('serie','ATO','nome','Ato','quem_paga','CLIENTE','valor', 9000,'vencimento', v_base) x
      union all select jsonb_build_object('serie','MENSAL','nome', format('Mensal %s/%s', i, r.qtd),'quem_paga','CLIENTE','valor', r.mensal,'vencimento', (v_base + 3 + make_interval(months => i))::date) from generate_series(1, r.qtd) i
      union all select jsonb_build_object('serie','INTERMEDIARIA','nome', format('Intermediária %s/3', i),'quem_paga','CLIENTE','valor', r.inter,'vencimento', (v_base + 12 + make_interval(months => i * 6))::date) from generate_series(1, 3) i where r.inter > 0
      union all select jsonb_build_object('serie','CHAVES','nome','Chaves','quem_paga','CLIENTE','valor', 12000,'vencimento', (date_trunc('month', current_date) + make_interval(months => r.chaves, days => 9))::date) where r.chaves > 0 and r.inter > 0
      union all select jsonb_build_object('serie','FINANCIAMENTO','nome','Financiamento','quem_paga','BANCO','valor', 148000,'vencimento', (date_trunc('month', current_date) + make_interval(months => greatest(r.chaves, 1) + 1, days => 14))::date) where r.inter > 0
    ) s);
    v_id := (a1_fin_carteira_salvar(null, jsonb_build_object('cliente_nome', r.cli, 'cliente_doc', demo.cpf(r.doc), 'telefone', r.tel,
      'empreendimento_id', demo.id('d-jardim'), 'empreendimento', 'Jardim das Dunas', 'unidade', r.uni, 'data_base', v_base,
      'data_chaves', (date_trunc('month', current_date) + make_interval(months => r.chaves))::date, 'indice_obra', 'INCC', 'indice_pos', 'IGPM',
      'juros_pos_am', '0.5', 'defasagem_meses', 1, 'multa_pct', '2', 'juros_mora_am', '1'), v)->>'id')::uuid;
    -- recebe tudo o que venceu, menos as últimas "atraso" parcelas
    for p in select x.id, x.vencimento from (select q.*, row_number() over (order by vencimento desc, numero desc) as rn from a1_fin_parcelas q
              where q.carteira_id = v_id and q.quem_paga = 'CLIENTE' and q.vencimento < current_date) x where x.rn > r.atraso order by x.vencimento loop
      v_dia := least(p.vencimento + (extract(day from p.vencimento)::int % 3), current_date - 1);
      k := a1_fin_parcela_calc(p.id, v_dia);
      perform a1_fin_parcela_baixar_int(p.id, v_dia, (k->>'total')::numeric, demo.id('fc-horizonte'), 'boleto', 0);
    end loop;
  end loop;
  -- Cícero desistiu: distrato.
  select id into v_id from a1_fin_carteiras where tenant_id = demo.t() and cliente_nome = 'Cícero Amaral';
  perform a1_fin_carteira_encerrar(v_id, 'Distrato pedido pelo cliente', (select versao from a1_fin_carteiras where id = v_id));
end $$;

insert into a1_fin_lembretes (tenant_id, parcela_id, gatilho, canal, ok, detalhe, criado_em)
select p.tenant_id, p.id, g.g, case when g.ok then 'oficial' end, g.ok, case when not g.ok then 'numero_invalido' end, p.vencimento + g.d + time '09:13'
from a1_fin_parcelas p join a1_fin_carteiras c on c.id = p.carteira_id, (values ('D-3', -3, true), ('D0', 0, true), ('D+1', 1, true), ('D+7', 7, true)) g(g, d, ok)
where c.tenant_id = demo.t() and c.status = 'ativa' and c.telefone is not null and p.quem_paga = 'CLIENTE'
  and p.vencimento between current_date - 40 and current_date + 3 and p.vencimento + g.d <= current_date
  and (p.pago_em is null or p.pago_em >= p.vencimento + g.d);

-- ── Extrato do banco ─────────────────────────────────────────────────────────
-- O mês passado já está todo conciliado; o extrato novo espera na fila.
select a1_fin_extrato_importar(demo.id('fc-horizonte'), 'extrato-anterior.ofx', (
  select jsonb_agg(jsonb_build_object('fitid', 'A' || row_number, 'data', pago_em, 'valor', case tipo when 'receber' then valor_pago else -valor_pago end, 'descricao',
    upper(case tipo when 'receber' then 'Credito ' else 'Pagto ' end || coalesce(pessoa, descricao)))) from (
    select row_number() over (order by pago_em, id), l.* from a1_fin_lancamentos l where tenant_id = demo.t() and status = 'pago' and conta_id = demo.id('fc-horizonte')
      and pago_em between current_date - 45 and current_date - 13) s));
update a1_fin_extrato_itens i set status = 'conciliado', conciliado_em = now(), lancamento_id = s.id
from (select l.id, row_number() over (order by pago_em, id) rn from a1_fin_lancamentos l where tenant_id = demo.t() and status = 'pago' and conta_id = demo.id('fc-horizonte') and pago_em between current_date - 45 and current_date - 13) s
where i.fitid = 'A' || s.rn and i.conta_id = demo.id('fc-horizonte');
update a1_fin_extratos set criado_em = now() - interval '12 days' where tenant_id = demo.t();

select a1_fin_extrato_importar(demo.id('fc-horizonte'), 'extrato-atual.ofx', (
  select jsonb_agg(jsonb_build_object('fitid', 'B' || rn, 'data', d, 'valor', v, 'descricao', t)) from (select row_number() over (order by d, t) rn, * from (
    select pago_em, case tipo when 'receber' then valor_pago else -valor_pago end, upper(case tipo when 'receber' then 'Credito ' else 'Pagto ' end || coalesce(pessoa, descricao))
      from a1_fin_lancamentos where tenant_id = demo.t() and status = 'pago' and conta_id = demo.id('fc-horizonte') and pago_em > current_date - 13
    union all select current_date - 1, -312.50, 'PAG BOLETO 2 REGISTRO DE IMOVEIS'
    union all select current_date - 4, -640.00, 'PIX ENVIADO CLIMA BOM SERVICOS'
    union all select current_date - 3, 780.00, 'PIX RECEBIDO NEIDE CARVALHAL'
    union all select current_date - 2, -47.30, 'TARIFA COBRANCA BOLETOS'
    union all select current_date - 2, 350.00, 'DEPOSITO NAO IDENTIFICADO'
    union all select current_date - 6, -5000.00, 'TRANSF ENTRE CONTAS BANCO DO VALE'
    union all select current_date - 1, (a1_fin_parcela_calc(p.id, current_date - 1)->>'total')::numeric, 'PIX RECEBIDO YURI SAMPAIO'
      from (select q.id from a1_fin_parcelas q join a1_fin_carteiras c on c.id = q.carteira_id where c.tenant_id = demo.t() and c.cliente_nome = 'Yuri Sampaio' and q.status = 'aberta' and q.quem_paga = 'CLIENTE' order by q.vencimento limit 1) p
  ) x(d, v, t)) y));
-- O que já tinha baixa casa sozinho; ficam pendentes os casos de verdade.
do $$ declare r record; l uuid; begin
  for r in select * from a1_fin_extrato_itens where tenant_id = demo.t() and status = 'pendente' and fitid like 'B%' loop
    select x.id into l from a1_fin_lancamentos x where x.tenant_id = demo.t() and x.status = 'pago' and x.pago_em = r.data
      and x.valor_pago = abs(r.valor) and x.tipo = case when r.valor > 0 then 'receber' else 'pagar' end
      and not exists (select 1 from a1_fin_extrato_itens y where y.lancamento_id = x.id) limit 1;
    if l is not null and r.data <= current_date - 3 then perform a1_fin_extrato_conciliar(r.id, l, null); end if;
  end loop;
end $$;

-- ── Orçamento do ano ─────────────────────────────────────────────────────────
select a1_fin_orcamento_salvar(extract(year from current_date)::int, null, (
  select jsonb_agg(jsonb_build_object('categoria', c.id, 'mes', make_date(extract(year from current_date)::int, m, 1), 'valor', o.v))
  from generate_series(1, 12) m, (values ('comissao_venda', 30000), ('venda_unidade', 11000), ('honorarios', 1000), ('taxa_adm', 3500), ('impostos', 2500), ('comissao_paga', 13500), ('custas', 300),
    ('pessoal', 15000), ('ocupacao', 5200), ('marketing', 3500), ('administrativas', 3800)) o(k, v) join a1_fin_categorias c on c.tenant_id = demo.t() and c.chave = o.k));

update a1_tenants set tipo_cliente = (select tipo_cliente from demo.fin_tipo) where id = demo.t();
drop table demo.fin_tipo;
