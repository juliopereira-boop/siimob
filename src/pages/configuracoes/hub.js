// ─── O hub: cartões, busca e a troca de tela ─────────────────────────────
// Cada tela mora em telas/, com a mesma pasta do endereço (enderecos.js).
// Cartão e tela de módulo só entram no DOM depois da licença confirmada.
import { segurancaAbrir } from '../../modules/acesso/equipe-config.js';
import { dispAbrirVista, dispMontarConfig } from '../../modules/disposicao/config-disposicao.js';
import { assinaturaCartaoCarregar } from '../../modules/integracoes/assinatura.js';
import { conectoresCarregar } from '../../modules/integracoes/conectores.js';
import { metaCarregarStatus } from '../../modules/integracoes/meta.js';
import { portaisCarregar } from '../../modules/integracoes/portais.js';
import { leadsCadAbrir, leadsMontarConfig } from '../../modules/leads/cadastros-leads.js';
import { roletaAbrir } from '../../modules/leads/roleta-config.js';
import { regrasPaAbrir, regrasPaMontar } from '../../modules/pre-analise/regras-pa.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { toast } from './base.js';
import { enderecoDaTela, telaDoEndereco } from './enderecos.js';
import { G } from './estado.js';
import { excDefAbrir } from './telas/exclusao-definitiva.js';
import { geralCarregarTela } from './telas/geral.js';
import { cfgIntegraCarregar } from './telas/integracoes/registro.js';
import { loadDespachantes } from './telas/parceiros/despachantes.js';
import { loadEmpreendimentos } from './telas/parceiros/empreendimentos.js';
import { loadImobs } from './telas/parceiros/imobiliarias.js';
import { loadRegionaisCfg } from './telas/parceiros/regionais.js';
import { cicloCarregar } from './telas/pre-analise/ciclo-de-distribuicao.js';
import { loadBancos } from './telas/repasse/bancos.js';
import { loadCartorios } from './telas/repasse/cartorios.js';
import { linkCompradorAbrir } from './telas/repasse/link-do-comprador.js';
import { loadSimples } from './telas/repasse/listas-simples.js';
import { loadAnalistas } from './telas/usuarios/analistas.js';
import { loadCoordenadores } from './telas/usuarios/coordenadores.js';
import { loadEmpresas, loadPartners } from './telas/usuarios/correspondentes.js';
import { loadCorretores } from './telas/usuarios/corretores.js';
import { loadGestores } from './telas/usuarios/gestores.js';
import { perfisCarregar } from './telas/usuarios/perfis.js';
import { loadPrecad } from './telas/usuarios/validacao-de-corretores.js';
import { loadChecklistItems } from './telas/workflow/checklist.js';
import { loadCommission } from './telas/workflow/comissao.js';
import { loadFlags } from './telas/workflow/flags.js';
import { initDocTypesView } from './telas/workflow/tipos-de-documento.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  cfgModsCartao,
  cfgModsVista,
  closeCfgView,
  filtrarHub,
  openCfgView
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirValidacaoCorretores: (el, ev) => {
    ev.preventDefault();
    irParaTela('precad');
  },
  closeCfgView: () => {
    closeCfgView();
    ROTA.ir('');
  },
  filtrarHub: el => filtrarHub(el.value),
  openCfgView: el => irParaTela(el.dataset.view)
});

// ── Config hub / sub-view navigation ──────────────────────────────────────────

export const CFG_VIEWS = [
  'geral',
  'perfis',
  'wf',
  'flags',
  'regionais',
  'empreendimentos',
  'imobiliarias',
  'doctypes',
  'checklist',
  'comissao',
  'analistas',
  'corretores',
  'precad',
  'gestores',
  'convenios',
  'modalidades',
  'coordenadores',
  'agencias',
  'correspondentes',
  'despachantes',
  'bancos',
  'cartorios',
  'link-comprador',
  'integracoes'
];

// Busca do hub: esconde card por card e some com o grupo que ficar vazio, para
// não sobrar título de seção sem nada embaixo.
function filtrarHub(termo) {
  const q = (termo || '').trim().toLowerCase();
  let achou = 0;
  document.querySelectorAll('#cfg-hub .cfg-grupo').forEach(grupo => {
    let visiveis = 0;
    grupo.querySelectorAll('.cfg-hub-card').forEach(card => {
      // Card escondido por regra (cadastro de gestor e importar base somem para
      // quem não é gestor) não entra na conta: contando, o grupo continuava
      // visível e vazio numa busca que só casasse com o texto dele.
      if (card.style.display === 'none') return;
      const txt = (card.textContent || '').toLowerCase();
      const bate = !q || txt.includes(q);
      card.classList.toggle('oculto', !bate);
      if (bate) visiveis++;
    });
    grupo.style.display = visiveis ? '' : 'none';
    achou += visiveis;
  });
  const vazio = document.getElementById('cfg-busca-vazio');
  if (vazio) vazio.style.display = achou ? 'none' : '';
}

// Analista de Crédito depende de módulo: sem Repasse e sem Pré-análise não há
// processo para ele analisar, e o cartão vira uma porta para um cadastro que
// não serve para nada neste cliente.
//
// Só tira do DOM quando as DUAS respostas chegaram NEGANDO. a1HasModule devolve
// null quando o servidor não respondeu, e "não consegui perguntar" não pode
// virar "não tem" — o cliente ficaria sem o cadastro por causa de uma rede ruim.
export function analistaCartaoConferir() {
  if (G.temRepasse !== false || G.temPAResp !== false) return;
  const card = document.getElementById('cfg-card-analistas');
  if (card) card.remove();
}
function analistaTemModulo() {
  return !(G.temRepasse === false && G.temPAResp === false);
}

// Cada tela tem o seu endereço (enderecos.js). Aqui mora a ponte: abrir pelo
// cartão grava o endereço; recarregar, voltar ou abrir um link abre a tela.
export const ROTA = criarRota('configuracoes', sub => abrirDoEndereco(sub));
// As perguntas de licença que ainda podem montar cartão e tela.
export const LICENCAS = [];

export function irParaTela(view) {
  if (openCfgView(view)) ROTA.ir(enderecoDaTela(view));
}

export function abrirDoEndereco(sub) {
  document.getElementById('cfg-abrindo').hidden = true;
  const view = telaDoEndereco(sub);
  if (!view) {
    closeCfgView();
    return;
  }
  // O endereço abre o que o hub oferece, e nada além: cartão que não existe ou
  // foi escondido para esta pessoa não vira tela só porque alguém digitou.
  const card = [...document.querySelectorAll('#cfg-hub [data-view]')].find(c => c.dataset.view === view);
  if (card && card.style.display !== 'none' && openCfgView(view)) return;
  closeCfgView();
  ROTA.trocar('');
  toast('Esta tela não está disponível para o seu acesso.', 'info');
}

/** Mostra a tela. Devolve false quando ela não pode ser aberta. */
function openCfgView(view) {
  // A busca do hub some com o cartão, mas o link direto continuaria abrindo a
  // tela. Quem fecha essa porta é aqui.
  if (view === 'analistas' && !analistaTemModulo()) {
    toast('O cadastro de analistas exige o módulo de Repasse ou de Pré-análise.', 'info');
    return false;
  }
  // Mesma porta para a Área de risco: a sub-tela só é montada para gestor, e
  // sem ela o roteador esconderia o hub e mostraria uma tela em branco — a
  // pessoa ficaria presa sem nem o botão de voltar.
  if (view === 'excdef' && !document.getElementById('cfg-view-excdef')) {
    toast('A exclusão definitiva é uma área de gestor.', 'info');
    return false;
  }
  document.getElementById('cfg-hub').style.display = 'none';
  CFG_VIEWS.forEach(v => {
    const el = document.getElementById(`cfg-view-${v}`);
    if (el) el.style.display = v === view ? '' : 'none';
  });
  // Cada cadastro de Leads carrega a propria lista ao abrir. Carregar as
  // catorze na entrada da tela seriam catorze consultas para mostrar nenhuma.
  if (view.startsWith('lead-') && typeof leadsCadAbrir === 'function') leadsCadAbrir(view.slice(5));
  // As quatro da Disposição só existem no DOM com a licença (cfgDispLiberar).
  if (view.startsWith('disp-')) dispAbrirVista(view);
  if (view === 'roleta') roletaAbrir();
  if (view === 'seguranca') segurancaAbrir();
  if (view === 'geral') geralCarregarTela();
  if (view === 'perfis') perfisCarregar();
  if (view === 'flags') loadFlags();
  if (view === 'regionais') loadRegionaisCfg();
  if (view === 'empreendimentos') loadEmpreendimentos();
  if (view === 'imobiliarias') loadImobs();
  if (view === 'doctypes') initDocTypesView();
  if (view === 'checklist') loadChecklistItems();
  if (view === 'comissao') loadCommission();
  if (view === 'analistas') loadAnalistas();
  if (view === 'corretores') loadCorretores();
  if (view === 'precad') loadPrecad();
  if (view === 'convenios') loadSimples('convenio');
  if (view === 'modalidades') loadSimples('modalidade');
  if (view === 'agencias') loadSimples('agencia');
  if (view === 'coordenadores') loadCoordenadores();
  if (view === 'gestores') loadGestores();
  if (view === 'correspondentes') {
    loadEmpresas();
    loadPartners();
  }
  if (view === 'despachantes') loadDespachantes();
  if (view === 'bancos') loadBancos();
  if (view === 'cartorios') loadCartorios();
  if (view === 'link-comprador') linkCompradorAbrir();
  if (view === 'integracoes') {
    metaCarregarStatus();
    conectoresCarregar();
    portaisCarregar();
    assinaturaCartaoCarregar();
  }
  if (view === 'ciclo-pa') cicloCarregar();
  // Telas dos módulos novos. Só existem no DOM (e em CFG_VIEWS) quando a
  // licença foi confirmada, então chegar aqui já significa que o cliente tem.
  if (view === 'integra') cfgIntegraCarregar();
  if (view === 'regras-pa') regrasPaAbrir();
  // Área de risco. Só existe no DOM para gestor e com pelo menos um módulo
  // licenciado; chegar aqui já significa as duas coisas.
  if (view === 'excdef') excDefAbrir();
  const titulo = document.querySelector(`#cfg-view-${view} .cfg-view-title`);
  document.title = `${titulo ? titulo.textContent.trim() : 'Configurações'} — SIIMOB`;
  return true;
}

function closeCfgView() {
  CFG_VIEWS.forEach(v => {
    const el = document.getElementById(`cfg-view-${v}`);
    if (el) el.style.display = 'none';
  });
  document.getElementById('cfg-hub').style.display = '';
  document.title = 'Configurações — SIIMOB';
}

// ═══ Configurações dos módulos novos (Pré-análise e Venda) ═══════════════
// A regra que manda em tudo o que vem abaixo: sem a licença, NADA disto existe.
// Não é tela escondida por CSS — o cartão e a sub-tela só são criados depois de
// a1HasModule responder exatamente `true`. Antes disso não há elemento no DOM,
// não há nome em CFG_VIEWS e não sai uma consulta sequer às tabelas do módulo.
//
// O editor em si é o mesmo que já roda no superadmin (renderEsteira), trazido
// para cá com quatro diferenças: fala com o token da sessão (A1) em vez da
// chave de serviço, o cliente é o da sessão em vez de um seletor, o módulo é
// fixo por tela (quem só tem Pré-análise não vê a palavra "Venda" num
// select) e não há DELETE. Esse último é grant, não RLS: a Pré-análise recebeu
// select/insert/update e a Venda ganhou delete, então um botão "Apagar"
// daria 403 numa tela e funcionaria na outra. Nas duas, remover é desmarcar
// "Ativa" — a coluna já existe nas quatro tabelas, as filas já buscam com
// ativo=is.true e a1_pa_transicionar já exige `and ativo`.

// `false` = ainda nao confirmado. cfgModsLiberar so age quando o valor e
// literalmente false: assim uma resposta que nao chegou nao vira "tem".
export const CFG_MOD_LIB = { PRE_ANALISE: false, COMERCIAL: false, crm: false, DISPOSICAO: false };

const CFG_ICONE_FLUXO = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="STROKE" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>`;
const CFG_ICONE_INTEGRA = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#C87E12" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`;
const CFG_ICONE_CICLO = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0E8C7F" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 7h-5V2"/><path d="M4 17h5v5"/><path d="M5.1 9A8 8 0 0 1 18 5l2 2"/><path d="M18.9 15A8 8 0 0 1 6 19l-2-2"/></svg>`;

// Cria o cartão no hub. Vai para dentro de um grupo que já existe — o dono
// quer todos os workflows do cliente no mesmo bloco, e grupo criado por
// licença seria reexibido pela busca (filtrarHub só mexe na classe .oculto).
export function cfgModsCartao(def) {
  const grade = document.getElementById(def.grade);
  if (!grade || document.getElementById(def.id)) return;
  const el = document.createElement('div');
  el.className = 'cfg-hub-card';
  el.id = def.id;
  el.setAttribute('data-modulo', def.modulo);
  el.dataset.view = def.view;
  el.addEventListener('click', () => irParaTela(def.view));
  el.innerHTML = `<div class="cfg-hub-icon" style="background:${def.fundo}">${def.icone}</div>
                  <div class="cfg-card-label">${esc(def.rotulo)}</div>`;
  grade.appendChild(el);
}

// Cria a sub-tela e a registra no roteador. Sem entrar em CFG_VIEWS,
// closeCfgView() não a esconderia e ela ficaria empilhada por cima do hub.
export function cfgModsVista(nome, titulo, corpoHtml) {
  const host = document.getElementById('cfg-mods-views');
  if (!host || document.getElementById('cfg-view-' + nome)) return;
  const el = document.createElement('div');
  el.id = 'cfg-view-' + nome;
  el.style.display = 'none';
  el.innerHTML = `
    <div class="cfg-view-hdr">
      <button class="cfg-back-btn" data-acao="closeCfgView">← Configurações</button>
      <div class="cfg-view-title">${esc(titulo)}</div>
    </div>${corpoHtml}`;
  host.appendChild(el);
  if (!CFG_VIEWS.includes(nome)) CFG_VIEWS.push(nome);
}

// Os cartões e as sub-telas são do módulo; daqui vão só as peças do hub, por
// parâmetro, para o módulo não depender de global de Configurações.
export function cfgDispLiberar() {
  if (CFG_MOD_LIB.DISPOSICAO !== false) return;
  CFG_MOD_LIB.DISPOSICAO = true;
  dispMontarConfig({ cartao: cfgModsCartao, vista: cfgModsVista, toast, abrirVista: irParaTela });
}

export function cfgModsLiberar(mod) {
  if (G.user.role === 'partner') return;
  if (CFG_MOD_LIB[mod] !== false) return;
  CFG_MOD_LIB[mod] = true;

  if (mod === 'PRE_ANALISE') {
    // O terceiro módulo dos tipos de documento nasce escondido no HTML.
    // As permissões de Pré-análise não precisam mais deste empurrão: as caixas
    // dos cadastros são montadas na hora de abrir, a partir do catálogo, e
    // perfisDisponiveis() já lê G.temPA.
    ['dt-mod-PRE_ANALISE'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = '';
    });
    cfgModsCartao({
      id: 'cfg-card-ciclo-pa',
      modulo: 'PRE_ANALISE',
      grade: 'cfg-cards-workflow',
      view: 'ciclo-pa',
      rotulo: 'Ciclo de Distribuição',
      fundo: '#dff5f1',
      icone: CFG_ICONE_CICLO
    });
    cfgModsVista(
      'ciclo-pa',
      'Pré-análise — Ciclo de Distribuição',
      `
      <div class="cfg-explica" style="max-width:900px">
        Distribui cada nova pré-análise pela hierarquia Empresa Correspondente → Usuário Correspondente → Analista.
        Com o ciclo ativo, esses responsáveis são definidos pelo banco e não podem ser escolhidos no cadastro.
      </div>
      <div id="ciclo-pa-corpo"></div>`
    );
    // Regras da pré-análise: o que o cadastro exige (corretor, analista,
    // unidade...). Só o gestor grava; a política de a1_pa_regras confere.
    if (G.user.role === 'owner' || G.user.role === 'admin')
      regrasPaMontar({ cartao: cfgModsCartao, vista: cfgModsVista, toast });
    // O workflow NÃO ganha cartão próprio. O dono foi claro: "quando eu clico em
    // editor de workflow, deve aparecer os ícones do workflow de cada módulo".
    // Dois cartões separados eram dois editores para a mesma coisa, e um deles
    // era uma tabela enquanto o outro era um quadro. Agora é o mesmo quadro do
    // Repasse, e os módulos são botões dentro dele.
  }

  // Leads: as listas do funil viram cartões aqui. Estavam numa aba dentro do
  // próprio CRM, e configuração em dois lugares é o gestor procurando em um e
  // achando no outro. As seis que Configurações JÁ TEM com outro nome
  // (corretores, imobiliárias, empreendimentos, bancos, regiões, tipos de
  // imóvel) ficaram de fora de propósito — o motivo está em src/modules/leads/cadastros-leads.js.
  if (mod === 'crm' && typeof leadsMontarConfig === 'function') leadsMontarConfig();

  // Registro de integrações: a política a1_integra_eventos_ler exige só
  // a1_e_gestor(), sem porta de módulo. Quem tem de fechar essa porta é a tela
  // — por isso o cartão só nasce com pelo menos um dos dois módulos ligados.
  cfgModsCartao({
    id: 'cfg-card-integra',
    modulo: 'PRE_ANALISE,COMERCIAL',
    grade: 'cfg-cards-ferramentas',
    view: 'integra',
    rotulo: 'Registro de integrações',
    fundo: '#fef3c7',
    icone: CFG_ICONE_INTEGRA
  });
  cfgModsVista(
    'integra',
    'Registro de integrações',
    `
    <div class="cfg-explica">
      Cada vez que uma transição dispara uma ação entre módulos, o resultado fica registrado aqui.
      É onde está escrito por que uma pré-análise aprovada não virou Venda — o motivo costuma
      apontar de volta para um ajuste no workflow.
    </div>
    <div id="integra-corpo"></div>`
  );
}
