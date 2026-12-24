#!/usr/bin/env bash
# ─── O banco do manual ───────────────────────────────────────────────────────
#
# As imagens do manual são do SIIMOB de verdade (dist/ + migrações do repositório)
# com uma empresa inventada. Este arquivo sobe um Postgres local, carrega o
# esquema e a empresa fictícia (manual/dados/*.sql) e deixa pronto o banco
# modelo `siimob_modelo`. Cada rodada de capturas usa uma cópia dele, então uma
# captura que cadastra um lead não suja a do vizinho.
#
#   manual/ferramentas/banco.sh           refaz tudo (~40 s)
#   manual/ferramentas/banco.sh dados     só recarrega a empresa fictícia (~3 s)
#
# Nada aqui fala com produção: 127.0.0.1 e mais nada.
set -uo pipefail
cd "$(dirname "$0")/../.."
AQUI=manual/ferramentas
PORTA="${PGPORT_MANUAL:-5473}"
PASTA="${PASTA_MANUAL:-/var/tmp/pgmanual}"
BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"
# Quem escreve em paralelo usa o próprio modelo: MODELO_MANUAL=siimob_modelo_leads
MODELO="${MODELO_MANUAL:-siimob_modelo}"
PSQL="psql -h 127.0.0.1 -p $PORTA -U postgres"

if ! "$BIN/pg_isready" -q -h 127.0.0.1 -p "$PORTA"; then
  mkdir -p "$PASTA" && chown postgres "$PASTA"
  [ -d "$PASTA/d" ] || su postgres -c "$BIN/initdb -D $PASTA/d -A trust -E UTF8 --locale=C.UTF-8" >/dev/null
  su postgres -c "$BIN/pg_ctl -D $PASTA/d -w -o '-p $PORTA -k /tmp -c fsync=off -c timezone=America/Fortaleza' -l $PASTA/log start" >/dev/null
fi

if [ "${1:-}" != "dados" ]; then
  $PSQL -q -c "drop database if exists siimob_esquema with (force)" -c "create database siimob_esquema" \
        -c "alter database siimob_esquema set search_path = public, extensions" 2>/dev/null
  E="$PSQL -d siimob_esquema -q"
  $E -f $AQUI/banco-1-supabase.sql 2>&1 | grep ERROR
  $E -f database/schema.sql 2>&1 | grep ERROR
  $E -f $AQUI/banco-2-tabelas.sql 2>&1 | grep ERROR
  $E -f $AQUI/banco-3-colunas.sql >/dev/null 2>&1
  lista=$(
    for f in database/migrations/2026-*.sql; do echo "$(basename "$f" | cut -c1-10) $f"; done
    for f in supabase/migrations/*.sql; do b=$(basename "$f"); echo "${b:0:4}-${b:4:2}-${b:6:2} $f"; done
  )
  # Duas voltas: alguns arquivos do mesmo dia dependem um do outro fora da ordem
  # alfabética. "Já existe" na segunda volta é esperado.
  for volta in 1 2; do
    echo "$lista" | sort -s -k1,1 | while read -r _ f; do $E -f "$f" >/dev/null 2>&1; done
    $E -f $AQUI/banco-3-colunas.sql >/dev/null 2>&1
  done
  # Este arquivo tem três funções sem ponto e vírgula no fim.
  sed -E '/^AS \$function\$/!s/\$function\$$/$function$;/' database/migrations/2026-09-12_activity_audit.sql | $E 2>&1 | grep ERROR
  $E -f $AQUI/banco-4-acertos.sql 2>&1 | grep ERROR
fi

$PSQL -q -c "drop database if exists $MODELO with (force)" -c "create database $MODELO template siimob_esquema" \
      -c "alter database $MODELO set search_path = public, extensions" 2>&1 | grep -v NOTICE
for f in manual/dados/*.sql; do
  $PSQL -d $MODELO -q -v ON_ERROR_STOP=1 -1 -f "$f" 2>&1 | grep -E "ERROR|LINE|DETAIL|CONTEXT|WARN" && echo "  em $f"
done
echo "$MODELO: $($PSQL -d $MODELO -At -c "select count(*)||' leads/processos' from a1_cases")"
