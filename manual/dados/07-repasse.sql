-- ─── Repasse e Registro ──────────────────────────────────────────────────────
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, stage_entered_at, client_name, client_cpf, client_phone, development, block, unit, region, contract_value, evaluation_expiry, broker_name, partner_name, real_estate_name, manager_name, is_new, new_at, created_at, payload)
select demo.id(m||'-'||n), demo.t(), m, demo.id('st-'||m||'--'||e), e, now() - make_interval(days => h/3), n, demo.cpf(200+i), '98900002'||lpad(i::text,3,'0'), d, 'B1', u, 'Capital', v, current_date + vence, c, 'Ponte Crédito Imobiliário',
  case when c in ('Camila Rocha','Diego Farias') then 'Horizonte Imobiliária' else 'Casa Forte Negócios' end, a, h < 2, now() - make_interval(days => h), now() - make_interval(days => h),
  jsonb_build_object('regional','Capital','usuario_correspondente','Sabrina Couto','convenio','Servidores do Estado','agencia','0001 - Centro','modalidade','Imóvel na planta','estado','MA','cidade','São Luís','data_venda',to_char(current_date - h - 5,'YYYY-MM-DD'),'banco_name','Banco Horizonte','cartorio_name','1º Registro de Imóveis')
from (values
  (1,'repasse','Adriana Melo','Documentação',1,'Parque dos Mangues','101',285000,40,'Camila Rocha','Ingrid Lopes'),
  (2,'repasse','Bruno Cardim','Documentação',4,'Residencial Farol','203',340000,12,'Diego Farias','Marcelo Pinho'),
  (3,'repasse','Clarice Pontes','Documentação',9,'Parque dos Mangues','302',290000,-3,'Larissa Mendes','Ingrid Lopes'),
  (4,'repasse','Davi Monteiro','Análise do banco',14,'Residencial Farol','401',352000,25,'Diego Farias','Marcelo Pinho'),
  (5,'repasse','Estela Viana','Análise do banco',18,'Parque dos Mangues','204',287000,8,'Camila Rocha','Ingrid Lopes'),
  (6,'repasse','Felipe Arruda','Entrevista',22,'Parque dos Mangues','403',295000,30,'Thiago Barros','Ingrid Lopes'),
  (7,'repasse','Gabriela Reis','Entrevista',27,'Jardim das Dunas','101',212000,3,'Larissa Mendes','Marcelo Pinho'),
  (8,'repasse','Heitor Baltazar','Emissão do contrato',33,'Residencial Farol','502',349000,45,'Camila Rocha','Ingrid Lopes'),
  (9,'repasse','Isabela Queiroz','Contrato assinado',45,'Parque dos Mangues','501',291000,60,'Diego Farias','Marcelo Pinho'),
  (10,'repasse','João Pedro Vaz','Contrato assinado',60,'Jardim das Dunas','202',209000,60,'Thiago Barros','Ingrid Lopes'),
  (11,'registro','Karen Dourado','Recebido',3,'Parque dos Mangues','103',286000,60,'Camila Rocha','Ingrid Lopes'),
  (12,'registro','Leandro Fontes','ITBI',12,'Residencial Farol','302',345000,60,'Diego Farias','Marcelo Pinho'),
  (13,'registro','Milena Castro','Em cartório',20,'Parque dos Mangues','203',288000,60,'Larissa Mendes','Ingrid Lopes'),
  (14,'registro','Nelson Abrantes','Exigência',26,'Jardim das Dunas','301',214000,60,'Thiago Barros','Marcelo Pinho'),
  (15,'registro','Olívia Freitas','Registrado',50,'Residencial Farol','601',351000,60,'Camila Rocha','Ingrid Lopes')
) x(i,m,n,e,h,d,u,v,vence,c,a);
update a1_cases c set analista_id = demo.p(c.manager_name), empresa_id = demo.id('e-ponte'), correspondente_id = demo.p('Sabrina Couto') where tenant_id = demo.t() and module_key in ('repasse','registro');
insert into a1_stage_history (tenant_id, case_id, stage_id, stage_name, entered_at, actor_name)
select tenant_id, id, stage_id, stage_name, stage_entered_at, manager_name from a1_cases where tenant_id = demo.t() and module_key in ('repasse','registro');

-- Mais três: dois do Interior (um deles com o CPF do Bruno, para a busca de duplicados) e um arquivado.
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, stage_entered_at, client_name, client_cpf, client_phone, development, block, unit, region, contract_value, evaluation_expiry, broker_name, partner_name, real_estate_name, manager_name, is_new, new_at, created_at, archived, analista_id, empresa_id, correspondente_id, payload)
select demo.id('repasse-'||n), demo.t(), 'repasse', demo.id('st-repasse--'||e), e, now() - make_interval(days => h/2), n, demo.cpf(cpf), '98900002'||lpad(i::text,3,'0'), 'Jardim das Dunas', 'B1', u, 'Interior', v, current_date + vence, c, 'Ponte Crédito Imobiliário', 'Casa Forte Negócios', a, false, now() - make_interval(days => h), now() - make_interval(days => h), arq,
  demo.p(a), demo.id('e-ponte'), demo.p('Sabrina Couto'),
  jsonb_build_object('usuario_correspondente','Sabrina Couto','convenio','Prefeitura da Capital','agencia','0002 - Renascença','modalidade','Imóvel novo','data_venda',to_char(current_date - h - 5,'YYYY-MM-DD'))
from (values
  (16,'Priscila Nogueira',216,'Análise do banco',11,'102',208000,20,'Larissa Mendes','Marcelo Pinho',false),
  (17,'Bruno Cardim',202,'Documentação',6,'303',215000,33,'Thiago Barros','Ingrid Lopes',false),
  (18,'Otávio Lemos',218,'Documentação',40,'204',206000,-10,'Thiago Barros','Marcelo Pinho',true)
) x(i,n0,cpf,e,h,u,v,vence,c,a,arq), lateral (select case when i = 17 then 'Bruno S. Cardim' else n0 end) y(n);

-- O empreendimento manda na regional, no estado e na cidade.
update a1_cases c set region = d.regional, client_email = lower(translate(split_part(c.client_name,' ',1),'ÁÃÂÉÊÍÓÔÕÚÇáãâéêíóôõúç','AAAEEIOOOUCaaaeeiooouc'))||'.'||lower(translate(split_part(reverse(split_part(reverse(c.client_name),' ',1)),' ',1),'áãâéêíóôõúç','aaaeeiooouc'))||'@exemplo.com',
  broker_phone = coalesce(c.broker_phone, '98900001'||lpad((ascii(c.broker_name) % 9 + 1)::text,3,'0')),
  payload = c.payload || jsonb_build_object('regional', d.regional, 'estado', d.estado, 'cidade', d.cidade)
from a1_developments d where d.tenant_id = demo.t() and d.name = c.development and c.tenant_id = demo.t() and c.module_key in ('repasse','registro');

-- Valores de repasse (texto no formato da tela), assinatura e previsão.
update a1_cases c set payload = payload || jsonb_build_object('valores', jsonb_build_object(
  'valor_previsto', to_char(c.contract_value, 'FM999G999G990D00'), 'valor_divida', to_char(c.contract_value * .7, 'FM999G999G990D00'),
  'valor_subsidio', to_char(12000, 'FM999G999G990D00'), 'valor_fgts', to_char(18000, 'FM999G999G990D00'),
  'valor_financiado', to_char(c.contract_value * .7 + 30000, 'FM999G999G990D00'), 'saldo_devedor', to_char(c.contract_value * .3 - 30000, 'FM999G999G990D00'),
  'parcela_conclusao', '3.500,00', 'parcela_baixada', case when stage_name = 'Contrato assinado' then 'Sim' else 'Não' end, 'valor_contrato', to_char(c.contract_value, 'FM999G999G990D00'),
  'data_assinatura', case when stage_name = 'Contrato assinado' then to_char(greatest(date_trunc('month', current_date)::date + 1, current_date - 6), 'YYYY-MM-DD') else '' end,
  'data_previsao_repasse', case when stage_name in ('Contrato assinado','Emissão do contrato') then to_char(date_trunc('month', current_date)::date + 27, 'YYYY-MM-DD') else to_char(current_date + 45, 'YYYY-MM-DD') end))
where tenant_id = demo.t() and module_key = 'repasse' and stage_name <> 'Documentação';
-- to_char usa a pontuação do servidor; a tela espera 1.234,56.
update a1_cases set payload = jsonb_set(payload, '{valores}', (select jsonb_object_agg(k, case when k like 'valor%' or k = 'saldo_devedor' then to_jsonb(translate(x, ',.', '.,')) else to_jsonb(x) end) from jsonb_each_text(payload->'valores') e(k, x)))
where tenant_id = demo.t() and module_key = 'repasse' and payload->'valores'->>'valor_previsto' like '%,%.%';

-- Entrevistas no banco.
update a1_cases c set payload = payload || jsonb_build_object('entrevista_status', s, 'agendamento_data', to_char(current_date + d, 'YYYY-MM-DD')||'T'||h, 'agendamento_obs', o)
from (values ('Felipe Arruda','agendado',2,'14:00','Levar RG original e comprovante de renda'), ('Gabriela Reis','aprovado',-3,'10:30','Atendimento com a gerente da agência'),
  ('Estela Viana','agendado',5,'09:00','Primeira entrevista'), ('Heitor Baltazar','aprovado',-9,'15:00',''), ('Isabela Queiroz','aprovado',-16,'11:00',''),
  ('João Pedro Vaz','aprovado',-20,'16:00',''), ('Priscila Nogueira','reprovado',-2,'10:00','Banco pediu nova comprovação de renda'), ('Davi Monteiro','pendente',null,null,null)) x(n,s,d,h,o)
where c.id = demo.id('repasse-'||x.n);
update a1_cases set payload = payload - 'agendamento_data' - 'agendamento_obs' where id = demo.id('repasse-Davi Monteiro');

update a1_cases set observations = 'Cliente trabalha em escala. Ligar depois das 18h.' where id = demo.id('repasse-Felipe Arruda');
update a1_cases set observations = 'Banco pediu holerite de novembro.' where id = demo.id('repasse-Clarice Pontes');

-- Tipos de documento do Repasse e do Registro. Os dos outros módulos ficam como estão;
-- os que ainda não têm nome no formato da tela viram da Pré-análise.
update a1_config c set value = (
  select jsonb_agg(d)::text from (
    select case when d ? 'name' then d else jsonb_build_object('id','pa-'||ord,'name',d->>'nome','module','PRE_ANALISE','active',true,'obrigatorio',coalesce(d->'obrigatorio','false')) end d
      from jsonb_array_elements(c.value::jsonb) with ordinality x(d, ord) where coalesce(d->>'module','PRE_ANALISE') not in ('repasse','registro')
        and (d ? 'name' or not exists (select 1 from jsonb_array_elements(c.value::jsonb) y(e) where e->>'module' = 'PRE_ANALISE'))
    union all
    select jsonb_build_object('id', i, 'name', n, 'module', m, 'active', true, 'obrigatorio', o) from (values
      ('rp-1','RG ou CNH','repasse',true), ('rp-2','Comprovante de renda','repasse',true), ('rp-3','Comprovante de residência','repasse',false),
      ('rp-4','Certidão de estado civil','repasse',false), ('rp-5','Extrato do FGTS','repasse',false), ('rp-6','Contrato assinado','repasse',false),
      ('rg-1','Guia do ITBI','registro',false), ('rg-2','Matrícula','registro',false)) t(i,n,m,o)) z)
where tenant_id = demo.t() and key = 'doc_types';

-- Comissão prevista no Dashboard.
insert into a1_config (tenant_id, key, value) values (demo.t(), 'commission', '{"type":"PERCENTAGE","percentage_value":1.5,"fixed_value":0}')
on conflict (tenant_id, key) do update set value = excluded.value;

-- Documentos: quem passou da primeira etapa tem os obrigatórios; a Clarice só o RG.
update a1_cases c set documents = (
  select jsonb_agg(jsonb_build_object('id', 'd'||k, 'type', t, 'name', f, 'path', demo.t()||'/'||c.id||'/d'||k||'_'||f, 'uploaded_at', c.created_at + make_interval(hours => 5 * k), 'by', c.manager_name) order by k)
  from (values (1,'RG ou CNH','rg-cliente.pdf'), (2,'Comprovante de renda','holerites.pdf'), (3,'Extrato do FGTS','extrato-fgts.pdf')) d(k,t,f)
  where c.stage_name <> 'Documentação' or k = 1)
where tenant_id = demo.t() and module_key = 'repasse' and (stage_name <> 'Documentação' or client_name in ('Clarice Pontes','Adriana Melo'));

-- Etapas por onde cada processo já passou.
insert into a1_stage_history (tenant_id, case_id, stage_id, stage_name, entered_at, exited_at, actor_name)
select c.tenant_id, c.id, s.id, s.name, c.created_at + (c.stage_entered_at - c.created_at) * ((s.position - 1)::float / (a.position - 1)), c.created_at + (c.stage_entered_at - c.created_at) * (s.position::float / (a.position - 1)), c.manager_name
from a1_cases c join a1_stages a on a.id = c.stage_id join a1_stages s on s.tenant_id = c.tenant_id and s.module_key = c.module_key and s.position < a.position
where c.tenant_id = demo.t() and c.module_key in ('repasse','registro') and (s.name <> 'Exigência');
insert into a1_stage_history (tenant_id, case_id, stage_id, stage_name, entered_at, actor_name)
select tenant_id, id, stage_id, stage_name, stage_entered_at, manager_name from a1_cases c where tenant_id = demo.t() and module_key = 'repasse' and not exists (select 1 from a1_stage_history h where h.case_id = c.id and h.stage_id = c.stage_id);

-- A criação foi anotada na hora da carga: volta para a data do processo, no nome de quem cadastrou.
update a1_events e set created_at = c.created_at, actor_name = c.manager_name from a1_cases c where c.id = e.case_id and e.type = 'created' and c.tenant_id = demo.t() and c.module_key in ('repasse','registro');
insert into a1_events (tenant_id, case_id, type, description, actor_name, created_at)
select demo.t(), demo.id(m||'-'||n), t, d, a, now() - make_interval(hours => h) from (values
  ('repasse','Felipe Arruda','document','Documento anexado: RG ou CNH — rg-cliente.pdf','Ingrid Lopes',480),
  ('repasse','Felipe Arruda','document','Documento anexado: Comprovante de renda — holerites.pdf','Ingrid Lopes',474),
  ('repasse','Felipe Arruda','comment','Banco confirmou a documentação. Aguardar a data da entrevista.','Ingrid Lopes',170),
  ('repasse','Felipe Arruda','edit','Valores de repasse atualizados','Ingrid Lopes',98),
  ('repasse','Felipe Arruda','comment','Cliente avisado do horário e dos documentos que precisa levar.','Camila Rocha',30),
  ('registro','Nelson Abrantes','comment','Cartório devolveu com exigência na certidão de casamento.','Marcelo Pinho',60),
  ('registro','Milena Castro','edit','Cadastro do Registro atualizado','Ingrid Lopes',90)) x(m,n,t,d,a,h);

-- Registro: ITBI, protocolo, exigência e matrícula conforme a etapa.
update a1_cases c set payload = payload || x.p from (values
  ('Karen Dourado','{}'::jsonb),
  ('Leandro Fontes', jsonb_build_object('itbi_valor','6900.00','itbi_venc',(current_date + 6)::text,'itbi_status','pendente')),
  ('Milena Castro', jsonb_build_object('itbi_valor','5760.00','itbi_venc',(current_date - 12)::text,'itbi_status','pago','itbi_pago_em',(current_date - 14)::text,'data_protocolo',(current_date - 6)::text,'num_prenotacao','148.220')),
  ('Nelson Abrantes', jsonb_build_object('itbi_valor','4280.00','itbi_venc',(current_date - 18)::text,'itbi_status','pago','itbi_pago_em',(current_date - 19)::text,'data_protocolo',(current_date - 12)::text,'num_prenotacao','147.905','exig_dt',(current_date + 9)::text,'exig_desc','Apresentar certidão de casamento atualizada.')),
  ('Olívia Freitas', jsonb_build_object('itbi_valor','7020.00','itbi_venc',(current_date - 40)::text,'itbi_status','pago','itbi_pago_em',(current_date - 42)::text,'data_protocolo',(current_date - 35)::text,'num_prenotacao','146.310','num_matricula','88.412','data_registro',(current_date - 17)::text,'data_entrega_banco',(current_date - 15)::text))) x(n,p)
where c.id = demo.id('registro-'||x.n);
