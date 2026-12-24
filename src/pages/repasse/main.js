import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { a1GeralCarregar } from '../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../shared/api/config.js';
import {
  a1HasModule,
  a1RefreshPartnerPerms,
  a1RequireAuth,
  a1RequireModule,
  a1StartHeartbeat
} from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import {
  A1_ORDEM_PAINEIS,
  a1DashboardsDoCliente,
  a1MontarShell,
  a1PodeVerAlgumDashboard,
  a1PodeVerDashboardModulo,
  a1RotuloPapel
} from '../../shared/ui/modulo-shell.js';
import { expor, exporVariavel } from '../../shared/utils/expor.js';
import { closeModal, gravarEmLotes } from './base.js';
import { VOLTA_RECENTE_MS, applyPartnerRestrictions, buscarDados, carregadoEm, loadData } from './dados.js';
import { G, PAINEL_DO_REPASSE, VISTA } from './estado.js';
import { aplicarBotaoNovoRepasse, empresaDoCorrespondente, hasPerm, semAcessoAoRepasse } from './regras.js';
import { loadEmpresas } from './telas/cadastros/correspondentes.js';
import { loadFlags } from './telas/cadastros/flags.js';
import { CFG_VIEWS, closeCfgView } from './telas/cadastros/hub.js';
import { montarSeletorPainel, renderDashboard } from './telas/dashboard.js';
import { iniciarFiltros, pintarContadorFiltros } from './telas/filtros.js';
import { handlePdfFile, pdfZone } from './telas/importar-pdf.js';
import { renderList } from './telas/listagem.js';
import { closeFluxo } from './telas/processo/fluxo.js';
import { abrirDoEndereco } from './telas/processo/processo.js';
import { moveCard, redesenharSeSujo, renderKanban, renderPipeline } from './telas/quadro.js';
// Telas que ninguém chama pelo nome: carregam para registrar as próprias ações.
import './telas/perfil.js';
import './telas/feedback.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  switchTab,
  switchView
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  marcarOpcao: el => {
    const caixa = el.closest('label');
    caixa.style.borderColor = el.checked ? caixa.dataset.cor : 'var(--border)';
    caixa.style.background = el.checked ? el.dataset.fundo : '#F4F6F4';
  },
  moverPeloFluxo: el => {
    moveCard(el.dataset.caseId, el.dataset.stageId);
    closeFluxo();
  },
  realcarBorda: el => {
    el.style.borderColor = el.dataset.cor;
  },
  saiuDaColuna: el => el.classList.remove('drag-over'),
  soltarBorda: el => {
    el.style.borderColor = 'var(--border)';
  },
  soltarBordaDaOpcao: el => {
    el.style.borderColor = el.querySelector('input').checked ? el.dataset.cor : 'var(--border)';
  },
  soltouCartao: el => el.classList.remove('dragging')
});

exporVariavel('CFG_VIEWS', () => CFG_VIEWS);
exporVariavel('G', () => G);
G.currentView = VISTA === 'listagem' ? 'listagem' : 'andamento';
function applyCustomLogo() {
  const logo = localStorage.getItem('a1_platform_logo');
  if (!logo) return;
  document.querySelectorAll('.hdr-logo svg, .left-logo svg, .auth-logo svg, .sa-logo svg').forEach(svg => {
    const img = document.createElement('img');
    img.src = logo;
    img.style.cssText = 'height:26px;width:auto;object-fit:contain;flex-shrink:0';
    svg.replaceWith(img);
  });
}

async function init() {
  applyCustomLogo();
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  // Permissões vêm do banco a cada carregamento (o localStorage guarda só o
  // retrato do login). Sem isso, mudança de permissão feita pelo gestor só
  // valia depois do usuário deslogar e logar de novo.
  // As duas leituras que decidem o botão de criar saem JUNTAS: a permissão da
  // pessoa e a regra-mãe do cliente. Em série seriam duas idas ao servidor antes
  // de qualquer pixel. A licença e o cadastro do cliente vão na mesma onda: cada
  // ida custa ~130 ms de viagem, e nenhuma depende da outra.
  a1HasModule('repasse');
  const _tenantP = fetch(
    `${A1.rest('a1_tenants')}?id=eq.${G.user.tenant_id}&select=id,tipo_cliente,max_users`,
    { headers: A1.headers() }
  )
    .then(r => r.json())
    .then(a => a[0] || {})
    .catch(() => ({}));
  const [_permsDoBanco, _geral] = await Promise.all([a1RefreshPartnerPerms(), a1GeralCarregar()]);
  G.user = A1.user || G.user;
  G.geral = _geral;
  // Gestor não passa por essa consulta; para ele a permissão é sempre certa.
  G.permsConfirmadas = G.user.role !== 'partner' || !!_permsDoBanco;
  // Revelado aqui, e não em applyPartnerRestrictions(): lá é depois do
  // loadData() inteiro, e quem PODE criar ficaria segundos sem o botão.
  aplicarBotaoNovoRepasse();
  try {
    await a1RequireModule('repasse');
  } catch {
    return;
  }
  G.slug = A1.slug;
  if (VISTA === 'dashboard') {
    // Calculado antes de carregar quaisquer cards: assim um painel não autorizado
    // nunca é desenhado por um instante enquanto a permissão chega do servidor.
    const _dashLicencas = await a1DashboardsDoCliente();
    G.dashboardsPermitidos = A1_ORDEM_PAINEIS.filter(m => a1PodeVerDashboardModulo(G.user, m, _dashLicencas));
    G.permiteDashboard = a1PodeVerAlgumDashboard(G.user, _dashLicencas);
  }

  // O rótulo sai de src/shared/ui/modulo-shell.js, o mesmo que a Pré-análise e a Venda
  // usam. Aqui havia uma cópia que chamava de "Correspondente" todo parceiro
  // que não fosse despachante — o corretor aparecia com o papel de outra pessoa.
  const roleLabel = a1RotuloPapel(G.user);
  // O cabeçalho é montado por src/shared/ui/modulo-shell.js: marca, busca, abas de módulo
  // e a sub-barra desta tela. Seis telas tinham a sua cópia da mesma barra, com
  // o mesmo CSS repetido; a correção numa delas nunca chegava nas outras.
  if (PAINEL_DO_REPASSE) {
    await a1MontarShell(document.getElementById('sb-casco'), {
      ativo: 'repasse',
      vista: 'dashboard',
      perfil: true,
      // Quem não pode ver o dashboard do Repasse não recebe o item (a tela mostra o aviso).
      sub: [
        ...((G.dashboardsPermitidos || []).includes('repasse')
          ? [{ rot: 'Dashboard do Repasse', href: `/${G.slug}/repasse`, ativo: true }]
          : []),
        { rot: 'Andamento', href: `/${G.slug}/repasse/andamento` },
        { rot: 'Listagem', href: `/${G.slug}/repasse/listagem` }
      ]
    });
  } else if (VISTA === 'dashboard') {
    const _subDashboard = [];
    if (G.permiteDashboard) _subDashboard.push({ rot: 'Dashboard', href: `/${G.slug}/repasse`, ativo: true });
    _subDashboard.push(
      { rot: 'Andamento', href: `/${G.slug}/repasse/andamento` },
      { rot: 'Listagem', href: `/${G.slug}/repasse/listagem` }
    );
    await a1MontarShell(document.getElementById('sb-casco'), {
      ativo: 'geral',
      vista: 'dashboard',
      perfil: true,
      sub: _subDashboard
    });
  } else {
    await a1MontarShell(document.getElementById('sb-casco'), {
      ativo: 'repasse',
      vista: VISTA,
      perfil: true,
      sub: [
        { rot: 'Dashboard do Repasse', href: `/${G.slug}/repasse` },
        { rot: 'Andamento', href: `/${G.slug}/repasse/andamento`, ativo: VISTA === 'andamento' },
        { rot: 'Listagem', href: `/${G.slug}/repasse/listagem`, ativo: VISTA === 'listagem' }
      ]
    });
  }
  // Os links do editor de esteira ficam DENTRO desta tela, não na barra.
  [
    ['link-wf', 'repasse'],
    ['link-wf-groups', 'repasse'],
    ['link-wf-rg', 'registro']
  ].forEach(([id, mod]) => {
    const el = document.getElementById(id);
    if (el) el.href = `/${G.slug}/workflow/${mod}`;
  });

  // Item 1: esconde itens exclusivos do gestor ANTES de qualquer await (evita o "flash" p/ o usuário correspondente)
  // Item 2: mostra o ícone de perfil para o usuário correspondente
  if (G.user.role === 'partner') {
    ['link-config', 'link-wf', 'link-wf-groups', 'tab-registro-group'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
    const _bp = document.getElementById('btn-profile');
    if (_bp) _bp.style.display = '';
    // 'ver_repasses' é o degrau mais básico do módulo: sem ele o Repasse não
    // abre. Nenhum cadastro antigo tem a chave, e por isso hasPerm() a trata
    // como liberada quando ausente — quem tranca é a marca explícita, nunca a
    // omissão. Tem de vir ANTES de desenhar qualquer coisa: aviso que aparece
    // depois do quadro é o quadro tendo sido mostrado.
    if (!hasPerm('ver_repasses')) {
      semAcessoAoRepasse();
      return;
    }
    // A chave global `ver_dashboard` foi APOSENTADA: 2026-09-13_migra_dashboard_por_modulo
    // separou o dashboard por módulo e APAGA essa chave de todas as linhas. Como
    // hasPerm() trata ausente como false nestas telas, continuar perguntando por
    // ela tirava o Dashboard de TODO parceiro depois do SQL rodar — inclusive de
    // quem foi migrado para ver_dashboard_repasse:true. É a dívida da triplicação
    // mordendo: repasse.html foi atualizado e estas duas cópias ficaram para trás.
    if (!hasPerm('ver_dashboard_repasse')) {
      const _dl = document.getElementById('link-dashboard');
      if (_dl) _dl.style.display = 'none';
    }
  }
  // No Dashboard, quem não tem painel nenhum recebe o aviso, e nada mais é
  // carregado. Acesso direto não redireciona nem começa a carregar cartões para
  // depois voltar: o menu já nasceu sem a opção e a URL forçada recebe um estado
  // estável. RLS continua sendo a barreira dos dados no servidor.
  if (VISTA === 'dashboard' && !G.permiteDashboard) {
    const _dash = document.getElementById('tab-dashboard');
    _dash.innerHTML = `<div class="empty-state" role="alert" style="margin:2rem auto;max-width:640px">
      <div style="font-size:2rem;margin-bottom:.65rem" aria-hidden="true">🔒</div>
      <b>Você não possui permissão para acessar este recurso.</b>
      <div style="margin-top:.4rem;color:var(--t3)">Peça ao gestor a permissão de dashboard do módulo.</div>
    </div>`;
    _dash.style.display = '';
    a1StartHeartbeat('repasse');
    perfilDoEndereco();
    return;
  }

  // A área da vista aparece já aqui, vazia e com "Carregando", em vez de
  // esperar a carga inteira. É depois das travas de parceiro acima de
  // propósito: quem não tem acesso já saiu, e o botão de novo repasse já
  // obedece à permissão antes de ficar à vista.
  aplicarBotaoNovoRepasse();
  if (VISTA === 'dashboard') document.getElementById('tab-dashboard').style.display = '';
  else switchView(VISTA);

  // Daqui para baixo a pessoa já pode ver o módulo (licença e permissão
  // conferidas): os processos começam a vir agora, enquanto o resto do preparo
  // roda. Só a LEITURA adianta; nada é desenhado nem gravado antes de loadData().
  const _dados = buscarDados();
  const _empresaP = empresaDoCorrespondente();

  // tenant já iniciado em paralelo lá em cima
  G.tenant = await _tenantP;

  // Cliente do tipo Correspondente: existe UMA única correspondente (limite=1). Todo
  // processo é vinculado a ela e o seletor de correspondente é ocultado no sistema.
  G.isCorrTenant = G.tenant && G.tenant.tipo_cliente === 'correspondente_bancario';
  if (G.isCorrTenant) {
    if (!G.empresasLoaded) {
      try {
        await loadEmpresas();
      } catch {}
    }
    G.fixedCorr =
      (Array.isArray(G.empresas) && G.empresas[0] && G.empresas[0].name) || G.user.tenant_name || '';
    const _fp = document.getElementById('f-parceiro');
    if (_fp) _fp.style.display = 'none';
    const _np = document.getElementById('n-partner-group');
    if (_np) _np.style.display = 'none';
  }

  await _empresaP;

  // A licença do Registro acende a aba e a seção dele. Perguntar direto à RPC e
  // testar `!!ok` acendia também quando o banco respondia um ERRO: o objeto do
  // erro é "verdadeiro", e quem não comprou o módulo via a aba.
  a1HasModule('registro')
    .then(ok => {
      const tem = ok === true;
      G.hasRegistro = tem;
      const _dtReg = document.getElementById('dt-mod-registro');
      if (_dtReg) _dtReg.style.display = tem ? '' : 'none';
      if (!tem) return;
      const tabEl = document.getElementById('tab-registro-group');
      if (tabEl) tabEl.style.display = '';
      const cfgEl = document.getElementById('cfg-section-registro');
      if (cfgEl) cfgEl.style.display = '';
    })
    .catch(() => {});

  // Módulos novos: a aba só aparece com a licença liberada. A pergunta vai ao
  // servidor; a resposta não é guardada em lugar nenhum que o usuário alcance,
  // e o acesso real aos dados continua barrado por RLS mesmo que alguém force
  // o link na barra de endereço.
  ['PRE_ANALISE', 'COMERCIAL'].forEach(mod => {
    a1HasModule(mod)
      .then(ok => {
        if (ok !== true) return;
        // O menu Andamento/Listagem e o mesmo que Repasse e Registro ja tinham.
        // Sem ele, o modulo novo era um link plano no meio de abas com submenu:
        // a Listagem so se alcancava entrando no Andamento primeiro.
        const alvo = mod === 'PRE_ANALISE' ? 'pre-analise' : 'comercial';
        const pre = mod === 'PRE_ANALISE' ? 'pa' : 'co';
        const base = `/${G.slug}/${alvo}`;
        const grupo = document.getElementById('grupo-' + alvo);
        const liga = (id, href) => {
          const e = document.getElementById(id);
          if (e) e.href = href;
        };
        liga('link-' + alvo, base);
        liga(`link-${pre}-andamento`, base);
        liga(`link-${pre}-listagem`, `${base}-listagem`);
        if (grupo) grupo.style.display = '';
      })
      .catch(() => {});
  });

  await loadData(_dados);
  if (G.isCorrTenant && G.fixedCorr) {
    const _un = G.cases.filter(c => !c.partner_name);
    for (const c of _un) c.partner_name = G.fixedCorr;
    if (_un.length) {
      const _ids = _un.map(c => c.id).filter(Boolean);
      gravarEmLotes(_ids, { partner_name: G.fixedCorr });
    }
  }
  applyPartnerRestrictions();
  if (VISTA === 'dashboard') {
    // O painel de Repasse só é renderizado quando está explicitamente permitido.
    // Os painéis de Pré-análise/Venda são montados por montarSeletorPainel().
    if (G.dashboardsPermitidos.includes('repasse')) renderDashboard();
    await montarSeletorPainel();
    renderPipeline();
    renderList();
    loadFlags();
    a1StartHeartbeat('repasse');

    // Endereços antigos (?view=, ?tab=config) continuam levando ao lugar certo.
    const _params = new URLSearchParams(location.search);
    const _view = _params.get('view');
    if (_params.get('tab') === 'config') window.location.replace(`/${G.slug}/configuracoes`);
    else if (_view === 'andamento' || _view === 'listagem')
      window.location.replace(`/${G.slug}/repasse/${_view}`);
    return;
  }
  renderPipeline();
  renderList();
  loadFlags();
  document.getElementById('tab-dashboard').style.display = 'none';
  document.getElementById('tab-repasse').style.display = '';
  document.getElementById('tab-config').style.display = 'none';
  G.activeTab = 'repasse';
  switchView(VISTA);
  a1StartHeartbeat(VISTA);
  perfilDoEndereco();
  abrirDoEndereco();
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────
function gotoRegistro(view) {
  window.location.href = `/${G.slug}/registro${view === 'listagem' ? '/listagem' : ''}`;
}

function switchTab(tab, el) {
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  // Nem todo chamador tem o botão em mãos (switchView passa null quando a aba
  // não está na tela). Sem esta guarda, a troca de visão morria aqui.
  if (el && el.classList) el.classList.add('active');
  ['dashboard', 'repasse', 'config'].forEach(
    t => (document.getElementById('tab-' + t).style.display = t === tab ? '' : 'none')
  );
  // A aba do Repasse tem duas vistas, e as duas nascem escondidas (quem decide é
  // a rota). Entrar na aba mostra a vista atual; sem isso, a aba abria vazia.
  if (tab === 'repasse') {
    const v = G.currentView === 'listagem' ? 'listagem' : 'andamento';
    document.getElementById('view-andamento').style.display = v === 'andamento' ? '' : 'none';
    document.getElementById('view-listagem').style.display = v === 'listagem' ? '' : 'none';
  }
  const prev = G.activeTab;
  G.activeTab = tab;
  if (tab === 'repasse') redesenharSeSujo();
  if (tab === 'config') closeCfgView(); // always return to hub when entering config
  if ((tab === 'dashboard' || tab === 'repasse') && prev === 'config') {
    loadData().then(() => {
      renderDashboard();
      renderPipeline();
      renderList();
    });
  }
}

function switchView(view) {
  G.currentView = view;
  document.querySelectorAll('.dd-item').forEach(d => d.classList.remove('active'));
  document.querySelectorAll('.dd-item').forEach(d => {
    if (d.textContent.toLowerCase().includes(view)) d.classList.add('active');
  });
  document.getElementById('view-andamento').style.display = view === 'andamento' ? '' : 'none';
  document.getElementById('view-listagem').style.display = view === 'listagem' ? '' : 'none';
  document.getElementById('view-label').textContent = view === 'andamento' ? 'Andamento' : 'Listagem';
  // O relatório em planilha exporta a lista filtrada: o botão é da Listagem.
  const _exp = document.getElementById('btn-exportar');
  if (_exp) _exp.style.display = view === 'listagem' ? '' : 'none';
  document.title = (view === 'andamento' ? 'Andamento' : 'Listagem') + ' — SIIMOB';
  redesenharSeSujo();

  // Make sure we're on the repasse tab
  if (G.activeTab !== 'repasse') {
    const repasseBtn = document.getElementById('tab-repasse-btn');
    switchTab('repasse', repasseBtn);
  }
}
// "Meu cadastro" clicado noutro módulo chega aqui e já abre a janela.
function perfilDoEndereco() {
  if (!new URLSearchParams(location.search).get('perfil')) return;
  history.replaceState(null, '', location.pathname);
  window.openProfile();
}

document.addEventListener('DOMContentLoaded', iniciarFiltros);

// ─── Filter events ────────────────────────────────────────────────────────────
document.addEventListener('input', e => {
  if (e.target.id === 'f-search') {
    G.filters.search = e.target.value;
    // Cada tecla refazia o quadro inteiro; agora espera a pessoa parar de digitar.
    clearTimeout(G._buscaTimer);
    G._buscaTimer = setTimeout(() => {
      renderKanban();
      renderList();
      pintarContadorFiltros();
    }, 180);
  }
});
document.addEventListener('change', e => {
  if (e.target.id === 'f-empr') {
    G.filters.empr = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-parceiro') {
    G.filters.parceiro = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-re') {
    G.filters.re = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-analista') {
    G.filters.analista = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-corretor') {
    G.filters.corretor = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-convenio') {
    G.filters.convenio = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-agencia') {
    G.filters.agencia = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-coordenador') {
    G.filters.coordenador = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-modalidade') {
    G.filters.modalidade = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-usuario') {
    G.filters.usuario = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'f-entrevista') {
    G.filters.entrevista = e.target.value;
    renderKanban();
    renderList();
  }
  if (e.target.id === 'tbl-stage-filter') renderList();
  if (/^f-/.test(e.target.id)) pintarContadorFiltros();
});
pdfZone.addEventListener('dragover', e => {
  e.preventDefault();
  pdfZone.classList.add('drag-over');
});
pdfZone.addEventListener('dragleave', () => pdfZone.classList.remove('drag-over'));
pdfZone.addEventListener('drop', e => {
  e.preventDefault();
  pdfZone.classList.remove('drag-over');
  handlePdfFile(e.dataTransfer.files[0]);
});

document.querySelectorAll('.modal-bg').forEach(bg =>
  bg.addEventListener('click', e => {
    if (e.target === bg) closeModal(bg.id);
  })
);

// ── Arrastar o pipeline (pan): clicar+arrastar no fundo do quadro move o kanban ──
// (não interfere no arrastar de cartões — se o clique começa sobre um .k-card, ignora)
(function initKanbanPan() {
  const board = document.getElementById('kanban-board');
  if (!board) return;
  let panning = false,
    sx = 0,
    sy = 0,
    sl = 0,
    sty = 0;
  board.addEventListener('mousedown', e => {
    const isRight = e.button === 2; // botão direito: arrasta SEMPRE (até sobre o cartão)
    if (!isRight && e.button !== 0) return;
    if (!isRight && e.target.closest('.k-card')) return; // esquerdo sobre cartão = arrasta o cartão
    // Clique na barra de rolagem da coluna: deixa o navegador rolar, não pana.
    const _cb = e.target.closest('.k-col-body');
    if (_cb && e.offsetX > _cb.clientWidth) return;
    panning = true;
    sx = e.pageX;
    sy = e.pageY;
    sl = board.scrollLeft;
    sty = window.scrollY;
    board.classList.add('panning');
    e.preventDefault();
  });
  board.addEventListener('contextmenu', e => e.preventDefault()); // evita o menu do botão direito ao arrastar
  window.addEventListener('mousemove', e => {
    if (!panning) return;
    board.scrollLeft = sl - (e.pageX - sx);
    window.scrollTo(window.scrollX, sty - (e.pageY - sy));
  });
  const end = () => {
    if (panning) {
      panning = false;
      board.classList.remove('panning');
    }
  };
  window.addEventListener('mouseup', end);
  window.addEventListener('mouseleave', end);
})();

init();

// Volta para a aba do navegador: busca de novo (alguém pode ter mexido em outra
// aba, no workflow, no celular), mas a tela fica como a pessoa deixou. Só se
// redesenha o que mudou de fato, e com a rolagem devolvida ao lugar.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !G.user) return;
  if (Date.now() - carregadoEm < VOLTA_RECENTE_MS) return;
  const antes = A1.impressaoTela(G.cases, G.stages);
  loadData().then(() => {
    if (A1.impressaoTela(G.cases, G.stages) === antes) return;
    const rol = A1.fotoRolagem();
    if (G.activeTab === 'dashboard') renderDashboard();
    else {
      renderPipeline();
      renderList();
    }
    A1.voltarRolagem(rol);
  });
});
