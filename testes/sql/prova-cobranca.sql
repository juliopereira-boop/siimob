-- =============================================================================
-- PROVA: COBRANÇA (Asaas) · assinatura, faturas, eventos, régua e bloqueio
-- Roda no banco próprio de cobranca-fixture.sql, depois da migração aplicada
-- duas vezes. Confere: nasce tudo desligado; anon não lê nada nem chama as
-- funções de serviço; evento repetido não reprocessa; evento de cliente
-- desconhecido fica guardado com erro; régua aviso/alerta/bloqueio pelos dias
-- configurados; sem conferência recente não bloqueia; bloqueio suspende e
-- derruba as sessões comuns (suporte fica); pagar desbloqueia e devolve o
-- status anterior (inclusive 'trial'); suspensão feita à mão nunca é tocada;
-- prazo extra e isenção; conferência completa marca cobrança sumida; desligar
-- desbloqueia; tela de pagamento do bloqueado (senha, gestor, limite);
-- a1_cob_minha só para gestor; cobrança de um cliente não vaza para outro.
-- =============================================================================
\set ON_ERROR_STOP on

create or replace function pg_temp.ev(p_id text, p_evento text, p_pag jsonb) returns json
language sql as $$ select a1_cob_evento(jsonb_build_object('id', p_id, 'event', p_evento, 'payment', p_pag)) $$;
create or replace function pg_temp.pag(p_id text, p_sub text, p_venc date, p_status text) returns jsonb
language sql as $$ select jsonb_build_object('object', 'payment', 'id', p_id, 'subscription', p_sub, 'customer', 'cus_x',
  'value', 199.9, 'netValue', 197.9, 'dueDate', p_venc, 'originalDueDate', p_venc, 'status', p_status,
  'billingType', 'UNDEFINED', 'invoiceUrl', 'https://www.asaas.com/i/' || p_id, 'deleted', false,
  'paymentDate', case when p_status in ('RECEIVED', 'CONFIRMED') then a1_cob_hoje() end) $$;
create or replace function pg_temp.sit(p_t uuid) returns text language sql as $$
  select situacao || '/' || dias_atraso || '/' || (select status from a1_tenants where id = p_t)
    from a1_cob_assinaturas where tenant_id = p_t $$;

-- 1. Nasce desligado e fechado
do $$ begin
  if (select count(*) from a1_cob_assinaturas) <> 0 then raise exception 'assinatura criada sozinha'; end if;
  if (select dias_aviso || '/' || dias_alerta || '/' || dias_bloqueio from a1_cob_config) <> '3/7/10' then raise exception 'régua padrão errada'; end if;
  if (select ultima_sincronizacao from a1_cob_config) is not null then raise exception 'sincronização inventada'; end if;
end $$;
set role anon;
do $$
declare t text;
begin
  foreach t in array array['a1_cob_config', 'a1_cob_assinaturas', 'a1_cob_faturas', 'a1_cob_eventos', 'a1_cob_historico'] loop
    begin
      execute format('select 1 from %I limit 1', t);
      raise exception 'anon leu %', t;
    exception when insufficient_privilege then null;
    end;
  end loop;
  begin
    perform a1_cob_evento('{"id":"evt_x","event":"PAYMENT_RECEIVED"}');
    raise exception 'anon chamou a1_cob_evento';
  exception when insufficient_privilege then null;
  end;
  begin
    perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', '{}');
    raise exception 'anon chamou a1_cob_sa_salvar';
  exception when insufficient_privilege then null;
  end;
  if (a1_cob_minha()->>'visivel')::boolean then raise exception 'anon sem sessão viu assinatura'; end if;
end $$;
reset role;

-- 2. Superadmin salva os dados (com validação) e liga
do $$ begin
  begin perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', '{"cpf_cnpj":"123"}'); raise exception 'aceitou CNPJ curto';
  exception when others then if sqlerrm <> 'cpf_cnpj_invalido' then raise; end if; end;
  begin perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', '{"dia_vencimento":30}'); raise exception 'aceitou dia 30';
  exception when others then if sqlerrm <> 'dia_invalido' then raise; end if; end;
  begin perform a1_cob_sa_vincular('aaaaaaaa-0000-0000-0000-000000000001', 'cus_A', null, true); raise exception 'ligou sem assinatura do Asaas';
  exception when others then if sqlerrm not in ('ligar_sem_assinatura', 'assinatura_nao_encontrada') then raise; end if; end;
end $$;
select a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001',
  '{"nome":"Alfa Imóveis LTDA","cpf_cnpj":"12.345.678/0001-90","email":"fin@alfa.com.br","telefone":"(98) 99999-0000","valor_tabela":"1500","valor":"1350","dia_vencimento":10,"primeira_fatura":"2027-01-10"}');
select a1_cob_sa_vincular('aaaaaaaa-0000-0000-0000-000000000001', 'cus_A', 'sub_A', true);
do $$ begin
  if (select cpf_cnpj || '|' || telefone || '|' || valor || '|' || ativa from a1_cob_assinaturas where tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001')
     <> '12345678000190|98999990000|1350.00|true' then raise exception 'dados salvos errados'; end if;
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'ligar mudou a situação'; end if;
end $$;

-- 3. Eventos: criada, repetida, cliente desconhecido
do $$
declare r json;
begin
  r := pg_temp.ev('evt_1', 'PAYMENT_CREATED', pg_temp.pag('pay_A1', 'sub_A', a1_cob_hoje() + 5, 'PENDING'));
  if r->>'tenant' <> 'aaaaaaaa-0000-0000-0000-000000000001' then raise exception 'evento não achou o cliente: %', r; end if;
  r := pg_temp.ev('evt_1', 'PAYMENT_CREATED', pg_temp.pag('pay_A1', 'sub_A', a1_cob_hoje() + 99, 'PENDING'));
  if not coalesce((r->>'duplicado')::boolean, false) then raise exception 'evento repetido reprocessou'; end if;
  if (select vencimento from a1_cob_faturas where asaas_id = 'pay_A1') <> a1_cob_hoje() + 5 then raise exception 'evento repetido mudou a fatura'; end if;
  r := pg_temp.ev('evt_2', 'PAYMENT_CREATED', pg_temp.pag('pay_zz', 'sub_zz', a1_cob_hoje(), 'PENDING'));
  if (select erro from a1_cob_eventos where id = 'evt_2') <> 'cliente_desconhecido' then raise exception 'evento sem cliente não ficou registrado'; end if;
  if exists (select 1 from a1_cob_faturas where asaas_id = 'pay_zz') then raise exception 'fatura sem cliente gravada'; end if;
  if (a1_cob_evento('{"event":"PAYMENT_CREATED"}')->>'erro') <> 'evento_sem_id' then raise exception 'evento sem id aceito'; end if;
end $$;

-- 4. Régua: 4 dias aviso, 8 alerta, 12 sem conferência segura no alerta
do $$ begin
  perform pg_temp.ev('evt_3', 'PAYMENT_OVERDUE', pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 4, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'aviso/4/active' then raise exception 'esperava aviso: %', pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001'); end if;
  perform pg_temp.ev('evt_4', 'PAYMENT_UPDATED', pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 8, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'alerta/8/active' then raise exception 'esperava alerta'; end if;
  perform pg_temp.ev('evt_5', 'PAYMENT_UPDATED', pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 12, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'alerta/12/active' then raise exception 'bloqueou sem conferência recente'; end if;
end $$;

-- 5. a1_cob_minha: gestor vê, corretor não, outro cliente não
select set_config('request.headers', '{"x-session-token":"sess-alfa-dona"}', false);
set role anon;
do $$
declare r json := a1_cob_minha();
begin
  if not (r->>'visivel')::boolean or r->>'situacao' <> 'alerta' then raise exception 'gestor não viu: %', r; end if;
  if (r->>'dias_para_bloqueio') is null then raise exception 'sem dias para o bloqueio'; end if;
  if json_array_length(r->'faturas') <> 2 then raise exception 'esperava 2 faturas'; end if;
  if not exists (select 1 from json_array_elements(r->'faturas') x where x->>'situacao' = 'vencida' and x->>'link' like 'https://%') then
    raise exception 'fatura vencida sem link'; end if;
end $$;
reset role;
select set_config('request.headers', '{"x-session-token":"sess-alfa-corretor"}', false);
set role anon;
do $$ begin if (a1_cob_minha()->>'visivel')::boolean then raise exception 'corretor viu a assinatura'; end if; end $$;
reset role;
select set_config('request.headers', '{"x-session-token":"sess-beta-dono"}', false);
set role anon;
do $$ begin if (a1_cob_minha()->>'visivel')::boolean then raise exception 'Beta viu assinatura que não tem'; end if; end $$;
reset role;
select set_config('request.headers', '{}', false);

-- 6. Com conferência recente: bloqueia, suspende, derruba sessões comuns
select a1_cob_sincronizado();
select a1_cob_reavaliar_todos();
do $$ begin
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/12/suspended' then raise exception 'não bloqueou: %', pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001'); end if;
  if (select status_antes_bloqueio || '|' || bloqueado_pela_cobranca from a1_cob_assinaturas where tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001') <> 'active|true' then raise exception 'bloqueio sem marca'; end if;
  if exists (select 1 from a1_sessions where tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001' and origem is distinct from 'suporte') then raise exception 'sessões comuns ficaram'; end if;
  if not exists (select 1 from a1_sessions where token = 'sess-alfa-suporte') then raise exception 'sessão de suporte caiu'; end if;
  if exists (select 1 from a1_sessions where token = 'sess-beta-dono') is not true then raise exception 'Beta perdeu a sessão'; end if;
  if (select status from a1_tenants where slug = 'beta') <> 'active' then raise exception 'Beta mudou'; end if;
  if not exists (select 1 from a1_cob_historico where acao = 'bloqueou') then raise exception 'bloqueio sem histórico'; end if;
end $$;

-- 7. Tela de pagamento do bloqueado
set role anon;
do $$
declare r json; i int;
begin
  if (a1_cob_pagar_bloqueado('alfa', '11111111111', 'errada')->>'erro') <> 'invalid_credentials' then raise exception 'senha errada passou'; end if;
  r := a1_cob_pagar_bloqueado('alfa', '22222222222', 'senha-corretor');
  if r->>'motivo' <> 'cobranca' or (r->>'gestor')::boolean then raise exception 'corretor recebeu link: %', r; end if;
  if r->'faturas' is not null then raise exception 'corretor viu faturas'; end if;
  r := a1_cob_pagar_bloqueado('alfa', '11111111111', 'senha-alfa');
  if not (r->>'gestor')::boolean or json_array_length(r->'faturas') <> 1 or (r->'faturas'->0->>'link') not like 'https://%' then raise exception 'gestor sem link: %', r; end if;
  if (a1_cob_pagar_bloqueado('gama', '44444444444', 'senha-gama')->>'motivo') <> 'administrativo' then raise exception 'suspensão manual virou cobrança'; end if;
  if (a1_cob_pagar_bloqueado('beta', '33333333333', 'senha-beta')->>'erro') <> 'nao_aplica' then raise exception 'cliente ativo recebeu tela de pagamento'; end if;
  for i in 1..9 loop perform a1_cob_pagar_bloqueado('alfa', '11111111111', 'chute' || i); end loop;
  if (a1_cob_pagar_bloqueado('alfa', '11111111111', 'senha-alfa')->>'erro') <> 'muitas_tentativas' then raise exception 'sem limite de tentativas'; end if;
end $$;
reset role;
delete from a1_cob_tentativas;

-- 8. Pagou: desbloqueia e volta ao status anterior
do $$ begin
  perform pg_temp.ev('evt_6', 'PAYMENT_RECEIVED', pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 12, 'RECEIVED'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'pagou e não desbloqueou: %', pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001'); end if;
  if (select bloqueado_pela_cobranca from a1_cob_assinaturas where tenant_id = 'aaaaaaaa-0000-0000-0000-000000000001') then raise exception 'marca de bloqueio ficou'; end if;
  if (select pago_em from a1_cob_faturas where asaas_id = 'pay_A2') is null then raise exception 'pagamento sem data'; end if;
end $$;

-- 9. Prazo extra segura no aviso; isenção zera; removida não conta
do $$ begin
  perform pg_temp.ev('evt_7', 'PAYMENT_OVERDUE', pg_temp.pag('pay_A3', 'sub_A', a1_cob_hoje() - 15, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/15/suspended' then raise exception 'esperava bloqueio de novo'; end if;
  perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('carencia_ate', a1_cob_hoje() + 2));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'aviso/15/active' then raise exception 'prazo extra não liberou: %', pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001'); end if;
  perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', jsonb_build_object('carencia_ate', null, 'isento', true));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'isento não ficou em dia'; end if;
  perform a1_cob_sa_salvar('aaaaaaaa-0000-0000-0000-000000000001', '{"isento":false}');
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/15/suspended' then raise exception 'tirar isenção não voltou a régua'; end if;
  perform pg_temp.ev('evt_8', 'PAYMENT_DELETED', pg_temp.pag('pay_A3', 'sub_A', a1_cob_hoje() - 15, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'cobrança removida continuou contando'; end if;
  perform pg_temp.ev('evt_9', 'PAYMENT_RESTORED', pg_temp.pag('pay_A3', 'sub_A', a1_cob_hoje() - 15, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/15/suspended' then raise exception 'cobrança restaurada não contou'; end if;
end $$;

-- 10. Conferência completa: cobrança que sumiu do Asaas sai; desligar desbloqueia
do $$ begin
  perform a1_cob_sincronizar('aaaaaaaa-0000-0000-0000-000000000001',
    jsonb_build_array(pg_temp.pag('pay_A1', 'sub_A', a1_cob_hoje() + 5, 'PENDING'), pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 12, 'RECEIVED')), false);
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/15/suspended' then raise exception 'lista parcial apagou cobrança'; end if;
  perform a1_cob_sincronizar('aaaaaaaa-0000-0000-0000-000000000001',
    jsonb_build_array(pg_temp.pag('pay_A1', 'sub_A', a1_cob_hoje() + 5, 'PENDING'), pg_temp.pag('pay_A2', 'sub_A', a1_cob_hoje() - 12, 'RECEIVED')), true);
  perform a1_cob_reavaliar('aaaaaaaa-0000-0000-0000-000000000001');
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'cobrança sumida continuou: %', pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001'); end if;
  if not (select removida from a1_cob_faturas where asaas_id = 'pay_A3') then raise exception 'pay_A3 não marcada'; end if;
  -- bloqueia de novo e desliga a cobrança: desbloqueia
  perform pg_temp.ev('evt_10', 'PAYMENT_OVERDUE', pg_temp.pag('pay_A4', 'sub_A', a1_cob_hoje() - 20, 'OVERDUE'));
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'bloqueado/20/suspended' then raise exception 'esperava bloqueio antes de desligar'; end if;
  perform a1_cob_sa_vincular('aaaaaaaa-0000-0000-0000-000000000001', 'cus_A', null, false);
  if pg_temp.sit('aaaaaaaa-0000-0000-0000-000000000001') <> 'em_dia/0/active' then raise exception 'desligar não desbloqueou'; end if;
end $$;

-- 11. Suspensão manual não é tocada; cliente em teste volta para teste
do $$ begin
  perform a1_cob_sa_salvar('cccccccc-0000-0000-0000-000000000003', '{"valor":"900"}');
  perform a1_cob_sa_vincular('cccccccc-0000-0000-0000-000000000003', 'cus_C', 'sub_C', true);
  perform pg_temp.ev('evt_11', 'PAYMENT_OVERDUE', pg_temp.pag('pay_C1', 'sub_C', a1_cob_hoje() - 30, 'OVERDUE'));
  if (select bloqueado_pela_cobranca from a1_cob_assinaturas where tenant_id = 'cccccccc-0000-0000-0000-000000000003') then raise exception 'marcou como da cobrança uma suspensão manual'; end if;
  perform pg_temp.ev('evt_12', 'PAYMENT_RECEIVED', pg_temp.pag('pay_C1', 'sub_C', a1_cob_hoje() - 30, 'RECEIVED'));
  if (select status from a1_tenants where slug = 'gama') <> 'suspended' then raise exception 'pagamento reativou suspensão manual'; end if;

  perform a1_cob_sa_salvar('dddddddd-0000-0000-0000-000000000004', '{"valor":"500"}');
  perform a1_cob_sa_vincular('dddddddd-0000-0000-0000-000000000004', 'cus_D', 'sub_D', true);
  perform pg_temp.ev('evt_13', 'PAYMENT_OVERDUE', pg_temp.pag('pay_D1', 'sub_D', a1_cob_hoje() - 10, 'OVERDUE'));
  if pg_temp.sit('dddddddd-0000-0000-0000-000000000004') <> 'bloqueado/10/suspended' then raise exception 'Delta não bloqueou no dia 10'; end if;
  perform pg_temp.ev('evt_14', 'PAYMENT_CONFIRMED', pg_temp.pag('pay_D1', 'sub_D', a1_cob_hoje() - 10, 'CONFIRMED'));
  if pg_temp.sit('dddddddd-0000-0000-0000-000000000004') <> 'em_dia/0/trial' then raise exception 'Delta não voltou para teste: %', pg_temp.sit('dddddddd-0000-0000-0000-000000000004'); end if;
end $$;

-- 12. Dias configuráveis; ordem inválida recusada
do $$ begin
  perform pg_temp.ev('evt_15', 'PAYMENT_OVERDUE', pg_temp.pag('pay_D2', 'sub_D', a1_cob_hoje() - 2, 'OVERDUE'));
  if pg_temp.sit('dddddddd-0000-0000-0000-000000000004') <> 'em_dia/2/trial' then raise exception 'dia 2 deveria estar em dia'; end if;
  perform a1_cob_config_salvar('{"dias_aviso":1,"dias_alerta":2,"dias_bloqueio":5}');
  if pg_temp.sit('dddddddd-0000-0000-0000-000000000004') <> 'alerta/2/trial' then raise exception 'nova régua não valeu: %', pg_temp.sit('dddddddd-0000-0000-0000-000000000004'); end if;
  begin perform a1_cob_config_salvar('{"dias_aviso":9,"dias_alerta":2}'); raise exception 'aceitou régua fora de ordem';
  exception when check_violation then null; end;
  perform a1_cob_config_salvar('{"dias_aviso":3,"dias_alerta":7,"dias_bloqueio":10}');
end $$;

-- 13. Cobrança de um cliente não vira de outro
do $$ begin
  perform a1_cob_fatura_gravar(pg_temp.pag('pay_A1', 'sub_zz', a1_cob_hoje() - 50, 'OVERDUE'), null, 'bbbbbbbb-0000-0000-0000-000000000002');
  if (select tenant_id::text || '|' || vencimento from a1_cob_faturas where asaas_id = 'pay_A1')
     <> 'aaaaaaaa-0000-0000-0000-000000000001|' || (a1_cob_hoje() + 5) then raise exception 'fatura de Alfa mexida por Beta'; end if;
  if exists (select 1 from a1_cob_faturas where tenant_id = 'bbbbbbbb-0000-0000-0000-000000000002') then raise exception 'Beta ganhou fatura'; end if;
end $$;

-- 14. Agenda: sem pg_net o disparo só avisa
do $$ begin
  if (a1_cob_diario_disparar()->>'ok')::boolean and not exists (select 1 from pg_extension where extname = 'pg_net') then
    raise exception 'disparou sem pg_net'; end if;
  insert into a1_cob_chamadas (codigo) values ('cod-1');
  if not a1_cob_codigo_valido('cod-1') then raise exception 'código válido recusado'; end if;
  if a1_cob_codigo_valido('cod-1') then raise exception 'código usado duas vezes'; end if;
end $$;

\echo 'PROVA DA COBRANÇA APROVADA'
