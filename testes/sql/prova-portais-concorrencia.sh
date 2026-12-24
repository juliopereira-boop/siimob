#!/usr/bin/env bash
# Oito avisos ao mesmo tempo da mesma pessoa (ids diferentes) e oito do mesmo id:
# tem de sair um lead de cada grupo.
set -euo pipefail
PORTA="$1"; BANCO="$2"
q() { psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -qtAX -v ON_ERROR_STOP=1 -c "$1"; }
COD=$(q "select codigo from a1_portais_conexao where tenant_id = '11111111-1111-1111-1111-111111111111'")
pids=()
for i in 1 2 3 4 5 6 7 8; do
  q "select a1_portais_receber('$COD', '{\"externo\":\"conc$i\",\"nome\":\"Conc Pessoa\",\"telefone\":\"98977770001\",\"negocio\":\"venda\"}')" >/dev/null & pids+=($!)
  q "select a1_portais_receber('$COD', '{\"externo\":\"igual\",\"nome\":\"Conc Igual\",\"telefone\":\"98977770002\",\"negocio\":\"venda\"}')" >/dev/null & pids+=($!)
done
for p in "${pids[@]}"; do wait "$p"; done
R=$(q "select count(*) filter (where client_name = 'Conc Pessoa') || '/' || count(*) filter (where client_name = 'Conc Igual') from a1_cases")
[ "$R" = "1/1" ] || { echo "REPROVADA: leads criados $R (esperado 1/1)"; exit 1; }
echo "PROVA DE CONCORRÊNCIA DOS PORTAIS APROVADA"
