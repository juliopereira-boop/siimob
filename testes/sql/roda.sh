#!/usr/bin/env bash
# Sobe um Postgres descartável, carrega os arquivos de database/migrations/ que os módulos novos
# precisam e roda a prova de segurança contra eles. Nada toca produção.
#
#   testes/sql/roda.sh              usa um Postgres já de pé em $PGPORT
#   PGPORT=5473 testes/sql/roda.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
PORTA="${PGPORT:-5473}"
BANCO="prova_$(date +%s)"
BANCO_QUAL="${BANCO}_qual"

psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $BANCO"
trap 'psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists ${BANCO}_cor" >/dev/null; psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $BANCO_QUAL" >/dev/null; psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $BANCO" >/dev/null' EXIT

for f in testes/sql/base-falsa.sql \
         database/migrations/2026-09-04_identidade.sql \
         database/migrations/2026-09-04_pre_analise.sql \
         database/migrations/2026-09-04_comercial.sql \
         database/migrations/2026-09-04_gatilhos.sql \
         database/migrations/2026-09-06_travas_sessao_e_parceiro.sql \
         database/migrations/2026-09-08_suporte_nao_ocupa_vaga.sql \
         database/migrations/2026-09-08_perfis_de_acesso.sql \
         database/migrations/2026-09-09_documento_obrigatorio.sql \
         database/migrations/2026-09-09_visibilidade_repasse_1_conferir.sql \
         database/migrations/2026-09-09_visibilidade_repasse_2_ligar.sql \
         database/migrations/2026-09-10_corretor_analista_so_o_seu.sql \
         database/migrations/2026-09-10_modo_manutencao.sql \
         database/migrations/2026-09-10_criar_repasse_trava.sql \
         database/migrations/2026-09-10_chaves_dos_modulos.sql \
         database/migrations/2026-09-11_exclusao_definitiva.sql \
         database/migrations/2026-09-11_corretor_e_imobiliaria_da_pre_analise.sql \
         database/migrations/2026-09-11_quem_cadastra_pessoa_rele.sql \
         database/migrations/2026-09-11_partes_por_id.sql \
         database/migrations/2026-09-11_registro_arquivar.sql \
         database/migrations/2026-09-12_visibilidade_da_atribuicao_1_conferir.sql \
         database/migrations/2026-09-12_visibilidade_da_atribuicao_2_ligar.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done

psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-seguranca.sql

# Disposição de unidades: carrega depois de tudo (é o arquivo mais novo) e roda a
# prova dela no mesmo banco, aproveitando o cenário que a prova de segurança montou.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
     -f database/migrations/2026-11-02_disposicao_unidades.sql
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-disposicao.sql

# Reserva pela pré-análise, regras da pré-análise, selos de Leads e visita.
# Precisa do que produção já tem e o andaime não carregava: a coluna selo das
# esteiras, a permissão de Iniciar venda, a agenda e a integridade dos fluxos.
for f in database/migrations/2026-09-12_valor_avaliacao_inicial.sql \
         database/migrations/2026-09-12_foundation_access_dossier.sql \
         database/migrations/2026-09-13_iniciar_venda_permissao.sql \
         database/migrations/2026-09-17_agenda.sql \
         database/migrations/2026-09-18_integridade_fluxos_e_auditoria.sql \
         database/migrations/2026-11-03_reserva_pre_analise_e_selos.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-reserva-pa.sql

# Site público (links, contato, blog). O andaime não tem o schema storage do
# Supabase: um esboço da tabela de buckets basta para o arquivo carregar. O SQL
# roda duas vezes para provar que pode rodar de novo.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  create schema if not exists storage;
  create table if not exists storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);"
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-12_site_links_blog.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-site.sql

# Login do superadmin por autenticador. Em produção quem chama é a Edge Function
# com a chave de serviço (papel service_role); o andaime cria o papel.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  do \$\$ begin
    if not exists (select 1 from pg_roles where rolname = 'service_role') then
      create role service_role nologin bypassrls;
    end if;
  end \$\$;
  grant usage on schema public to service_role;
  grant insert, select on prova to service_role;
  grant usage, select on sequence prova_n_seq to service_role;
  grant execute on function checa(text, boolean, text) to service_role;"
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-12_superadmin_autenticador.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-sa-autenticador.sql

# Leads das integrações (Meta). Produção já tem as tabelas da Meta
# (supabase/migrations) e colunas de a1_cases que o andaime não tinha.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  alter table a1_cases add column if not exists client_email text;
  alter table a1_cases add column if not exists observations text;
  alter table a1_cases alter column stage_entered_at set default now();
  alter table a1_cases alter column new_at set default now();
  alter table a1_cases alter column is_new set default true;
  alter table a1_tenants alter column status set default 'active';
  grant select, insert, update on a1_cases, a1_stages, a1_stage_history, a1_events,
    a1_tenants, a1_tenant_modules, a1_modules, a1_users to service_role;
  grant insert, select on prova to anon, authenticated;
  grant usage, select on sequence prova_n_seq to anon, authenticated;"
for f in supabase/migrations/20261112035051_siimob_meta_webhook_events.sql \
         supabase/migrations/20261112041223_siimob_meta_oauth.sql \
         supabase/migrations/20261112043922_siimob_meta_pages.sql \
         supabase/migrations/20261112162710_siimob_meta_forms.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-20_leads_das_integracoes.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  grant select, insert, update on siimob_meta_connections, siimob_meta_pages to service_role;"
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-integracao-leads.sql

# Controles da integração Meta: inativar, desconectar, todos os formulários.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-20_meta_controles.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-meta-controles.sql

# Central de atendimento (módulo ATENDIMENTO). Usa o cenário da prova de
# segurança (gestor, Ana, Bruno, Gil desligado) e as colunas de Leads acima.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-21_central_atendimento.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-central-atendimento.sql

# Conectores da Central: OpenAI e WhatsApp (Evolution). Roda duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-22_atendimento_conectores.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-atendimento-conectores.sql

# WhatsApp oficial (Coexy) com a Evolution de reserva: depois dos conectores,
# com o cenário deles. Roda duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-26_whatsapp_oficial.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-whatsapp-oficial.sql

# Locação (fase 1). Antes da exclusão de cliente, que então também apaga os
# dados da Locação de THE CRED (cobre as chaves novas).
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-25_locacao.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-locacao.sql

# Locação (fase 2): aplicada depois da prova da fase 1, com os dados dela no
# banco (prova o ID das linhas antigas). Roda duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-26_locacao_fase2.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-locacao-fase2.sql

# Financeiro: depois da Locação (usa a cobrança dela para a taxa de
# administração) e antes da exclusão de cliente. Roda duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-26_financeiro.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-financeiro.sql

# Financeiro (fase 2): carteira, lembretes, OFX e DRE. Com o cenário da fase 1.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-26_financeiro_fase2.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-financeiro-fase2.sql

# Correções de Venda, Financeiro e Ciclo (27/12), numa cópia do banco: os
# arquivos do Ciclo trocam funções de acesso, e as provas seguintes contam com as
# do andaime.
COR_BANCO="${BANCO}_cor"
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $COR_BANCO template $BANCO"
for f in testes/sql/correcoes-fixture.sql \
         database/migrations/2026-09-12_repasse_ownership_foundation.sql \
         database/migrations/2026-09-12_inherit_sale_ownership.sql \
         database/migrations/2026-09-15_configuracoes_gerais.sql \
         database/migrations/2026-09-19_gestor_modulos_e_ciclo_distribuicao.sql \
         database/migrations/2026-09-20_ciclo_distribuicao_configuracoes.sql \
         database/migrations/2026-12-27_correcoes_venda_e_financeiro.sql \
         database/migrations/2026-12-27_correcoes_venda_e_financeiro.sql; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COR_BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COR_BANCO" -q -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-correcoes-venda.sql
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database $COR_BANCO"

# Revisão geral de segurança (23/12): andaime com as políticas abertas que havia
# em produção, a migração duas vezes e a prova.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f testes/sql/revisao-fixture.sql
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-23_revisao_seguranca.sql
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-29_senha_de_oito_caracteres.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-revisao-seguranca.sql

# Filas e limites (23/12). Precisa da ELIA e dos planos do site neste banco. A prova desfaz tudo.
for f in database/migrations/2026-11-22_elia.sql \
         database/migrations/2026-11-22_elia_acoes_conversa.sql \
         database/migrations/2026-12-16_planos_site.sql \
         database/migrations/2026-12-23_filas_e_limites.sql \
         database/migrations/2026-12-23_filas_e_limites.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-filas-e-limites.sql

# Senha recuperável e 2FA: depois da revisão e do autenticador do superadmin. Duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-24_senha_e_2fa.sql
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-28_recuperar_senha_pelo_cadastro.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -f testes/sql/prova-senha-2fa.sql

# Prazo do primeiro atendimento: com a Central e a ELIA carregadas. Duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-23_prazo_primeiro_atendimento.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-prazo-atendimento.sql
bash testes/sql/prova-prazo-concorrencia.sh "$PORTA" "$BANCO"

# Leads dos portais (ZAP, VivaReal, OLX): com a Central carregada. Duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-24_leads_dos_portais.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-portais.sql
bash testes/sql/prova-portais-concorrencia.sh "$PORTA" "$BANCO"

# O corretor do lead é o da conversa. Numa cópia do banco até aqui: a qualificação
# e o acesso por etapa (supabase/migrations) redefinem funções que as provas
# seguintes usam. A migração roda duas vezes.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database ${BANCO}_conversa template $BANCO"
trap 'for b in "$BANCO_QUAL" "${BANCO}_conversa" "$BANCO"; do psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $b" >/dev/null; done' EXIT
for f in database/migrations/2026-09-17_lead_do_corretor.sql \
         supabase/migrations/20261122143346_central_qualificacao_elia.sql \
         supabase/migrations/20261122175836_corretor_etapas_leads.sql \
         database/migrations/2026-12-27_correcoes_leads_central.sql \
         database/migrations/2026-12-27_correcoes_leads_central.sql \
         testes/sql/prova-corretor-da-conversa.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "${BANCO}_conversa" -q -v ON_ERROR_STOP=1 -P pager=off -f "$f"
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database ${BANCO}_conversa"

# Assinatura eletrônica: Comercial e Locação já carregados. O cofre (vault) é do
# Supabase; aqui um esboço com a mesma interface basta. Duas vezes.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  create schema if not exists vault;
  create table if not exists vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
  create or replace view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create or replace function vault.create_secret(new_secret text, new_name text default null) returns uuid
    language sql as 'insert into vault.secrets (secret, name) values (new_secret, new_name) returning id';
  create or replace function vault.update_secret(secret_id uuid, new_secret text) returns void
    language sql as 'update vault.secrets set secret = new_secret where id = secret_id';"
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-25_assinatura_eletronica.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-assinatura.sql

# Link do comprador. O andaime não modela planos: a tabela vazia basta. Duas vezes.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 -c "
  create table if not exists a1_plan_modules (plan_key text, module_key text);
  alter table a1_tenants add column if not exists plan_key text, add column if not exists status text;"
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-30_link_do_comprador.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-link-comprador.sql

# Senha do parceiro fora da API (roda DEPOIS da tela nova, por isso é outro arquivo).
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-23_senha_do_parceiro_fora_da_api.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -v ON_ERROR_STOP=1 \
     -P pager=off -f testes/sql/prova-senha-parceiro.sql

# Excluir cliente (superadmin), tudo ou nada. Por último no banco principal:
# apaga THE CRED inteira e confere que o outro cliente ficou igual.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-25_excluir_cliente.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-excluir-cliente.sql

# Qualificação: banco descartável próprio, com sessões e dados fictícios.
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $BANCO_QUAL"
for f in testes/sql/qualificacao-fixture.sql \
         supabase/migrations/20261122143346_central_qualificacao_elia.sql \
         testes/sql/prova-qualificacao.sql; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$BANCO_QUAL" -q -v ON_ERROR_STOP=1 -f "$f"
done

# ELIA: distribuição pela roleta, a partir do nó de roleta e do nó de
# qualificação. Banco próprio: a fixture cria tabelas mínimas com os mesmos
# nomes das de produção.
ELIA_BANCO="${BANCO}_elia"
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $ELIA_BANCO"
trap 'psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $BANCO" >/dev/null; psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $ELIA_BANCO" >/dev/null' EXIT
for f in testes/sql/elia-roleta-fixture.sql \
         supabase/migrations/20261122171900_elia_roleta_qualificacao.sql \
         database/migrations/2026-11-23_elia_fila_da_qualificacao.sql \
         database/migrations/2026-11-23_elia_fila_da_qualificacao.sql \
         testes/sql/prova-elia-roleta.sql \
         testes/sql/prova-elia-fila-qualificacao.sql; do
  echo "carregando $f"
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$ELIA_BANCO" -q -v ON_ERROR_STOP=1 -f "$f"
done

# Tabela de preços 2026 (superadmin › Planos). Banco próprio com a1_plans como
# produção (planos antigos starter/pro/enterprise). A migração roda duas vezes.
PRECO_BANCO="${BANCO}_preco"
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $PRECO_BANCO"
trap 'for b in "$BANCO" "$ELIA_BANCO" "$PRECO_BANCO"; do psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $b" >/dev/null; done' EXIT
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$PRECO_BANCO" -q -v ON_ERROR_STOP=1 -c "
  do \$\$ begin
    if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  end \$\$;
  create table a1_plans (id uuid primary key default gen_random_uuid(), key text not null unique, name text not null,
    max_users int not null default 3, price_brl numeric(10,2) not null default 0, created_at timestamptz not null default now());
  insert into a1_plans (key, name, max_users, price_brl) values ('starter','Starter',3,600),('pro','Pro',10,1200),('enterprise','Enterprise',20,1800);
  grant usage on schema public to anon, service_role;"
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$PRECO_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-11-25_tabela_de_precos.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$PRECO_BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-tabela-precos.sql

# Cobrança dos clientes (Asaas). Banco próprio: o andaime recria clientes,
# usuários com senha, sessões e as travas de suspensão de verdade.
COB_BANCO="${BANCO}_cob"
psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "create database $COB_BANCO"
trap 'for b in "$BANCO" "$ELIA_BANCO" "$PRECO_BANCO" "$COB_BANCO"; do psql -h 127.0.0.1 -p "$PORTA" -U postgres -q -c "drop database if exists $b" >/dev/null; done' EXIT
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 -f testes/sql/cobranca-fixture.sql
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-15_cobranca_asaas.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-cobranca.sql

# Planos no site: no mesmo banco da cobrança (o webhook passa pelos dois).
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-16_planos_site.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-planos-site.sql

# Corretor individual (1 usuário), depois dos planos.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-17_planos_corretor_individual.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-planos-corretor.sql

# Business da imobiliária (R$ 1.890), duas vezes: a segunda não muda nada.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-18_planos_imobiliaria_business.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 -c "do \$\$ declare r json; begin
  r := a1_vendas_preco('imobiliaria', 'business', null, null);
  if (r->>'valor')::numeric <> 1890 or (r->>'usuarios')::int <> 50 then raise exception 'business da imobiliária: %', r; end if;
  if (select preco from a1_site_planos where tipo = 'imobiliaria' and plano = 'max') <> 1397 then raise exception 'mexeu em outro plano'; end if;
  raise notice 'PROVA DO BUSINESS DA IMOBILIARIA APROVADA';
end \$\$"

# Data de bloqueio por cliente (antecipar ou adiar), duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-19_cobranca_bloquear_em.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
     -f testes/sql/prova-cobranca-bloquear.sql

# Manual de uso: importação, busca e quem pode o quê, duas vezes.
for i in 1 2; do
  psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 \
       -f database/migrations/2026-12-26_manual_de_uso.sql
done
psql -h 127.0.0.1 -p "$PORTA" -U postgres -d "$COB_BANCO" -q -v ON_ERROR_STOP=1 -o /dev/null \
     -f testes/sql/prova-manual.sql
