-- =============================================================================
-- PROVA: FILAS E LIMITES (2026-12-23_filas_e_limites.sql)
-- Roda no banco principal depois do Financeiro fase 2, com a ELIA
-- (2026-11-22_elia.sql e 2026-11-22_elia_acoes_conversa.sql) e os planos do site
-- (2026-12-16_planos_site.sql) carregados. Tudo numa transação desfeita no fim:
-- não deixa cliente, lead nem parcela para as provas seguintes.
-- Confere: rodízio entre empresas, resposta antes de campanha, descarte em
-- lote, um pendente por conversa, teto de jobs, lembretes divididos e só com
-- canal pronto, limites do checkout com trava, uso da IA, trava da Meta, índice
-- do telefone e permissões.
-- =============================================================================
\set ON_ERROR_STOP on
begin;
truncate prova;
\o /dev/null
reset role;

create function pg_temp.id(p text) returns uuid language sql immutable as $$ select md5('filas:' || p)::uuid $$;
-- entrega jobs como o agendador: pega, anota de quem é e encerra
create temp table entregue (n serial, tenant uuid, job uuid, campanha boolean);
create function pg_temp.pega(p_encerra boolean default true) returns uuid language plpgsql as $$
declare j public.a1_elia_job;
begin
  select * into j from public.a1_elia_claim();
  if j.id is null then return null; end if;
  insert into entregue (tenant, job, campanha) values (j.tenant_id, j.id, j.campaign_id is not null);
  if p_encerra then update public.a1_elia_job set status = 'sent', finished_at = now() where id = j.id; end if;
  return j.id;
end $$;

-- Três empresas: A manda mensagem sem parar; B e C têm uma pessoa cada.
insert into a1_tenants (id, name, slug, status)
  select pg_temp.id(x), 'Filas ' || x, 'filas-' || x, 'active' from unnest(array['a','b','c']) x;
insert into a1_tenant_modules (tenant_id, module_key)
  select pg_temp.id(x), m from unnest(array['a','b','c']) x, unnest(array['ATENDIMENTO','financeiro']) m;
insert into a1_cases (id, tenant_id, module_key, client_name, client_phone)
  select pg_temp.id('lead' || x || i), pg_temp.id(x), 'crm', 'Lead ' || i, '9898' || lpad((ascii(x) * 1000 + i)::text, 7, '0')
    from unnest(array['a','b','c']) x, generate_series(1, 30) i;
delete from a1_atendimentos where tenant_id in (pg_temp.id('a'), pg_temp.id('b'), pg_temp.id('c'));
insert into a1_atendimentos (id, tenant_id, case_id, canal, elia_ativa)
  select pg_temp.id('conv' || x || i), pg_temp.id(x), pg_temp.id('lead' || x || i), 'whatsapp', true
    from unnest(array['a','b','c']) x, generate_series(1, 30) i;
insert into a1_elia_config (tenant_id, config, enabled)
  select pg_temp.id(x), '{"canais":["whatsapp"]}', true from unnest(array['a','b','c']) x;
update a1_elia_job set status = 'skipped' where status in ('queued', 'running');

create function pg_temp.chega(x text, i int, q text, quando interval default '0') returns uuid language sql as $$
  insert into a1_atendimento_mensagens (id, tenant_id, atendimento_id, autor_tipo, corpo, externo, criado_em)
  values (pg_temp.id('msg' || x || i || q), pg_temp.id(x), pg_temp.id('conv' || x || i), 'lead', q, 'ext-' || x || i || q, now() + quando)
  returning id $$;

-- ─── 1. Um pendente por conversa ────────────────────────────────────────────
select pg_temp.chega('a', 1, 'm' || n, make_interval(secs => n)) from generate_series(1, 40) n;
select checa('40 mensagens na mesma conversa: um job esperando, o da última',
  (select array_agg(message_id) from a1_elia_job where tenant_id = pg_temp.id('a') and status = 'queued')
    = array[pg_temp.id('msga1m40')]);
select checa('os outros ficam como conversa atualizada',
  (select count(*) from a1_elia_job where tenant_id = pg_temp.id('a') and status = 'skipped' and detail = 'Conversa atualizada.') = 39);
insert into a1_elia_job (id, tenant_id, case_id, atendimento_id, payload, run_at)
  values (pg_temp.id('lembrete'), pg_temp.id('a'), pg_temp.id('leada1'), pg_temp.id('conva1'), '{"reminder":"x"}', now() + interval '1 day');
select pg_temp.chega('a', 1, 'm41', '41 seconds');
select checa('lembrete de compromisso da mesma conversa não é descartado',
  (select status from a1_elia_job where id = pg_temp.id('lembrete')) = 'queued');
update a1_atendimentos set elia_ativa = false where id = pg_temp.id('conva1');
select pg_temp.chega('a', 1, 'm42', '42 seconds');
select checa('com a ELIA desligada na conversa, nada novo entra na fila',
  not exists (select 1 from a1_elia_job where message_id = pg_temp.id('msga1m42')));

-- ─── 2. Rodízio entre empresas ──────────────────────────────────────────────
update a1_elia_job set status = 'skipped' where status = 'queued';
delete from a1_elia_rodizio;
select pg_temp.chega('a', i, 'oi') from generate_series(2, 25) i;
select pg_temp.chega('b', 1, 'oi');
select pg_temp.chega('c', 1, 'oi');
-- as de A chegaram antes: na ordem de chegada, B e C esperariam 24 jobs
update a1_elia_job set run_at = now() - interval '1 hour' where tenant_id = pg_temp.id('a') and status = 'queued';
select pg_temp.pega() from generate_series(1, 3);
select checa('três primeiros jobs: um de cada empresa',
  (select count(distinct tenant) from entregue) = 3, (select string_agg(tenant::text, ',') from entregue));
select pg_temp.pega() from generate_series(1, 22);
select checa('depois a fila de A anda até o fim, cada job uma vez',
  (select count(*) = 25 and count(distinct job) = 25 from entregue));
select checa('acima disso só resta um', pg_temp.pega() is not null and pg_temp.pega() is null);

-- ─── 3. Uma empresa por vez, resposta antes de campanha, teto geral ─────────
truncate entregue;
insert into a1_elia_campaign (id, tenant_id, title, message) values (pg_temp.id('camp'), pg_temp.id('a'), 'C', 'Oi');
insert into a1_elia_job (tenant_id, case_id, campaign_id, run_at)
  select pg_temp.id('a'), pg_temp.id('leada' || i), pg_temp.id('camp'), now() - interval '2 hours' from generate_series(1, 3) i;
select pg_temp.chega('a', 2, 'preciso de ajuda');
select pg_temp.pega(false);
select checa('quem escreveu passa na frente da campanha', (select not campanha from entregue));
select checa('com um job de A rodando, não sai outro de A', pg_temp.pega(false) is null);
select pg_temp.chega('b', 2, 'oi');
select checa('mas a outra empresa segue', pg_temp.pega(false) is not null);
update a1_elia_job set status = 'sent' where status = 'running';
update a1_elia_campaign set status = 'paused' where id = pg_temp.id('camp');
select checa('campanha pausada não sai (e não prende o laço)', pg_temp.pega() is null);
update a1_elia_campaign set status = 'queued' where id = pg_temp.id('camp');

insert into a1_tenants (id, name, slug) select pg_temp.id('t' || i), 'T', 'filas-t' || i from generate_series(1, 12) i;
insert into a1_elia_job (tenant_id, case_id, status, run_at)
  select pg_temp.id('t' || i), pg_temp.id('leada1'), 'running', now() from generate_series(1, 12) i;
select checa('12 rodando na plataforma: ninguém pega mais', pg_temp.pega() is null);
update a1_elia_job set run_at = now() - interval '6 minutes' where status = 'running';
select checa('job preso há mais de 5 minutos libera a vaga', pg_temp.pega() is not null);
select checa('e fica como falha, sem repetir o envio',
  (select count(*) from a1_elia_job where detail = 'resultado_incerto' and tenant_id = pg_temp.id('t1')) = 1);

-- ─── 4. Descarte em lote do que já estava superado (fila antiga) ────────────
update a1_elia_job set status = 'skipped' where status = 'queued';
alter table a1_atendimento_mensagens disable trigger a1_elia_inbound;
select pg_temp.chega('c', i, 'velha' || n, make_interval(secs => n)) from generate_series(2, 11) i, generate_series(1, 20) n;
insert into a1_elia_job (tenant_id, case_id, atendimento_id, message_id)
  select m.tenant_id, a.case_id, a.id, m.id from a1_atendimento_mensagens m join a1_atendimentos a on a.id = m.atendimento_id
   where m.tenant_id = pg_temp.id('c') and m.corpo like 'velha%';
insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, corpo, criado_em)
  values (pg_temp.id('c'), pg_temp.id('convc2'), 'atendente', 'eu respondo', now() + interval '1 hour');
alter table a1_atendimento_mensagens enable trigger a1_elia_inbound;
select pg_temp.pega();
select checa('200 na fila, 10 conversas, uma já respondida: uma chamada deixa só as 9 últimas mensagens',
  (select count(*) from a1_elia_job j join a1_atendimento_mensagens m on m.id = j.message_id
    where j.tenant_id = pg_temp.id('c') and m.corpo = 'velha20' and j.status in ('queued', 'sent')) = 9
  and (select count(*) from a1_elia_job where tenant_id = pg_temp.id('c') and status = 'queued') = 8);

-- ─── 5. Lembretes de parcela ────────────────────────────────────────────────
update a1_fin_config set lembrete_ativo = false;
insert into a1_fin_config (tenant_id, lembrete_ativo, lembrete_modelo, lembrete_dias)
  select pg_temp.id(x), true, '{"nome":"m","idioma":"pt_BR","corpo":"Oi {{1}}"}', '{0}' from unnest(array['a','b','c']) x
  on conflict (tenant_id) do update set lembrete_ativo = true, lembrete_modelo = excluded.lembrete_modelo, lembrete_dias = excluded.lembrete_dias;
insert into a1_fin_carteiras (id, tenant_id, cliente_nome, telefone, valor_total)
  select pg_temp.id('cart' || x), pg_temp.id(x), 'Cliente', '98981234567', 1000 from unnest(array['a','b','c']) x;
insert into a1_fin_parcelas (tenant_id, carteira_id, numero, serie, vencimento, valor)
  select pg_temp.id(x), pg_temp.id('cart' || x), i, 'MENSAL', current_date, 100
    from (values ('a', 50), ('b', 3), ('c', 3)) v(x, n), generate_series(1, n) i;
insert into a1_whatsapp_conexoes (tenant_id, instancia, estado, webhook_token_hash)
  select pg_temp.id(x), 'filas-' || x, 'conectado', repeat('a', 64) from unnest(array['a','b']) x;
insert into a1_whatsapp_conexoes (tenant_id, instancia, estado, webhook_token_hash)
  values (pg_temp.id('c'), 'filas-c', 'desconectado', repeat('a', 64));
create function pg_temp.lista(n int) returns text language sql as $$
  select string_agg(x || '=' || q, ' ' order by x) from (
    select x, (select count(*) from a1_fin_lembretes_devidos(n) d where d.tenant_id = pg_temp.id(x)) q
      from unnest(array['a','b','c']) x) s $$;
select checa('limite de 6: três de cada, e nada da empresa sem WhatsApp', pg_temp.lista(6) = 'a=3 b=3 c=0', pg_temp.lista(6));
update a1_whatsapp_conexoes set pausado_ate = now() + interval '1 hour' where tenant_id = pg_temp.id('a');
select checa('empresa com o WhatsApp pausado fica de fora', pg_temp.lista(100) = 'a=0 b=3 c=0', pg_temp.lista(100));
insert into a1_wa_oficial (tenant_id, channel_id, status, channel_token)
  select pg_temp.id(x), pg_temp.id('canal' || x)::text, s, 'tok_1234567890' from (values ('a', 'active'), ('c', 'pending')) v(x, s);
select checa('com o oficial ativo a pausa da reserva não segura; oficial pendente não conta',
  pg_temp.lista(100) = 'a=50 b=3 c=0', pg_temp.lista(100));
select checa('total calculado e colunas iguais às de antes',
  (select total = 100 and gatilho = 'D0' and telefone = '98981234567' and modelo->>'nome' = 'm'
     from a1_fin_lembretes_devidos(1)));

-- ─── 6. Checkout do site ────────────────────────────────────────────────────
delete from a1_vendas_tentativas;
select checa('8 pedidos por hora por origem, e o 9º não',
  (select count(*) filter (where a1_vendas_tentativa('ip-1')) from generate_series(1, 9)) = 8);
select checa('trocando de origem, o total para em 60',
  (select count(*) filter (where a1_vendas_tentativa('outro-' || i)) from generate_series(1, 200) i) = 52);
select checa('as chamadas seguram a trava até o fim da transação: não contam juntas',
  exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid() and granted
             and ((classid::bigint << 32) | objid::bigint) = hashtext('a1-vendas-tentativa')::bigint));
delete from a1_vendas_tentativas;
select checa('"Já paguei": 30 por hora por pedido',
  (select count(*) filter (where a1_vendas_consulta('pedido-1')) from generate_series(1, 40)) = 30);
select checa('outro pedido tem o seu, e consulta não gasta o limite de pedidos novos',
  a1_vendas_consulta('pedido-2')
  and (select count(*) filter (where a1_vendas_consulta('p' || i)) from generate_series(1, 60) i) = 60
  and a1_vendas_tentativa('ip-2'));

-- ─── 7. Uso da chave da plataforma ──────────────────────────────────────────
select checa('para no teto', (select count(*) filter (where a1_ia_consumir(pg_temp.id('a'), 5)) from generate_series(1, 9)) = 5);
select checa('por empresa e por dia', a1_ia_consumir(pg_temp.id('b'), 5));
update a1_ia_uso set dia = dia - 1;
select checa('no dia seguinte volta', a1_ia_consumir(pg_temp.id('a'), 5));
select checa('teto zero ou empresa nula não libera', not a1_ia_consumir(pg_temp.id('a'), 0) and not a1_ia_consumir(null, 5));

-- ─── 8. Trava da busca da Meta ──────────────────────────────────────────────
delete from siimob_meta_sync;
create temp table dono as select siimob_meta_sync_travar(60) d;
select checa('uma busca por vez', (select d is not null from dono) and siimob_meta_sync_travar(60) is null);
select checa('quem não é o dono não solta', not siimob_meta_sync_soltar(gen_random_uuid()) and siimob_meta_sync_travar(60) is null);
select checa('o dono solta e a próxima entra', (select siimob_meta_sync_soltar(d) from dono) and siimob_meta_sync_travar(60) is not null);
update siimob_meta_sync set ate = now() - interval '1 second';
select checa('trava vencida (função caiu) não prende a próxima', siimob_meta_sync_travar(60) is not null);

-- ─── 9. Telefone do lead ────────────────────────────────────────────────────
insert into a1_cases (tenant_id, module_key, client_name, client_phone)
  select pg_temp.id('b'), 'crm', 'L' || i, '9891' || lpad(i::text, 7, '0') from generate_series(1, 5000) i;
analyze a1_cases;
create function pg_temp.plano() returns text language plpgsql as $$
declare l text; r text := '';
begin
  for l in execute format($q$explain select c.id from a1_cases c
    where c.tenant_id = %L and c.module_key = 'crm' and not coalesce(c.archived, false)
      and a1_wa_chave(c.client_phone) = %L order by c.created_at desc limit 1$q$,
    pg_temp.id('b'), a1_wa_chave('5598910000777')) loop r := r || l; end loop;
  return r;
end $$;
select checa('a mensagem que chega acha o lead pelo índice', pg_temp.plano() like '%a1_cases_wa_chave_idx%', pg_temp.plano());
select checa('a tela (anon) ainda pode gravar lead: executa a função do índice',
  has_function_privilege('anon', 'a1_wa_chave(text)', 'execute')
  and has_function_privilege('authenticated', 'a1_wa_chave(text)', 'execute'));
select teste_entrar('tk-gestor');
set local role anon;
insert into a1_cases (tenant_id, module_key, client_name, client_phone)
  values ('11111111-1111-1111-1111-111111111111', 'crm', 'Lead da tela', '98 98888-7777');
select checa('e grava de verdade', (select count(*) from a1_cases where client_name = 'Lead da tela') = 1);
reset role;

-- ─── 10. Permissões ─────────────────────────────────────────────────────────
select checa('o navegador não chama nenhuma das funções; o servidor chama',
  bool_and(not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
           and has_function_privilege('service_role', f, 'execute')), string_agg(f, ','))
  from unnest(array['a1_elia_claim()', 'a1_fin_lembretes_devidos(int)', 'a1_vendas_tentativa(text)', 'a1_vendas_consulta(text)',
    'a1_ia_consumir(uuid,int)', 'siimob_meta_sync_travar(int)', 'siimob_meta_sync_soltar(uuid)']) f;
select checa('nem lê as tabelas novas, que têm RLS',
  bool_and(not has_table_privilege('anon', t, 'select') and not has_table_privilege('authenticated', t, 'select')
           and (select relrowsecurity from pg_class where oid = t::regclass)), string_agg(t, ','))
  from unnest(array['a1_elia_rodizio', 'a1_ia_uso', 'siimob_meta_sync']) t;
set local role service_role;
select checa('com a chave de serviço, como a função usa, o claim funciona', tenta('select * from a1_elia_claim()') is null,
  tenta('select * from a1_elia_claim()'));
reset role;

-- =============================================================================
\o
select n, case when passou then 'ok  ' else 'FALHOU' end as r, descr, coalesce(detalhe, '') as detalhe from prova order by n;
do $$
declare f int;
begin
  select count(*) into f from prova where not passou;
  if f > 0 then raise exception 'PROVA DE FILAS E LIMITES REPROVADA: % verificações falharam', f; end if;
  raise notice 'PROVA DE FILAS E LIMITES APROVADA';
end $$;
rollback;
