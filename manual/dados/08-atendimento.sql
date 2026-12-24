-- ─── Central de atendimento: leads das integrações, conversas, roleta e prazo ─
-- Os leads entram pela porta das integrações (a1_integracao_criar_lead), que abre
-- a conversa sozinha. A conexão do WhatsApp e a configuração da ELIA não ficam
-- aqui: os roteiros de captura as ligam só na cópia deles.
create or replace function demo.lead_canal(p_nome text, p_origem text, p_rotulo text, p_fone text, p_email text, p_min int, p_dados jsonb) returns void
language plpgsql as $$
declare v uuid; a uuid;
begin
  v := (a1_integracao_criar_lead(demo.t(), p_origem, 'demo-'||md5(p_nome), 'vendas', p_nome, p_fone, p_email,
    jsonb_build_object('rotulo', p_rotulo, 'dados', p_dados,
      'observacoes', case p_origem when 'meta' then E'Lead recebido pela Meta (Facebook/Instagram).\nFormulário: '||coalesce(p_dados->>'formulario_nome','')
                                   when 'grupo_olx' then 'Lead recebido do ZAP, VivaReal ou OLX.' else 'Primeira mensagem pelo WhatsApp.' end,
      'evento', 'Lead recebido pela integração'))->>'case_id')::uuid;
  -- id estável por nome, para a captura abrir a conversa direto
  a := demo.id('at-'||p_nome);
  delete from a1_atendimentos where case_id = v;
  insert into a1_atendimentos (id, tenant_id, case_id, canal, ultima_em, ultima_previa, criado_em)
  values (a, demo.t(), v, case when p_origem in ('meta','whatsapp') then p_origem else 'manual' end, now() - make_interval(mins => p_min), 'Novo lead · '||p_rotulo, now() - make_interval(mins => p_min));
  insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo, criado_em)
  select demo.t(), a, 'sistema', 'SIIMOB', 'evento', observations, now() - make_interval(mins => p_min) from a1_cases where id = v;
  update a1_cases set created_at = now() - make_interval(mins => p_min), stage_entered_at = now() - make_interval(mins => p_min) where id = v;
  update a1_stage_history set entered_at = now() - make_interval(mins => p_min) where case_id = v;
  update a1_events set created_at = now() - make_interval(mins => p_min) where case_id = v;
end $$;
-- Uma fala: quem = 'lead', 'ia' ou o nome do atendente; min = há quantos minutos.
create or replace function demo.fala(p_nome text, p_quem text, p_corpo text, p_min int, p_entrega text default null, p_tipo text default 'mensagem') returns void
language sql as $$
  insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo, criado_em, externo, canal, entrega)
  values (demo.t(), demo.id('at-'||p_nome), case when p_quem in ('lead','ia') then p_quem else 'atendente' end, case p_quem when 'lead' then p_nome when 'ia' then 'ELIA' else p_quem end,
    p_tipo, p_corpo, now() - make_interval(mins => p_min), case when p_tipo = 'mensagem' then 'demo-'||md5(p_nome||p_corpo) end, case when p_tipo = 'mensagem' then 'oficial' end, p_entrega);
  update a1_atendimentos set ultima_em = now() - make_interval(mins => p_min), pendente = (p_quem = 'lead'),
    ultima_previa = left(case when p_tipo = 'nota' then 'Nota: ' else '' end || p_corpo, 140) where id = demo.id('at-'||p_nome) and ultima_em <= now() - make_interval(mins => p_min);
$$;
select demo.lead_canal(n, o, r, f, e, m, d::jsonb) from (values
  ('Lívia Monteiro','meta','Meta · Lançamento Mangues','98900003001','livia@exemplo.com',46,'{"plataforma":"ig","formulario_nome":"Quero morar no Mangues","campanha":"Lançamento Mangues","conjunto":"São Luís 25-45","anuncio":"Vídeo do decorado","respostas":[{"pergunta":"quantos quartos você procura?","resposta":"2 quartos"},{"pergunta":"qual a sua renda familiar?","resposta":"De R$ 6 mil a R$ 8 mil"}]}'),
  ('Murilo Antunes','meta','Meta · Residencial Farol','98900003002','murilo@exemplo.com',18,'{"plataforma":"fb","formulario_nome":"Farol: receba a tabela","campanha":"Residencial Farol","anuncio":"Carrossel das plantas","respostas":[{"pergunta":"é o seu primeiro imóvel?","resposta":"Sim"}]}'),
  ('Tainá Rezende','grupo_olx','ZAP Imóveis','98900003003','taina@exemplo.com',95,'{"negocio":"venda"}'),
  ('Rogério Pacheco','whatsapp','WhatsApp','98900003004',null,130,'{}'),
  ('Paula Furtado','meta','Meta · Residencial Farol','98900003005','paula@exemplo.com',3100,'{"plataforma":"ig","formulario_nome":"Farol: receba a tabela","campanha":"Residencial Farol"}'),
  ('Bruna Castilho','whatsapp','WhatsApp','98900003006',null,40,'{}'),
  ('Otto Meireles','meta','Meta · Lançamento Mangues','98900003007','otto@exemplo.com',70,'{"plataforma":"ig","formulario_nome":"Quero morar no Mangues","campanha":"Lançamento Mangues"}'),
  ('Daniela Furlan','meta','Meta · Residencial Farol','98900003008','daniela@exemplo.com',55,'{"plataforma":"fb","formulario_nome":"Farol: receba a tabela","campanha":"Residencial Farol"}'),
  ('Samuel Coutinho','whatsapp','WhatsApp','98900003009',null,80,'{}'),
  ('Eduardo Vilar','grupo_olx','ZAP Imóveis','98900003010','eduardo@exemplo.com',240,'{"negocio":"venda"}'),
  ('Cíntia Moura','meta','Meta · Lançamento Mangues','98900003011','cintia@exemplo.com',1500,'{"plataforma":"ig","formulario_nome":"Quero morar no Mangues","campanha":"Lançamento Mangues"}'),
  ('Wagner Dutra','meta','Meta · Residencial Farol','98900003012','wagner@exemplo.com',2900,'{"plataforma":"fb","formulario_nome":"Farol: receba a tabela","campanha":"Residencial Farol"}')
) v(n,o,r,f,e,m,d);
update a1_cases set development = 'Parque dos Mangues', contract_value = 288000 where client_name in ('Lívia Monteiro','Otto Meireles','Cíntia Moura') and tenant_id = demo.t();
update a1_cases set development = 'Residencial Farol', contract_value = 345000 where client_name in ('Murilo Antunes','Daniela Furlan','Eduardo Vilar') and tenant_id = demo.t();

select demo.fala('Lívia Monteiro','lead','Oi! Vi o anúncio do Parque dos Mangues e queria saber os valores.',40);
select demo.fala('Lívia Monteiro','Helena Duarte','Oi, Lívia! Aqui é a Helena, da Vila Nova Imóveis. Os de 2 quartos partem de R$ 280 mil. Você já tem uma faixa de parcela em mente?',34,'lida');
select demo.fala('Lívia Monteiro','lead','Até uns R$ 1.900 por mês. Tenho FGTS também.',29);
select demo.fala('Lívia Monteiro','Helena Duarte','Perfeito, o FGTS pode entrar no pagamento. Quer visitar o decorado neste sábado?',22,'entregue');
select demo.fala('Lívia Monteiro','Helena Duarte','Renda na faixa certa, tem FGTS. Boa candidata para o 2 quartos.',20,null,'nota');
select demo.fala('Lívia Monteiro','lead','Quero sim! Pode ser de manhã?',9);
select demo.fala('Rogério Pacheco','lead','Boa tarde, vocês têm apartamento de 3 quartos com varanda?',125);
select demo.fala('Rogério Pacheco','Helena Duarte','Boa tarde, Rogério! Temos no Residencial Farol. Posso te mandar a planta?',118,'enviada');
select demo.fala('Paula Furtado','lead','Me passa a tabela, por favor?',3050);
select demo.fala('Paula Furtado','Helena Duarte','Claro, Paula! Acabei de enviar no seu e-mail.',3040,'lida');
select demo.fala('Bruna Castilho','lead','Oi, queria informações de apartamento de 2 quartos.',38);
select demo.fala('Bruna Castilho','ia','Oi! Eu sou a ELIA, da Vila Nova Imóveis. Posso te ajudar. Em qual cidade ou bairro você procura?',37,'lida');
select demo.fala('Bruna Castilho','lead','Em São Luís, perto do Calhau. Minha renda é 6.200.',31);
select demo.fala('Bruna Castilho','ia','Ótimo, o Parque dos Mangues fica bem nessa região. Para quando você pensa em comprar?',30,'entregue');
select demo.fala('Otto Meireles','lead','Quero agendar uma visita.',60);
select demo.fala('Otto Meireles','ia','Combinado, Otto! Antes, me diz sua renda familiar aproximada?',59,'lida');
update a1_atendimentos set elia_ativa = true where id in (demo.id('at-Bruna Castilho'), demo.id('at-Otto Meireles'));
update a1_cases set payload = payload || '{"qualificacao":{"cidade":"São Luís","quartos":"2","renda":"R$ 6.200","tipo_imovel":"Apartamento"},"qualificacao_fontes":{"cidade":"elia","quartos":"elia","renda":"elia","tipo_imovel":"elia"}}'
where client_name = 'Bruna Castilho' and tenant_id = demo.t();

-- A roleta, o prazo (30 minutos) e as entregas, pelas funções do sistema.
select demo.entrar('demo-helena');
select a1_roleta_salvar(array[demo.p('Camila Rocha'), demo.p('Diego Farias'), demo.p('Larissa Mendes')]);
select a1_lead_prazo_salvar(true, 30, true, 3);
select a1_atend_finalizar(demo.id('at-Cíntia Moura'), 'qualificado', 1);     -- Camila
select a1_atend_finalizar(demo.id('at-Daniela Furlan'), 'qualificado', 1);   -- Diego
select a1_atend_finalizar(demo.id('at-Eduardo Vilar'), 'qualificado', 1);    -- Larissa
select a1_atend_finalizar(demo.id('at-Samuel Coutinho'), 'qualificado', 1);  -- Camila
select a1_atend_finalizar(demo.id('at-Wagner Dutra'), 'desqualificado', 1, 'Renda insuficiente', 'Parcela acima do que consegue pagar.');
select demo.entrar('');
-- O tempo de cada entrega: uma folgada, uma perto do fim, uma vencida, uma atendida.
create or replace function demo.entregue_ha(p_nome text, p_min int) returns void language sql as $$
  update a1_lead_distribuicoes set distribuido_em = now() - make_interval(mins => p_min), conta_de = now() - make_interval(mins => p_min), prazo_em = now() - make_interval(mins => p_min) + interval '30 minutes' where atendimento_id = demo.id('at-'||p_nome);
  update a1_atendimentos set ultima_em = now() - make_interval(mins => p_min), finalizado_em = now() - make_interval(mins => p_min) where id = demo.id('at-'||p_nome);
  update a1_cases set stage_entered_at = now() - make_interval(mins => p_min) where id = (select case_id from a1_atendimentos where id = demo.id('at-'||p_nome));
  update a1_atendimento_mensagens set criado_em = now() - make_interval(mins => p_min) where atendimento_id = demo.id('at-'||p_nome) and corpo like 'Lead %qualificado%';
$$;
-- O roteiro de captura chama de novo, para o relógio valer na hora da foto.
create or replace function demo.relogio_atendimento() returns void language sql as $$
  select demo.entregue_ha('Daniela Furlan', 4), demo.entregue_ha('Samuel Coutinho', 23), demo.entregue_ha('Eduardo Vilar', 48);
$$;
select demo.relogio_atendimento(), demo.entregue_ha('Cíntia Moura', 1480), demo.entregue_ha('Wagner Dutra', 2800);
update a1_lead_distribuicoes set estado = 'parado' where atendimento_id = demo.id('at-Eduardo Vilar');
insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo, criado_em)
values (demo.t(), demo.id('at-Eduardo Vilar'), 'sistema', 'SIIMOB', 'evento', 'Prazo vencido: Larissa Mendes não fez o primeiro contato. O lead continua com ele.', now() - interval '18 minutes');
select demo.fala('Cíntia Moura','Camila Rocha','Oi, Cíntia! Sou a Camila, corretora da Vila Nova. Vou cuidar do seu atendimento.',1471,'lida');
select demo.fala('Cíntia Moura','lead','Oi Camila! Pode me ligar depois das 18h?',1460);
select demo.fala('Cíntia Moura','Camila Rocha','Combinado, te ligo hoje às 18h30.',1455,'lida');
update a1_lead_distribuicoes set contato_em = conta_de + interval '9 minutes' where atendimento_id = demo.id('at-Cíntia Moura');
-- Entregas das semanas anteriores: é o que o Dashboard mede por corretor.
insert into a1_lead_distribuicoes (tenant_id, atendimento_id, case_id, rodada, ordem, corretor_id, corretor_nome, origem, distribuido_em, conta_de, prazo_em, estado, contato_em, encerrado_em)
select demo.t(), a.id, a.case_id, gen_random_uuid(), 1, demo.p(c), c, 'roleta', t, t, t + interval '30 minutes', e, case when lev is not null then t + make_interval(mins => lev) end, t + make_interval(mins => coalesce(lev, 30))
from (select id, case_id from a1_atendimentos where id = demo.id('at-Cíntia Moura')) a,
(values ('Camila Rocha',3,'atendido',6),('Camila Rocha',5,'atendido',12),('Camila Rocha',8,'atendido',21),('Camila Rocha',12,'atendido',8),('Camila Rocha',17,'atendido',41),
  ('Diego Farias',4,'atendido',14),('Diego Farias',7,'atendido',26),('Diego Farias',11,'repassado',null),('Diego Farias',15,'atendido',19),
  ('Larissa Mendes',2,'repassado',null),('Larissa Mendes',6,'atendido',38),('Larissa Mendes',10,'atendido',24),('Larissa Mendes',19,'repassado',null)) v(c,d,e,lev),
lateral (select now() - make_interval(days => d) as t) q;
