import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { A1 } from '../../shared/api/config.js';
import { a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { expor, exporVariavel } from '../../shared/utils/expor.js';
import { cor } from '../../shared/utils/texto.js';
import { closeModal } from './base.js';
import {
  VOLTA_RECENTE_MS,
  avisarLeitura,
  buscarDados,
  carregadoEm,
  loadData,
  popularFiltros
} from './dados.js';
import { G, VISTA } from './estado.js';
import { desenharVistas, renderDashboard } from './telas/dashboard.js';
import { renderConfigStages } from './telas/etapas.js';
import { renderList } from './telas/listagem.js';
import { openCase } from './telas/processo.js';
import { renderKanban } from './telas/quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  cor,
  switchTab
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  copiarCpf: (el, ev) => {
    ev.stopPropagation();
    navigator.clipboard?.writeText(el.dataset.cpf);
  },
  switchTab: () => switchTab('config', null)
});

exporVariavel('G', () => G);

// ─── Init ──────────────────────────────────────────────────────────────────────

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
  // SEM await, a promessa não era esperada e o catch nunca pegava nada: a tela
  // seguia e pedia a1_cases mesmo para cliente sem a licença do Registro. A
  // regra da casa é que o módulo sem licença não chega nem a existir na tela.
  try {
    await a1RequireModule('registro');
  } catch {
    return;
  }
  G.slug = A1.slug;
  // Licença conferida: a leitura já sai, enquanto o cabeçalho é montado.
  const _dados = buscarDados();

  // O cabeçalho é montado por src/shared/ui/modulo-shell.js: marca, busca, abas de módulo
  // e a sub-barra desta tela. Seis telas tinham a sua cópia da mesma barra, com
  // o mesmo CSS repetido; a correção numa delas nunca chegava nas outras.
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'registro',
    vista: VISTA === 'lista' ? 'listagem' : 'andamento',
    sub: [
      { rot: 'Andamento', href: `/${G.slug}/registro`, ativo: VISTA === 'kanban' },
      { rot: 'Listagem', href: `/${G.slug}/registro/listagem`, ativo: VISTA === 'lista' }
    ]
  });
  document.title = VISTA === 'lista' ? 'Registro — Listagem — SIIMOB' : 'Registro — SIIMOB';
  // Os links do editor de esteira ficam DENTRO desta tela, não na barra.
  [
    ['link-wf', 'repasse'],
    ['link-wf-groups', 'repasse'],
    ['link-wf-rg', 'registro']
  ].forEach(([id, mod]) => {
    const el = document.getElementById(id);
    if (el) el.href = `/${G.slug}/workflow/${mod}`;
  });

  // A vista certa aparece já aqui, antes da carga. O painel nascia visível e
  // ficava na frente durante toda a carga: o mesmo "flash" do Repasse.
  document.getElementById(VISTA === 'lista' ? 'tab-lista' : 'tab-kanban').style.display = '';

  await loadData(_dados);
  // Os filtros pertencem à carga, não à aba: quem entra direto no quadro ou na
  // listagem tem de encontrá-los prontos.
  popularFiltros();
  if (!avisarLeitura()) desenharVistas();
  const tabDash = document.getElementById('tab-dashboard');
  if (tabDash) tabDash.style.display = 'none';
  document.getElementById('tab-kanban').style.display = VISTA === 'kanban' ? '' : 'none';
  document.getElementById('tab-lista').style.display = VISTA === 'lista' ? '' : 'none';
  a1StartHeartbeat(VISTA === 'lista' ? 'registro-listagem' : 'registro');
  // A paleta (Ctrl+K) leva ao processo por ?abrir=<id>.
  const _abrir = new URLSearchParams(location.search).get('abrir');
  if (_abrir) openCase(_abrir);

  // Volta para a aba do navegador: busca de novo (alguém pode ter mexido em outra
  // aba, no workflow, no celular), mas a tela fica como a pessoa deixou. Antes,
  // cada volta redesenhava tudo: a etapa escolhida voltava para "Todas" e o quadro
  // e a lista voltavam para o começo (THE CRED, 27/10). Agora só se redesenha o que
  // mudou de fato, e com a rolagem devolvida ao lugar.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - carregadoEm < VOLTA_RECENTE_MS) return;
    const antes = A1.impressaoTela(G.cases, G.stages);
    loadData().then(() => {
      if (A1.impressaoTela(G.cases, G.stages) === antes) return;
      const rol = A1.fotoRolagem();
      desenharVistas();
      A1.voltarRolagem(rol);
    });
  });
}

// ─── Tabs ─────────────────────────────────────────────────────────────────────
const TABS = ['dashboard', 'kanban', 'lista', 'config'];
function switchTab(tab, clickedDdItem) {
  // Update tab-btn active state
  document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
  if (tab === 'config') {
    document.querySelectorAll('.tab-btn').forEach(b => {
      if (b.textContent.trim() === 'Configuracoes') b.classList.add('active');
    });
  } else {
    document.getElementById('tab-registro-btn')?.classList.add('active');
  }

  // Update dropdown item active state inside Registro group
  document.querySelectorAll('.dd-item').forEach(d => d.classList.remove('active'));
  if (clickedDdItem?.classList.contains('dd-item')) {
    clickedDdItem.classList.add('active');
  } else if (tab === 'kanban') {
    // Clicking the tab-btn directly → mark first Registro dd-item (Andamento) active
    const regGroup = document.getElementById('tab-registro-btn')?.closest('.tab-group');
    const firstItem = regGroup?.querySelector('.dd-item');
    if (firstItem) firstItem.classList.add('active');
  }

  TABS.forEach(t => {
    const el2 = document.getElementById(`tab-${t}`);
    if (el2) el2.style.display = t === tab ? '' : 'none';
  });
  if (tab === 'kanban') renderKanban();
  if (tab === 'lista') renderList();
  if (tab === 'dashboard') renderDashboard();
  if (tab === 'config') renderConfigStages();
}

function gotoRepasse(target) {
  if (target === 'dashboard') {
    window.location.href = `/${G.slug}/repasse`;
  } else if (target === 'config') {
    window.location.href = `/${G.slug}/configuracoes`;
  } else if (target === 'listagem') {
    window.location.href = `/${G.slug}/repasse/listagem`;
  } else {
    window.location.href = `/${G.slug}/repasse/andamento`;
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    ['modal-det-bg', 'modal-new-bg', 'modal-stage-bg'].forEach(closeModal);
  }
});

init();
