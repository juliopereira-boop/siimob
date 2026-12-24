-- ─── Casco: agenda, avisos do sino e registro de integrações ─────────────────
-- E-mail de recuperação já confirmado para todos: sem isto o lembrete "E se você
-- esquecer a senha?" sobe no canto das fotos. O roteiro que ensina a confirmar
-- apaga a linha antes.
insert into a1_acesso (tenant_id, cpf, email, email_em)
select demo.t(), cpf, min(email), now() - interval '20 days' from (
  select cpf, email from a1_users where tenant_id = demo.t() and role <> 'partner'
  union all select cpf, email from a1_partners where tenant_id = demo.t() and password_hash is not null) x
where cpf is not null and email is not null group by cpf
on conflict (tenant_id, cpf) do nothing;

-- Entrevistas marcadas no Repasse: uma hoje, outra na semana que vem.
update a1_cases set payload = payload || jsonb_build_object('agendamento_data', to_char(current_date, 'YYYY-MM-DD') || 'T16:00')
 where id = demo.id('repasse-Felipe Arruda') and payload->>'agendamento_data' is null;
update a1_cases set payload = payload || jsonb_build_object('agendamento_data', to_char(current_date + 6, 'YYYY-MM-DD') || 'T09:30')
 where id = demo.id('repasse-Gabriela Reis') and payload->>'agendamento_data' is null;

insert into a1_agenda (tenant_id, dono, tipo, titulo, descricao, local, data, hora_inicio, criado_por_nome) values
  (demo.t(), demo.id('u-helena'), 'compromisso', 'Reunião com a equipe de vendas', 'Metas da semana e unidades liberadas.', 'Sala 2', current_date, '09:00', 'Helena Duarte'),
  (demo.t(), demo.id('u-helena'), 'compromisso', 'Café com a Horizonte Imobiliária', null, 'Plantão do Farol', current_date + 4, '08:30', 'Helena Duarte');

-- O que passou, e o que não passou, de um módulo para o outro.
insert into a1_integra_eventos (tenant_id, tipo, origem_modulo, destino_modulo, status, motivo, criado_em)
select demo.t(), t, o, d, s, m, now() - make_interval(hours => h) from (values
  ('ENABLE_COMMERCIAL','PRE_ANALISE','COMERCIAL','OK',null,3),
  ('CREATE_REPASS','COMERCIAL','REPASSE','OK',null,27),
  ('ENABLE_COMMERCIAL','PRE_ANALISE','COMERCIAL','BLOQUEADO','não há decisão de crédito aprovada e válida',49),
  ('ENABLE_COMMERCIAL','PRE_ANALISE','COMERCIAL','OK',null,76)) v(t,o,d,s,m,h);
