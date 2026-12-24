-- =============================================================================
-- PROVA: LEADS DOS PORTAIS (2026-12-24_leads_dos_portais.sql)
-- Usa THE CRED (gestor e Ana) e a outra empresa da prova de segurança.
-- Confere: nasce desligado; só gestor; endereço de uma empresa não cria lead na
-- outra; repetido não duplica; a mesma pessoa junta; inativa guarda e devolve;
-- lead sem código de anúncio; funil por negócio; conteúdo apagado depois.
-- =============================================================================
\set ON_ERROR_STOP on
reset role;
truncate prova;
grant usage, select on sequence prova_n_seq to anon, service_role;
grant insert, select on prova to anon, service_role;
\o /dev/null
\set cred '11111111-1111-1111-1111-111111111111'
\set outro '22222222-2222-2222-2222-222222222222'

create table po (k text primary key, v json);
grant all on po to anon, service_role;
create function po(p text) returns json language sql as $$ select v from po where k = p $$;
create function po_erro(p text) returns text language plpgsql as $$
begin execute p; return 'passou'; exception when others then return sqlerrm; end $$;
create function po_lead(p_ext text, p_fone text, p_mais jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('externo', p_ext, 'nome', 'Cliente ' || p_ext, 'telefone', p_fone, 'anuncio', 'AP10',
    'tipo', 'CONTACT_FORM', 'canal', 'formulário', 'negocio', 'venda', 'observacoes', 'Quero visitar',
    'respostas', jsonb_build_array(jsonb_build_object('pergunta', 'Código do anúncio', 'resposta', 'AP10'))) || p_mais $$;
grant execute on function po(text), po_erro(text), po_lead(text, text, jsonb) to anon, service_role;
create function po_caso(p text) returns a1_cases language sql security definer as $$
  select c from a1_cases c where c.id = (select (v->>'case_id')::uuid from po where k = p) $$;
grant execute on function po_caso(text) to anon, service_role;

insert into a1_tenant_modules (tenant_id, module_key) values (:'cred', 'crm'), (:'cred', 'ATENDIMENTO'), (:'outro', 'crm') on conflict do nothing;
delete from a1_tenant_modules where tenant_id = :'outro' and module_key = 'ATENDIMENTO';
insert into a1_stages (id, tenant_id, module_key, group_key, name, position, is_initial, is_final) values
  (md5('po-v')::uuid, :'cred', 'crm', 'po_venda', 'Entrada venda', 950, true, false),
  (md5('po-f')::uuid, :'cred', 'crm', 'po_venda', 'Fim venda', 951, false, true),
  (md5('po-a')::uuid, :'cred', 'crm', 'po_aluguel', 'Entrada aluguel', 960, true, false),
  (md5('po-o')::uuid, :'outro', 'crm', 'po_outro', 'Entrada outro', 1, true, false);

-- ─── Nasce desligado e é só do gestor ───────────────────────────────────────
select checa('nenhuma empresa nasce com a integração', (select count(*) from a1_portais_conexao) = 0);
set role anon;
select teste_entrar('tk-gestor');
select checa('gestor vê que não está configurado', a1_portais_config()::text = '{"configurado":false}');
select checa('trocar endereço sem ativar é recusado', po_erro('select a1_portais_trocar_endereco()') = 'nao_configurado');
select checa('funil que não existe é recusado', po_erro($$select a1_portais_salvar(true, 'nao_tem', null)$$) = 'funil_invalido');
select checa('funil de outra empresa é recusado', po_erro($$select a1_portais_salvar(true, 'po_outro', null)$$) = 'funil_invalido');
insert into po select 'cfg', a1_portais_salvar(true, 'po_venda', 'po_aluguel');
select checa('ativar gera o endereço', po('cfg')->>'codigo' ~ '^[0-9a-f]{48}$' and (po('cfg')->>'ativo')::boolean, po('cfg')::text);
select teste_entrar('tk-ana');
select checa('corretor não vê, não liga, não lista e não reprocessa',
  po_erro('select a1_portais_config()') = 'sem_permissao' and po_erro('select a1_portais_salvar(false)') = 'sem_permissao'
  and po_erro('select a1_portais_lista()') = 'sem_permissao' and po_erro('select a1_portais_reprocessar()') = 'sem_permissao'
  and po_erro('select a1_portais_trocar_endereco()') = 'sem_permissao');
select teste_entrar(null);
select checa('sem sessão nada responde', po_erro('select a1_portais_config()') = 'sem_permissao');
select checa('a chave pública não lê as tabelas',
  po_erro('select * from a1_portais_conexao') like 'permission denied%' and po_erro('select * from a1_portais_recebidos') like 'permission denied%');
select checa('a chave pública não entrega aviso nem processa',
  po_erro($$select a1_portais_receber('x', '{}')$$) like 'permission denied%'
  and po_erro('select a1_portais_entrar(gen_random_uuid())') like 'permission denied%');
select teste_entrar('tk-outro');
insert into po select 'cfg2', a1_portais_salvar(true);
select checa('cada empresa tem o seu endereço', po('cfg2')->>'codigo' <> po('cfg')->>'codigo');
reset role;

-- ─── O lead entra ───────────────────────────────────────────────────────────
set role service_role;
insert into po select 'r1', a1_portais_receber(po('cfg')->>'codigo', po_lead('z1', '+5598988110001'));
select checa('o aviso vira lead', po('r1')->>'situacao' = 'criado', po('r1')::text);
select checa('na empresa do endereço, no funil de venda, sem corretor',
  (select tenant_id = :'cred' and stage_name = 'Entrada venda' and broker_name is null and is_new and client_name = 'Cliente z1' from po_caso('r1')));
select checa('com a origem, o anúncio e as respostas no lead',
  (select payload->'integracao'->>'origem' = 'grupo_olx' and payload->'integracao'->'dados'->>'anuncio' = 'AP10'
      and payload->'integracao'->'dados'->'respostas'->0->>'resposta' = 'AP10' and observations = 'Quero visitar' from po_caso('r1')));
insert into po select 'r2', a1_portais_receber(po('cfg')->>'codigo', po_lead('z2', '+5598988110002', '{"negocio":"aluguel"}'));
select checa('aluguel vai para o funil de aluguel', (select stage_name = 'Entrada aluguel' from po_caso('r2')));
insert into po select 'r1b', a1_portais_receber(po('cfg')->>'codigo', po_lead('z1', '+5598988110001'));
select checa('o mesmo aviso de novo não duplica', po('r1b')->>'situacao' = 'duplicado' and po('r1b')->>'case_id' = po('r1')->>'case_id');
insert into po select 'o1', a1_portais_receber(po('cfg2')->>'codigo', po_lead('z1', '+5598988110001'));
select checa('o mesmo id em outra empresa é outro lead, na empresa certa',
  po('o1')->>'situacao' = 'criado' and (select tenant_id = :'outro' and stage_name = 'Entrada outro' from po_caso('o1')), po('o1')::text);
select checa('endereço errado não cria nada',
  a1_portais_receber(repeat('0', 48), po_lead('z9', '1'))->>'erro' = 'endereco_invalido'
  and a1_portais_receber(null, po_lead('z9', '1'))->>'erro' = 'endereco_invalido');
select checa('sem id ou grande demais é recusado',
  a1_portais_receber(po('cfg')->>'codigo', '{"nome":"x"}')->>'erro' = 'dados_invalidos'
  and a1_portais_receber(po('cfg')->>'codigo', po_lead('zz', '1', jsonb_build_object('observacoes', repeat('a', 21000))))->>'erro' = 'dados_invalidos');
reset role;
select checa('entrou na Central como conversa nova',
  exists (select 1 from a1_atendimentos where case_id = (po('r1')->>'case_id')::uuid and status = 'aberta'));
select checa('quem não tem a Central recebe só no funil',
  not exists (select 1 from a1_atendimentos where case_id = (po('o1')->>'case_id')::uuid));
select checa('o conteúdo do aviso é apagado depois que entra',
  (select lead is null and nome is null and vezes = 2 from a1_portais_recebidos where tenant_id = :'cred' and externo = 'z1'));

-- ─── A mesma pessoa, outro anúncio ──────────────────────────────────────────
set role service_role;
insert into po select 'j1', a1_portais_receber(po('cfg')->>'codigo', po_lead('z3', '98 98811-0001', '{"anuncio":"AP77"}'));
select checa('novo interesse da mesma pessoa junta no lead aberto', po('j1')->>'situacao' = 'junto' and po('j1')->>'case_id' = po('r1')->>'case_id', po('j1')::text);
insert into po select 'j2', a1_portais_receber(po('cfg')->>'codigo', po_lead('z4', '+5598988110001', '{"negocio":"aluguel"}'));
select checa('venda e aluguel não se misturam', po('j2')->>'situacao' = 'criado');
insert into po select 'e1', a1_portais_receber(po('cfg')->>'codigo', po_lead('z5', null, '{"email":"Lia@Exemplo.com"}'));
insert into po select 'e2', a1_portais_receber(po('cfg')->>'codigo', po_lead('z6', '+5598988110006', '{"email":"lia@exemplo.com"}'));
select checa('sem telefone de um lado, o e-mail decide', po('e2')->>'situacao' = 'junto' and po('e2')->>'case_id' = po('e1')->>'case_id', po('e2')::text);
insert into po select 'e3', a1_portais_receber(po('cfg')->>'codigo', po_lead('z7', '+5598988110007', '{"email":"casal@exemplo.com"}'));
insert into po select 'e4', a1_portais_receber(po('cfg')->>'codigo', po_lead('z8', '+5598988110008', '{"email":"casal@exemplo.com"}'));
select checa('mesmo e-mail com telefones diferentes são duas pessoas', po('e4')->>'situacao' = 'criado');
insert into po select 'n1', a1_portais_receber(po('cfg')->>'codigo', po_lead('n1', null, '{"nome":null}'));
insert into po select 'n2', a1_portais_receber(po('cfg')->>'codigo', po_lead('n2', null, '{"nome":null}'));
select checa('sem telefone nem e-mail nunca junta', po('n1')->>'situacao' = 'criado' and po('n2')->>'situacao' = 'criado');
reset role;
select checa('o interesse novo fica no histórico e na conversa do lead',
  exists (select 1 from a1_events where case_id = (po('r1')->>'case_id')::uuid and description like 'Novo interesse%AP77%')
  and exists (select 1 from a1_atendimento_mensagens m join a1_atendimentos a on a.id = m.atendimento_id
               where a.case_id = (po('r1')->>'case_id')::uuid and m.tipo = 'evento' and m.corpo like 'Novo interesse%AP77%Quero visitar'));
update a1_cases set stage_id = md5('po-f')::uuid, stage_name = 'Fim venda' where id = (po('r1')->>'case_id')::uuid;
set role service_role;
insert into po select 'f1', a1_portais_receber(po('cfg')->>'codigo', po_lead('f1', '+5598988110001'));
select checa('lead encerrado não engole o interesse novo', po('f1')->>'situacao' = 'criado' and po('f1')->>'case_id' <> po('r1')->>'case_id');
reset role;
update a1_integracao_leads set criado_em = now() - interval '31 days' where case_id = (po('f1')->>'case_id')::uuid;
set role service_role;
insert into po select 'f2', a1_portais_receber(po('cfg')->>'codigo', po_lead('f2', '+5598988110001'));
select checa('depois de 30 dias é lead novo', po('f2')->>'situacao' = 'criado');

-- ─── Anúncio sem código, integração inativa, licença ────────────────────────
insert into po select 's1', a1_portais_receber(po('cfg')->>'codigo', po_lead('s1', '+5598988110021', '{"anuncio":null,"sem_anuncio":true}'));
select checa('anúncio sem código é recusado para o portal', po('s1')->>'erro' = 'sem_anuncio' and not (po('s1')->>'ok')::boolean);
reset role; set role anon; select teste_entrar('tk-gestor');
select checa('mas fica à vista do gestor',
  (select count(*) = 1 from json_array_elements(a1_portais_lista()) x where x->>'nome' = 'Cliente s1' and x->>'detalhe' = 'sem_anuncio')
  and (a1_portais_config()->>'pendentes')::int = 1);
insert into po select 'p1', a1_portais_reprocessar();
select checa('e tentar de novo faz entrar', po('p1')->>'entraram' = '1' and po('p1')->>'falharam' = '0' and (a1_portais_config()->>'pendentes')::int = 0, po('p1')::text);
insert into po select 'off', a1_portais_salvar(false, 'po_venda', 'po_aluguel');
select checa('inativar mantém o endereço', po('off')->>'codigo' = po('cfg')->>'codigo' and not (po('off')->>'ativo')::boolean);
select checa('inativa não reprocessa', po_erro('select a1_portais_reprocessar()') = 'integracao_inativa');
reset role; set role service_role;
insert into po select 'g1', a1_portais_receber(po('cfg')->>'codigo', po_lead('g1', '+5598988110031'));
select checa('inativa: o aviso fica guardado, sem lead', po('g1')->>'situacao' = 'guardado' and (po('g1')->>'ok')::boolean);
reset role; set role anon; select teste_entrar('tk-gestor');
insert into po select 'on', a1_portais_salvar(true, 'po_venda', 'po_aluguel');
select checa('ativar de novo faz entrar o que ficou guardado',
  (select x->>'status' = 'criado' and x->>'etapa' = 'Entrada venda' from json_array_elements(a1_portais_lista()) x where x->>'nome' = 'Cliente g1')
  and po('on')->>'pendentes' = '0', po('on')::text);
select teste_entrar('tk-outro');
select checa('a lista de uma empresa não mostra a da outra',
  (select count(*) = 1 from json_array_elements(a1_portais_lista())) and a1_portais_lista()::text not like '%Cliente s1%');
reset role;
delete from a1_tenant_modules where tenant_id = :'outro' and module_key = 'crm';
set role service_role;
insert into po select 'l1', a1_portais_receber(po('cfg2')->>'codigo', po_lead('l1', '+5598988110041'));
select checa('sem o módulo de Leads não cria, e o portal não precisa insistir',
  (po('l1')->>'ok')::boolean and po('l1')->>'erro' = 'sem_modulo_leads', po('l1')::text);
reset role; set role anon; select teste_entrar('tk-outro');
select checa('sem o módulo a tela também não abre', po_erro('select a1_portais_config()') = 'modulo_desabilitado');
select teste_entrar('tk-gestor');
insert into po select 'troca', a1_portais_trocar_endereco();
reset role; set role service_role;
select checa('trocou o endereço: o antigo para na hora, o novo funciona',
  a1_portais_receber(po('cfg')->>'codigo', po_lead('t1', '1'))->>'erro' = 'endereco_invalido');
insert into po select 't2', a1_portais_receber(po('troca')->>'codigo', po_lead('t2', '+5598988110051'));
select checa('o endereço novo recebe', po('t2')->>'situacao' = 'criado');
reset role;

-- ─── Falha no meio: nada pela metade, e o portal tenta de novo ──────────────
create function po_quebra() returns trigger language plpgsql as $$ begin raise exception 'quebrou'; end $$;
create trigger po_quebra_t before insert on a1_stage_history for each row execute function po_quebra();
set role service_role;
insert into po select 'q1', a1_portais_receber(po('troca')->>'codigo', po_lead('q1', '+5598988110061'));
select checa('falha interna pede reenvio', not (po('q1')->>'ok')::boolean and po('q1')->>'erro' = 'falha_interna');
reset role;
select checa('e não deixa lead pela metade', not exists (select 1 from a1_cases where client_name = 'Cliente q1')
  and not exists (select 1 from a1_integracao_leads where externo = 'q1'));
drop trigger po_quebra_t on a1_stage_history; drop function po_quebra();
set role service_role;
insert into po select 'q2', a1_portais_receber(po('troca')->>'codigo', po_lead('q1', '+5598988110061'));
select checa('o reenvio entra', po('q2')->>'situacao' = 'criado');
reset role;

-- Limite de avisos por dia
insert into a1_portais_recebidos (tenant_id, externo, status) select :'cred', 'cheio' || n, 'criado' from generate_series(1, 2000) n;
set role service_role;
select checa('endereço vazado não enche o funil sem fim',
  a1_portais_receber(po('troca')->>'codigo', po_lead('lim', '1'))->>'erro' = 'limite');
reset role;
delete from a1_portais_recebidos where externo like 'cheio%';
insert into a1_tenant_modules (tenant_id, module_key) values (:'outro', 'crm') on conflict do nothing;

\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe,'') as detalhe from prova order by n;
do $$ declare f int; t int; begin
  select count(*) filter (where not passou), count(*) into f, t from prova;
  if f > 0 then raise exception 'PROVA DOS PORTAIS REPROVADA: % de %', f, t; end if;
  raise notice 'PROVA DOS PORTAIS APROVADA (%)', t;
end $$;
drop function po_caso(text), po_lead(text, text, jsonb), po_erro(text), po(text);
drop table po;
