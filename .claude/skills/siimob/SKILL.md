---
name: siimob
description: Como trabalhar no SIIMOB — o sistema de repasse imobiliário deste repositório. Arquitetura, o modelo de segurança no banco, as armadilhas que já custaram sangue, como testar e como entregar. Use sempre que for ler, alterar, revisar ou depurar qualquer parte deste sistema, e antes de escrever SQL, mexer em permissão, licença de módulo ou qualquer coisa que chegue a cliente em produção.
---

# SIIMOB — o que um dev sênior daqui precisa saber

Sistema multi-inquilino de **repasse imobiliário** para construtoras,
correspondentes bancários e imobiliárias no Brasil. **Está em produção com
clientes reais usando agora** (THE CRED, S T Empreendimentos, Demonstração
Correspondente). Tudo aqui é escrito em **português do Brasil** — código,
comentários, mensagens de commit e conversa com o dono.

## As regras que não se quebram

Vieram do dono, repetidas, e valem acima de qualquer conveniência técnica:

1. **Não se mexe em dado de cliente em produção.** Nem para "corrigir".
2. **Nunca, em hipótese alguma, dado de um cliente aparece no painel de outro.**
   É o isolamento por `tenant_id`, e ele é verificado no banco, não na tela.
3. **Um login é de uma pessoa só.** Sessão única por usuário, com teto de
   simultâneos por plano. Compartilhar login é proibido por design.
4. **Módulo novo nasce desligado para todo mundo.** Quem liga é o superadmin,
   cliente por cliente. Um módulo que apareça sozinho para alguém é bug grave.
5. **Todo cadastro tem de refletir nos filtros.** Cadastrou coordenador, ele
   aparece no filtro do dashboard, da listagem e do relatório. Essa dependência
   já quebrou antes e é conferida por teste.
6. **Não invente escopo.** Se a tarefa é o módulo novo, o Repasse em produção
   não é tocado.
7. **Cada tela com o seu endereço e o seu arquivo.** *"quero tudo separadinho
   (...) e a partir de agora faça sempre assim"* (24/12/2026). Tela que ocupa a
   página ganha endereço (`/:slug/<módulo>/<tela>`, por `criarRota` em
   `src/shared/ui/rota.js`), recarregar fica nela, e o código dela mora em
   `src/pages/<módulo>/telas/<tela>.js`, nunca no `main.js`. Módulo novo entra em
   `vercel.json` **e** `public/_redirects` com `/:pasta*`. Janela por cima da
   tela não tem endereço. Provas: `t-enderecos` e `t-estrutura`.
8. **Funcionalidade nova vem com o artigo dela no manual.** *"cada
   funcionalidade precisa ser catalogada e ter um manual"* (24/12/2026). O texto
   fica em `manual/artigos/<assunto>/`, as imagens saem do robô de capturas (base
   fictícia, nunca a de cliente) e as regras estão em `manual/LEIA-ME.md`. Prova:
   `t-manual-pacote`. **Vai na mesma entrega do código**, sem esperar pedido
   (reforçado pelo dono em 25/12/2026): artigo novo com imagens, os artigos
   existentes que a mudança desatualiza e o pacote gerado de novo. Publicou na
   `main`, importa o manual no mesmo pedido de autorização.

Antes de qualquer alteração que chegue a produção, a pergunta é: *se isto
estiver errado, quem é o cliente que descobre, e como?*

## Arquitetura em uma tela

- **Front em Vite, multipágina. Sem servidor de aplicação, sem worker.** Cada
  tela é uma pasta `src/pages/<tela>/` com `index.html` (marcação), `main.js`
  (comportamento), `style.css` e, quando usa estilo compartilhado, `index.css`
  (ordem da cascata). `npm run build` gera `dist/`, que é o que a Vercel
  publica: as páginas saem na raiz com os nomes de sempre (`/repasse.html`), e
  JS/CSS em `/static` com hash. Ver `docs/ARQUITETURA.md`.
- **Todo arquivo de `src/` é módulo ES.** O que um arquivo usa de outro vem
  por `import` (o lint, com `no-undef`, reprova nome sem import). Teste que
  precisa ligar um comportamento muda o ESTADO (por exemplo
  `G.roteamentoAnalistas = true`), não troca a função pelo window: a tela chama
  a própria função e não veria a troca.
- **O HTML não chama função pelo nome: declara a ação.** `<button
  data-acao="abrirCaso" data-id="${esc(c.id)}">` (clique), `data-acao-change`,
  `data-acao-input`... (outro evento), `data-acao-enter` (Enter). O módulo dono
  registra no topo: `acoes({ abrirCaso: el => abrirCaso(el.dataset.id) })`
  (`src/shared/ui/acoes.js`). Argumento vai em `data-*` com `esc()`; número
  volta com `Number(el.dataset.x)`. Ação nova sem registro é erro no clique e
  reprova no `t-acoes`; `onclick=` novo também reprova lá. `expor({...})` ficou
  só para o que a suíte e as sondas `typeof` alcançam.
- **Banco: Supabase (Postgres + PostgREST + RLS + Storage).** O navegador fala
  direto com a API REST usando a chave `anon` pública e um cabeçalho
  `x-session-token`. **Toda a autorização real é RLS.** O que a tela esconde é
  conveniência; o que protege é a política.
- **Hospedagem: Vercel, servindo a branch `main`** (`buildCommand` e
  `outputDirectory` estão em `vercel.json`). As rotas bonitas
  (`/:slug/repasse`) são `rewrites` em `vercel.json`, lidas por `tools/rotas.js`
  também no `npm run dev`, no preview e na suíte.
- **Autenticação é própria**, não é o Auth do Supabase: `a1_login` /
  `a1_partner_login` gravam uma linha em `a1_sessions` e devolvem o token.

```
navegador → PostgREST (chave anon + x-session-token) → RLS → dados
                                      ↑
                        a1_tenant() lê o cabeçalho e diz de que cliente é a sessão
```

### Mapa dos arquivos

| Caminho | Papel |
|---|---|
| `src/shared/api/config.js` | `A1` — `rest()`, `rpc()`, `headers()`, `upsertHeaders()`, `returnHeaders()`, `buscarTudo()`. Toda chamada passa por aqui. |
| `src/shared/auth/auth.js` | Login, sessão, `a1RequireAuth`, `a1RefreshPartnerPerms`, `a1HasModule`, heartbeat, teto de simultâneos. |
| `src/shared/auth/permissoes.js` | **O catálogo de permissões.** Fonte única do que existe e em que módulo vive. |
| `src/shared/ui/modulo-shell.js` | Cabeçalho e abas comuns aos módulos: `a1MontarShell`, `A1_ORDEM_PAINEIS`, `a1VistaDaURL`. |
| `src/modules/paineis/paineis.js` | Dashboards de Pré-análise e Comercial. |
| `src/pages/repasse` | Dashboard, quadro (kanban) e listagem do Repasse: **uma tela, três vistas**. A rota decide (`VISTA` no `estado.js`): `/repasse` → dashboard, `/repasse/andamento` → quadro, `/repasse/listagem` → lista. |
| `src/pages/registro` | Quadro e listagem do Registro, idem (`/registro`, `/registro/listagem`). |
| `src/shared/utils/texto.js` | `esc()`: o ÚNICO escape, para conteúdo e atributo (inclusive os `data-*` das ações). Nenhuma tela declara o seu (`t-escapes` reprova). |
| `src/shared/ui/acoes.js` | Delegação de eventos: `data-acao` no HTML, `acoes({...})` no módulo. Fiel ao onclick antigo (ordem de dentro para fora, `stopPropagation`, eventos sem bolha); provado no `t-acoes`. |
| `src/shared/utils/datas.js` | `hojeISO()`: "hoje" no fuso de quem usa. `toISOString().slice(0,10)` é UTC e erra depois das 21h. |
| `src/pages/pre-analise` / `comercial` | Módulos novos (fila com SLA, assistente, dossiê). |
| `src/pages/disposicao` | Disposição de unidades: planta por bloco, ficha com histórico, reserva com fluxo de pagamento, reservas e painel do gestor (VSO, estoque, ticket). Módulo `DISPOSICAO`. |
| `src/modules/disposicao` | `dados.js` (leituras, escritas, formatação, tradução de erros) e `config-disposicao.js` (Unidades, Mapa de preço, Parâmetros de pagamento e Regras, montados em Configurações só com a licença). |
| `src/pages/index` | O site, em `siimob.com` (`/conheca` responde 301 para a raiz). Isolado, sem casco; o formulário grava em `a1_leads`. |
| `src/pages/entrar` | Login universal em `/login` (empresa, perfil, CPF/senha). O `/empresa/login` (`src/pages/login`) continua valendo; os dois usam `src/shared/auth/paineis.js`. |
| `src/pages/acompanhar` | A página do comprador em `/acompanhar#<token>`, sem sessão: pede os 4 últimos números do CPF e mostra a fase, as pendências e o recado (`a1_comprador_ver`). Nome interno de etapa, valor e observação nunca saem por ali: só o texto de Configurações › Repasse › Link do comprador. |
| `src/pages/configuracoes` | O hub de configurações. **Tudo que configura o sistema mora aqui.** |
| `src/pages/workflow` | Editor de esteira em quadro, com um botão por módulo licenciado. |
| `src/pages/superadmin` | Painel do dono: clientes, planos, licenças de módulo, monitor de acessos, "Acessar como". |
| `src/styles/siimob.css` | Estilo do cabeçalho comum e tokens. Entra pelo `index.css` de cada tela, DEPOIS do CSS dela. |
| `database/migrations/` | Migrações, uma por assunto, nomeadas `AAAA-MM-DD_assunto.sql`. |
| `testes/` | Suíte de navegador (Playwright, contra o `dist/`) + `testes/sql/` (provas contra um Postgres descartável). `testes/fonte.js` lê o código das telas para os testes sem navegador. |
| `tools/` | Plugins do Vite e o leitor das rotas de `vercel.json`. |

## O modelo de segurança no banco

Estas funções são a base de tudo. Estão em `sql/2026-09-04_identidade.sql`,
são `security definer` com `search_path` fixo, e são executáveis por `anon`
(porque toda chamada do sistema chega como `anon` com o token no cabeçalho).

| Função | Responde |
|---|---|
| `a1_sessao()` | A linha de `a1_sessions` de quem está chamando (já filtrando expiração). |
| `a1_tenant()` | De que cliente é a sessão. É o alicerce do isolamento. |
| `a1_ator()` | **Quem é a pessoa** — id de `a1_partners` quando é parceiro. |
| `a1_usuario()` | O `user_id` cru da sessão (auditoria, monitor). |
| `a1_papel()` | `owner` \| `admin` \| `partner` \| null. |
| `a1_e_gestor()` | Qualquer papel que não seja `partner`. |
| `a1_tipo_ator()` | `cca` \| `corretor` \| `analista` \| `despachante` \| `coordenador`. |
| `a1_perm(chave)` | Se a pessoa tem aquela permissão — resolvendo pelo perfil. |
| `a1_tem_modulo(chave)` | Se o cliente tem a licença **e ela não venceu**. |
| `a1_no_orquestrador()` | Se a transação veio da esteira ou de um PATCH direto. |

### A armadilha nº 1 do sistema: o usuário-sombra

**`a1_partner_login` não guarda o id do parceiro na sessão.** Ele cria (ou
reusa) um "usuário-sombra" em `a1_users` com o mesmo CPF do parceiro e guarda o
id **desse** usuário em `a1_sessions.user_id` — que tem chave estrangeira para
`a1_users`.

Consequências que já morderam:

- `a1_ator()` precisa **atravessar pelo CPF** para chegar ao `a1_partners.id`.
  A primeira versão comparava direto e falhava fechado: corretor nenhum
  enxergaria a própria carteira.
- Criar sessão para um parceiro com o id dele dá **409 Conflict** (violação de
  FK). Quem cria sessão em nome de alguém — o "Acessar" do superadmin — tem de
  resolver ou criar o sombra primeiro.
- Os sombras aparecem em `a1_users` com `role='partner'`. Listas de usuários
  precisam filtrá-los, e **excluir um sombra arrebenta o login do parceiro**.

Se algo em torno de sessão, permissão ou identidade estiver estranho, **suspeite
disto primeiro.**

### Padrões de política de RLS que valem aqui

- Uma política `for all` numa tabela de cadastro **vaza a agenda inteira do
  cliente**. Já aconteceu com `a1_pa_pessoas`. Separe em `_ler`, `_criar`,
  `_editar`, cada uma com a permissão certa.
- Toda política dos módulos novos combina **três** condições:
  `tenant_id = a1_tenant()` **e** `a1_tem_modulo('X')` **e** `a1_perm('chave')`
  — e, quando o registro é de alguém, a visibilidade (`a1_pa_visivel`,
  `a1_co_visivel`).
- `a1_perm` compara **texto**, não faz cast para boolean. Um valor esquisito
  gravado por tela antiga (`"sim"`, `""`) derrubaria a consulta inteira dentro
  de uma política, em vez de negar a linha. Texto desconhecido vira "não pode".
- Coluna de poder (`role`, `permissions`, `perfil_id`, `is_active`, `approved`)
  só muda por gestor. Isso é imposto por gatilho
  (`a1_partners_trava_poder`), não por tela.

### O que a revisão de 23/12 passou a exigir

- **Todo insert leva `tenant_id`.** As tabelas têm `a1_tenant()` como valor
  padrão, mas a tela manda assim mesmo. Sem ele o RLS recusava (401) a linha do
  tempo e a presença inteiras, e nenhuma tela via: `.catch(() => {})` esconde
  recusa do banco. O `fake.js` agora recusa igual.
- **`a1_partners.password_hash` não é legível pela API.** Leitura e gravação com
  retorno pedem colunas (`src/shared/api/parceiros.js`). Coluna nova em
  `a1_partners` precisa de `grant select (coluna)` para `anon` e `authenticated`,
  senão a leitura inteira dá "permission denied".
- **Cadastro de configuração só muda por gestor** (etapas, config, bancos,
  cartórios, metas...): há uma segunda política, restritiva, com
  `a1_perm('gerente')`. Tela aberta por parceiro não tenta gravar nelas.
- **O nome do parceiro é chave da carteira.** Só o gestor muda, e não pode haver
  dois corretores ativos com o mesmo nome.
- **Documento do Storage segue a visibilidade do processo** (`a1_doc_visivel`).
- **Login trava**: 10 erros em 15 min por pessoa e origem
  (`muitas_tentativas`).
- **Módulos e permissões da tela vêm de `a1_acessos_tela`**, numa ida só.
- **CSP em `vercel.json`**: script de fora, `<script>` embutido e outro projeto
  Supabase são bloqueados. A suíte roda com ela.
- **Leitura paginada pede `id` e uma ordem**, senão linhas somem acima de mil.

## O orquestrador mora no Postgres

**Não existe worker.** A esteira dos módulos novos é executada dentro do banco:
`a1_pa_transicionar`, `a1_co_transicionar`, `a1_pa_executar_acao`,
`a1_co_executar_acao`. Cada uma valida a transição, grava o histórico e cria o
registro do módulo de destino **na mesma transação**.

Regras do padrão:

- **Idempotência**: `pg_advisory_xact_lock` + **reler o estado depois de pegar o
  lock** + índice único parcial como última linha de defesa. Ler antes do lock
  não protege de nada.
- **Versão esperada**: a tela manda `p_versao_esperada`; se outra pessoa moveu
  o processo no meio, a chamada falha em vez de escrever por cima.
- **A esteira não se move por edição direta.** Gatilhos de proteção recusam
  PATCH em `situacao_id`; eles se distinguem do orquestrador por
  `set_config('a1.orquestrador','1',true)`, que o navegador não tem como ligar.
- Ação entre módulos (uma pré-análise aprovada virando Comercial) registra o
  resultado em `a1_integra_eventos`, visível em Configurações › Registro de
  integrações. É lá que está escrito **por que** algo não passou.

## Licença de módulo

Ligada por cliente no superadmin, em `a1_tenant_modules` (com `expires_at`
opcional). Duas portas, e as duas importam:

- **No banco**: `a1_tem_modulo()` dentro de cada política. Sem licença a tabela
  devolve lista vazia.
- **Na tela**: `a1HasModule()`. **Sem licença o elemento não pode nem existir no
  DOM** — nada de nascer escondido. O que não está no DOM ninguém acha com a
  busca do hub nem com o inspetor. Em `configuracoes.html` os cartões e
  sub-telas dos módulos novos são montados por JS (`cfgModsCartao`,
  `cfgModsVista`, `cfgModsLiberar`) só depois de `a1HasModule` responder
  exatamente `true`.
- `a1HasModule` devolve `null` quando o servidor não respondeu. **"Não consegui
  perguntar" não pode virar "não tem"** — por isso os testes de `ok !== true`
  são literais.

A licença é do cliente; a permissão é da pessoa. Por isso o catálogo de
permissões de um módulo entra nos Perfis para qualquer gestor assim que a
licença responde `true` (`perfisDisponiveis()` em Configurações), mesmo que
quem esteja olhando não configure o módulo. Módulo novo precisa entrar ali,
senão ninguém consegue liberar nada dele para um parceiro.

Quando um módulo é licenciado, **as configurações dele aparecem sozinhas** em
Configurações: é regra do dono, "tudo que for de configuração vai estar em um
único lugar". O workflow dos módulos **não** ganha cartão próprio — vira mais um
ícone dentro do Editor de Workflow.

### Disposição de unidades: as regras do estoque

- **Situação da unidade só muda por função** (`a1_unidade_reservar`,
  `a1_unidade_definir_status`, gatilho da venda), dentro do orquestrador. A
  guarda recusa PATCH em `status`/`versao` vindo da tela.
- **Toda escrita que muda situação manda a versão lida** (`p_versao_esperada`).
  Versão diferente é `versao_desatualizada`: alguém mexeu antes.
- **Uma reserva ativa por unidade** é índice único, não conferência da tela.
- **CPF vai só com dígitos.** A máscara é da tela.
- A edição do empreendimento pelo cadastro rápido **não regera** a lista de
  unidades quando já há fichas: regerar criaria fichas duplicadas.
- **Toda reserva leva a venda para a esteira** (`a1_reserva_criar_venda`).
  Sem situação inicial na Venda, a reserva é recusada antes de existir; reserva
  antiga sem venda ganha a venda por `a1_reserva_abrir_venda`.
- **Reserva pela pré-análise** só com selo `FIM_POSITIVO`
  (`a1_pa_pronta_para_reserva`); a conta escolhe em Regras da reserva se a
  reserva também pode começar direto pelo mapa (`origem_reserva`).
- **Selo de Leads vai pela função** (`a1_crm_definir_selo`), nunca no PATCH da
  etapa: pôr o selo tira o mesmo selo da outra etapa do funil na mesma
  transação. Funil sem a etapa `PRE_ANALISE` mantém o comportamento antigo
  (pré-análise de qualquer etapa).
- **Visita é da agenda de cada um**: a linha é gravada por
  `a1_crm_agendar_visita` (definer) porque a agenda só deixa cada pessoa gravar
  a própria linha. `lead_id`, não `caso_id`: `caso_id` abre o Repasse.

### Site público (links, contato, blog)

- **Conteúdo da plataforma não tem `tenant_id`** e só o superadmin escreve,
  com a chave de serviço (o mesmo desenho do Mural de Avisos). A chave pública
  lê só o que está ativo, dentro do prazo e publicado.
- **Texto do blog passa por `src/modules/site/markdown.js`**, que escapa tudo
  antes de reconhecer a marcação. Nunca jogar `conteudo` em `innerHTML` direto.
- **Endereço de link passa por `urlSegura()`** (`src/modules/site/dados.js`):
  só http(s), caminho do próprio site, `mailto:` e `tel:`. O banco também
  recusa (`a1_site_links_url_chk`).
- Rota nova do site entra em `vercel.json` **e** em `public/_redirects`, antes
  das rotas `/:slug/...`.

### Login do superadmin (autenticador + sa-proxy)

- **A chave de serviço não fica no navegador.** O superadmin entra com o código
  do app autenticador; `src/modules/sa/acesso.js` desvia todo `fetch` ao REST e
  ao Storage não público para a Edge Function `sa-proxy`, que repassa com a
  chave. Código novo do superadmin continua montando URL com `SA_URL` e
  `saHeaders()`: o desvio é transparente. **Nunca** chamar `/auth/v1` ou outra
  Edge Function a partir do superadmin esperando a chave de serviço: na sessão
  do autenticador o navegador só tem a chave pública, e a função só repassa
  `/rest/v1` e `/storage/v1`.
- Cabeçalho novo que o PostgREST/Storage precise tem de entrar em `REPASSA`
  (e no `Access-Control-Allow-Headers`) de `supabase/functions/sa-proxy/nucleo.mjs`.
- As funções `a1_sa_*` são só da `service_role`. Nunca dar `grant` a anon ou
  authenticated. O segredo e as sessões não têm política nenhuma, de propósito.
- A chave segue valendo como entrada de emergência (primeiro acesso, celular
  perdido, função fora do ar).

## Permissões e Perfis

`src/shared/auth/permissoes.js` é o catálogo. Cada entrada declara `chave`, `modulo`,
`rotulo`, `ajuda` e `lida_em` (onde a chave é consumida de verdade).

**A regra que sustenta o arquivo:** só entra chave que alguma tela ou alguma
política de fato **lê**. Caixa que não faz nada é pior que caixa ausente — a
ausente o gestor percebe, a que não faz nada ele acredita. Três chaves
(`ver_repasses`, `baixar_documentos`, `editar_perfil`) viveram anos no
formulário sem leitor nenhum, e foram removidas. `testes/t-perfis.js` lê o
projeto inteiro e reprova se alguma chave do catálogo ficar órfã.

Os formulários de gente (corretor, analista, correspondente) **montam as caixas
na hora de abrir**, a partir do catálogo, agrupadas por módulo e filtradas pela
licença do cliente. Liberou o módulo, as permissões dele aparecem sozinhas.

**Perfis** (`a1_perfis`): descrevem uma vez o que um tipo de gente pode fazer, e
as pessoas são vinculadas por `a1_partners.perfil_id`. Quem tem perfil segue
**só** o que o perfil diz — as marcas soltas do cadastro deixam de valer:

- No banco: `a1_perm` usa `coalesce(perfil.permissions, pessoa.permissions)`,
  com `left join ... and pf.ativo`.
- Na tela: `a1RefreshPartnerPerms()` faz a mesma resolução **num ponto só**, e
  por isso nenhum `hasPerm()` do sistema precisou mudar.
- **As duas precisam concordar.** Uma decide o que a tela mostra, a outra o que
  a API entrega — e é a segunda que protege. Perfil inativo devolve a pessoa às
  marcas próprias, nos dois lados.
- Salvar uma pessoa com perfil **preserva as marcas próprias dela por baixo**:
  se o perfil sair, ela volta ao que o gestor tinha marcado, não a uma cópia
  congelada do perfil.

## Convenções do front

- `esc()` em **tudo** que vem do banco e entra em `innerHTML`, inclusive nos
  `data-*` que levam o argumento de uma ação. Vem de
  `src/shared/utils/texto.js`; nenhuma tela declara o seu.
- Nada de `onclick`, `onchange`... no HTML: `data-acao` e registro em
  `acoes({...})`. As únicas exceções são o `onload="this.media='all'"` das
  fontes (roda antes de qualquer módulo) e o botão de imprimir de documento
  aberto noutra janela (lá não há delegação).
- Botão dentro de um cartão que já abre o mesmo item não precisa de ação
  própria: o clique sobe até o cartão. Ação dentro do cartão que faz OUTRA
  coisa chama `ev.stopPropagation()` (ver `waToSemAbrir` no CRM).
- `A1.buscarTudo()` para qualquer leitura que possa passar de 1.000 linhas. O
  PostgREST corta em 206 e quem só olha o corpo não percebe: o sistema mostra
  mil processos achando que são todos.
- Erro de banco não vira "Tente novamente". Traduza a mensagem (há
  `motivoDoErro(res)` como referência) — o gestor precisa saber **o que** fazer.
- Modais: `openModal`/`closeModal` por id, rodapé `.modal-ftr`. Cada página tem
  a sua cópia dessas funções; siga a da página em que está mexendo.
- Configurações é um roteador de sub-telas: `CFG_VIEWS` + `openCfgView(nome)` +
  `closeCfgView()`, no `hub.js`; o código de cada uma está em `telas/`. Cartão novo
  entra no grupo certo do hub, na busca **e em `enderecos.js`**, e abre por
  `irParaTela(nome)`, que grava o endereço.
- A paleta atual é azul `#3D5CC8`. (A marca é verde-azulada; ver Dívidas.)

## Testar — e por que os testes daqui são assim

Duas frentes, e **as duas rodam antes de qualquer entrega**:

```bash
npm test                    # build + 59 suítes de navegador (Chromium de verdade), contra o dist/
npm test -- t-perfis        # só as que casarem com o filtro

# Provas de banco, num Postgres descartável (rodar como usuário postgres):
PGPORT=5473 testes/sql/roda.sh      # hoje: 227 de segurança + 72 da Disposição + 61 da reserva pela PA + 20 do site
PGPORT=5473 testes/sql/prova-concorrencia.sh   # 8 reservas simultâneas da mesma unidade: 1 passa
```

A suíte de navegador **finge ser o Supabase** (`testes/fake.js`) e abre a página
real. Nenhuma requisição sai para a internet; nada encosta em dado de cliente.
A CI (`.github/workflows/ci.yml`) roda a suíte em todo push.

### A lição mais cara deste repositório: o teste é que mentia

Três vezes, um teste passava **codificando o comportamento errado como certo**:

1. O andaime gravava o id do parceiro direto na sessão — escondeu o defeito do
   `a1_ator()` que teria deixado todo corretor sem ver a própria carteira.
2. O banco de mentira não tinha a chave estrangeira — escondeu o 409 do
   "Acessar como".
3. O POST devolvia sempre `{id:'novo-1'}` — escondeu todo código que insere em
   lote e usa os ids de volta. A semeadura da esteira não ligava nada, **sem
   quebrar nada**, que é o pior jeito de falhar.

**Disciplina:** quando um defeito real aparece e o teste está verde, conserte o
andaime primeiro e veja o defeito surgir. Só então conserte o código.

E ao escrever asserção:

- **Confira conteúdo, não quantidade**, sempre que der. `count() === 2` apodrece;
  `inclui('Imob Alfa')` continua dizendo a verdade.
- **Prova fraca não é prova.** "Quem só tem Repasse não vê pré-análise" passava
  trivialmente porque a corretora do teste não tinha processo nenhum. Monte o
  cenário em que o teste *falharia* se o código estivesse errado.
- Toda suíte termina conferindo `window.__XSS === 0`. A base de teste tem
  `<img src=x onerror=...>` plantado em nome de cliente. Já pegou seis casos.
- Módulos novos nascem **sem licença** nos testes — é a situação de todo cliente
  hoje, e é isso que faz "nenhum cliente foi afetado" significar alguma coisa.
  Quem testa as telas novas pede: `abrir('pre-analise.html', {modulos:['PRE_ANALISE']})`.

### Revisor também erra

Achado de agente revisor (ou de qualquer um) **se reproduz antes de agir**. O
caminho que funciona: escrever a prova que falha sem a correção, aplicar a
correção, ver a prova passar. Duas brechas reais de RLS em produção foram
encontradas assim — e um "problema" apontado pela conferência não era problema
nenhum, era decisão do dono.

## Entregar

**O SQL é rodado à mão pelo dono, no editor do Supabase.** Não existe migração
automática. Então:

1. Um arquivo por assunto em `database/migrations/`, nomeado `AAAA-MM-DD_assunto.sql`.
2. Escrito para **rodar de novo sem problema** (`if not exists`,
   `create or replace`, `drop policy if exists`).
3. No topo, um bloco explicando **por que o arquivo existe** e o que ele
   **não** muda. No fim, como conferir.
4. Ao entregar, diga a **ordem exata** dos arquivos e o que cada um implica.

**Ordem de publicação importa.** Se a tela nova depende de coluna nova, a tela
**não sobe antes do SQL** — senão o salvamento quebra em produção. Segure a
publicação e avise.

Git:

- Desenvolva na branch designada da tarefa.
- **`main` é o que a Vercel serve** — publicar é levar o commit para `main`.
  Nunca leve para `main` o que ainda depende de SQL não rodado.
- Mensagem de commit em português, primeira linha curta e concreta, corpo
  explicando **por que** e o que foi provado. Nada de identificador de modelo em
  nada que vá para o repositório.

## Como escrever aqui

O código deste repositório é comentado em português explicando **o motivo**, não
o mecanismo. Comentário bom é o que registra a cicatriz: *"esta lista fica
desligada por padrão porque, quando entrou ligada, cinco suítes passaram a
falhar e as falhas viraram ruído"*. Comentário ruim repete o que a linha já diz.

Ao mexer num trecho, siga a densidade e o tom do que está em volta. E, quando
descobrir uma armadilha nova, **escreva-a onde a próxima pessoa vai tropeçar**,
não num documento separado.

## Dívidas conhecidas (não são bugs novos — são o mapa)

- **Reestruturação em fases** (decisão do dono, 28/10): 1) separação e Vite,
  2) fim das cópias e 3) módulos ES com ações por delegação estão feitas; falta
  4) tipos em JSDoc com checagem (`acoes.js` já tem `// @ts-check`). Durante a reestruturação a `main`
  fica congelada; correção urgente passa pelo Claude, que aplica nos dois lados.
- **A paleta é azul `#3D5CC8`**, não a verde-azulada da marca.
- **`docs/Manual-SIIMOB.pdf` está desatualizado** em relação aos módulos novos e
  aos Perfis.
