-- ─── As esteiras (Workflow) de cada módulo ───────────────────────────────────
insert into a1_stages (id, tenant_id, module_key, group_key, name, color, position, is_initial, is_final, selo, pos_x, pos_y)
select demo.id('st-'||m||'-'||g||'-'||n), demo.t(), m, nullif(g,''), n, c, o, i, f, s, 60 + ((o-1) % 4) * 270, 80 + ((o-1) / 4) * 200
from (values
  ('crm','vendas','Lead recebido','#6366f1',1,true,false,'EM_ATENDIMENTO'), ('crm','vendas','Contato feito','#0ea5e9',2,false,false,null),
  ('crm','vendas','Visita agendada','#f59e0b',3,false,false,'AGENDAMENTO'), ('crm','vendas','Proposta','#8b5cf6',4,false,false,null),
  ('crm','vendas','Análise de crédito','#a855f7',5,false,false,'PRE_ANALISE'), ('crm','vendas','Ganho','#22c55e',6,false,true,'GANHO'), ('crm','vendas','Perdido','#ef4444',7,false,true,'PERDIDO'),
  ('crm','locacao','Lead de locação','#6366f1',1,true,false,null), ('crm','locacao','Visita','#f59e0b',2,false,false,'AGENDAMENTO'),
  ('crm','locacao','Análise de garantia','#8b5cf6',3,false,false,null), ('crm','locacao','Assinado','#22c55e',4,false,true,'GANHO'), ('crm','locacao','Perdido','#ef4444',5,false,true,'PERDIDO'),
  ('repasse','','Documentação','#3D5CC8',1,true,false,null), ('repasse','','Análise do banco','#0ea5e9',2,false,false,null), ('repasse','','Entrevista','#8b5cf6',3,false,false,null),
  ('repasse','','Emissão do contrato','#f59e0b',4,false,false,null), ('repasse','','Contrato assinado','#22c55e',5,false,true,null),
  ('registro','','Recebido','#3D5CC8',1,true,false,null), ('registro','','ITBI','#f59e0b',2,false,false,null), ('registro','','Em cartório','#0ea5e9',3,false,false,null),
  ('registro','','Exigência','#ef4444',4,false,false,null), ('registro','','Registrado','#22c55e',5,false,true,null)
) v(m,g,n,c,o,i,f,s);
insert into a1_stage_edges (tenant_id, from_id, to_id)
select demo.t(), a.id, b.id from a1_stages a join a1_stages b on b.tenant_id=a.tenant_id and b.module_key=a.module_key and coalesce(b.group_key,'')=coalesce(a.group_key,'') and b.position=a.position+1 where a.tenant_id=demo.t();
insert into a1_stage_flags (id, tenant_id, name, color) values (demo.id('fl-1'), demo.t(), 'Aguardando cliente', '#F59E0B'), (demo.id('fl-2'), demo.t(), 'Pendência no banco', '#EF4444');

insert into a1_pa_situacoes (id, tenant_id, nome, flag, cor, ordem, sla_horas, selo, pos_x, pos_y)
select demo.id('pa-'||n), demo.t(), n, f, c, o, h, s, 60 + (o % 4) * 270, 80 + (o / 4) * 200 from (values
  ('Nova','INICIAL','#6366f1',0,4,'INICIO'), ('Em análise',null,'#0ea5e9',1,24,null), ('Pendência','PENDENTE','#f59e0b',2,48,null),
  ('Aprovada','APROVADO','#22c55e',3,null,'FIM_POSITIVO'), ('Reprovada','REPROVADO','#ef4444',4,null,'FIM_NEGATIVO'), ('Cancelada','CANCELADO','#6B827D',5,null,null)) v(n,f,c,o,h,s);
insert into a1_pa_transicoes (tenant_id, de_id, para_id, acao, acao_modo) values
  (demo.t(), demo.id('pa-Nova'), demo.id('pa-Em análise'), null, 'CONFIRMAR'), (demo.t(), demo.id('pa-Em análise'), demo.id('pa-Pendência'), null, 'CONFIRMAR'),
  (demo.t(), demo.id('pa-Pendência'), demo.id('pa-Em análise'), null, 'CONFIRMAR'), (demo.t(), demo.id('pa-Em análise'), demo.id('pa-Aprovada'), 'ENABLE_COMMERCIAL', 'CONFIRMAR'),
  (demo.t(), null, demo.id('pa-Reprovada'), null, 'CONFIRMAR'), (demo.t(), null, demo.id('pa-Cancelada'), null, 'CONFIRMAR');
insert into a1_co_situacoes (id, tenant_id, nome, flag, cor, ordem, sla_horas, selo, pos_x, pos_y)
select demo.id('co-'||n), demo.t(), n, f, c, o, h, s, 60 + (o % 4) * 270, 80 + (o / 4) * 200 from (values
  ('Proposta','INICIAL','#6366f1',0,24,'INICIO'), ('Negociação',null,'#8b5cf6',1,72,null), ('Contrato',null,'#0ea5e9',2,48,null),
  ('Contrato assinado','CONTRATO_ASSINADO','#22c55e',3,null,'VENDIDO'), ('Cancelado','CANCELADO','#ef4444',4,null,'FIM_NEGATIVO')) v(n,f,c,o,h,s);
insert into a1_co_transicoes (tenant_id, de_id, para_id, acao, acao_modo) values
  (demo.t(), demo.id('co-Proposta'), demo.id('co-Negociação'), null, 'CONFIRMAR'), (demo.t(), demo.id('co-Negociação'), demo.id('co-Contrato'), 'SEND_TO_SIGNATURE', 'CONFIRMAR'),
  (demo.t(), demo.id('co-Contrato'), demo.id('co-Contrato assinado'), 'CREATE_REPASS', 'CONFIRMAR'), (demo.t(), null, demo.id('co-Cancelado'), null, 'CONFIRMAR');
