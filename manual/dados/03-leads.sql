-- ─── Leads ───────────────────────────────────────────────────────────────────
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, stage_entered_at, client_name, client_cpf, client_email, client_phone, development, contract_value, broker_name, partner_name, real_estate_name, is_new, new_at, created_at, observations, payload)
select demo.id('lead-'||n), demo.t(), 'crm', demo.id('st-crm-vendas-'||e), e, now() - make_interval(hours => h/3), n, demo.cpf(100+i), lower(split_part(translate(n,'áãâçéêíóôú','aaaceeioou'),' ',1))||'@exemplo.com', '98900001'||lpad(i::text,3,'0'), d, v, c, o,
  (select case when c in ('Camila Rocha','Diego Farias') then 'Horizonte Imobiliária' when c is null then null else 'Casa Forte Negócios' end), h < 12, now() - make_interval(hours => h), now() - make_interval(hours => h), obs,
  jsonb_strip_nulls(jsonb_build_object('qual', q::jsonb, 'perda', pd::jsonb, 'crm_refs', '{}'::jsonb))
from (values
  (1,'Marina Teles','Lead recebido',2,'Parque dos Mangues',285000,null,'Instagram','Quer 2 quartos perto do trabalho.','{"renda":"6500","quartos":"2","bairro":"Calhau"}',null),
  (2,'Renan Aguiar','Lead recebido',5,'Residencial Farol',340000,'Camila Rocha','Portal ZAP',null,null,null),
  (3,'Sofia Brandão','Lead recebido',9,'Jardim das Dunas',210000,'Thiago Barros','Site',null,'{"renda":"4200","quartos":"2"}',null),
  (4,'Caio Figueira','Contato feito',30,'Parque dos Mangues',290000,'Camila Rocha','Instagram','Prefere andar alto.','{"renda":"7800","quartos":"3","bairro":"Renascença"}',null),
  (5,'Júlia Sampaio','Contato feito',52,'Residencial Farol',355000,'Diego Farias','Indicação',null,'{"renda":"9100"}',null),
  (6,'Vítor Paiva','Visita agendada',75,'Parque dos Mangues',288000,'Larissa Mendes','Plantão de vendas',null,'{"renda":"6900","quartos":"2"}',null),
  (7,'Elisa Rangel','Visita agendada',98,'Jardim das Dunas',215000,'Camila Rocha','Portal ZAP','Vai levar a mãe na visita.',null,null),
  (8,'Fábio Quintela','Proposta',140,'Residencial Farol',348000,'Diego Farias','Instagram',null,'{"renda":"8800","quartos":"3"}',null),
  (9,'Priscila Nunes','Proposta',166,'Parque dos Mangues',292000,'Larissa Mendes','Site',null,'{"renda":"7300"}',null),
  (10,'Gustavo Leal','Análise de crédito',220,'Parque dos Mangues',285000,'Camila Rocha','Indicação',null,'{"renda":"7000","quartos":"2"}',null),
  (11,'Beatriz Amorim','Análise de crédito',260,'Jardim das Dunas',208000,'Thiago Barros','Instagram',null,'{"renda":"4600"}',null),
  (12,'Hugo Salviano','Ganho',420,'Residencial Farol',352000,'Diego Farias','Portal ZAP',null,'{"renda":"9900"}',null),
  (13,'Nádia Cordeiro','Ganho',520,'Parque dos Mangues',286000,'Camila Rocha','Indicação',null,'{"renda":"7400"}',null),
  (14,'Ícaro Benevides','Perdido',380,'Jardim das Dunas',205000,'Thiago Barros','Site',null,null,'{"motivo":"Renda insuficiente"}')
) x(i,n,e,h,d,v,c,o,obs,q,pd);
-- A qualificação como a ficha do lead grava (aba Qualificação), a proposta e as
-- referências do cadastro (origem, corretor, imobiliária).
update a1_cases c set payload = c.payload
  || jsonb_build_object('qual', q.qual::jsonb)
  || case when q.prop is null then '{}'::jsonb else jsonb_build_object('proposta', q.prop::jsonb || jsonb_build_object('at', now() - interval '20 hours', 'validade', to_char(current_date + 6, 'YYYY-MM-DD'))) end
from (values
  ('Marina Teles','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2","vagas":"1","bairro":"Calhau","preco_min":"250000","preco_max":"300000","fgts":true}',null),
  ('Renan Aguiar','{}',null),
  ('Sofia Brandão','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2"}',null),
  ('Caio Figueira','{"finalidade":"Compra","tipo":"Apartamento","dorms":"3","vagas":"2","bairro":"Renascença","preco_max":"320000","fgts":true}',null),
  ('Júlia Sampaio','{"finalidade":"Investimento"}',null),
  ('Vítor Paiva','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2","bairro":"Turu","preco_max":"300000"}',null),
  ('Elisa Rangel','{}',null),
  ('Fábio Quintela','{"finalidade":"Compra","tipo":"Apartamento","dorms":"3","vagas":"2","bairro":"Ponta do Farol","preco_max":"360000","fgts":true,"permuta":true}','{"valor":"340000","forma":"FGTS + Financiamento","status":"Enviada","obs":"Pediu entrada em 3 vezes."}'),
  ('Priscila Nunes','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2","bairro":"Cohama","preco_max":"300000"}','{"valor":"285000","forma":"Financiamento","status":"Contraproposta"}'),
  ('Gustavo Leal','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2","vagas":"1","bairro":"Calhau","preco_max":"290000","fgts":true}','{"valor":"285000","forma":"FGTS + Financiamento","status":"Aceita"}'),
  ('Beatriz Amorim','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2"}','{"valor":"205000","forma":"Financiamento","status":"Aceita"}'),
  ('Hugo Salviano','{"finalidade":"Compra","tipo":"Apartamento","dorms":"3","bairro":"Ponta do Farol","fgts":true}','{"valor":"352000","forma":"Financiamento","status":"Aceita"}'),
  ('Nádia Cordeiro','{"finalidade":"Compra","tipo":"Apartamento","dorms":"2","bairro":"Calhau"}','{"valor":"286000","forma":"FGTS + Financiamento","status":"Aceita"}'),
  ('Ícaro Benevides','{}',null)
) q(nome, qual, prop) where c.id = demo.id('lead-'||q.nome);
-- Lead novo quase sempre chega incompleto: é o que separa Frio, Morno e Quente.
update a1_cases set client_email = null, contract_value = null where id = demo.id('lead-Renan Aguiar');
update a1_cases set contract_value = null, client_email = null, development = null where id = demo.id('lead-Júlia Sampaio');
update a1_cases set payload = jsonb_set(payload, '{perda}', '{"motivo":"Renda insuficiente","obs":"Renda não alcança a parcela mínima."}') where id = demo.id('lead-Ícaro Benevides');

-- A carteira mais antiga: enche as semanas do Dashboard.
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, stage_entered_at, client_name, client_cpf, client_email, client_phone, development, contract_value, broker_name, partner_name, real_estate_name, is_new, created_at, payload)
select demo.id('lead-'||n), demo.t(), 'crm', demo.id('st-crm-vendas-'||e), e, now() - make_interval(days => d/2), n, demo.cpf(120+i), lower(split_part(translate(n,'áãâçéêíóôú','aaaceeioou'),' ',1))||'@exemplo.com', '98900001'||lpad((20+i)::text,3,'0'), dv, v, c, o,
  case when c in ('Camila Rocha','Diego Farias') then 'Horizonte Imobiliária' else 'Casa Forte Negócios' end, false, now() - make_interval(days => d),
  jsonb_strip_nulls(jsonb_build_object('qual', '{"finalidade":"Compra","tipo":"Apartamento"}'::jsonb, 'perda', pd::jsonb))
from (values
  (1,'Aline Moreno','Contato feito',12,'Residencial Farol',339000,'Larissa Mendes','Instagram',null),
  (2,'Breno Cavalcante','Visita agendada',16,'Parque dos Mangues',287000,'Diego Farias','Site',null),
  (3,'Carla Nogueira','Ganho',24,'Jardim das Dunas',212000,'Larissa Mendes','Instagram',null),
  (4,'Diana Portela','Perdido',26,'Residencial Farol',345000,'Camila Rocha','Portal ZAP','{"motivo":"Comprou em outro lugar"}'),
  (5,'Edson Maranhão','Ganho',33,'Parque dos Mangues',284000,'Camila Rocha','Indicação',null),
  (6,'Flora Guedes','Perdido',35,'Jardim das Dunas',206000,'Diego Farias','Instagram','{"motivo":"Não respondeu"}'),
  (7,'Geraldo Mattos','Proposta',39,'Residencial Farol',350000,'Thiago Barros','Plantão de vendas',null),
  (8,'Helen Vasques','Ganho',46,'Residencial Farol',347000,'Thiago Barros','Indicação',null),
  (9,'Igor Salles','Perdido',48,'Parque dos Mangues',281000,'Larissa Mendes','Site','{"motivo":"Sem interesse no momento"}'),
  (10,'Joana Prates','Contato feito',53,'Jardim das Dunas',209000,'Camila Rocha','Instagram',null)
) x(i,n,e,d,dv,v,c,o,pd);

-- Funil de locação.
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, stage_entered_at, client_name, client_cpf, client_email, client_phone, development, contract_value, broker_name, partner_name, real_estate_name, is_new, created_at, payload)
select demo.id('lead-'||n), demo.t(), 'crm', demo.id('st-crm-locacao-'||e), e, now() - make_interval(hours => h/2), n, demo.cpf(140+i), lower(split_part(n,' ',1))||'@exemplo.com', '98900001'||lpad((40+i)::text,3,'0'), dv, v, c, o,
  case when c in ('Camila Rocha','Diego Farias') then 'Horizonte Imobiliária' else 'Casa Forte Negócios' end, false, now() - make_interval(hours => h),
  jsonb_build_object('qual', '{"finalidade":"Locação","tipo":"Apartamento","dorms":"2"}'::jsonb)
from (values
  (1,'Karina Lobo','Lead de locação',6,'Apartamento no Turu',1900,'Diego Farias','Portal ZAP'),
  (2,'Lauro Bastos','Lead de locação',28,'Casa no Olho d''Água',3200,'Larissa Mendes','Site'),
  (3,'Mirela Couto','Visita',60,'Apartamento no Calhau',2600,'Camila Rocha','Instagram'),
  (4,'Norma Teixeira','Análise de garantia',110,'Apartamento na Cohama',2100,'Thiago Barros','Indicação'),
  (5,'Oscar Valente','Assinado',240,'Sala no Renascença',2800,'Diego Farias','Portal ZAP')
) x(i,n,e,h,dv,v,c,o);

-- Os ids do cadastro ao lado dos nomes, como a tela grava.
update a1_cases c set payload = c.payload || jsonb_build_object('crm_refs', jsonb_strip_nulls(jsonb_build_object(
    'corretor_id', demo.p(c.broker_name), 'imobiliaria_id', demo.p(c.real_estate_name),
    'origem_id', (select o->>'id' from a1_config g, jsonb_array_elements(g.value::jsonb) o where g.tenant_id = demo.t() and g.key = 'crm_sources' and o->>'name' = c.partner_name))))
where c.tenant_id = demo.t() and c.module_key = 'crm';

-- O histórico: uma entrada por etapa percorrida, da entrada até hoje. O gatilho
-- de auditoria só guarda nome quando há sessão; aqui a história é fictícia.
alter table a1_stage_history disable trigger a1_stage_history_snapshot_ator;
insert into a1_stage_history (tenant_id, case_id, stage_id, stage_name, entered_at, actor_name)
select c.tenant_id, c.id, s.id, s.name,
  case when s.id = c.stage_id then c.stage_entered_at
       else c.created_at + (c.stage_entered_at - c.created_at) * (s.position - 1) / greatest(a.position - 1, 1) end,
  coalesce(c.broker_name, 'Helena Duarte')
from a1_cases c join a1_stages a on a.id = c.stage_id
join a1_stages s on s.tenant_id = c.tenant_id and s.module_key = 'crm' and s.group_key = a.group_key
  and (s.id = a.id or (s.position < a.position and coalesce(s.selo,'') not in ('GANHO','PERDIDO') and (a.selo is distinct from 'PERDIDO' or s.position <= 2)))
where c.tenant_id = demo.t() and c.module_key = 'crm';
alter table a1_stage_history enable trigger a1_stage_history_snapshot_ator;
update a1_events e set created_at = c.created_at from a1_cases c where e.case_id = c.id and e.type = 'created' and c.tenant_id = demo.t() and c.module_key = 'crm';
insert into a1_events (tenant_id, case_id, type, description, actor_name, created_at)
select demo.t(), demo.id('lead-'||n), 'interaction', d, q, now() - make_interval(hours => h) from (values
  ('Fábio Quintela','[Ligação] Tirou dúvidas sobre o prazo da obra e pediu a simulação.','Diego Farias',96),
  ('Fábio Quintela','[Visita] Visitou o decorado com a esposa. Gostou do 3 quartos.','Diego Farias',60),
  ('Fábio Quintela','[WhatsApp] Simulação enviada.','Diego Farias',44),
  ('Caio Figueira','[Ligação] Quer andar alto e duas vagas.','Camila Rocha',20),
  ('Gustavo Leal','[E-mail] Enviou os comprovantes de renda.','Camila Rocha',70)) v(n,d,q,h);

-- Agenda: visitas pela função do próprio sistema (vão para o corretor e para a
-- imobiliária do lead) e tarefas como a aba Tarefa grava.
select demo.entrar('demo-helena');
select a1_crm_agendar_visita(demo.id('lead-Vítor Paiva'), current_date + 1, '10:00', '11:00', 'Stand do Parque dos Mangues', 'Vai com a esposa.');
select a1_crm_agendar_visita(demo.id('lead-Elisa Rangel'), current_date + 2, '15:30', '16:30', 'Jardim das Dunas', 'Leva a mãe na visita.');
select a1_crm_agendar_visita(demo.id('lead-Breno Cavalcante'), current_date + 4, '09:00', '10:00', 'Stand do Parque dos Mangues');
select a1_crm_agendar_visita(demo.id('lead-Mirela Couto'), current_date + 1, '16:00', '16:40', 'Apartamento no Calhau');
insert into a1_agenda (tenant_id, dono, tipo, titulo, descricao, data, hora_inicio, caso_id, criado_por_nome) values
  (demo.t(), demo.id('u-helena'), 'tarefa', 'Ligar para fechar a proposta', 'Lead: Fábio Quintela', current_date, '14:00', demo.id('lead-Fábio Quintela'), 'Helena Duarte'),
  (demo.t(), demo.id('u-helena'), 'tarefa', 'Cobrar a contraproposta', 'Lead: Priscila Nunes', current_date - 1, null, demo.id('lead-Priscila Nunes'), 'Helena Duarte'),
  (demo.t(), demo.id('u-helena'), 'tarefa', 'Pedir o comprovante de renda', 'Lead: Beatriz Amorim', current_date + 3, null, demo.id('lead-Beatriz Amorim'), 'Helena Duarte'),
  (demo.t(), demo.p('Camila Rocha'), 'tarefa', 'Mandar as plantas', 'Lead: Caio Figueira', current_date + 1, null, demo.id('lead-Caio Figueira'), 'Camila Rocha');
select demo.entrar('');

-- Tags, como a ficha grava (id e nome do cadastro).
update a1_cases c set payload = c.payload || jsonb_build_object('tags', t.tags)
from (select v.n, jsonb_agg(jsonb_build_object('id', x->>'id', 'name', x->>'name') order by x->>'id') as tags
      from (values ('Caio Figueira','{t2}'::text[]), ('Júlia Sampaio','{t1}'), ('Elisa Rangel','{t1,t3}'), ('Fábio Quintela','{t2}'), ('Gustavo Leal','{t1}')) v(n, ids)
      join a1_config g on g.tenant_id = demo.t() and g.key = 'crm_cad_tags'
      cross join lateral jsonb_array_elements(g.value::jsonb) x
      where x->>'id' = any(v.ids) group by v.n) t
where c.id = demo.id('lead-'||t.n);
