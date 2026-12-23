-- PROVA: o hash de senha do parceiro não sai pela API, e o resto continua.
\set ON_ERROR_STOP on
truncate prova;
set role anon;
select teste_entrar('tk-ana');
select checa('Corretora não lê o hash', tenta($$select password_hash from a1_partners$$) like '%permission denied%');
select checa('Nem com select *', tenta($$select * from a1_partners$$) like '%permission denied%');
select checa('Lê as outras colunas', tenta($$select id, name, cpf, type, permissions, extra from a1_partners$$) is null
  and (select count(name) from a1_partners) > 0);
select checa('A posse do processo pelo nome continua funcionando', tenta($$select count(*) from a1_cases$$) is null);
reset role;
select teste_entrar(null);
insert into a1_tenant_modules (tenant_id, module_key) values ('11111111-1111-1111-1111-111111111111', 'PRE_ANALISE') on conflict do nothing;
update a1_partners set permissions = permissions || '{"pa_ver":true,"pa_criar":true}' where id = 'b0000000-0000-0000-0000-000000000001';
set role anon;
select teste_entrar('tk-ana');
-- O gatilho da pré-análise roda como o usuário e lê a1_partners: não pode depender da coluna fechada.
select checa('Corretora ainda abre pré-análise', tenta($$insert into a1_pre_analises (tenant_id, empreendimento_id) values (a1_tenant(), 'd0000000-0000-0000-0000-000000000001')$$) is null,
  tenta($$insert into a1_pre_analises (tenant_id, empreendimento_id) values (a1_tenant(), 'd0000000-0000-0000-0000-000000000001')$$));
select teste_entrar('tk-gestor');
select checa('Gestor cadastra parceiro com senha', tenta($$insert into a1_partners (tenant_id, name, cpf, type, password_hash)
  values (a1_tenant(), 'Parceiro da prova', '10000000077', 'cca', 'x') returning id, name$$) is null,
  tenta($$insert into a1_partners (tenant_id, name, cpf, type, password_hash) values (a1_tenant(), 'Parceiro da prova', '10000000078', 'cca', 'x') returning id, name$$));
select checa('E troca a senha dele', tenta($$update a1_partners set password_hash = 'y' where cpf = '10000000077'$$) is null);
select set_config('request.headers', '{"cf-connecting-ip":"7.7.7.7"}', false);
select checa('O login do parceiro continua', (a1_partner_login('thecred', '10000000001', 'senha-nova') ->> 'token') is not null);
reset role;
select n, case when passou then 'ok' else 'FALHOU' end r, descr, case when passou then '' else coalesce(detalhe, '') end det from prova order by n;
do $$ declare f int; begin
  select count(*) into f from prova where not passou;
  if f > 0 then raise exception '% provas da senha falharam', f; end if;
  raise notice 'senha do parceiro: % provas ok', (select count(*) from prova);
end $$;
