# Arquitetura do SIIMOB

Este documento explica como o código está organizado, por que, e para onde ele vai. O "como rodar"
está no [README](../README.md).

## Visão geral

```
navegador ──► PostgREST (chave anon + x-session-token) ──► RLS ──► dados
                              ▲
              a1_tenant() lê o cabeçalho e diz de que cliente é a sessão
```

- Não existe servidor de aplicação. O navegador fala direto com a API REST do Supabase.
- **Toda autorização real é RLS.** O que a tela esconde é conveniência; o que protege é a política.
- Autenticação própria (não é o Auth do Supabase): `a1_login` / `a1_partner_login` gravam uma linha
  em `a1_sessions` e devolvem o token, mandado em todo pedido no cabeçalho `x-session-token`.
- A esteira (orquestrador) roda dentro do Postgres, em funções `security definer`.

## O front

### Uma pasta por tela

Cada tela é `src/pages/<tela>/`:

| Arquivo      | Papel                                                                 |
|--------------|-----------------------------------------------------------------------|
| `index.html` | Só a marcação da tela e a lista de scripts, na ordem em que carregam. |
| `main.js`    | A partida: quem entra, o que carrega primeiro, o cabeçalho.           |
| `telas/`     | Um arquivo por sub-tela, na mesma pasta do endereço dela.             |
| `base.js`, `estado.js`, `dados.js` | O que as sub-telas dividem: aviso e formatação, o estado `G`, a carga. |
| `style.css`  | O estilo próprio da tela.                                             |
| `index.css`  | Quando a tela usa estilo compartilhado: declara a ordem da cascata.   |

**A ordem da cascata é explícita.** O `index.css` importa as folhas na ordem em que devem valer: o
que vem depois ganha nos empates. Nas telas com o cabeçalho comum, o `siimob.css` vem **depois** do
CSS da tela. Era o efeito real de antes da reestruturação: o cabeçalho injetava uma segunda cópia
do `siimob.css` no fim do `<head>`. Um arquivo só por tela também impede o build de reordenar.

### Cada tela com o seu endereço

Regra do dono (24/12/2026): **tela que ocupa a página tem endereço próprio**, e recarregar nele abre a
mesma tela. O endereço é `/:slug/<módulo>/<tela>`, em minúsculas e com hífen:

| Endereço | Tela |
| --- | --- |
| `/:slug/configuracoes/integracoes` | Integrações |
| `/:slug/configuracoes/usuarios/corretores` | Corretores (a pasta é o grupo do hub) |
| `/:slug/repasse/andamento`, `/:slug/repasse/listagem` | As vistas do Repasse |
| `/:slug/financeiro/dre`, `/:slug/locacao/contratos` | As vistas do módulo |
| `/:slug/workflow/pre-analise` | O editor naquele módulo |
| `/:slug/atendimento/<conversa>` | A conversa aberta na Central |
| `/superadmin/financeiro/faturas` | Uma tela dentro da aba |

- **Quem cuida é `src/shared/ui/rota.js`**: `criarRota(modulo, aoMudar)` devolve `ir` (entra no
  histórico), `trocar` (corrige sem histórico) e `inicial(parametro)`, que aceita o link antigo
  (`?vista=`, `?module=`) e o corrige. O botão voltar chama `aoMudar`.
- **Configurações** traduz tela para endereço em `src/pages/configuracoes/enderecos.js`. O endereço só abre
  o que o hub oferece àquela pessoa: sem licença ou permissão, volta ao começo e diz por quê.
- **Janela e painel lateral não têm endereço**: abrem por cima da tela, e recarregar os fecha.
- **Módulo novo** entra em `vercel.json` **e** em `public/_redirects` com `/:slug/<módulo>` e
  `/:slug/<módulo>/:pasta*`. O `t-enderecos` compara os dois.

### Um arquivo por sub-tela

Regra do dono (24/12/2026): **tela nova é arquivo novo**, em `telas/`, com o caminho do endereço:
`/configuracoes/usuarios/corretores` está em `src/pages/configuracoes/telas/usuarios/corretores.js`.
Antes disso Configurações tinha 5.700 linhas num arquivo e o Repasse, 6.900.

- Cada arquivo registra as próprias ações (`acoes({...})`) e importa o que usa. Tela que ninguém chama
  pelo nome é importada pelo `main.js` só para registrar as ações dela.
- Sub-tela não importa o `main.js`. O que duas telas usam vai para `base.js`, `estado.js` ou `dados.js`.
- Variável exportada só pode ser trocada no arquivo dela: quem está fora usa a função `definirX(valor)`.
- O `t-estrutura` reprova arquivo de `src/pages` com mais de 1.000 linhas, arquivo de `telas/` que ninguém
  importa e sub-tela que importa o `main.js`. Os testes que leem o código usam `lerPagina(tela)`, que
  junta a pasta inteira.

### Compartilhado

| Pasta                | Conteúdo                                                                    |
|----------------------|-----------------------------------------------------------------------------|
| `src/shared/api`     | `A1`: cliente REST/RPC do Supabase, cabeçalhos, `buscarTudo` (paginação além de 1.000 linhas), busca tolerante, preservação de filtros e rolagem. |
| `src/shared/auth`    | Sessão, `a1RequireAuth`, licença de módulo (`a1HasModule`), catálogo de permissões. |
| `src/shared/ui`      | Cabeçalho e abas comuns (`a1MontarShell`), mural de avisos, tarja de cobrança. |
| `src/shared/utils`   | Utilidades sem regra de negócio (leitor de planilha).                       |
| `src/modules/*`      | Regra de negócio por domínio, usada por mais de uma tela.                   |
| `src/styles`         | Estilos globais e tokens de cor.                                            |

### Build (Vite)

`vite.config.mjs` registra uma entrada por tela. O `dist/` sai assim:

- as páginas **na raiz, com os nomes de sempre** (`/repasse.html`), pelo plugin
  `tools/vite/paginas-na-raiz.mjs`. As rotas de `vercel.json` e os endereços salvos pelos clientes
  não mudaram;
- JS e CSS em `/static`, com hash no nome e cache de um ano (`vercel.json`). Um deploy novo gera
  nomes novos, então nenhum navegador fica com código velho.

**Módulos ES.** Cada arquivo de `src/` é um módulo: o que usa de outro arquivo vem por `import`, e
o que oferece sai por `export`. Cada tela tem um único `<script type="module">` (o `main.js` dela),
que importa os módulos compartilhados na mesma ordem em que antes eram carregados. O Vite empacota a
árvore de cada tela e separa o que é comum (`config`, `auth`...) em arquivos cacheados entre telas.
O lint roda com `no-undef` ligado: nome usado sem `import` é erro.

**Ações do HTML.** O HTML não chama função pelo nome; o elemento declara a ação e o módulo dono
diz o que ela faz (`src/shared/ui/acoes.js`):

```html
<button data-acao="abrirCaso" data-id="${esc(c.id)}">Abrir</button>
<select data-acao-change="filtrar">...</select>
<input data-acao-enter="buscar">
```

```js
acoes({
  abrirCaso: el => abrirCaso(el.dataset.id),
  filtrar: el => filtrar(el.value),
  buscar: () => buscar()
});
```

Um ouvinte por tipo de evento, no `document`, atende a página inteira, inclusive o que é
desenhado depois por `innerHTML`. Os argumentos vão em `data-*` escapados com `esc()` e chegam à
função exatamente como saíram do banco (antes, dentro de `onclick="f('...')"`, o texto passava por
um parser de JavaScript e precisava de um segundo escape). A delegação reproduz o `onclick`: ações
aninhadas rodam de dentro para fora, `ev.stopPropagation()` cala as de fora, eventos que não sobem
(`focus`, `load`, `mouseenter`...) só disparam a ação do próprio alvo. O `t-acoes` prova isso no
navegador e confere, página por página, que toda ação declarada está registrada.

**O que ainda vai para o `window`.** Só o que a suíte de testes chama por dentro da página e o que
outro módulo sonda com `typeof` (`expor({...})` e `exporVariavel`, de `src/shared/utils/expor.js`).
Antes da fase 3a, todo nome de todo arquivo era global; depois da 3b, sobraram 160 (eram 534 na 3a).

**Rotas.** `tools/rotas.js` lê as reescritas de `vercel.json`. É usado pelo servidor de
desenvolvimento, pelo preview, pela suíte de testes e pelo servidor local, para que todos se
comportem como a Vercel.

## Testes

- `testes/t-*.js`: suítes de navegador (Playwright, Chromium real). Abrem a página **do build**
  (`dist/`) com o Supabase substituído por `testes/fake.js`. Nenhuma requisição sai para a internet.
- `testes/fonte.js`: para os testes que conferem o código escrito (sem navegador). `lerPagina(tela)`
  devolve o HTML e o JS da tela juntos.
- `testes/sql/`: provas de autorização contra um Postgres descartável.

Toda suíte termina conferindo `window.__XSS === 0`: a base falsa tem `<img onerror>` plantado em
nomes de cliente.

## Roteiro da reestruturação

| Fase | Escopo | Estado |
|------|--------|--------|
| 1 | Separação mecânica: CSS e JS fora do HTML, pastas, Vite, lint, testes contra o build. Comportamento idêntico, provado por captura de tela pixel a pixel e pela suíte. | **feita** |
| 2 | Fim das cópias: Repasse (Dashboard, Andamento e Listagem eram três arquivos 96% iguais) virou uma tela, e o Registro (Quadro e Listagem) outra; a rota decide a vista. Código morto do `configuracoes` removido (85 funções, provado por alcançabilidade). Escape único (`esc`/`escJs`) e `hojeISO` em `src/shared/utils`. | **feita** |
| 3a | Módulos de verdade: todo arquivo é módulo ES, com `import`/`export`; o global deixou de ser "tudo" e virou a lista explícita de `expor()`; lint com `no-undef`. | **feita** |
| 3b | Os 901 handlers inline viraram ações declaradas (`data-acao` com delegação); `escJs` saiu (não há mais texto dentro de string JS em atributo); `expor()` encolheu de 534 para 160 nomes. | **feita** |
| 4 | Tipos em JSDoc com checagem na CI, arquivo por arquivo (`// @ts-check` no topo). A base já está pronta: `jsconfig.json`, `npm run tipos` e o job da CI; hoje estão marcadas as ferramentas (`tools/`, `vite.config.mjs`, `testes/fonte.js`) e `src/shared/ui/acoes.js`. | base pronta |

### Uma tela, várias vistas

`src/pages/repasse` atende `/cliente/repasse` (Dashboard), `/cliente/repasse/andamento` (quadro) e
`/cliente/repasse/listagem` (lista); `src/pages/registro` atende `/cliente/registro` (quadro) e
`/cliente/registro/listagem` (lista). As rotas de `vercel.json` levam todos esses endereços (e os
antigos `/cliente/andamento`, `/cliente/listagem`, `/cliente/registro-listagem` e os `.html`) para a
mesma página, e a
constante `VISTA` do `estado.js` lê o caminho e decide o que aparece. Uma correção vale para
todas as vistas de uma vez.

Ao juntar as cópias, as correções que existiam em só uma delas foram preservadas e passaram a valer
para todas: o histórico do processo com o autor (Andamento), o espaço não separável no importador
do CV (Andamento), a seleção em lote e a planilha (Listagem), o seletor de painel (Dashboard) e, no
Registro, telefone e vínculos ao criar processo, conferência da resposta ao salvar e arquivar, e
cores e ids escapados (que a cópia da Listagem não tinha).

## Disposição de unidades (módulo DISPOSICAO)

O estoque da construtora. Desligado para todo cliente; o superadmin só oferece para construtora.
O SQL é `database/migrations/2026-11-02_disposicao_unidades.sql` e precisa estar aplicado antes de
ligar a licença para alguém (sem a linha em `a1_modules`, ligar falha pela chave estrangeira).

**Tudo por identificador.** Cada unidade é uma linha de `a1_unidades` com `id`, `status`, `versao`
e histórico em `a1_unidade_eventos` (criação, edição campo a campo, situação, preço, exclusão). A
lista de códigos em `a1_developments.units`, que os outros módulos leem, passa a ser mantida pelo
banco a partir das fichas (`a1_unidades_refaz_lista`).

| Peça | Onde | Regra |
|------|------|-------|
| Situação da unidade | `a1_unidade_definir_status`, `a1_unidade_reservar`, gatilho da venda | Só muda pelo orquestrador; a escrita direta é recusada pela guarda. Motivo obrigatório para bloqueio e distrato. |
| Reserva | `a1_unidade_reservar` | Trava a unidade, confere a versão que a tela leu, valida o fluxo contra os parâmetros, cria a venda quando o cliente tem COMERCIAL. Índice único: uma reserva ATIVA por unidade. |
| Venda e unidade | gatilho `a1_co_unidade_acompanha` | Venda com selo VENDIDO marca a unidade vendida e a reserva CONVERTIDA; FIM_NEGATIVO devolve a unidade. |
| Vencimento | `a1_disposicao_atualizar` | Preguiçoso: roda quando a tela abre e a cada 20 s. Vence a reserva cuja venda não andou e libera bloqueio com data passada. |
| Preço | `a1_mapas_preco`, `a1_mapa_preco_itens` | Um mapa ativo por empreendimento; reajuste cria mapa novo (`a1_mapa_preco_duplicar`). |
| Pagamento | `a1_parametros_pagamento` | Série, periodicidade, mínimo e máximo de parcelas, parcela mínima, quem paga. |

"Tempo real" é consulta a cada 20 segundos: a autenticação própria do SIIMOB não usa o Realtime do
Supabase.

Front: `src/pages/disposicao` (planta, ficha, reserva em três passos, lista de reservas, painel) e
`src/modules/disposicao` (`dados.js`, compartilhado; `config-disposicao.js`, as quatro sub-telas de
Configurações). Provas: `testes/sql/prova-disposicao.sql`, `testes/sql/prova-concorrencia.sh` e
`testes/t-disposicao.js`.

### Reserva pela pré-análise, regras da pré-análise e selos de Leads

SQL: `database/migrations/2026-11-03_reserva_pre_analise_e_selos.sql` (depende da 2026-11-02). Até
ele rodar em produção, nada desta seção vai para a `main`.

| Peça | Onde | Regra |
|------|------|-------|
| Origem da reserva | `a1_disposicao_config.origem_reserva` (Configurações › Regras da reserva) | `LIVRE`: reserva direto pelo mapa (com pré-análise opcional). `PRE_ANALISE`: `a1_unidade_reservar` recusa sem pré-análise (`reserva_exige_pre_analise`). |
| Pré-análise pronta | `a1_pa_pronta_para_reserva` | Selo `FIM_POSITIVO`, sem venda, sem reserva ativa e, com COMERCIAL, o que `a1_pa_pode_criar_comercial` exige. Uma reserva ativa por pré-análise (índice único). |
| Reserva → venda | `a1_reserva_criar_venda` (interna) | Toda reserva cria a venda na esteira, na situação inicial (`flag INICIAL` ou selo `INICIO`). Sem situação inicial a reserva é recusada antes (`venda_sem_situacao_inicial`). Com pré-análise, a venda nasce por `a1_criar_comercial`, com a unidade, o fluxo como proposta e a foto da reserva. |
| Reserva antiga sem venda | `a1_reserva_abrir_venda` | Botão "Abrir a venda agora" na ficha e "criar a venda" na lista. Idempotente. |
| Avaliação | `a1_mapa_preco_itens.valor_avaliacao` | Coluna no mapa de preço; entra no rastro de preço e na duplicação do mapa. |
| Unidade na pré-análise | `a1_pre_analises.unidade_id`, `a1_pa_unidades_para_cadastro` | Com a Disposição, bloco e unidade saem das fichas e a avaliação vem do mapa. O gatilho `zzz_a1_pa_regras` confere empreendimento e mantém o texto igual ao código da ficha. |
| Regras da pré-análise | `a1_pa_regras` (Configurações › Regras da pré-análise) | Corretor, imobiliária, analista, empresa, correspondente, unidade, avaliação e cônjuge, cada um obrigatório ou não. O banco exige na criação; na alteração só barra apagar o exigido. Cônjuge é conferido no assistente (vira participante `ASSOCIADO` com `parentesco`). Padrão sem regra gravada: cônjuge obrigatório só para construtora. |
| Selos de Leads | `a1_stages.selo` + `a1_crm_definir_selo` | `AGENDAMENTO` (popup da visita), `PRE_ANALISE` (só nesta etapa o lead vira pré-análise, quando o funil tem a etapa), `GANHO` e `PERDIDO` (pede o motivo, grava em `payload.perda`). Um por funil (`group_key`). |
| Visita | `a1_crm_agendar_visita` | Uma linha de `a1_agenda` (tipo `visita`, `lead_id`) para o corretor (com quem agendou como convidado) e uma para a imobiliária; evento no histórico do lead. |

Front: `src/pages/disposicao` (faixa da pré-análise, `?pa=`, seletor de pré-análise no passo do
cliente, aviso de crédito sem parâmetro), `src/pages/pre-analise` (unidade da ficha, cônjuge ou segundo
associado, botão "Reservar unidade"), `src/modules/pre-analise/regras-pa.js`, `src/pages/crm`
(popup da etapa com selo, chip da visita) e `src/pages/workflow` (seletor de selo em Leads). Provas:
`testes/sql/prova-reserva-pa.sql`, `testes/t-reserva-pa.js` e `testes/t-leads-selos.js`.

## Site público: `/links`, `/contato`, `/blog`

Páginas sem login, na identidade da LP. SQL: `database/migrations/2026-11-12_site_links_blog.sql`.

| Peça | Onde | Regra |
|------|------|-------|
| Página da bio do Instagram | `src/pages/links`, `a1_site_links` | Banners, botão de destaque, botões e títulos de seção, na ordem do superadmin. Banner pode ter início e fim. Sem banco, mostra Conheça, Blog e Contato. Cliques contados por `a1_site_link_clique`. |
| Canais de contato | `a1_site_config` (uma linha) | WhatsApp, e-mail, telefone, horário, endereço e redes. Campo vazio não aparece em nenhuma página. |
| Contato | `src/pages/contato` | O formulário grava em `a1_leads` com `source = 'contato'`; aparece na aba Interessados do superadmin com a origem marcada. |
| Blog | `src/pages/blog`, `a1_blog_posts` | `/blog` (categorias, busca, paginação de 9, destaque) e `/blog/:post`. O texto é Markdown renderizado por `src/modules/site/markdown.js`, que escapa tudo antes e só aceita link e imagem com endereço seguro. Data futura agenda o post. |
| Gestão | Superadmin › Site (`src/modules/site/admin-site.js`) | Escreve com a chave de serviço; as tabelas não têm política de escrita pública. Imagens no bucket público `site` (só imagem, até 5 MB). |

Código compartilhado em `src/modules/site/` (`site.css`, `casca.js` com cabeçalho e rodapé, `dados.js`, `marca.js`,
`markdown.js`). Rotas novas em `vercel.json` e `public/_redirects`, antes das rotas de cliente. Provas:
`testes/sql/prova-site.sql` e `testes/t-site.js`.

## Login do superadmin (autenticador)

O superadmin entra com o código de 6 dígitos de um app autenticador (TOTP, RFC 6238). A Service Role Key não passa
mais pelo navegador no dia a dia: mora só na Edge Function `sa-proxy`.

| Peça | Onde | O que faz |
|---|---|---|
| Banco | `database/migrations/2026-11-12_superadmin_autenticador.sql` | Segredo (`a1_sa_totp`), sessões como hash sha256 (`a1_sa_sessoes`, 12 h), tentativas (`a1_sa_tentativas`). Confere o código, anti-reuso, trava 5 erros por IP em 15 min e o login inteiro com 10 erros em 15 min ou 30 em 24 h (o IP vem de cabeçalho e pode ser forjado); `a1_sa_destravar` libera. Funções só para `service_role`. |
| Edge Function | `supabase/functions/sa-proxy/` (`nucleo.mjs` + `index.ts`, `verify_jwt = false`) | `/status`, `/login`, `/sair`; repassa `/rest/v1/*` e `/storage/v1/*` com a chave de serviço para quem tem sessão. Lista fechada de cabeçalhos nos dois sentidos, CORS por lista (`SA_ORIGENS` troca). |
| Navegador | `src/modules/sa/acesso.js` | Troca o código pela sessão (sessionStorage da aba) e intercepta o `fetch`: pedido ao REST e ao Storage não público vai para a função com `x-sa-sessao`. Endereço público do Storage não é desviado (é o que fica gravado no banco). |
| Tela | `src/pages/superadmin` | Código por padrão; a chave fica como primeiro acesso e emergência. Entrar com a chave sem autenticador abre o cadastro com QR. Plataforma › Acesso do superadmin: trocar autenticador, liberar login travado, encerrar todas as sessões. |

Sem a função publicada, a tela cai sozinha no formulário da chave, como antes. Provas: `testes/sql/prova-sa-autenticador.sql`,
`testes/t-sa-proxy.js` (a função em Node) e `testes/t-sa-autenticador.js` (a tela).

## Leads das integrações (Meta Lead Ads)

Lead de formulário de anúncio entra sozinho no módulo de Leads, na etapa marcada como **início** (`a1_stages.is_initial`)
do funil escolhido para o formulário (sem escolha: o primeiro funil da empresa), **sem corretor**: lead sem dono só o gestor
vê, e é ele quem distribui.

| Peça | Onde | O que faz |
|---|---|---|
| Banco | `database/migrations/2026-11-20_leads_das_integracoes.sql` | `a1_integracao_criar_lead` (genérica, só `service_role`): confere o módulo de Leads, escolhe funil e etapa de início, cria o lead, histórico e evento, e não duplica (`a1_integracao_leads`, chave empresa + origem + id externo). Situação de cada aviso em `siimob_meta_webhook_events` e funil por formulário em `siimob_meta_forms.funil`. |
| Webhook | `supabase/functions/meta-leads-webhook` (`handler.mjs`, `processa.mjs`) | Guarda o aviso assinado, responde à Meta e processa depois (`EdgeRuntime.waitUntil`): empresa dona da página, formulário marcado, token da página, lead na Graph (com recuo para os campos do formulário se a Meta negar os de anúncio), cria o lead e grava o resultado no aviso. `POST /processar` (só com a chave de serviço) tenta de novo os pendentes de uma empresa. |
| Conexão | `supabase/functions/meta-connect` | Ao salvar páginas, liga cada uma ao recebimento (`/{page}/subscribed_apps`, campo `leadgen`); `subscribe` religa as escolhidas; `leads` lista os últimos avisos com o resultado; `reprocessar` chama o webhook; `save_forms` grava o funil de cada formulário. Token de página nunca vai ao navegador. |
| Tela | Configurações › Integrações (`src/modules/integracoes/meta.js`) | Funil de destino por formulário, selo "Recebendo leads" por página e "Últimos leads recebidos" com o motivo de quem não entrou. |

| Controles | `database/migrations/2026-11-20_meta_controles.sql` + `meta-connect` | `set_active` pausa o recebimento (`siimob_meta_connections.ativo`; o aviso fica como `ignorado`/`integracao_inativa` e entra ao reativar, que já reprocessa). `disconnect` desliga as páginas na Meta (`DELETE subscribed_apps`) e chama `siimob_meta_desconectar` (apaga token e páginas; formulários marcados e avisos ficam). `page_options` liga "todos os formulários" da página (`siimob_meta_pages.todos_formularios`, preservado por `replace_pages`): formulário não marcado, inclusive criado depois, entra no primeiro funil. Erros inesperados vão para o log da função só com a ação e códigos numéricos da Meta. |

| Busca direta | `meta-leads-webhook` `/sincronizar` + `database/migrations/2026-11-21_meta_busca_automatica.sql` | O aviso da Meta não chega para leads reais (página assinada, app Live, campo `leadgen` assinado: só o "Teste" do painel chega). A busca lê na Graph os leads dos últimos 7 dias de cada formulário marcado e os põe na mesma fila do webhook (sem duplicar). Roda ao abrir Integrações (`meta-connect` → `leads`) e a cada 2 minutos pelo `pg_cron` (`siimob-meta-busca-leads`, via `pg_net`). O agendamento manda um token do Vault (`siimob_meta_cron`), conferido no banco por `siimob_meta_cron_valido`; com ele só se dispara a busca de todas as empresas. Desligar: `select cron.unschedule('siimob-meta-busca-leads');`. |

Provas: `testes/sql/prova-integracao-leads.sql`, `testes/sql/prova-meta-controles.sql`, `testes/meta/meta-processa.test.mjs`, `testes/meta/meta-controles.test.mjs`, `testes/t-integracoes.js`.

## Central de atendimento (módulo `ATENDIMENTO`)

Dentro de Leads, antes de Andamento (`/:slug/atendimento`, `src/pages/atendimento`). Módulo próprio: nasce
desligado e o superadmin liga por cliente (depende de `crm`). A ELIA, agente de IA oficial do SIIMOB (papel de SDR), será outro módulo, contratado à parte.

| Peça | Onde | O que faz |
|---|---|---|
| Banco | `database/migrations/2026-11-21_central_atendimento.sql` | `a1_atendimentos` (uma conversa por lead) e `a1_atendimento_mensagens` (mensagem, nota, evento). O navegador só lê. Na fila (`aberta`, sem corretor) só o gestor vê; distribuída, quem vê o lead (o RLS de `a1_cases` decide, pelo `broker_name`). Lead com `payload.integracao` num cliente com a licença abre a conversa pelo gatilho `a1_atend_de_integracao`. |
| Escrita | `a1_atend_enviar`, `a1_atend_finalizar` | Enviar: gestor, ou o corretor dono quando distribuída. Finalizar (só gestor, com versão esperada e lock por cliente): qualificado → corretor da roleta vira `broker_name` (+ `crm_refs.corretor_id`) e o lead vai para a etapa com selo `EM_ATENDIMENTO` do mesmo funil, criada logo depois do início se faltar; desqualificado → etapa `PERDIDO` com `payload.perda`. |
| Roleta | `a1_lead_roleta`, `a1_roleta_salvar`, `a1_roleta_proximo` | Rodízio na ordem salva, pulando corretor desligado ou não aprovado. Configuração em Configurações › Leads › Roleta de distribuição (`src/modules/leads/roleta-config.js`). |
| Tela | `src/pages/atendimento` | Três colunas no visual do WhatsApp: conversas (fila, com corretor, encerradas), conversa (balões, nota interna, eventos) e dados do lead (formulário, campanha, respostas, qualificação). Sem integração do WhatsApp ainda: "Mensagem" abre o WhatsApp Web com o texto e registra. Atualiza a cada 8 s. |

**O corretor do lead manda no da conversa** (`2026-12-27_correcoes_leads_central.sql`): trocar `broker_name` em
`a1_cases` leva a conversa distribuída junto. O gatilho confere no commit, então quem já grava os dois lados
(roleta, vínculo, ELIA, repasse) não passa por ele. Ele trava lead e depois conversa, o contrário da ordem das
travas abaixo: se cruzar no mesmo instante com `a1_prazo_rodar` no mesmo lead, o Postgres derruba um dos dois. A
rotina refaz no minuto seguinte; na ficha, a pessoa salva de novo.

Provas: `testes/sql/prova-central-atendimento.sql`, `testes/sql/prova-corretor-da-conversa.sql`, `testes/t-atendimento.js`.

### Prazo do primeiro atendimento

SQL: `database/migrations/2026-12-23_prazo_primeiro_atendimento.sql`. Nasce desligado; o gestor liga em
Configurações › Leads › Roleta de distribuição (`src/modules/leads/prazo-config.js`).

| Peça | Onde | O que faz |
| --- | --- | --- |
| Regra | `a1_lead_prazo` | Minutos, passar ou só avisar, limite de repasses, horário de atendimento e fuso. Sem linha, nada acontece. |
| Entregas | `a1_lead_distribuicoes` | Uma linha por entrega de lead a corretor. Uma em aberto por conversa (índice único). As do mesmo lead dividem a `rodada`. |
| Abre o prazo | gatilho em `a1_atendimentos` | Cobre os três caminhos que entregam lead (finalizar, vínculo manual, ELIA). Se falhar, a distribuição segue. |
| Para o relógio | gatilhos em `a1_atendimento_mensagens`, `a1_events` e `a1_cases`; `a1_atend_registrar_contato` | Feito pelo corretor vira `atendido`; por outra pessoa vira `encerrado` e sai da conta dele. |
| Vence | `a1_prazo_rodar` (cron `a1-lead-prazo`, a cada minuto) | Passa para o próximo da roleta que ainda não teve o lead. Sem ninguém, fica `parado`. |
| Números | `a1_lead_prazo_resumo` | Tabela por corretor no dashboard de Leads (só gestor). |

- **Lead escolhido a dedo não troca de dono**, só mostra que venceu. O gatilho sabe que veio da roleta porque
  quem distribui grava `a1_lead_roleta.atualizado_em = now()` na mesma transação. Função nova que distribua
  pela roleta precisa gravar os dois.
- **Ordem das travas**: conversa, lead, entrega. Fora dela, o corretor respondendo no minuto em que o prazo
  vence dá deadlock com o repasse (`testes/sql/prova-prazo-concorrencia.sh`).
- **Vencido há mais de um dia não é repassado**: é sinal de rotina parada, e trocar o dono de tudo de uma vez
  seria pior.
- Abrir o WhatsApp conta como contato. O sistema não sabe se a pessoa escreveu.

### Conectores da Central: OpenAI e WhatsApp (Evolution)

Mesmo pacote (`ATENDIMENTO`). Passo a passo do servidor, segredos e limites: `docs/WHATSAPP-EVOLUTION.md`.

| Peça | Onde | O que faz |
|---|---|---|
| Banco | `database/migrations/2026-11-22_atendimento_conectores.sql` | `a1_ia_conexoes` (chave da OpenAI por cliente, opcional), `a1_whatsapp_conexoes` (instância, estado, aquecimento, pausa; token do aviso só em hash), `a1_whatsapp_envios` (contagem para os limites). Tudo só para a chave de serviço. `a1_wa_receber` põe a mensagem recebida na Central (lead pelo telefone, DDD + 8 últimos dígitos; sem lead, cria pela integração `whatsapp`; não duplica pelo id do WhatsApp). `a1_atend_wa_alvo` roda com a sessão e repete as regras de posse de `a1_atend_enviar`. |
| Funções | `supabase/functions/atendimento-conectores`, `whatsapp-webhook` | Conectores: estado, chave da OpenAI testada antes de salvar (a tela só vê os 4 últimos), QR do WhatsApp, envio pela Central com `limites.mjs`. Webhook: avisos da Evolution (mensagem, conexão, QR); grupo/status/canal ignorados; log sem texto nem telefone. |
| Tela | `src/modules/integracoes/conectores.js`, `src/pages/atendimento/main.js` | Cartões OpenAI e WhatsApp em Integrações, só com a licença e só para o gestor. Na Central, com o WhatsApp conectado, "Mensagem" sai pela função; no limite, avisa o motivo e quando volta. Sem WhatsApp, segue o wa.me. |

Provas: `testes/sql/prova-atendimento-conectores.sql`, `testes/conectores/*.test.mjs`, `testes/t-conectores.js`.

Origem do lead: `src/shared/ui/canal-origem.js` dá o ícone (Instagram, Facebook, WhatsApp, Meta, site, indicação, manual) a partir de `payload.integracao` (na Meta, `dados.plataforma` separa `ig` de `fb`) ou do nome da origem. Usado no funil, na lista e na Central (`testes/t-canal-origem.js`).

### WhatsApp oficial (Coexy) com a Evolution de reserva

Decisões do dono: uma conta Coexy da plataforma (cada cliente conecta o próprio número pela página de conexão) e "oficial com reserva automática". Passo a passo e segredos: `docs/WHATSAPP-OFICIAL.md`.

| Peça | Onde | O quê |
|---|---|---|
| Banco | `database/migrations/2026-11-26_whatsapp_oficial.sql` | `a1_wa_oficial` (canal do cliente: status, phone_number_id, waba_id, saúde, token do canal, reserva e criar leads), `a1_wa_coexy` (webhook da plataforma e o segredo HMAC). `canal` em `a1_whatsapp_envios` e `canal`/`entrega` em `a1_atendimento_mensagens`. `a1_wa_uso` conta só a Evolution (limites anti-bloqueio). `a1_wa_ligado` diz o canal e se há reserva. `a1_atend_elia` aceita o oficial. Funções antigas seguem iguais. |
| Rota | `supabase/functions/atendimento-conectores/rota.mjs` | Oficial ativo: modelo ou janela de 24 h aberta saem pelo oficial; texto livre fora da janela ou recusa de canal (caiu, token, pagamento, limite da Meta) vão pela Evolution se a reserva estiver ligada. Recusa que a Evolution também teria (número sem WhatsApp, modelo inválido, marketing segurado pela Meta) não vai. Sem oficial ativo, a Evolution é o canal. |
| Coexy | `supabase/functions/atendimento-conectores/coexy.mjs` | `x-api-key` (COEXY_API_KEY) só na API de canais e webhooks; `Bearer channel_token` só no meta-proxy (Cloud API v23). Envio de texto, mídia (upload ou link) e modelo, com `idempotency_key`. Modelos na conta WhatsApp Business do cliente. |
| Avisos | `supabase/functions/coexy-webhook` | Um webhook da plataforma (criado pelo SIIMOB na primeira conexão; o segredo vai direto para `a1_wa_coexy`). Confere o HMAC do corpo; cliente pelo phone_number_id; mensagens, ecos do app (coexistência), status de entrega, status e saúde do canal. Banco fora: 500 para a Coexy tentar de novo (tudo idempotente). Publicada com verify_jwt desligado. |
| Telas | `conectores.js`, `atendimento/main.js`, `elia/painel.js` | Integrações: cartão do oficial antes do QR Code (conectar, saúde com o motivo da Meta, reserva, criar leads, modelos). Central: janela de 24 h, "Enviar modelo", marca de entrega e de reserva. ELIA: campanha com modelo aprovado. |

Testes: `testes/conectores/whatsapp-oficial.test.mjs` (node --test), `testes/sql/prova-whatsapp-oficial.sql`, `testes/t-whatsapp-oficial.js`.

## Site (`siimob.com`) e login universal (`/login`)

`src/pages/index` é o site, servido na raiz: página isolada (sem casco, sem sessão), na identidade do
sistema. Fala do SIIMOB inteiro: jornada do lead ao registro, os quatro perfis, a Disposição, os
módulos, o ecossistema, a comparação com o CRM de vendas comum, segurança e perguntas frequentes (com
dados estruturados para o Google). O formulário grava em `a1_leads` com a chave pública, sem leitura.
O WhatsApp flutuante só aparece com o número cadastrado em Superadmin › Site. O site nunca redireciona
para o sistema: quem tem sessão vê "Acessar o sistema" no topo, que leva a `/login`.

`/conheca` e `/siimob` respondem 301 para a raiz (`redirects` em `vercel.json`, `301` em
`public/_redirects`; os servidores locais aplicam os dois por `tools/rotas.js`).

`src/pages/entrar` é o login universal em `/login`: empresa (conferida em `a1_public_tenant_info`),
perfil e CPF/senha, pelas mesmas funções do `/empresa/login` (`a1Login`, `a1PartnerLogin`). Perfis e
destino depois do login vêm de `src/shared/auth/paineis.js`, usado pelas duas telas. O `/empresa/login`
continua funcionando como sempre. `?empresa=` pula o primeiro passo; `?motivo=` explica sessão
derrubada; quem já tem sessão vê "continuar". Slugs que são endereços do site (login, blog, links,
contato...) são recusados ao criar empresa no superadmin. Prova: `testes/t-entrar.js`.

### Dívidas conhecidas

- Três botões declaram ações que nunca tiveram função (já não faziam nada antes da fase 3b):
  "+ Nova Venda" e "Criar venda" na Venda (`abrirVendaAvulsa`, `criarVendaAvulsa`) e "Apagar"
  transição no Superadmin (`apagarTransicao`). Listados em `testes/t-acoes.js`.
- `toast`, `openModal`/`closeModal` e as formatações de data e dinheiro ainda têm versões diferentes
  por tela (o visual de cada uma difere); viram componentes em `src/shared/ui` na fase 3.
- `a1_has_module` (a porta da tela) não honra `expires_at`; o RLS honra.

## Selo "Um Produto Kortex"

`public/kortex.js`, incluído antes do `</body>` de toda página de `src/pages` (`<script src="/kortex.js"></script>`). Só visual: fixo no canto inferior direito, `pointer-events:none` (nunca bloqueia clique), `z-index:10000`, some na impressão e não duplica. Desvia do WhatsApp flutuante do site (`BOTAO_CANTO = ['.zap']`). Toasts das telas aparecem no mesmo canto por poucos segundos, por cima dele. Página nova precisa incluir o script; `testes/t-kortex.js` confere.

## Tabela de preços (superadmin › Planos)

`database/migrations/2026-11-25_tabela_de_precos.sql`, `src/modules/sa/tabela-precos.js`.

- **Planos por usuários:** linhas de `a1_plans` com `tabela = '2026'` (ate8, ate20, ate40, ate70, ate100), editáveis na aba. São as oferecidas no cadastro e na troca de plano. Os planos antigos (starter, pro, enterprise) ficam intactos e aparecem à parte, só leitura, com quantos clientes usam cada um. O PATCH filtra `tabela=eq.2026`, então a tela não altera plano antigo.
- **Módulos, pacotes e usuário adicional:** `a1_precos`, só para a chave de serviço.
- **Calculadora:** plano da faixa mais os módulos marcados; acima de 100 usuários, maior plano mais o usuário adicional.

Provas: `testes/sql/prova-tabela-precos.sql`, `testes/t-superadmin-planos.js`.

## Excluir cliente (superadmin)

`a1_sa_excluir_cliente(p_tenant)` (`database/migrations/2026-11-25_excluir_cliente.sql`), chamada pelo botão Excluir do superadmin via `rpc`. Tudo ou nada, numa transação:

- apaga as linhas do cliente em toda tabela com chave para `a1_tenants` ou com coluna `tenant_id`;
- anula ou apaga as citações sem cascata aos usuários e parceiros dele;
- apaga o cliente.

Roda em voltas para desfazer cadeias (unidade → reserva). Se algo travar, nada é apagado e a mensagem diz qual tabela travou. Arquivos do Storage não são removidos. Provas: `testes/sql/prova-excluir-cliente.sql`, `testes/t-superadmin-excluir.js`.

## Locação (módulo `LOCACAO`)

Administração de aluguéis (`/:slug/locacao`, `src/pages/locacao`). Nasce desligado; o superadmin liga por cliente. Só o gestor (não parceiro) opera: a aba some da barra do parceiro (`soGestor` em `A1_MODULOS`) e o banco confere com `a1_lc_pode()` (cliente + gestor + licença).

| Peça | Onde | O que faz |
|---|---|---|
| Banco | `database/migrations/2026-11-25_locacao.sql` | `a1_lc_pessoas` (proprietário, inquilino, fiador), `a1_lc_imoveis` + `a1_lc_imovel_donos` (partes somando 100%), `a1_lc_contratos`, `a1_lc_cobrancas`, `a1_lc_repasses`, `a1_lc_lancamentos`. Cadastros e contrato em rascunho gravam direto (RLS); referência a registro de outro cliente é barrada por gatilho. |
| Dinheiro | `a1_lc_ativar_contrato`, `a1_lc_encerrar_contrato`, `a1_lc_gerar_cobrancas`, `a1_lc_baixar_cobranca`, `a1_lc_estornar_cobranca`, `a1_lc_cancelar_cobranca`, `a1_lc_pagar_repasse` | Toda mudança de dinheiro passa por função, com versão esperada na cobrança. A baixa calcula multa (% sobre o total) e juros pró-rata dia (juros ao mês / 30 × dias), e gera um repasse por proprietário: (aluguel + multa + juros − desconto) × parte − taxa de administração + encargos "repassar ao proprietário" − despesas lançadas. |
| Tela | `src/pages/locacao` + `src/modules/locacao` | Vistas Painel, Contratos (ficha do contrato com reajuste, renovação, rescisão, histórico, documento), Cobranças, Repasses, Imóveis, Pessoas e Vistorias (`?vista=`). Estado, banco e modal comuns em `base.js`. A prévia da baixa faz a mesma conta do banco. |

### Fase 2 (`database/migrations/2026-11-26_locacao_fase2.sql`)

- **ID automático:** coluna `seq` em contratos e imóveis, sequencial por cliente, preenchida e travada por gatilho (`a1_lc_numerar`). A tela mostra `CT-0001` / `IM-0001`; o `codigo` digitado na fase 1 continua no banco e aparece como "ref.". (`numero` não serve: em imóveis já é o número do endereço.)
- **Documentos:** `src/modules/locacao/documentos.js`. Modelos padrão (contrato residencial, comercial, termo de entrega de chaves) com `{{campo}}`; o cliente edita o seu em Contratos › Modelos (`a1_lc_modelos`). Modelo e dados passam inteiros por `esc()`; campo desconhecido aparece marcado. Imprimir usa a impressão do navegador (salva em PDF) via `#lc-impressao`.
- **Reajuste:** `a1_lc_indices` recebe IGP-M (SGS 189), IPCA (433) e INPC (188) da API do Banco Central pelo próprio banco (`a1_lc_indices_atualizar`, pg_net, agendado no pg_cron a cada 6 h). Devido = mês de reajuste já chegado, com 12 meses de contrato e ainda vigente; referência = 12 meses até o mês anterior (ou dois antes, se o índice não saiu). Deflação mantém o aluguel. `a1_lc_reajustes_automaticos` (pg_cron, diário) reajusta só contratos com `reajuste_auto`; contratos que já existiam nascem com `false`. O gestor aplica pela ficha (`a1_lc_aplicar_reajuste`, com ou sem percentual).
- **Renovação e rescisão:** `a1_lc_renovar_contrato` (prazo + valor), `a1_lc_rescindir_contrato` (multa proporcional ao tempo que falta, art. 4º, editável; aluguel proporcional dos dias do mês se a mensal ainda não existe; cobrança `tipo = 'avulsa'`, que segue baixa e repasse). Tudo vai para `a1_lc_aditivos` (histórico na ficha do contrato).
- **Vistoria:** `src/modules/locacao/vistorias.js`, tabelas `a1_lc_vistorias` + `a1_lc_vistoria_itens`. Roteiro por cômodo, fotos no bucket `case-documents` na pasta do cliente, edição só em rascunho, `a1_lc_concluir_vistoria` trava, comparativo entrada × saída, laudo impresso.

Fora: boleto/PIX, cobrança por WhatsApp, DIMOB, portal do proprietário/inquilino.

Provas: `testes/sql/prova-locacao.sql`, `testes/sql/prova-locacao-fase2.sql` (roda depois da fase 1, com os dados dela), `testes/t-locacao.js`.

## Financeiro (módulo `financeiro`)

`/:slug/financeiro` (`src/pages/financeiro`), banco em `database/migrations/2026-11-26_financeiro.sql`. Nasce desligado; o superadmin liga. O kit visual (`lc-*`) é o da Locação.

**De onde vêm os negócios** (gatilhos que só agem com a licença e nunca travam o módulo de origem: erro vira aviso no log):

| Origem | Quando | Observação |
|---|---|---|
| Leads (`a1_cases` crm) | entra na etapa com selo **GANHO**; sair cancela; voltar reativa | só se o cliente NÃO tem o módulo Venda (com ele, a venda gera, para não duplicar) |
| Venda (`a1_comerciais`) | situação com selo **VENDIDO**; FIM_NEGATIVO cancela | valor = `proposta.valor_venda` (centavos) |
| Repasse (`a1_cases` repasse) | etapa escolhida em Cadastros (`a1_fin_config.etapa_repasse`) | com venda ligada (`payload.comercial_id`): marca a assinatura e libera as comissões "na assinatura"; sem venda: vira negócio (correspondente) com `valor_financiado` |
| Registro | etapa escolhida (`etapa_registro`) | negócio do despachante (honorários) |
| Locação (`a1_lc_repasses`) | cada repasse ao proprietário | lança a taxa de administração como receita recebida; estorno da cobrança apaga |
| Manual | `a1_fin_salvar_negocio` | também edita/recalcula negócio sem pagamento |

**Comissão:** `a1_fin_regras` (receber = empresa; pagar = corretor, captador, coordenador, imobiliária parceira, correspondente, CCA, analista, indicador). Base: valor, valor financiado ou comissão da empresa; percentual ou fixo; imposto descontado antes; liberação ao receber / na venda / na assinatura; escopo por origem, empreendimento e parceiro; prioridade. Uma regra por papel e participante: a mais específica (parceiro > empreendimento > origem), depois a de maior prioridade (`a1_fin_regra_para`). O coordenador do corretor (`a1_partners.extra.coordenador_id`) entra sozinho como participante. Regras-modelo por `a1_tenants.tipo_cliente` (`a1_fin_regras_modelo`).

**Ciclo:** a comissão da empresa vira conta a receber. Receber (`a1_fin_baixar`, inclusive parcial) libera, na mesma proporção, as comissões "ao receber" (`a1_fin_liberar_negocio`), cada parte liberada vira conta a pagar. Estorno que desfaria comissão já paga é recusado (`comissao_ja_paga`). Negócio cancelado derruba o que não foi pago e mantém o pago.

**Quem vê:** `a1_fin_pode()` = licença + `a1_perm('gerir_financeiro')` (gestor sempre). O parceiro sem a marca vê só `a1_fin_minhas_comissoes()` (as comissões em que ele é o beneficiário); a tela decide o modo pela resposta de `a1_fin_iniciar()`. Lançamento manual em aberto grava direto (RLS); baixa, estorno, cancelamento e tudo que o sistema gera só por função.

### Fase 2: carteira, lembretes, conciliação e DRE

Banco em `database/migrations/2026-11-26_financeiro_fase2.sql`; tela em `src/modules/financeiro/` (`carteira.js`, `conciliacao.js`, `dre.js`, que recebem da tela o estado e os helpers por `ctx.js`). Tudo nasce desligado: a carteira só age com `a1_fin_config.carteira_ativa`, o lembrete só com `lembrete_ativo` e um texto.

- **Carteira de recebíveis** (`a1_fin_carteiras`, `a1_fin_parcelas`, ID `CR-0001`): a venda que vira VENDIDO gera a carteira (`a1_fin_carteira_de_venda`, gatilho `a1_fin_zz_carteira_t`, que roda depois do gatilho do negócio) com as parcelas de `proposta.condicoes_pagamento` e o crédito (financiamento/subsídio) como parcelas `BANCO`/`GOVERNO`. Distrato na Venda cancela as abertas (`a1_fin_carteira_distrato`); voltar reativa. Vendas antigas: `a1_fin_carteira_importar`. Venda de fora: `a1_fin_carteira_salvar` (também edita, com `versao`). Carteira à mão se distrata pela tela (`a1_fin_carteira_encerrar`).
- **Correção** (`a1_fin_parcela_calc`, só parcelas do cliente): índice da obra (INCC-DI por padrão) do mês-base até o mês das chaves, depois índice pós-chaves (IGP-M) × juros pós-chaves ao mês; defasagem de 1 mês; índice negativo conta zero (configurável). Atraso: multa % + juros de mora a.m. pro rata dia. Configuração por empreendimento em `a1_fin_carteira_cfg`, copiada para a carteira quando ela nasce. `a1_lc_indices` passou a guardar INCC (SGS 192) e INCC-M (7456), colhidos com os da Locação.
- **Baixa** (`a1_fin_parcela_baixar`): exige o valor exato do dia (menos desconto); vira lançamento recebido (`origem = 'carteira'`, categoria "Venda de unidade", centro de custo do empreendimento). Estorno apaga o lançamento e devolve a linha do extrato a pendente. Renegociação (`a1_fin_renegociar`) marca as abertas como renegociadas e cria as novas, corrigidas a partir do mês.
- **Lembrete pelo WhatsApp:** função `supabase/functions/fin-lembretes` (verify_jwt desligado). O pg_cron chama `a1_fin_lembretes_disparar()` de hora em hora das 9h13 às 17h13 (Brasília); ela só chama a função se há lembrete devido, com um código de uso único (`a1_fin_lembrete_chamadas`, vale 10 min, queimado por `a1_fin_lembrete_codigo_valido`), sem segredo guardado. A função lê `a1_fin_lembretes_devidos` (dias em `lembrete_dias`, padrão D-3, D0, D+1, D+7), manda pelo `rota.mjs` (modelo aprovado no oficial; texto pela Evolution sem oficial ou como reserva) e registra cada resultado em `a1_fin_lembretes` (único por parcela + gatilho: não repete). Canal fora ou limite seguram o resto do cliente para a próxima rodada. Variáveis: {{1}} nome, {{2}} valor do dia, {{3}} vencimento, {{4}} empreendimento · unidade.
- **Conciliação OFX:** o arquivo é lido no navegador (SGML ou XML, Windows-1252 ou UTF-8); só data, valor, descrição e FITID vão para `a1_fin_extrato_importar` (≤ 5.000 linhas; conta + FITID não repete; sem FITID, hash). Sugestões (`a1_fin_extrato_sugestoes`): lançamento do mesmo sentido e valor até 7 dias, ou parcela cujo valor do dia bate até 40 dias. Conciliar baixa o lançamento em aberto (parcial gera o resto) ou recebe a parcela; "automático" só fecha o que tem um único candidato até 3 dias. Linha sem par vira lançamento (`origem = 'extrato'`); ignorar e desfazer.
- **DRE** (`a1_fin_dre`): por caixa (pago no período) ou competência (mês do fato, cancelados fora), por mês, categoria e grupo (`a1_fin_categorias.grupo_dre`; sem escolha, impostos = dedução, comissões pagas e custas = custo). Orçamento em `a1_fin_orcamentos` (por categoria, centro e mês), gravado de uma vez por `a1_fin_orcamento_salvar`. Centros de custo em `a1_fin_centros` (`a1_fin_lancamentos.centro_id`).

Fora: nota fiscal (NFS-e: depende de emissor e certificado A1), boleto/PIX registrado.

Provas: `testes/sql/prova-financeiro.sql`, `testes/sql/prova-financeiro-fase2.sql` (roda depois da fase 1, com os dados dela), `testes/t-financeiro.js`, `testes/t-financeiro-fase2.js`, `testes/conectores/fin-lembretes.test.mjs` (na suíte por `testes/t-conectores-funcoes.js`).

## Cobrança dos clientes do SIIMOB (Asaas)

Assinatura mensal de cada cliente no Asaas (Pix, boleto ou cartão, escolhido pelo cliente na página da fatura: `billingType UNDEFINED`), com controle automático de quem não paga. **Nasce desligada para todos:** nenhum cliente é cobrado nem bloqueado até o superadmin ligar a cobrança dele, escolhendo a data da 1ª fatura.

- **Banco:** `database/migrations/2026-12-15_cobranca_asaas.sql`. As tabelas `a1_cob_config` (régua), `a1_cob_assinaturas` (uma por cliente), `a1_cob_faturas` (espelho do Asaas), `a1_cob_eventos` (webhook, pelo id: repetido é ignorado), `a1_cob_historico` e `a1_cob_tentativas` não dão acesso a anon/authenticated.
- **Régua** (`a1_cob_reavaliar`): conta os dias de atraso da fatura PENDING/OVERDUE mais antiga. Padrão: aviso a partir de 3 dias, alerta a partir de 7 e bloqueio a partir de 10, todos configuráveis no superadmin.
  - O bloqueio põe o cliente em `suspended`, e as travas de `2026-09-19_suspensao_conta_imediata.sql` derrubam as sessões (a de suporte fica).
  - Quando o pagamento é confirmado, o cliente volta ao status que tinha antes (inclusive `trial`).
  - Só desbloqueia o que a própria cobrança bloqueou; suspensão feita à mão nunca é tocada.
  - Prazo extra (`carencia_ate`) segura o cliente no aviso. Isento fica fora da régua.
  - **Bloqueio só acontece com conferência com o Asaas nas últimas 36 h** (`ultima_sincronizacao`). Desbloqueio nunca espera.
- **"Só leitura" no 7º dia:** não foi implementado como somente leitura de verdade. As gravações passam por funções security definer e até as leituras usam POST, então não existe um ponto único e confiável para barrar escrita. No lugar disso, o alerta mostra a faixa vermelha e um aviso no meio da tela (uma vez por sessão por dia), com "Pagar agora" e "Continuar".
- **Funções:**
  - `supabase/functions/cobranca`: usa o cliente da API em `asaas.mjs`. É chamada pelo superadmin com `x-sa-sessao`, para ligar, atualizar, desligar, lançar cobrança avulsa, conferir e cadastrar o webhook. Também é chamada pelo agendador com `x-cob-codigo`, para a conferência diária.
  - `supabase/functions/asaas-webhook`: confere o `asaas-access-token` em tempo constante, grava o evento em `a1_cob_evento` e devolve 500 só quando o banco não gravou, para o Asaas reenviar. Atenção: 15 falhas seguidas pausam a fila no Asaas.
  - As duas são publicadas com verify_jwt desligado.
- **Segredos das funções:**
  - `ASAAS_API_KEY`: o prefixo da chave define o ambiente (`$aact_hmlg_` é sandbox, `$aact_prod_` é produção).
  - `ASAAS_WEBHOOK_TOKEN`: de 32 a 255 caracteres.
  - `ASAAS_WEBHOOK_EMAIL`: opcional.
- **Agenda (pg_cron):**
  - `a1-cob-diario` às 7h17 de Brasília: chama a função cobranca, que confere todos os clientes ligados e só marca a conferência quando nenhum falhou.
  - `a1-cob-reavaliar` às 7h47 de Brasília: reavalia a régua pelo banco.
- **Telas:**
  - Superadmin › **Financeiro** (`src/modules/sa/cobranca-asaas.js`; as contas ficam em `src/modules/sa/cobranca-metricas.js`), com quatro visões:
    - Visão geral: filtro de período (este mês, mês passado, 3/6/12 meses, este ano, ano passado ou meses escolhidos; lembrado no navegador). No período: receita líquida (o que caiu na conta Asaas, `valor_liquido` dos pagamentos), recebido bruto e taxas, faturado, a receber e inadimplência. Agora: MRR e ARR (com a receita líquida mensal estimada pela última fatura de cada assinatura), em atraso, ticket médio, assinaturas por situação, quem precisa de atenção, próximos 30 dias. Gráfico faturado x recebido x líquido: os meses do período, ou os 12 meses até o mês escolhido quando o período é de um mês só.
    - Clientes: busca e filtros.
    - Faturas: extrato com filtro por mês, situação e cliente, totais e CSV (`;`, decimal com vírgula, fórmula vira texto).
    - Régua e Asaas: a régua, a conferência, o cadastro do aviso no Asaas e os eventos com erro.
    - Ficha do cliente: valor sugerido (plano + módulos licenciados), valor negociado, ligar, desligar, prazo, isenção, avulsa, faturas e histórico.
    - Os números são calculados no navegador sobre `a1_cob_faturas` e `a1_cob_sa_lista`, sem SQL novo.
  - Cliente: `src/shared/ui/cobranca-aviso.js` mostra a faixa, o alerta e as faturas, só para gestor. A cobrança manual antiga (`a1_config` billing) continua valendo para quem não foi ligado no Asaas.
  - Login de conta bloqueada pela cobrança: `src/shared/auth/cobranca-bloqueio.js` usa `a1_cob_pagar_bloqueado`, que confere a senha (até 10 erros em 15 min). O gestor vê as faturas vencidas com o link de pagamento; corretor e parceiro veem só o aviso.
- **Excluir cliente com cobrança ligada:** desligue a cobrança antes. A exclusão apaga as linhas do banco, mas não remove a assinatura no Asaas.

Provas: `testes/sql/prova-cobranca.sql` (banco próprio com `testes/sql/cobranca-fixture.sql`), `testes/conectores/cobranca.test.mjs`, `testes/conectores/cobranca-metricas.test.mjs` e `testes/t-cobranca-asaas.js`.

## Página do correspondente (`/correspondente`)

Destino dos anúncios para correspondente bancário (`src/pages/correspondente`).
Não tem o menu do site: a pessoa chama no WhatsApp, pede demonstração ou assina.

- **Origem do anúncio** vem do endereço (`utm_source`, `utm_campaign`,
  `utm_content`; `gclid` e `fbclid` como reserva) e vai escrita na mensagem do
  WhatsApp e no pedido em Superadmin › Interessados. Exemplo:
  `/correspondente?utm_source=meta&utm_content=parados`.
- **Não há pixel.** A política de privacidade diz que o site não usa rastreamento
  de terceiros e a CSP recusa script de fora. Pôr pixel da Meta ou tag do Google
  muda a CSP, a política e exige consentimento antes de carregar.
- O pedido usa `source = 'landing'`: a RLS de `a1_leads` só aceita `landing` e
  `contato`.
- As imagens (`public/images/correspondente`) são telas reais do sistema com
  clientes fictícios. Mudou o cartão ou o painel do Repasse, refaça as imagens.
- A garantia de 30 dias é promessa comercial: a devolução é feita à mão no Asaas.

Teste: `testes/t-correspondente.js`.

## Planos no site (`/planos` → pagamento → `/cadastro`)

Venda automática, sem ninguém do time no meio:

1. `/planos` (`src/pages/planos`): o lead escolhe o tipo (corretor, imobiliária,
   correspondente, despachante, construtora) e um plano (Start, Pro, Max, Business)
   ou monta o Personalizado (módulos + usuários, mínimo 3). Tipo com
   `a1_site_tipos.usuarios_fixo` (corretor = 1) tem sempre esse número de usuários:
   os planos e o Personalizado mudam só pelos módulos. Preços e módulos vêm de
   `a1_site_tipos`, `a1_site_planos` e `a1_site_modulos` (leitura pública por RLS).
2. O formulário chama a função `planos-checkout` (`criar`). Ela recalcula o valor no
   banco (`a1_vendas_preco`; o valor do navegador é ignorado), grava o pedido em
   `a1_vendas_pedidos`, cria o cliente e uma cobrança avulsa no Asaas
   (`externalReference = pedido:<uuid>`, avisos do Asaas desligados) e devolve o link
   da fatura. O token do pedido fica em `localStorage.a1_pedido_site`.
3. Pago, o Asaas volta para `/cadastro?pedido=<token>` (o domínio precisa estar em
   Asaas › Configurações da conta › Informações) e o webhook marca o pedido como
   pago (`a1_cob_evento` → `a1_vendas_evento`). A tela também consulta por conta
   própria (`conferir`), então funciona mesmo sem o retorno automático.
4. `/cadastro` pede os dados da empresa conforme o tipo (CNPJ obrigatório para
   imobiliária, construtora e correspondente; CRECI para corretor e imobiliária) e
   chama `cadastrar`: `a1_vendas_cadastrar` cria tenant, dono (senha bcrypt),
   módulos (`unlocked_by = 'site'`), `a1_cob_assinaturas` e grava a 1ª fatura. A
   função então cria a assinatura mensal no Asaas a partir do mês seguinte. Se o
   Asaas falhar nesse passo o cliente já existe; o vínculo é feito pelo superadmin.
5. A tela entra direto no sistema (`a1Login`).

Limite: 8 tentativas por hora por IP (`a1_vendas_tentativas`). Pedidos não pagos
ficam como `aguardando_pagamento`; a cobrança avulsa expira no Asaas.
Testes: `testes/sql/prova-planos-site.sql`, `testes/conectores/planos-checkout.test.mjs`,
`testes/t-planos-site.js`.

## Senha recuperável e verificação em duas etapas

Banco: `database/migrations/2026-12-24_senha_e_2fa.sql`. Telas:
`src/shared/auth/acesso-conta.js` (janelas dos dois logins e de "Segurança da conta"),
`src/pages/redefinir-senha`, `src/modules/acesso/equipe-config.js` (Configurações ›
Segurança de acesso). E-mail: função `acesso-conta` → Apps Script da conta do SIIMOB
(`docs/apps-script`).

- **A identidade é empresa + CPF**, não a linha do cadastro. O mesmo CPF pode entrar
  pelo login de gestor e pelo de parceiro; por linha, o 2FA de um não valeria no outro.
  Trocar o CPF no cadastro leva a proteção junto (gatilho `trg_a1_acesso_cpf`).
- **O login confere as duas etapas dentro de `a1_login` e `a1_partner_login`**
  (`a1_2fa_porta`), depois da senha certa. Quem alterar essas funções mantém a linha:
  sem ela, o 2FA deixa de existir sem nenhum erro na tela.
- **O link de senha só vai para e-mail confirmado pela própria pessoa.** O do cadastro
  é digitado pelo gestor e serve só de sugestão.
- **"Esqueci" responde igual para todo CPF, na hora.** O envio segue por trás. Não
  devolva o motivo para a tela.
- **Quem exige é a empresa** (`a1_acesso_regra`, nasce "ninguem"). Quem ainda não tem
  recebe um passe de 20 minutos que só serve para cadastrar; não é sessão.
- **Perdeu o celular:** código de reserva; o gestor remove; o dono único, só pelo
  superadmin (Clientes › Usuários › Tirar 2FA). Tudo fica em `a1_acesso_log`.
- **Cota:** o banco para em 80 pedidos de e-mail por dia no sistema todo. A conta
  Gmail comum envia 100. `a1_email_envios` mostra falhas e quanto resta.

Testes: `testes/sql/prova-senha-2fa.sql`, `testes/conectores/acesso-conta.test.mjs`,
`testes/t-senha-2fa.js`.

## Leads dos portais (ZAP, VivaReal e OLX)

Banco: `database/migrations/2026-12-24_leads_dos_portais.sql`. Função pública:
`supabase/functions/portais-leads` (verify_jwt desligado). Tela:
`src/modules/integracoes/portais.js` (Configurações › Integrações, só com o módulo de
Leads e só para gestor). Especificação do Grupo OLX:
<https://developers.grupozap.com/webhooks/integration_leads.html>.

- **A empresa sai do código no fim do endereço.** O aviso do portal não traz quem é o
  anunciante. O código só permite criar lead naquela empresa, e o gestor troca na hora.
- **O código HTTP é a resposta.** O portal ignora o corpo: 2xx encerra; o resto faz ele
  tentar 3 vezes e guardar por 14 dias. A tabela de cada código está no `handler.mjs`.
  Problema que reenvio não resolve (sem licença, funil sem etapa) responde 200 e fica
  guardado em `a1_portais_recebidos` para o gestor tentar de novo.
- **Repetido é pelo `originLeadId`; a mesma pessoa, pelo telefone.** Em 30 dias, com o
  lead dos portais ainda aberto e o mesmo negócio, o novo interesse vai para o histórico
  do lead que existe, sem criar outro. Lead de outra origem não entra nessa conta.
- **O conteúdo do aviso é apagado quando o lead entra**: o dado da pessoa mora no lead.
- **`PORTAIS_OLX_SECRET`** é a chave que o Grupo OLX entrega na homologação, uma para o
  SIIMOB inteiro. Sem ela vale só o código do endereço; com ela, aviso sem a chave é 401.

Testes: `testes/sql/prova-portais.sql`, `testes/sql/prova-portais-concorrencia.sh`,
`testes/conectores/portais-leads.test.mjs`, `testes/t-portais.js`.

## Assinatura eletrônica (Clicksign, DocuSign e ZapSign)

Banco: `database/migrations/2026-12-25_assinatura_eletronica.sql`. Função pública:
`supabase/functions/assinaturas` (verify_jwt desligado; `handler.mjs` decide, um arquivo
por provedor conversa com a API). Telas: `src/modules/integracoes/assinatura.js` (cartão em
Integrações, só gestor com Comercial ou Locação) e `src/modules/assinatura/` (envio e
andamento, usados no contrato da Venda e no documento da Locação).

- **A conta é da empresa**, e a cobrança por documento também. Pode conectar mais de uma.
  Chave e tokens ficam no Vault; a tela só recebe o final da chave.
- **Um pedido aberto por documento** é índice único no banco, não conferência da tela.
- **O aviso do provedor não é prova.** Ele só faz a função perguntar ao provedor, com a
  conta da empresa, e é essa resposta que vale. Quem perde o aviso é pego pelo agendador
  `a1-assinatura-conferir` (a cada 20 minutos).
- **Só vira "assinado" quando todos assinaram.** Prazo vencido com parte das assinaturas
  fica "incompleta" e o contrato não muda.
- **O PDF assinado ninguém troca pela tela**: `assinado_{id}.pdf` tem política restritiva
  no Storage. Só a função grava, com a chave de serviço.
- **O PDF da Locação nasce no navegador** (`pdf.js`, sem biblioteca, só Helvetica e
  alfabeto latino) e leva `[[ass1]]` em branco no lugar de cada assinatura, que a DocuSign
  usa para posicionar. Contrato com `{{campo}}` vazio não é enviado.
- **DocuSign exige um app do SIIMOB**: segredos `DOCUSIGN_INTEGRATION_KEY`,
  `DOCUSIGN_SECRET_KEY` e `DOCUSIGN_AMBIENTE` (`teste` ou `producao`), com retorno em
  `https://siimob.com/docusign-callback.html`. Sem eles o cartão mostra "ainda não
  liberada" e as outras duas funcionam.

Testes: `testes/sql/prova-assinatura.sql`, `testes/conectores/assinaturas*.test.mjs`,
`testes/t-assinatura-*.js` (o banco e o provedor de mentira estão em
`testes/apoio-assinatura.js`).

## Manual de uso (`/manual`, a lâmpada e superadmin › Manual)

A lâmpada na ponta esquerda da faixa de busca (`src/shared/ui/lampada.js`) abre um menu de ajuda com o fundo desfocado. Opção nova é uma linha em `OPCOES`. "Manual de uso" abre `/manual` em outra aba, para quem está trabalhando não perder a tela.

| Endereço | O que é |
|---|---|
| `/manual` | início: busca ao vivo e assuntos |
| `/manual/<assunto>` | os artigos do assunto, por grupo |
| `/manual/<assunto>/<artigo>` | o artigo, com índice e vizinhos |
| `/manual/busca?q=` | todos os resultados (por isso nenhum assunto pode se chamar `busca`) |
| `/superadmin/manual`, `.../assuntos`, `.../artigo/<id>` | gestão, só pelo superadmin |

**Público, sem login.** O manual descreve o sistema, não os dados de ninguém: as imagens são feitas em base fictícia, num Postgres local. Sem `tenant_id`; a chave pública só lê o que está publicado, e só o superadmin escreve (`database/migrations/2026-12-26_manual_de_uso.sql`, prova em `testes/sql/prova-manual.sql`).

**Dois donos do texto.** Os artigos do sistema nascem no repositório (`manual/artigos`, regras em `manual/LEIA-ME.md`) e viajam em `public/manual-conteudo.json`, montado por `node manual/ferramentas/pacote.js`. No superadmin, **Importar artigos do sistema** traz os novos e atualiza os que ninguém tocou. O que foi editado ou criado no superadmin nunca é sobrescrito, e nada é apagado nem volta ao ar sozinho. "Voltar ao texto do sistema" desfaz a edição de um artigo.

**Funcionalidade nova só está pronta com o artigo dela.** `testes/t-manual-pacote.js` reprova link quebrado, imagem que falta e pacote desatualizado; ele não sabe que falta artigo, isso é de quem entrega.
