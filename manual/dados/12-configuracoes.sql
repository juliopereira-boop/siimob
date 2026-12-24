-- ─── O que falta para as telas de Configurações nascerem vivas ───────────────
-- Roda por último: só completa o que os outros arquivos não trouxeram.
select demo.entrar('demo-helena');

-- Tipos de documento no formato que a tela lê (id, módulo e ativo por linha).
update a1_config set value = (
  select jsonb_agg(jsonb_build_object('id', demo.id('dt-'||m||n), 'name', n, 'module', m, 'active', a, 'obrigatorio', o) order by m, i)::text
  from (values
    (1,'PRE_ANALISE','RG ou CNH',true,true), (2,'PRE_ANALISE','CPF',true,true), (3,'PRE_ANALISE','Comprovante de renda',true,true),
    (4,'PRE_ANALISE','Comprovante de residência',true,false), (5,'PRE_ANALISE','Certidão de estado civil',true,false), (6,'PRE_ANALISE','Extrato do FGTS',true,false), (7,'PRE_ANALISE','Declaração de imposto de renda',false,false),
    (1,'repasse','Contrato de compra e venda',true,true), (2,'repasse','Matrícula atualizada',true,true), (3,'repasse','Laudo de avaliação',true,false), (4,'repasse','Contrato do banco',true,true),
    (1,'registro','Guia de ITBI paga',true,true), (2,'registro','Protocolo do cartório',true,true), (3,'registro','Matrícula registrada',true,false)
  ) v(i,m,n,a,o))
where tenant_id = demo.t() and key = 'doc_types' and value not like '%"module"%';

insert into a1_checklist_itens (tenant_id, module_key, nome, acao_automatica, obrigatorio, ordem, ativo) values
  (demo.t(), 'PRE_ANALISE', 'Conferir a renda declarada', 'MANUAL', true, 0, true),
  (demo.t(), 'PRE_ANALISE', 'Documentos do comprador anexados', 'DOCUMENTO_ENVIADO', true, 1, true),
  (demo.t(), 'PRE_ANALISE', 'Crédito analisado', 'CREDITO_ANALISADO', false, 2, true),
  (demo.t(), 'PRE_ANALISE', 'Avisar o corretor do resultado', 'MANUAL', false, 3, false),
  (demo.t(), 'COMERCIAL', 'Conferir a tabela de preço', 'MANUAL', false, 0, true),
  (demo.t(), 'COMERCIAL', 'Contrato assinado pelas partes', 'CONTRATO_ASSINADO', true, 1, true),
  (demo.t(), 'COMERCIAL', 'Processo aberto no Repasse', 'REPASSE_CRIADO', false, 2, true)
on conflict do nothing;

insert into a1_config (tenant_id, key, value)
select demo.t(), k, v from (values
  ('commission', '{"type":"percentage","fixed_value":0,"percentage_value":1.5,"is_active":true}'),
  ('crm_cad_portais', '[{"id":"po1","name":"Portal ZAP","codigo":"VN-1042"},{"id":"po2","name":"Viva Real","codigo":"VN-2210"},{"id":"po3","name":"OLX","codigo":"VN-0087"}]'),
  ('crm_cad_finalidades', '[{"id":"f1","name":"Moradia"},{"id":"f2","name":"Investimento"},{"id":"f3","name":"Locação"}]'),
  ('crm_cad_tipos_visita', '[{"id":"tv1","name":"Decorado","duracao":"60","desc":"Visita ao apartamento decorado"},{"id":"tv2","name":"Obra","duracao":"45","desc":"Com capacete e engenheiro"},{"id":"tv3","name":"Plantão","duracao":"30","desc":"Atendimento no estande"}]'),
  ('crm_cad_cat_corretor', '[{"id":"cc1","name":"Ouro","desc":"Acima de 5 vendas no trimestre"},{"id":"cc2","name":"Prata","desc":"De 2 a 5 vendas no trimestre"},{"id":"cc3","name":"Bronze","desc":"Até 2 vendas no trimestre"}]'),
  ('crm_cad_segmentos', '[{"id":"sg1","name":"Econômico","desc":"Até R$ 260 mil"},{"id":"sg2","name":"Médio padrão","desc":"De R$ 260 mil a R$ 600 mil"}]'),
  ('crm_cad_incorporadoras', '[{"id":"in1","name":"Vila Nova Incorporações","cnpj":"00000700000100","contato":"Setor comercial","phone":"98900000701"}]'),
  ('crm_cad_pdv', '[{"id":"pv1","name":"Estande Parque dos Mangues","endereco":"Av. dos Mangues, 500"},{"id":"pv2","name":"Loja Centro","endereco":"Rua do Comércio, 88"}]'),
  ('crm_cad_garantias', '[{"id":"g1","name":"Fiador"},{"id":"g2","name":"Caução"},{"id":"g3","name":"Seguro-fiança"}]'),
  ('crm_cad_sindicos', '[{"id":"sd1","name":"Norma Bastos","phone":"98900000801","email":"norma@exemplo.com","condominio":"Edifício Aurora"}]')
) c(k,v) where not exists (select 1 from a1_config x where x.tenant_id = demo.t() and x.key = c.k);

-- As etapas que cada pessoa vê e edita.
update a1_partners p set permissions = coalesce(p.permissions,'{}') || jsonb_build_object('etapas', e.mapa, 'etapas_permitidas', (select jsonb_agg(k) from jsonb_object_keys(e.mapa) k))
from (
  select t.tipo, jsonb_object_agg(s.id, case when t.tipo = 'analista' or s.m = 'pa' then 'editar' else 'ver' end) mapa
  from (values ('corretor'),('analista')) t(tipo),
       (select id, 'pa' m from a1_pa_situacoes where tenant_id = demo.t() union all select id, 'co' from a1_co_situacoes where tenant_id = demo.t()
        union all select id, 're' from a1_stages where tenant_id = demo.t() and module_key = 'repasse') s
  group by t.tipo) e
where p.tenant_id = demo.t() and p.type = e.tipo and not (coalesce(p.permissions,'{}') ? 'etapas');

-- Quem se cadastrou pelo link e espera a validação.
insert into a1_partners (tenant_id, type, name, cpf, email, phone, is_active, approved, password_hash, permissions, extra) values
  (demo.t(), 'corretor', 'Bruna Teles', demo.cpf(90), 'bruna@exemplo.com', '98900000090', true, false, a1_senha_interna('manual123'), '{}',
   jsonb_build_object('imobiliaria_id', demo.id('p-horizonte'), 'imobiliaria_nome', 'Horizonte Imobiliária', 'enviado_em', now() - interval '3 hours', 'origem', 'link')),
  (demo.t(), 'corretor', 'Rafael Nunes', demo.cpf(91), 'rafael@exemplo.com', '98900000091', true, false, a1_senha_interna('manual123'), '{}',
   jsonb_build_object('imobiliaria_id', demo.id('p-casaforte'), 'imobiliaria_nome', 'Casa Forte Negócios', 'enviado_em', now() - interval '1 day', 'origem', 'link'));
insert into a1_precad_links (token, tenant_id, imobiliaria_id, imobiliaria_nome, criado_por, expires_at, revoked, usos, created_at) values
  ('demo-link-horizonte', demo.t(), demo.id('p-horizonte'), 'Horizonte Imobiliária', 'Helena Duarte', now() + interval '5 days', false, 1, now() - interval '2 days'),
  ('demo-link-casaforte', demo.t(), demo.id('p-casaforte'), 'Casa Forte Negócios', 'Helena Duarte', now() - interval '3 days', false, 4, now() - interval '18 days');

-- Verificação em duas etapas: alguns ligaram, alguns têm e-mail confirmado.
insert into a1_acesso (tenant_id, cpf, email, email_em, totp, totp_em) values
  (demo.t(), demo.cpf(1), 'helena@vilanova.exemplo.com', now() - interval '40 days', 'demo', now() - interval '40 days'),
  (demo.t(), demo.cpf(10), 'renata@vilanova.exemplo.com', now() - interval '20 days', 'demo', now() - interval '20 days'),
  (demo.t(), demo.cpf(20), 'camila@vilanova.exemplo.com', now() - interval '9 days', null, null),
  (demo.t(), demo.cpf(30), 'ingrid@vilanova.exemplo.com', now() - interval '12 days', 'demo', now() - interval '12 days')
on conflict do nothing;

insert into a1_integra_eventos (tenant_id, tipo, origem_modulo, destino_modulo, status, motivo, criado_em) values
  (demo.t(), 'ENABLE_COMMERCIAL', 'PRE_ANALISE', 'COMERCIAL', 'OK', null, now() - interval '2 hours'),
  (demo.t(), 'ENABLE_COMMERCIAL', 'PRE_ANALISE', 'COMERCIAL', 'BLOQUEADO', 'não há decisão de crédito aprovada e válida', now() + interval '1 second'),
  (demo.t(), 'CREATE_REPASS', 'COMERCIAL', 'REPASSE', 'OK', null, now() - interval '1 day'),
  (demo.t(), 'CREATE_REPASS', 'COMERCIAL', 'REPASSE', 'BLOQUEADO', 'sem titular: o cartão de Repasse exige o nome do cliente', now() - interval '2 minutes');

insert into a1_exclusoes (tenant_id, modulo, registro_id, codigo, rotulo, justificativa, ator_nome, ator_papel, excluido_em) values
  (demo.t(), 'repasse', gen_random_uuid(), '#7C1D40AB', 'Cadastro de teste', 'Processo aberto em duplicidade durante o treinamento', 'Helena Duarte', 'owner', now() - interval '12 days');

-- No editor de Workflow, o funil de locação fica abaixo do de vendas.
update a1_stages set pos_y = pos_y + 420 where tenant_id = demo.t() and module_key = 'crm' and group_key = 'locacao' and pos_y < 400;
