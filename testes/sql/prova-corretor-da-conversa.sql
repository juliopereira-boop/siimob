-- =============================================================================
-- PROVA: O CORRETOR DO LEAD É O DA CONVERSA (2026-12-27_correcoes_leads_central.sql)
-- Usa THE CRED, o gestor, Ana e Bruno (com sessão) da prova de segurança, com a
-- Central, a ELIA e o prazo do 1º atendimento carregados.
-- NÃO roda numa transação só: o gatilho confere no commit, como em produção.
-- Confere: trocar na ficha leva a conversa; o corretor novo salva a qualificação
-- e o antigo não; conversa que já estava desencontrada; roleta, repasse, troca
-- pela Central e ELIA seguem iguais, sem registro a mais; nada antigo reescrito.
-- =============================================================================
\set ON_ERROR_STOP on
reset role;
truncate prova;
\o /dev/null

create function cc(p text) returns uuid language sql immutable as $$ select md5('corretor-da-conversa:' || p)::uuid $$;
create function cc_a(p text) returns a1_atendimentos language sql security definer as $$
  select a from a1_atendimentos a where a.id = cc('at' || p) $$;
create function cc_ev(p text) returns int language sql security definer as $$
  select count(*)::int from a1_atendimento_mensagens where atendimento_id = cc('at' || p) and tipo = 'evento'
    and (corpo like 'O corretor do lead passou%' or corpo like 'O lead ficou sem corretor%') $$;
create function cc_finaliza(p text, p_corretor uuid default null) returns text language plpgsql as $$
begin
  return a1_atend_finalizar_com_corretor(cc('at' || p), 'qualificado', (cc_a(p)).versao, null, null, p_corretor)::text;
exception when others then return 'ERRO ' || sqlerrm; end $$;
create function cc_qual(p text, p_cidade text) returns text language plpgsql as $$
begin
  perform a1_atend_qualificacao_manual(cc('at' || p), (cc_a(p)).versao, jsonb_build_object('cidade', p_cidade));
  return 'ok';
exception when others then return 'ERRO ' || sqlerrm; end $$;
grant execute on function cc(text), cc_a(text), cc_ev(text), cc_finaliza(text, uuid), cc_qual(text, text) to anon;

\set cred '''11111111-1111-1111-1111-111111111111'''
\set ana '''b0000000-0000-0000-0000-000000000001'''
\set bruno '''b0000000-0000-0000-0000-000000000002'''
select name as nana from a1_partners where id = :ana \gset
select name as nbruno from a1_partners where id = :bruno \gset

insert into a1_tenant_modules (tenant_id, module_key) values (:cred, 'ATENDIMENTO') on conflict do nothing;
insert into a1_stages (id, tenant_id, module_key, group_key, name, position, is_initial, is_final, selo) values
  (cc('ini'), :cred, 'crm', 'conversa', 'Recebido', 950, true, false, null),
  (cc('emat'), :cred, 'crm', 'conversa', 'Em atendimento', 951, false, false, 'EM_ATENDIMENTO');
insert into a1_cases (id, tenant_id, module_key, client_name, client_phone, stage_id, stage_name)
  select cc(x), :cred, 'crm', 'Lead ' || x, '98966' || lpad(n::text, 6, '0'), cc('ini'), 'Recebido'
    from unnest(array['troca','velha','roleta','prazo','central','some','fila','fora','xara','duas']) with ordinality u(x, n);
insert into a1_atendimentos (id, tenant_id, case_id, canal)
  select cc('at' || x), :cred, cc(x), 'manual'
    from unnest(array['troca','velha','roleta','prazo','central','some','fila','fora','xara','duas']) x
  on conflict (case_id) do update set id = excluded.id;
insert into a1_lead_roleta (tenant_id, participantes, ultimo) values (:cred, array[:ana, :bruno]::uuid[], :bruno)
  on conflict (tenant_id) do update set participantes = excluded.participantes, ultimo = excluded.ultimo;
insert into a1_lead_prazo (tenant_id, ligado, minutos, repassar, max_repasses) values (:cred, true, 30, true, 2)
  on conflict (tenant_id) do update set ligado = true, minutos = 30, repassar = true, max_repasses = 2, dias = null, inicio = null, fim = null;
-- ELIA pronta para receber a conversa de volta. O WhatsApp conectado é de mentira:
-- este banco é uma cópia que se apaga no fim.
insert into a1_elia_config (tenant_id, enabled, config, flow) values (:cred, true, '{"canais":["whatsapp"]}', '[{"id":"entrada"}]')
  on conflict (tenant_id) do update set enabled = true, config = excluded.config, flow = excluded.flow;
create or replace function a1_wa_tem_canal(p_tenant uuid) returns boolean language sql stable as $$ select true $$;

-- ─── 1. Trocar na ficha leva a conversa ─────────────────────────────────────
set role anon; select teste_entrar('tk-gestor');
select cc_finaliza('troca', :ana);
select checa('a conversa nasce com a Ana', (cc_a('troca')).corretor_id = :ana);
update a1_cases set broker_name = :'nbruno',
  payload = jsonb_set(coalesce(payload, '{}'), '{crm_refs}', jsonb_build_object('corretor_id', :bruno)) where id = cc('troca');
select checa('trocar na ficha leva a conversa ao Bruno, nome e vínculo',
  (cc_a('troca')).corretor_id = :bruno and (cc_a('troca')).corretor_nome = :'nbruno' and (cc_a('troca')).status = 'distribuida');
select checa('fica escrito na conversa, uma vez', cc_ev('troca') = 1);
reset role;
select checa('o prazo da Ana fecha e abre um para o Bruno, como escolha a dedo',
  (select count(*) = 1 from a1_lead_distribuicoes where case_id = cc('troca') and corretor_id = :ana and estado = 'encerrado')
  and (select count(*) = 1 from a1_lead_distribuicoes where case_id = cc('troca') and corretor_id = :bruno
        and estado = 'esperando' and origem = 'manual'));
set role anon; select teste_entrar('tk-bruno');
select checa('o corretor novo salva a qualificação', cc_qual('troca', 'Natal') = 'ok', cc_qual('troca', 'Natal'));
select checa('e ela foi para o lead', (select payload->'qualificacao'->>'cidade' from a1_cases where id = cc('troca')) = 'Natal');
select teste_entrar('tk-ana');
select checa('a corretora anterior não', cc_qual('troca', 'Recife') like '%sem_permissao%', cc_qual('troca', 'Recife'));
select teste_entrar('tk-gestor');
select checa('o gestor continua podendo', cc_qual('troca', 'Fortaleza') = 'ok');
update a1_cases set client_name = 'Lead troca 2', broker_name = broker_name where id = cc('troca');
select checa('salvar a ficha sem trocar o corretor não registra nada', cc_ev('troca') = 1);

-- ─── 2. Conversa que já estava com o corretor antigo ────────────────────────
select cc_finaliza('velha', :ana);
reset role;
alter table a1_cases disable trigger a1_atend_segue_o_lead_t;
update a1_cases set broker_name = :'nbruno' where id = cc('velha');
alter table a1_cases enable trigger a1_atend_segue_o_lead_t;
select checa('montou o desencontro de hoje', (cc_a('velha')).corretor_id = :ana);
set role anon; select teste_entrar('tk-bruno');
select checa('mesmo sem mexer na conversa, o corretor do lead já salva', cc_qual('velha', 'Belém') = 'ok', cc_qual('velha', 'Belém'));
select teste_entrar('tk-ana');
select checa('e a antiga, que não vê o lead, não', cc_qual('velha', 'Manaus') like '%sem_permissao%');
reset role;
select checa('salvar não reescreve o corretor da conversa', (cc_a('velha')).corretor_id = :ana and cc_ev('velha') = 0);

-- ─── 3. Quem já gravava os dois lados segue igual ───────────────────────────
set role anon; select teste_entrar('tk-gestor');
select cc_finaliza('roleta');
select checa('roleta distribui sem registro a mais', (cc_a('roleta')).status = 'distribuida' and cc_ev('roleta') = 0);
reset role;
select checa('e o prazo continua sendo o da roleta',
  (select origem = 'roleta' and estado = 'esperando' from a1_lead_distribuicoes where case_id = cc('roleta')));
set role anon; select teste_entrar('tk-gestor');
select cc_finaliza('prazo');
reset role;
select corretor_id as dono_prazo from a1_atendimentos where id = cc('atprazo') \gset
update a1_lead_distribuicoes set prazo_em = now() - interval '1 minute', conta_de = now() - interval '31 minutes'
 where case_id = cc('prazo') and estado = 'esperando';
select set_config('request.headers', '{}', false);
select a1_prazo_rodar();
select checa('repasse por prazo troca os dois lados, na mesma rodada e sem registro a mais',
  (cc_a('prazo')).corretor_id <> :'dono_prazo' and cc_ev('prazo') = 0
  and (select array_agg(estado order by ordem) = array['repassado','esperando'] and count(distinct rodada) = 1
         and bool_and(origem = 'roleta') from a1_lead_distribuicoes where case_id = cc('prazo')));
set role anon; select teste_entrar('tk-gestor');
select cc_finaliza('central', :ana); select cc_finaliza('central', :bruno);
select checa('trocar pela Central segue sem registro a mais', (cc_a('central')).corretor_id = :bruno and cc_ev('central') = 0);
select a1_atend_elia(cc('atcentral'), (cc_a('central')).versao, true);
select checa('devolver à ELIA continua funcionando',
  (cc_a('central')).status = 'aberta' and (cc_a('central')).elia_ativa and cc_ev('central') = 0,
  row_to_json(cc_a('central'))::text);

-- ─── 4. As pontas ───────────────────────────────────────────────────────────
select cc_finaliza('some', :ana);
update a1_cases set broker_name = '' where id = cc('some');
select checa('lead sem corretor devolve a conversa à fila, sem ligar a ELIA',
  (cc_a('some')).status = 'aberta' and (cc_a('some')).corretor_id is null and (cc_a('some')).resultado is null
  and (cc_a('some')).pendente and not (cc_a('some')).elia_ativa and cc_ev('some') = 1);
select checa('e dela dá para distribuir de novo', cc_finaliza('some', :bruno) like '%"ok" : true%');
update a1_cases set broker_name = :'nana' where id = cc('fila');
select checa('conversa ainda na fila não é mexida', (cc_a('fila')).status = 'aberta' and (cc_a('fila')).corretor_id is null and cc_ev('fila') = 0);
select cc_finaliza('fora', :ana);
update a1_cases set broker_name = 'Corretor de Fora' where id = cc('fora');
select checa('nome sem cadastro aparece na conversa, sem vínculo com ninguém',
  (cc_a('fora')).corretor_nome = 'Corretor de Fora' and (cc_a('fora')).corretor_id is null);
select cc_finaliza('xara', :ana);
update a1_cases set broker_name = :'nbruno',
  payload = jsonb_set(coalesce(payload, '{}'), '{crm_refs}', jsonb_build_object('corretor_id', :ana)) where id = cc('xara');
select checa('vínculo do payload que não bate com o nome é ignorado', (cc_a('xara')).corretor_id = :bruno);
select cc_finaliza('duas', :ana);
begin;
update a1_cases set broker_name = :'nbruno' where id = cc('duas');
update a1_cases set broker_name = :'nana' where id = cc('duas');
commit;
select checa('vale como a transação terminou: ida e volta não registra', (cc_a('duas')).corretor_id = :ana and cc_ev('duas') = 0);
select teste_entrar('tk-ana');
select checa('corretor continua sem poder transferir o lead',
  tenta(format('update a1_cases set broker_name = %L where id = %L', :'nbruno', cc('duas'))) like '%Só um gestor%');
select checa('ninguém chama a função do gatilho', tenta('select public.a1_atend_segue_o_lead()') like '%permission denied%');
reset role;

\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe,'') as detalhe from prova order by n;
do $$ declare f int; t int; begin
  select count(*) filter (where not passou), count(*) into f, t from prova;
  if f > 0 then raise exception 'PROVA DO CORRETOR DA CONVERSA REPROVADA: % de %', f, t; end if;
  raise notice 'PROVA DO CORRETOR DA CONVERSA APROVADA (%)', t;
end $$;
