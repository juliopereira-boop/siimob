import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { lerPrazos } from '../../modules/leads/prazo.js';
import { A1 } from '../../shared/api/config.js';
import { a1HasModule, a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell, a1ShellVista } from '../../shared/ui/modulo-shell.js';
import { criarRota } from '../../shared/ui/rota.js';
import { expor, exporVariavel } from '../../shared/utils/expor.js';
import { closeModal } from './base.js';
import {
  aplicarPrazos,
  buscarDados,
  carregarCadastros,
  ligarAoVivo,
  loadData,
  redesenharAoVivo,
  redesenhoPendente
} from './dados.js';
import { G } from './estado.js';
import { renderConfig } from './telas/cadastros.js';
import { renderDash } from './telas/dashboard.js';
import { openLead } from './telas/ficha.js';
import { popularFiltrosLista, renderLista } from './telas/listagem.js';
import { definirDragId, renderFunil } from './telas/quadro.js';
import { renderTarefas } from './telas/tarefas.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  switchTab
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  cadCancelar: () => {
    document.getElementById('cad-editor').innerHTML = '';
  },
  mostrarVista: el => {
    switchTab(el.dataset.vista);
    ROTA.ir(VISTA_ENDERECO[el.dataset.vista] || '');
  },
  saiuDaColuna: el => el.classList.remove('drag-over'),
  soltouCartao: el => {
    el.classList.remove('dragging');
    definirDragId(null);
    if (redesenhoPendente) setTimeout(redesenharAoVivo, 0);
  }
});

exporVariavel('G', () => G);

async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  try {
    await a1RequireModule('crm');
  } catch {
    return;
  }
  G.slug = A1.slug;
  // Licença conferida: tudo que a tela lê sai agora, numa onda só. Eram até seis
  // esperas em fila (minha imobiliária, imobiliárias, corretores, etapas...), cada
  // uma com ~130 ms só de viagem, antes do primeiro cartão.
  const _dados = buscarDados();
  const _cadastros = carregarCadastros();
  // O casco e a barra de modulos vem de src/shared/ui/modulo-shell.js. As quatro vistas
  // de Leads sao abas DESTA pagina — trocam de div, nao de endereco —, entao
  // vao na sub-barra como acao e nao como link.
  // A vista vem do endereco, e nao de um estado so na memoria: assim o link do
  // casco, o botao voltar do navegador e um link colado no WhatsApp abrem todos
  // a mesma tela. Era o que faltava para Leads ter as tres vistas de verdade.
  const _v =
    { listagem: 'lista', dashboard: 'dash' }[ROTA.inicial('vista')] ||
    (new URLSearchParams(location.search).get('tab') === 'dash' ? 'dash' : 'funil');
  const temCentral = (await a1HasModule('ATENDIMENTO').catch(() => null)) === true;
  G.temCentral = temCentral;
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'crm',
    sub: [
      // As mesmas tres vistas de todo modulo do sistema. "Tarefas" saiu: o dono
      // pediu a gestao de tarefa no calendario, e uma aba que so listava o que
      // o quadro ja mostra era uma terceira leitura do mesmo dado. As
      // configuracoes de Leads foram para Configuracoes, com o resto do
      // sistema — "tudo que for configuracao vai estar em um unico lugar".
      // A Central de atendimento é outro módulo (ATENDIMENTO): sem a licença o
      // link não pode nem existir no DOM.
      ...(temCentral
        ? [{ rot: 'Central de atendimento', href: `/${encodeURIComponent(A1.slug || '')}/atendimento` }]
        : []),
      { rot: 'Andamento', chave: 'funil', ativo: _v === 'funil', acao: 'mostrarVista' },
      { rot: 'Listagem', chave: 'lista', ativo: _v === 'lista', acao: 'mostrarVista' },
      { rot: 'Dashboard', chave: 'dash', ativo: _v === 'dash', acao: 'mostrarVista' }
    ],
    acoes: '<button class="sb-btn sb-btn-forte sb-btn-p" data-acao="openNewLead">+ Novo lead</button>'
  });
  // A licenca da Pre-analise decide se o caminho lead -> pre-analise existe.
  // Sem ela, o botao prometeria uma tela que o RLS recusa.
  G.temPreAnalise = await a1HasModule('PRE_ANALISE')
    .then(r => r === true)
    .catch(() => false);
  await _cadastros;
  a1StartHeartbeat('crm');
  // Entrando pela Listagem ou pelo Dashboard, o quadro nem chega a ser montado.
  if (_v !== 'funil') document.getElementById('tab-funil').style.display = 'none';
  const _prazos = temCentral ? lerPrazos() : null;
  await loadData(_dados);
  if (_v !== 'funil') switchTab(_v);
  if (_prazos) aplicarPrazos(await _prazos, false);
  // A paleta (Ctrl+K) leva ao lead por ?abrir=<id>.
  const _abrir = new URLSearchParams(location.search).get('abrir');
  if (_abrir) openLead(_abrir);
  ligarAoVivo();
}

// ─── Tabs / helpers ────────────────────────────────────────────────────────────
// /cliente/crm (quadro), /cliente/crm/listagem e /cliente/crm/dashboard.
const VISTA_ENDERECO = { funil: '', lista: 'listagem', dash: 'dashboard' };
const ROTA = criarRota('crm', sub => switchTab({ listagem: 'lista', dashboard: 'dash' }[sub] || 'funil'));

function switchTab(tab, el) {
  // A barra saiu daqui: quem marca a aba ativa agora e o casco, que sabe
  // desenhar a sub-barra de qualquer modulo. `el` continua na assinatura
  // porque ainda ha chamada antiga passando o botao — e ignora-lo e melhor que
  // caçar as chamadas em mil linhas para tirar um argumento.
  if (typeof a1ShellVista === 'function') a1ShellVista(tab);
  ['funil', 'lista', 'tarefas', 'dash', 'config'].forEach(t => {
    const n = document.getElementById('tab-' + t);
    if (n) n.style.display = t === tab ? '' : 'none';
  });
  if (tab === 'funil') renderFunil();
  else if (tab === 'dash') renderDash();
  else if (tab === 'config') renderConfig();
  else if (tab === 'lista') {
    popularFiltrosLista();
    renderLista();
  } else if (tab === 'tarefas') renderTarefas();
}

document.querySelectorAll('.modal-bg').forEach(bg =>
  bg.addEventListener('click', e => {
    if (e.target === bg) closeModal(bg.id);
  })
);
init();
