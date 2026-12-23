#!/usr/bin/env bash
# O prazo vence no mesmo instante em que o corretor responde: ou ele fica com o
# lead, ou o lead passa. Nunca os dois, nunca nenhum, e sem deadlock.
# Roda dentro do roda.sh, no banco dele:  prova-prazo-concorrencia.sh <porta> <banco>
set -euo pipefail
Q=(psql -h 127.0.0.1 -p "$1" -U postgres -d "$2" -q -At -v ON_ERROR_STOP=1)
T="'11111111-1111-1111-1111-111111111111'"; N=60
LOGS="$(mktemp -d)"
"${Q[@]}" >/dev/null <<SQL
insert into a1_stages (id, tenant_id, module_key, group_key, name, position, is_initial, is_final, selo) values
  (md5('pc:ini')::uuid,$T,'crm','prazoc','Recebido',910,true,false,null),(md5('pc:em')::uuid,$T,'crm','prazoc','Em atendimento',911,false,false,'EM_ATENDIMENTO');
insert into a1_cases (id, tenant_id, module_key, client_name, stage_id, stage_name)
  select md5('pc:l'||i)::uuid, $T, 'crm', 'Corrida '||i, md5('pc:ini')::uuid, 'Recebido' from generate_series(1,$N) i;
insert into a1_atendimentos (id, tenant_id, case_id, canal) select md5('pc:a'||i)::uuid, $T, md5('pc:l'||i)::uuid, 'manual' from generate_series(1,$N) i
  on conflict (case_id) do update set id = excluded.id;
insert into a1_lead_roleta (tenant_id, participantes) values ($T, array['b0000000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-000000000002']::uuid[])
  on conflict (tenant_id) do update set participantes = excluded.participantes, ultimo = null;
insert into a1_lead_prazo (tenant_id, ligado) values ($T, true) on conflict (tenant_id) do update set ligado = true;
SQL
{ echo "select teste_entrar('tk-gestor');"
  for i in $(seq 1 $N); do echo "select a1_atend_finalizar(md5('pc:a$i')::uuid, 'qualificado', 1);"; done
} | "${Q[@]}" >/dev/null 2>"$LOGS/preparo"
ABERTAS=$("${Q[@]}" -c "update a1_lead_distribuicoes set prazo_em = now() where estado='esperando' and case_id in (select id from a1_cases where client_name like 'Corrida %');
  select count(*) from a1_lead_distribuicoes where estado='esperando' and case_id in (select id from a1_cases where client_name like 'Corrida %')" | tail -1)
[ "$ABERTAS" = "$N" ] || { echo "cenário errado: $ABERTAS entregas abertas"; cat "$LOGS/preparo"; exit 1; }
for i in $(seq 1 $N); do
  # metade responde pela Central, metade move o lead no funil (outra ordem de travas)
  if [ $((i % 2)) = 0 ]; then SQLC="insert into a1_atendimento_mensagens(tenant_id,atendimento_id,autor_tipo,autor_nome,corpo) select tenant_id,id,'atendente',corretor_nome,'oi' from a1_atendimentos where id=md5('pc:a$i')::uuid; update a1_atendimentos set ultima_em=now() where id=md5('pc:a$i')::uuid"
  else SQLC="update a1_cases set stage_id=md5('pc:ini')::uuid where id=md5('pc:l$i')::uuid"; fi
  "${Q[@]}" -1 -c "$SQLC" >/dev/null 2>"$LOGS/r$i" &
  [ $((i % 10)) = 5 ] && "${Q[@]}" -c "select a1_prazo_rodar()" >/dev/null 2>"$LOGS/c$i" &
done
wait
"${Q[@]}" -c "select a1_prazo_rodar()" >/dev/null 2>"$LOGS/fim"
if grep -hi "deadlock\|error\|warning" "$LOGS"/r* "$LOGS"/c* "$LOGS/fim"; then echo "PROVA DE CORRIDA DO PRAZO REPROVADA"; exit 1; fi
RUINS=$("${Q[@]}" -c "select count(*) from a1_cases c join a1_atendimentos a on a.case_id=c.id
  where c.client_name like 'Corrida %' and (
    lower(c.broker_name) is distinct from lower(a.corretor_nome)
    or (select count(*) from a1_lead_distribuicoes d where d.case_id=c.id and d.estado in ('esperando','parado','atendido','encerrado')) <> 1
    or (select d.corretor_id from a1_lead_distribuicoes d where d.case_id=c.id order by ordem desc limit 1) is distinct from a.corretor_id)")
RESUMO=$("${Q[@]}" -c "select string_agg(estado||'='||n, ' ' order by estado) from (select estado, count(*) n from a1_lead_distribuicoes d join a1_cases c on c.id=d.case_id where c.client_name like 'Corrida %' group by 1) x")
"${Q[@]}" >/dev/null <<SQL
delete from a1_lead_prazo; delete from a1_cases where client_name like 'Corrida %';
delete from a1_stages where group_key = 'prazoc'; delete from a1_lead_roleta where tenant_id = $T;
SQL
rm -rf "$LOGS"
[ "$RUINS" = 0 ] || { echo "PROVA DE CORRIDA DO PRAZO REPROVADA: $RUINS leads com dono errado ($RESUMO)"; exit 1; }
echo "PROVA DE CORRIDA DO PRAZO APROVADA: $RESUMO"
