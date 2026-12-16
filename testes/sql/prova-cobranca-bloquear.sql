-- =============================================================================
-- PROVA: data de bloqueio por cliente (2026-12-19_cobranca_bloquear_em.sql)
-- Roda no banco da cobrança, depois das outras provas, com a migração aplicada
-- duas vezes. Usa um cliente próprio ("Épsilon"). Confere: data passada recusada;
-- antecipar (amanhã) põe no alerta e a1_cob_minha conta 1 dia; hoje bloqueia na
-- hora; sem conferência recente não bloqueia; voltar à régua desbloqueia;
-- adiar além da régua segura no alerta; pagar apaga a data marcada; sem data,
-- os dias do cliente contam o prazo extra.
-- =============================================================================
\set ON_ERROR_STOP on

insert into a1_tenants (id, name, slug, status) values
  ('eeeeeeee-0000-0000-0000-000000000005', 'Épsilon Imóveis', 'epsilon-bloq', 'active')
on conflict (id) do nothing;
update a1_cob_config set dias_aviso = 3, dias_alerta = 7, dias_bloqueio = 10, ultima_sincronizacao = now();
insert into a1_cob_assinaturas (tenant_id, ativa, valor, asaas_customer_id, asaas_subscription_id)
values ('eeeeeeee-0000-0000-0000-000000000005', true, 300, 'cus_delta', 'sub_delta')
on conflict (tenant_id) do update set ativa = true, isento = false, carencia_ate = null, bloquear_em = null;
-- fatura vencida há 1 dia: pela régua, bloqueio em 9 dias
insert into a1_cob_faturas (tenant_id, asaas_id, valor, vencimento, status)
values ('eeeeeeee-0000-0000-0000-000000000005', 'pay_delta_1', 300, a1_cob_hoje() - 1, 'OVERDUE');

create or replace function pg_temp.sit() returns text language sql as $$
  select situacao || '/' || coalesce(bloquear_em::text, '-') || '/' || (select status from a1_tenants where id = tenant_id)
    from a1_cob_assinaturas where tenant_id = 'eeeeeeee-0000-0000-0000-000000000005' $$;
insert into a1_users (id, tenant_id, name, cpf, password_hash, role) values
  ('eeeeeeee-1111-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'Dono Épsilon', '66666666666',
   crypt('senha-delta', gen_salt('bf', 4)), 'owner')
on conflict (id) do nothing;
insert into a1_sessions (token, tenant_id, user_id, role, origem) values
  ('sess-epsilon-dono', 'eeeeeeee-0000-0000-0000-000000000005', 'eeeeeeee-1111-0000-0000-000000000005', 'owner', null)
on conflict (token) do nothing;

do $$ declare t uuid := 'eeeeeeee-0000-0000-0000-000000000005'; r json; begin
  perform a1_cob_reavaliar(t);
  if pg_temp.sit() <> 'em_dia/-/active' then raise exception 'começo: %', pg_temp.sit(); end if;

  -- data passada é recusada
  begin perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', a1_cob_hoje() - 1)); raise exception 'aceitou data passada';
  exception when others then if sqlerrm <> 'data_bloqueio_invalida' then raise; end if; end;

  -- antecipar para amanhã: alerta (o cliente vê a contagem), ainda ativo
  perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', a1_cob_hoje() + 1));
  if pg_temp.sit() <> 'alerta/' || (a1_cob_hoje() + 1) || '/active' then raise exception 'antecipar amanhã: %', pg_temp.sit(); end if;

  -- reavaliar de novo (a régua da manhã) não muda nada antes da data
  perform a1_cob_reavaliar(t);
  if pg_temp.sit() not like 'alerta/%/active' then raise exception 'régua desfez a data: %', pg_temp.sit(); end if;

  -- sem conferência recente com o Asaas: marcar hoje não bloqueia (trava de sempre)
  update a1_cob_config set ultima_sincronizacao = now() - interval '3 days';
  perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', a1_cob_hoje()));
  if pg_temp.sit() not like 'alerta/%/active' then raise exception 'bloqueou sem conferência: %', pg_temp.sit(); end if;

  -- com conferência recente: hoje bloqueia na hora
  update a1_cob_config set ultima_sincronizacao = now();
  perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', a1_cob_hoje()));
  if pg_temp.sit() <> 'bloqueado/' || a1_cob_hoje() || '/suspended' then raise exception 'bloquear hoje: %', pg_temp.sit(); end if;
  if not (select bloqueado_pela_cobranca from a1_cob_assinaturas where tenant_id = t) then raise exception 'não marcou bloqueio pela cobrança'; end if;

  -- voltar à régua (sem data): 1 dia de atraso, desbloqueia
  perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', null));
  if pg_temp.sit() <> 'em_dia/-/active' then raise exception 'voltar à régua: %', pg_temp.sit(); end if;

  -- adiar além da régua: com 12 dias de atraso, fica no alerta até a data
  update a1_cob_faturas set vencimento = a1_cob_hoje() - 12 where asaas_id = 'pay_delta_1';
  perform a1_cob_sa_salvar(t, jsonb_build_object('bloquear_em', a1_cob_hoje() + 5));
  if pg_temp.sit() <> 'alerta/' || (a1_cob_hoje() + 5) || '/active' then raise exception 'adiar: %', pg_temp.sit(); end if;

  -- pagou: a data marcada cai junto (não vale para a próxima fatura)
  update a1_cob_faturas set status = 'RECEIVED', pago_em = a1_cob_hoje() where asaas_id = 'pay_delta_1';
  perform a1_cob_reavaliar(t);
  if pg_temp.sit() <> 'em_dia/-/active' then raise exception 'pagar não limpou a data: %', pg_temp.sit(); end if;
end $$;

-- a1_cob_minha (o que o cliente vê): os dias contam a data marcada e o prazo extra
insert into a1_cob_faturas (tenant_id, asaas_id, valor, vencimento, status)
values ('eeeeeeee-0000-0000-0000-000000000005', 'pay_delta_2', 300, a1_cob_hoje() - 4, 'OVERDUE');
select a1_cob_sa_salvar('eeeeeeee-0000-0000-0000-000000000005', jsonb_build_object('bloquear_em', a1_cob_hoje() + 1));
select set_config('request.headers', '{"x-session-token":"sess-epsilon-dono"}', false);
set role anon;
do $$ declare r json := a1_cob_minha(); begin
  if (r->>'situacao') <> 'alerta' or (r->>'dias_para_bloqueio')::int <> 1 then raise exception 'cliente com data marcada amanhã: %', r; end if;
end $$;
reset role;
-- sem data, com prazo extra até daqui a 8 dias: bloqueio no 9º (régua daria 6)
select a1_cob_sa_salvar('eeeeeeee-0000-0000-0000-000000000005',
  jsonb_build_object('bloquear_em', null, 'carencia_ate', a1_cob_hoje() + 8));
set role anon;
do $$ declare r json := a1_cob_minha(); begin
  if (r->>'situacao') <> 'aviso' or (r->>'dias_para_bloqueio')::int <> 9 then raise exception 'cliente com prazo extra: %', r; end if;
end $$;
reset role;
select set_config('request.headers', '', false);

select 'PROVA DA DATA DE BLOQUEIO APROVADA' as resultado;
