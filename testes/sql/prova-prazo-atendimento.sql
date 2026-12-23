-- =============================================================================
-- PROVA: PRAZO DO PRIMEIRO ATENDIMENTO (2026-12-23_prazo_primeiro_atendimento.sql)
-- Usa THE CRED, Ana e Bruno (com sessão) da prova de segurança, e a Central.
-- NÃO roda numa transação só: "veio da roleta" se reconhece pela transação, como
-- em produção. O relógio é adiantado mexendo em prazo_em, como dono do banco.
-- Confere: nasce desligado; lead antigo nunca entra; roleta x escolha a dedo; o
-- que para o relógio; repasse em rodízio sem repetir; quem perde deixa de ver;
-- horário de atendimento; desligar; números; permissões e isolamento.
-- =============================================================================
\set ON_ERROR_STOP on
reset role;
truncate prova;
grant usage, select on sequence prova_n_seq to anon;
grant insert, select on prova to anon;
\o /dev/null

create function pp(p text) returns uuid language sql immutable as $$ select md5('prazo:' || p)::uuid $$;
grant execute on function pp(text) to anon;
create function pp_d(p text) returns a1_lead_distribuicoes language sql security definer as $$
  select d from a1_lead_distribuicoes d where d.case_id = pp(p) order by d.ordem desc, d.distribuido_em desc limit 1 $$;
grant execute on function pp_d(text) to anon;
create function pp_vence(p text, quanto interval default '1 minute') returns void language sql as $$
  update a1_lead_distribuicoes set prazo_em = now() - quanto, conta_de = now() - quanto - interval '30 minutes'
   where case_id = pp(p) and estado = 'esperando' $$;
-- Como o agendador: sem sessão nenhuma no cabeçalho.
create function pp_roda() returns int language plpgsql as $$
begin perform set_config('request.headers', '{}', false); return a1_prazo_rodar(); end $$;
create function pp_finaliza(p text, p_corretor uuid default null) returns text language plpgsql as $$
begin
  return a1_atend_finalizar_com_corretor(pp('at' || p), 'qualificado',
    (select versao from a1_atendimentos where id = pp('at' || p)), null, null, p_corretor)::text;
exception when others then return 'ERRO ' || sqlerrm; end $$;
grant execute on function pp_finaliza(text, uuid) to anon;

insert into a1_tenant_modules (tenant_id, module_key) values
  ('11111111-1111-1111-1111-111111111111','ATENDIMENTO') on conflict do nothing;
insert into a1_partners (id, tenant_id, type, name, is_active, approved)
  values (pp('caio'), '11111111-1111-1111-1111-111111111111', 'corretor', 'Caio Prazo', true, true);
insert into a1_stages (id, tenant_id, module_key, group_key, name, position, is_initial, is_final, selo) values
  (pp('ini'),'11111111-1111-1111-1111-111111111111','crm','prazo','Recebido',900,true,false,null),
  (pp('emat'),'11111111-1111-1111-1111-111111111111','crm','prazo','Em atendimento',901,false,false,'EM_ATENDIMENTO'),
  (pp('visita'),'11111111-1111-1111-1111-111111111111','crm','prazo','Visita',902,false,false,null),
  (pp('perd'),'11111111-1111-1111-1111-111111111111','crm','prazo','Perdido',903,false,true,'PERDIDO');
insert into a1_cases (id, tenant_id, module_key, client_name, client_phone, stage_id, stage_name)
  select pp(x), '11111111-1111-1111-1111-111111111111','crm','Lead ' || x, '98977' || lpad(n::text, 6, '0'), pp('ini'), 'Recebido'
    from unnest(array['velho','l1','l2','l3','l4','l5','l6','l7','l8','l9','m1','noite','corr']) with ordinality u(x, n);
insert into a1_atendimentos (id, tenant_id, case_id, canal)
  select pp('at' || x), '11111111-1111-1111-1111-111111111111', pp(x), 'manual'
    from unnest(array['velho','l1','l2','l3','l4','l5','l6','l7','l8','l9','m1','noite','corr']) x
  on conflict (case_id) do update set id = excluded.id;
insert into a1_lead_roleta (tenant_id, participantes, ultimo)
  values ('11111111-1111-1111-1111-111111111111',
          array['b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002',pp('caio')]::uuid[], pp('caio'))
  on conflict (tenant_id) do update set participantes = excluded.participantes, ultimo = excluded.ultimo;

-- ─── 1. Nasce desligado ─────────────────────────────────────────────────────
select checa('nenhuma empresa nasce com prazo', (select count(*) from a1_lead_prazo) = 0);
set role anon; select teste_entrar('tk-gestor');
select checa('com a regra desligada a roleta distribui como antes', pp_finaliza('velho') like '%"ok" : true%');
reset role;
select checa('e nenhum prazo é aberto', (select count(*) from a1_lead_distribuicoes) = 0);

-- ─── 2. Quem liga é o gestor ────────────────────────────────────────────────
set role anon; select teste_entrar('tk-ana');
select checa('corretor não define a regra', tenta($$select a1_lead_prazo_salvar(true, 30, true, 2)$$) like '%sem_permissao%');
select checa('nem lê a regra', (select count(*) from a1_lead_prazo) = 0);
select teste_entrar('tk-gestor');
select checa('prazo de 1 minuto é recusado', tenta($$select a1_lead_prazo_salvar(true, 1, true, 2)$$) like '%prazo_invalido%');
select checa('horário de meia hora é recusado',
  tenta($$select a1_lead_prazo_salvar(true, 30, true, 2, array[1], '08:00', '08:30')$$) like '%horario_invalido%');
select checa('horário sem dia é recusado',
  tenta($$select a1_lead_prazo_salvar(true, 30, true, 2, '{}', '08:00', '18:00')$$) like '%horario_invalido%');
select a1_lead_prazo_salvar(true, 30, true, 2, null, null, null, 'Fuso/Inventado');
select checa('gestor liga e lê a regra; fuso inventado vira o de São Paulo',
  (select ligado and minutos = 30 and fuso = 'America/Sao_Paulo' from a1_lead_prazo));
select checa('a tela não escreve direto na tabela', tenta($$update a1_lead_prazo set minutos = 5$$) like '%permission denied%');
select checa('nem nas entregas', tenta($$update a1_lead_distribuicoes set estado = 'atendido'$$) like '%permission denied%');
reset role;
select pp_roda();
select checa('lead entregue antes de ligar não entra e não troca de dono',
  not exists (select 1 from a1_lead_distribuicoes where case_id = pp('velho'))
  and (select broker_name from a1_cases where id = pp('velho')) = (select name from a1_partners where id = 'b0000000-0000-0000-0000-000000000001'));

-- ─── 3. A roleta abre o prazo; mensagem do corretor para o relógio ──────────
update a1_lead_roleta set ultimo = pp('caio');
set role anon; select teste_entrar('tk-gestor');
select pp_finaliza('l1');
select checa('entrega pela roleta abre 30 minutos para a Ana',
  (select (d).estado = 'esperando' and (d).origem = 'roleta' and (d).ordem = 1
     and (d).corretor_id = 'b0000000-0000-0000-0000-000000000001'
     and (d).prazo_em - (d).conta_de = interval '30 minutes' from (select pp_d('l1') d) x));
select teste_entrar('tk-bruno');
select checa('Bruno não vê a entrega da Ana', (select count(*) from a1_lead_distribuicoes) = 0);
select teste_entrar('tk-ana');
select checa('Ana vê a dela', (select count(*) from a1_lead_distribuicoes where case_id = pp('l1')) = 1);
select a1_atend_enviar(pp('atl1'), 'nota', 'vou ligar daqui a pouco');
select checa('nota interna não para o relógio', (pp_d('l1')).estado = 'esperando');
select a1_atend_enviar(pp('atl1'), 'mensagem', 'Olá, sou a Ana');
select checa('mensagem ao lead para o relógio e conta para ela',
  (pp_d('l1')).estado = 'atendido' and (pp_d('l1')).contato_em is not null);
reset role;
select pp_roda();
select checa('lead atendido não troca de dono',
  (select corretor_id from a1_atendimentos where id = pp('atl1')) = 'b0000000-0000-0000-0000-000000000001');

-- ─── 4. Venceu: passa em rodízio, sem repetir, até o limite ─────────────────
set role anon; select teste_entrar('tk-gestor');
select pp_finaliza('l2');   -- vez do Bruno
reset role;
select checa('antes de vencer, nada acontece', pp_roda() = 0 and (pp_d('l2')).estado = 'esperando');
select pp_vence('l2');
select checa('vencido, um lead passa', pp_roda() = 1);
select checa('do Bruno para o Caio, o próximo da ordem',
  (select corretor_id from a1_atendimentos where id = pp('atl2')) = pp('caio')
  and (select broker_name from a1_cases where id = pp('l2')) = 'Caio Prazo'
  and (select payload->'crm_refs'->>'corretor_id' from a1_cases where id = pp('l2')) = pp('caio')::text);
select checa('a etapa do lead não muda no repasse', (select stage_id from a1_cases where id = pp('l2')) = pp('emat'));
select checa('a entrega antiga fica como repassada e a nova abre outro prazo, na mesma rodada',
  (select array_agg(estado order by ordem) = array['repassado','esperando'] and count(distinct rodada) = 1
     from a1_lead_distribuicoes where case_id = pp('l2')));
select checa('fica escrito na conversa e no histórico do lead',
  exists (select 1 from a1_atendimento_mensagens where atendimento_id = pp('atl2') and corpo like 'Prazo vencido:%passou para Caio%')
  and exists (select 1 from a1_events where case_id = pp('l2') and type = 'distribuicao' and actor_name = 'SIIMOB'));
select checa('a roleta anda: o próximo da vez passa a ser a Ana',
  a1_roleta_proximo('11111111-1111-1111-1111-111111111111') = 'b0000000-0000-0000-0000-000000000001');
set role anon; select teste_entrar('tk-bruno');
select checa('Bruno deixa de ver o lead e a conversa',
  not exists (select 1 from a1_cases where id = pp('l2')) and not exists (select 1 from a1_atendimentos where id = pp('atl2')));
select checa('e não consegue mais registrar contato nele',
  tenta($$select a1_atend_registrar_contato(pp('atl2'), 'ligacao')$$) like '%sem_permissao%');
reset role;
select pp_vence('l2'); select pp_roda();
select checa('segundo repasse: vai para a Ana, que ainda não teve o lead',
  (select corretor_id from a1_atendimentos where id = pp('atl2')) = 'b0000000-0000-0000-0000-000000000001');
select pp_vence('l2'); select pp_roda();
select checa('limite de 2 repasses: fica com a Ana, marcado como parado',
  (pp_d('l2')).estado = 'parado' and (select count(*) from a1_lead_distribuicoes where case_id = pp('l2')) = 3);
select checa('e não é cobrado de novo a cada minuto', pp_roda() = 0);
set role anon; select teste_entrar('tk-ana');
select a1_atend_registrar_contato(pp('atl2'), 'ligacao');
select checa('contato depois do prazo conta, como atrasado',
  (pp_d('l2')).estado = 'atendido' and (pp_d('l2')).contato_em > (pp_d('l2')).prazo_em);
select checa('sem prazo aberto, "já fiz contato" explica',
  tenta($$select a1_atend_registrar_contato(pp('atl2'), 'ligacao')$$) like '%sem_prazo_aberto%');
select checa('meio inventado é recusado',
  tenta($$select a1_atend_registrar_contato(pp('atl2'), 'pombo')$$) like '%meio_invalido%');

-- ─── 5. Todos já tiveram: não volta para quem perdeu ────────────────────────
select teste_entrar('tk-gestor'); select a1_lead_prazo_salvar(true, 30, true, 15);
select pp_finaliza('l3'); reset role;
select pp_vence('l3'); select pp_roda(); select pp_vence('l3'); select pp_roda();
select pp_vence('l3'); select pp_roda();
select checa('com três na roleta, três entregas a pessoas diferentes e para',
  (select count(*) = 3 and count(distinct corretor_id) = 3 from a1_lead_distribuicoes where case_id = pp('l3'))
  and (pp_d('l3')).estado = 'parado');

-- ─── 6. Escolha a dedo e "só avisar" não trocam o dono ──────────────────────
set role anon; select teste_entrar('tk-gestor');
select pp_finaliza('m1', 'b0000000-0000-0000-0000-000000000002'); reset role;
select checa('vínculo manual abre prazo, marcado como manual', (pp_d('m1')).origem = 'manual');
select pp_vence('m1'); select pp_roda();
select checa('vencido, continua com o escolhido', (pp_d('m1')).estado = 'parado'
  and (select corretor_id from a1_atendimentos where id = pp('atm1')) = 'b0000000-0000-0000-0000-000000000002');
set role anon; select teste_entrar('tk-gestor'); select a1_lead_prazo_salvar(true, 30, false, 2);
select pp_finaliza('l4'); reset role;
select set_config('prova.dono', (select corretor_id::text from a1_atendimentos where id = pp('atl4')), false);
select pp_vence('l4'); select pp_roda();
select checa('com "só avisar", o lead da roleta também fica', (pp_d('l4')).estado = 'parado'
  and (select corretor_id::text from a1_atendimentos where id = pp('atl4')) = current_setting('prova.dono'));

-- ─── 7. O que mais para o relógio ───────────────────────────────────────────
update a1_lead_roleta set ultimo = pp('caio');
set role anon; select teste_entrar('tk-gestor'); select a1_lead_prazo_salvar(true, 30, true, 2);
select pp_finaliza('l5');
reset role;
-- a política de escrita de a1_events não está no andaime: o gatilho é o que se prova
select teste_entrar('tk-ana');
insert into a1_events (tenant_id, case_id, type, description, actor_name)
  values ('11111111-1111-1111-1111-111111111111', pp('l5'), 'interaction', '[WhatsApp] conversa iniciada', 'Ana');
select checa('WhatsApp aberto pelo funil de Leads conta para a corretora', (pp_d('l5')).estado = 'atendido');
set role anon; select teste_entrar('tk-gestor'); select pp_finaliza('l6'); reset role;  -- Bruno
select teste_entrar('tk-bruno');
update a1_cases set stage_id = pp('visita'), stage_name = 'Visita' where id = pp('l6');
select checa('mover o lead de etapa conta para o corretor', (pp_d('l6')).estado = 'atendido');
set role anon; select teste_entrar('tk-gestor'); select pp_finaliza('l7');              -- Caio
select a1_atend_enviar(pp('atl7'), 'mensagem', 'Olá, aqui é o gestor');
select checa('o gestor respondeu: o relógio para, mas não conta para o corretor', (pp_d('l7')).estado = 'encerrado');
select pp_finaliza('l8');                                                               -- Ana
reset role;
insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo)
  values ('11111111-1111-1111-1111-111111111111', pp('atl8'), 'atendente', 'Financeiro', 'mensagem', 'Sua parcela vence amanhã');
insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, tipo, corpo)
  values ('11111111-1111-1111-1111-111111111111', pp('atl8'), 'lead', 'mensagem', 'tem alguém aí?');
select checa('lembrete automático e mensagem do lead não param o relógio', (pp_d('l8')).estado = 'esperando');
update a1_cases set broker_name = 'Caio Prazo' where id = pp('l8');
select checa('trocar o corretor pelo cadastro do lead encerra a entrega',
  (pp_d('l8')).estado = 'encerrado' and (pp_d('l8')).motivo = 'trocou de corretor');
select pp_roda();
select checa('e o lead fica com quem o gestor pôs', (select broker_name from a1_cases where id = pp('l8')) = 'Caio Prazo');

-- ─── 8. Rotina parada por mais de um dia não troca dono em massa ────────────
set role anon; select teste_entrar('tk-gestor'); select pp_finaliza('l9'); reset role;
select set_config('prova.dono', (select corretor_id::text from a1_atendimentos where id = pp('atl9')), false);
select pp_vence('l9', '2 days'); select pp_roda();
select checa('vencido há dois dias: só avisa', (pp_d('l9')).estado = 'parado'
  and (select corretor_id::text from a1_atendimentos where id = pp('atl9')) = current_setting('prova.dono'));

-- ─── 9. Horário de atendimento ──────────────────────────────────────────────
-- 23/12/2026 é quarta. Seg a sex, 8h às 18h, São Paulo (UTC-3).
select checa('no meio do expediente, conta na hora',
  (select conta_de = '2026-12-23 10:00-03' and vence = '2026-12-23 10:30-03'
     from a1_prazo_somar('2026-12-23 10:00-03', 30, '{1,2,3,4,5}', '08:00', '18:00', 'America/Sao_Paulo')));
select checa('lead das 22h começa a contar às 8h do dia seguinte',
  (select conta_de = '2026-12-24 08:00-03' and vence = '2026-12-24 08:30-03'
     from a1_prazo_somar('2026-12-23 22:00-03', 30, '{1,2,3,4,5}', '08:00', '18:00', 'America/Sao_Paulo')));
select checa('o que não cabe na sexta continua na segunda',
  (select vence = '2026-12-28 08:20-03'
     from a1_prazo_somar('2026-12-25 17:50-03', 30, '{1,2,3,4,5}', '08:00', '18:00', 'America/Sao_Paulo')));
select checa('prazo exatamente até a hora de fechar vence ao fechar',
  (select vence = '2026-12-23 18:00-03'
     from a1_prazo_somar('2026-12-23 17:30-03', 30, '{1,2,3,4,5}', '08:00', '18:00', 'America/Sao_Paulo')));
select checa('sem horário, corre o tempo todo',
  (select vence = '2026-12-26 23:20-03' from a1_prazo_somar('2026-12-26 22:50-03', 30, null, null, null, 'America/Sao_Paulo')));

-- ─── 10. Números, isolamento e permissões ───────────────────────────────────
set role anon; select teste_entrar('tk-gestor');
create temp table rs as select a1_lead_prazo_resumo(30) r;
select checa('resumo do gestor bate com as entregas',
  (select (r->'geral'->>'no_prazo')::int = 3 and (r->'geral'->>'atrasados')::int = 1
      and (r->'geral'->>'repassados')::int = 4 and (r->'geral'->>'parados')::int = 4 from rs), (select r::text from rs));
select checa('e separa por corretor', (select json_array_length(r->'corretores') = 3 from rs));
select teste_entrar('tk-ana');
select checa('corretor não vê o resumo da equipe', tenta($$select a1_lead_prazo_resumo(30)$$) like '%sem_permissao%');
select teste_entrar('tk-outro');
select checa('outro cliente não vê entrega nem regra',
  (select count(*) from a1_lead_distribuicoes) = 0 and (select count(*) from a1_lead_prazo) = 0);
reset role;
select checa('funções internas fechadas para o navegador', not exists (
  select 1 from unnest(array['a1_prazo_rodar()','a1_prazo_contato(uuid,boolean,text)','a1_roleta_proximo_fora(uuid,uuid[])',
    'a1_prazo_somar(timestamptz,int,int[],time,time,text)','a1_prazo_da_conversa()','a1_prazo_de_mensagem()',
    'a1_prazo_de_interacao()','a1_prazo_do_lead()']) f
   where has_function_privilege('anon', f, 'execute') or has_function_privilege('authenticated', f, 'execute')));

-- ─── 11. Desligar para tudo na hora; sem a licença, também ──────────────────
set role anon; select teste_entrar('tk-gestor'); select pp_finaliza('noite'); reset role;
select set_config('prova.dono', (select corretor_id::text from a1_atendimentos where id = pp('atnoite')), false);
select checa('estava correndo', (pp_d('noite')).estado = 'esperando');
update a1_tenant_modules set expires_at = now() - interval '1 day'
 where tenant_id = '11111111-1111-1111-1111-111111111111' and module_key = 'ATENDIMENTO';
select pp_vence('noite'); select pp_roda();
select checa('licença vencida: ninguém troca de dono', (pp_d('noite')).estado = 'encerrado'
  and (select corretor_id::text from a1_atendimentos where id = pp('atnoite')) = current_setting('prova.dono'));
update a1_tenant_modules set expires_at = null
 where tenant_id = '11111111-1111-1111-1111-111111111111' and module_key = 'ATENDIMENTO';
set role anon; select teste_entrar('tk-gestor'); select pp_finaliza('corr');
select a1_lead_prazo_salvar(false, 30, true, 2);
select checa('desligar encerra o que estava correndo', (pp_d('corr')).estado = 'encerrado');
reset role;

-- ─── 12. Falha no prazo não impede a distribuição ───────────────────────────
update a1_lead_prazo set ligado = true;
insert into a1_cases (id, tenant_id, module_key, client_name, stage_id, stage_name)
  values (pp('falha'), '11111111-1111-1111-1111-111111111111','crm','Lead falha', pp('ini'), 'Recebido');
insert into a1_atendimentos (id, tenant_id, case_id, canal)
  values (pp('atfalha'), '11111111-1111-1111-1111-111111111111', pp('falha'), 'manual')
  on conflict (case_id) do update set id = excluded.id;
alter table a1_lead_distribuicoes add constraint quebra check (distribuido_em < '2000-01-01') not valid;
set role anon; select teste_entrar('tk-gestor');
select checa('com o prazo quebrado, o lead é distribuído mesmo assim', pp_finaliza('falha') like '%"ok" : true%');
reset role;
alter table a1_lead_distribuicoes drop constraint quebra;

-- Limpa: as provas seguintes contam linhas de THE CRED.
delete from a1_lead_prazo;
delete from a1_cases where id in (select case_id from a1_atendimentos where case_id = pp('falha'))
  or id in (select pp(x) from unnest(array['velho','l1','l2','l3','l4','l5','l6','l7','l8','l9','m1','noite','corr']) x);
delete from a1_lead_roleta where pp('caio') = any (participantes);
delete from a1_partners where id = pp('caio');
delete from a1_stages where group_key = 'prazo';
drop function pp_finaliza(text, uuid); drop function pp_vence(text, interval); drop function pp_roda(); drop function pp_d(text); drop function pp(text);
\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe, '') as detalhe from prova order by n;
do $$ declare v_ruins int; v_total int; begin
  select count(*) filter (where not passou), count(*) into v_ruins, v_total from prova;
  if v_ruins > 0 or v_total < 50 then raise exception 'PROVA DO PRAZO DE ATENDIMENTO REPROVADA: % de %', v_ruins, v_total; end if;
  raise notice 'PROVA DO PRAZO DE ATENDIMENTO APROVADA: % checagens', v_total;
end $$;
