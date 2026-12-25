-- =============================================================================
-- PROVA: LINK DO COMPRADOR (2026-12-30_link_do_comprador.sql)
-- THE CRED (gestor, Ana, Bruno) e a outra empresa da prova de segurança.
-- Confere: nasce desligado; só gera quem edita e enxerga o processo; o link
-- sozinho não abre; errar o CPF trava; o comprador recebe só o que pode; o link
-- morre com o cancelamento, o prazo, o arquivamento, a suspensão e a licença.
-- =============================================================================
\set ON_ERROR_STOP on
reset role;
truncate prova;
\o /dev/null
\set cred '11111111-1111-1111-1111-111111111111'
\set outro '22222222-2222-2222-2222-222222222222'

create table lc (k text primary key, v json);
grant all on lc to anon;
create function lc(p text) returns json language sql as $$ select v from lc where k = p $$;
create function lc_erro(p text) returns text language plpgsql as $$
begin execute p; return 'passou'; exception when others then return sqlerrm; end $$;
create function lc_link(p text) returns a1_comprador_links language sql security definer as $$
  select l from a1_comprador_links l where token = (select v ->> 'token' from lc where k = p) $$;
grant execute on function lc(text), lc_erro(text), lc_link(text) to anon;

update a1_tenants set status = 'active' where id in (:'cred', :'outro');
insert into a1_tenant_modules (tenant_id, module_key) values (:'cred', 'repasse'), (:'outro', 'repasse') on conflict do nothing;
insert into a1_stages (id, tenant_id, module_key, name, position) values
  (md5('lc-e1')::uuid, :'cred', 'repasse', 'PENDENTES DOC CONFORMIDADE', 1),
  (md5('lc-e2')::uuid, :'cred', 'repasse', 'CONFORMIDADE', 2),
  (md5('lc-e3')::uuid, :'cred', 'repasse', 'REPROVADO', 3),
  (md5('lc-e4')::uuid, :'cred', 'repasse', 'ETAPA NOVA', 4);
insert into a1_cases (id, tenant_id, module_key, stage_id, stage_name, client_name, client_cpf, client_phone, contract_value, development, unit, broker_name, observations, documents) values
  (md5('lc-1')::uuid, :'cred', 'repasse', md5('lc-e1')::uuid, 'PENDENTES DOC CONFORMIDADE', 'MARIA APARECIDA SOUZA', '123.456.789-09', '98999990000', 250000, 'Jardim das Dunas', '402', 'Ana', 'renda baixa', '[]'),
  (md5('lc-2')::uuid, :'cred', 'repasse', md5('lc-e1')::uuid, 'PENDENTES DOC CONFORMIDADE', 'Sem Cpf', null, null, null, null, null, 'Ana', null, null),
  (md5('lc-3')::uuid, :'cred', 'repasse', md5('lc-e1')::uuid, 'PENDENTES DOC CONFORMIDADE', 'Do Bruno', '98765432100', null, null, null, null, 'Bruno', null, null),
  (md5('lc-4')::uuid, :'outro', 'repasse', null, 'X', 'Da outra', '98765432100', null, null, null, null, null, null, null);
-- Em produção o corretor só enxerga a própria carteira (a1_cases_repasse_scope_select).
create policy lc_carteira on a1_cases as restrictive for select
  using ((select a1_e_gestor()) or broker_name = 'Ana');
update a1_partners set perfil_id = null, permissions = permissions - 'gerente' - 'editar_repasses' where id = 'b0000000-0000-0000-0000-000000000001';

-- ─── Nasce desligado ────────────────────────────────────────────────────────
set role anon;
select teste_entrar('tk-gestor');
select checa('desligado: nem o gestor gera', lc_erro($$select a1_comprador_gerar(md5('lc-1')::uuid)$$) = 'comprador_desligado');
reset role;
insert into a1_config (tenant_id, key, value) values (:'cred', 'link_comprador', '{estragado');
select checa('configuração estragada vale como desligado', a1_comprador_config(:'cred') is null);
update a1_config set value = json_build_object('ligado', true, 'dias', 30, 'whatsapp', '(98) 3333-4444',
  'fases', json_build_array(
    json_build_object('id', 'f1', 'nome', 'Documentos', 'texto', 'Estamos juntando os seus documentos.'),
    json_build_object('id', 'f2', 'nome', 'Banco', 'texto', 'O banco está conferindo o seu contrato.')),
  'etapas', json_build_object(md5('lc-e1')::uuid, 'f1', md5('lc-e2')::uuid, 'f2', md5('lc-e3')::uuid, 'contato'))::text
 where tenant_id = :'cred' and key = 'link_comprador';

-- ─── Quem gera ──────────────────────────────────────────────────────────────
set role anon;
select teste_entrar('tk-ana');
select checa('quem não edita processo não gera', lc_erro($$select a1_comprador_gerar(md5('lc-1')::uuid)$$) = 'comprador_sem_permissao'
  and lc_erro($$insert into a1_comprador_links (case_id) values (md5('lc-1')::uuid)$$) like '%row-level security%');
reset role;
select teste_entrar('tk-gestor'); -- só gestor muda permissão (gatilho a1_partners_trava_poder)
update a1_partners set permissions = permissions || '{"editar_repasses":true}' where id = 'b0000000-0000-0000-0000-000000000001';
set role anon;
select teste_entrar('tk-ana');
select checa('processo de outra carteira não', lc_erro($$select a1_comprador_gerar(md5('lc-3')::uuid)$$) = 'processo_nao_encontrado'
  and lc_erro($$insert into a1_comprador_links (case_id) values (md5('lc-3')::uuid)$$) like '%row-level security%');
select checa('processo de outra empresa não', lc_erro($$select a1_comprador_gerar(md5('lc-4')::uuid)$$) = 'processo_nao_encontrado'
  and lc_erro($$insert into a1_comprador_links (case_id) values (md5('lc-4')::uuid)$$) = 'processo_nao_encontrado');
select checa('sem CPF do comprador não', lc_erro($$select a1_comprador_gerar(md5('lc-2')::uuid)$$) = 'comprador_sem_cpf');
select checa('recado longo é recusado', lc_erro($$select a1_comprador_gerar(md5('lc-1')::uuid, '{}', repeat('x', 501))$$) = 'comprador_recado_longo');
insert into lc select 'a', a1_comprador_gerar(md5('lc-1')::uuid, array['Comprovante de renda', ' RG ', '', 'RG'], '  Traga o original.  ');
select checa('quem edita gera, com o prazo da empresa', length(lc('a') ->> 'token') = 32
  and (lc('a') ->> 'expira_em')::timestamptz between now() + interval '29 days' and now() + interval '31 days', lc('a')::text);
select checa('pendências limpas e recado aparado', lc('a') -> 'pendentes' #>> '{}' = '["Comprovante de renda","RG"]' and lc('a') ->> 'recado' = 'Traga o original.', lc('a')::text);
select checa('ninguém escolhe nem troca o token, o prazo ou a contagem',
  lc_erro($$insert into a1_comprador_links (case_id, token) values (md5('lc-1')::uuid, 'facil')$$) like 'permission denied%'
  and lc_erro($$update a1_comprador_links set token = 'facil'$$) like 'permission denied%'
  and lc_erro($$update a1_comprador_links set expira_em = now() + interval '9 years'$$) like 'permission denied%'
  and lc_erro($$update a1_comprador_links set erros = 0$$) like 'permission denied%'
  and lc_erro($$delete from a1_comprador_links$$) like 'permission denied%');
select checa('as funções internas não são da API', lc_erro($$select a1_comprador_config(a1_tenant())$$) like 'permission denied%');
select teste_entrar('tk-outro');
select checa('a outra empresa não vê o link', (select count(*) from a1_comprador_links) = 0);
select teste_entrar(null);
select checa('sem sessão a tabela é vazia', (select count(*) from a1_comprador_links) = 0);

-- ─── O comprador ────────────────────────────────────────────────────────────
select checa('o link diz só a empresa', (select array_agg(k order by k) from json_object_keys(a1_comprador_link(lc('a') ->> 'token')) k) = array['empresa', 'ok']);
select checa('link inventado não vale', a1_comprador_link('x') ->> 'error' = 'invalido' and a1_comprador_ver('x', '8909') ->> 'error' = 'invalido'
  and a1_comprador_link(null) ->> 'error' = 'invalido');
select checa('CPF errado, vazio ou nulo não abre', a1_comprador_ver(lc('a') ->> 'token', '0000') ->> 'error' = 'cpf'
  and a1_comprador_ver(lc('a') ->> 'token', '') ->> 'error' = 'cpf' and a1_comprador_ver(lc('a') ->> 'token', null) ->> 'error' = 'cpf');
insert into lc select 'v', a1_comprador_ver(lc('a') ->> 'token', '8909');
select checa('o final do CPF abre, com a fase e o texto da empresa', lc('v') ->> 'ok' = 'true' and lc('v') ->> 'nome' = 'Maria'
  and lc('v') ->> 'atual' = '0' and lc('v') ->> 'texto' = 'Estamos juntando os seus documentos.'
  and lc('v') -> 'fases' ->> 1 = 'Banco' and lc('v') ->> 'whatsapp' = '9833334444', lc('v')::text);
select checa('nada interno vai junto', lc('v')::text !~* '123|8909|250000|renda baixa|99999|APARECIDA|CONFORMIDADE|Ana', lc('v')::text);
reset role;
select checa('o acesso é contado', (lc_link('a')).acessos = 1 and (lc_link('a')).ultimo_acesso is not null and (lc_link('a')).erros = 3);
update a1_cases set documents = '[{"type":"RG","name":"rg.pdf"}]', stage_id = md5('lc-e2')::uuid where id = md5('lc-1')::uuid;
insert into a1_stage_history (tenant_id, case_id, stage_id, stage_name, entered_at) values
  (:'cred', md5('lc-1')::uuid, md5('lc-e1')::uuid, 'a', now() - interval '3 days'), (:'cred', md5('lc-1')::uuid, md5('lc-e2')::uuid, 'b', now() - interval '1 day'),
  (:'cred', md5('lc-1')::uuid, md5('lc-e3')::uuid, 'c', now());
set role anon;
insert into lc select 'v2', a1_comprador_ver(lc('a') ->> 'token', '8909');
select checa('documento anexado sai da lista e a fase anda', lc('v2') -> 'pendentes' #>> '{}' = '["Comprovante de renda"]' and lc('v2') ->> 'atual' = '1', lc('v2')::text);
reset role; update a1_cases set stage_id = md5('lc-e4')::uuid where id = md5('lc-1')::uuid; set role anon;
insert into lc select 'v3', a1_comprador_ver(lc('a') ->> 'token', '8909');
select checa('etapa sem fase mostra a última fase por onde passou', lc('v3') ->> 'atual' = '1' and lc('v3') ->> 'contato' = 'false', lc('v3')::text);
reset role; update a1_cases set stage_id = md5('lc-e3')::uuid where id = md5('lc-1')::uuid; set role anon;
insert into lc select 'v4', a1_comprador_ver(lc('a') ->> 'token', '8909');
select checa('etapa de "fale com a gente" não mostra fase nenhuma', lc('v4') ->> 'contato' = 'true' and lc('v4') ->> 'atual' is null and lc('v4') ->> 'texto' is null, lc('v4')::text);
reset role; delete from a1_stage_history where case_id = md5('lc-1')::uuid; update a1_cases set stage_id = null where id = md5('lc-1')::uuid; set role anon;
select checa('sem histórico nenhum, responde sem fase e sem erro', a1_comprador_ver(lc('a') ->> 'token', '8909') ->> 'ok' = 'true');

-- ─── Adivinhar o CPF ────────────────────────────────────────────────────────
do $$ begin for i in 1..2 loop perform a1_comprador_ver(lc('a') ->> 'token', '0000'); end loop; end $$;
select checa('cinco erros em 15 minutos fazem esperar, mesmo com o CPF certo', a1_comprador_ver(lc('a') ->> 'token', '8909') ->> 'error' = 'espere');
reset role;
select checa('e a espera não conta como erro', (lc_link('a')).erros = 5);
do $$ begin for i in 1..10 loop
  delete from a1_login_tentativas where chave like 'comprador|%'; perform a1_comprador_ver(lc('a') ->> 'token', '0000'); end loop; end $$;
delete from a1_login_tentativas where chave like 'comprador|%';
set role anon;
select checa('quinze erros no total travam o link', a1_comprador_ver(lc('a') ->> 'token', '8909') ->> 'error' = 'travado' and a1_comprador_link(lc('a') ->> 'token') ->> 'error' = 'travado');

-- ─── Trocar, mudar e cancelar ───────────────────────────────────────────────
select teste_entrar('tk-ana');
insert into lc select 'b', a1_comprador_gerar(md5('lc-1')::uuid, array['RG'], null);
select checa('gerar de novo troca o link: um valendo por processo', a1_comprador_link(lc('a') ->> 'token') ->> 'error' = 'invalido'
  and a1_comprador_link(lc('b') ->> 'token') ->> 'ok' = 'true'
  and (select count(*) from a1_comprador_links where case_id = md5('lc-1')::uuid and cancelado_em is null) = 1);
update a1_comprador_links set recado = 'Novo recado', pendentes = '{CNH}' where id = (lc('b') ->> 'id')::uuid;
select checa('mudar o recado mantém o link', a1_comprador_ver(lc('b') ->> 'token', '8909') ->> 'recado' = 'Novo recado');
select checa('link cancelado não volta', lc_erro($$update a1_comprador_links set cancelado_em = null where id = (lc('a') ->> 'id')::uuid$$) = 'comprador_link_cancelado');
reset role; update a1_cases set archived = true where id = md5('lc-1')::uuid; set role anon;
select checa('processo arquivado encerra o link', a1_comprador_link(lc('b') ->> 'token') ->> 'error' = 'encerrado');
reset role; update a1_cases set archived = false where id = md5('lc-1')::uuid; update a1_tenants set status = 'suspended' where id = :'cred'; set role anon;
select checa('empresa suspensa: indisponível', a1_comprador_link(lc('b') ->> 'token') ->> 'error' = 'indisponivel');
reset role; update a1_tenants set status = 'active' where id = :'cred'; update a1_tenant_modules set expires_at = now() - interval '1 day' where tenant_id = :'cred' and module_key = 'repasse'; set role anon;
select checa('licença do Repasse vencida: indisponível', a1_comprador_ver(lc('b') ->> 'token', '8909') ->> 'error' = 'indisponivel');
reset role; update a1_tenant_modules set expires_at = null where tenant_id = :'cred' and module_key = 'repasse';
update a1_comprador_links set expira_em = now() - interval '1 minute' where id = (lc('b') ->> 'id')::uuid; set role anon;
select checa('link vencido', a1_comprador_link(lc('b') ->> 'token') ->> 'error' = 'vencido');
select teste_entrar('tk-ana');
update a1_comprador_links set cancelado_em = now() where id = (lc('b') ->> 'id')::uuid;
select checa('cancelar fecha o link', a1_comprador_link(lc('b') ->> 'token') ->> 'error' = 'invalido');
reset role;
select checa('gerar e cancelar ficam no histórico, com quem fez', (select count(*) from a1_events where case_id = md5('lc-1')::uuid and description like 'Link do comprador%' and actor_name is not null) = 4);

drop policy lc_carteira on a1_cases;
delete from a1_cases where id in (md5('lc-1')::uuid, md5('lc-2')::uuid, md5('lc-3')::uuid, md5('lc-4')::uuid);
select checa('processo excluído leva os links', (select count(*) from a1_comprador_links) = 0);
delete from a1_stages where id in (md5('lc-e1')::uuid, md5('lc-e2')::uuid, md5('lc-e3')::uuid, md5('lc-e4')::uuid);
delete from a1_config where key = 'link_comprador';
delete from a1_login_tentativas where chave like 'comprador|%';
select teste_entrar(null);
drop function lc_link(text), lc_erro(text), lc(text);
drop table lc;

\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe,'') as detalhe from prova order by n;
do $$ declare f int; t int; begin
  select count(*) filter (where not passou), count(*) into f, t from prova;
  if f > 0 then raise exception 'PROVA DO LINK DO COMPRADOR REPROVADA: % de %', f, t; end if;
  raise notice 'PROVA DO LINK DO COMPRADOR APROVADA (%)', t;
end $$;
