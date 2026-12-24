// ─── Registro › Processo ─────────────────────────────────────────────────
// A janela do processo e o cadastro novo.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { a1AtorHistorico } from '../../../shared/ui/modulo-shell.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { camposDeVinculo, closeModal, idOuNulo, openModal, setField, toast, val } from '../base.js';
import { avisarLeitura, loadData, popularFiltros } from '../dados.js';
import { G } from '../estado.js';
import { desenharVistas } from './dashboard.js';
import { updateStage } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  archiveCase,
  createCase,
  openCase,
  openNewModal,
  saveCase,
  switchModalTab,
  toggleArquivados,
  unarchiveCase
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  archiveCase: () => archiveCase(),
  changeStage: () => changeStage(),
  createCase: () => createCase(),
  openCase: el => openCase(el.dataset.id),
  saveCase: () => saveCase(),
  selectItbi: el => selectItbi(el),
  switchModalTab: el => switchModalTab(el.dataset.tab, el),
  toggleArquivados: () => toggleArquivados(),
  unarchiveCase: () => unarchiveCase()
});

// ─── Case Modal ───────────────────────────────────────────────────────────────
export function openCase(id) {
  G.activeCase = G.cases.find(c => c.id === id);
  if (!G.activeCase) return;
  const c = G.activeCase;
  const p = c.payload || {};

  document.getElementById('md-title').textContent = c.client_name;
  document.getElementById('md-sub').textContent = [c.development, c.unit].filter(Boolean).join(' / ') || '—';

  // Um processo arquivado abre com o botão de VOLTAR, não com o de guardar de novo.
  document.getElementById('md-arquivar').style.display = c.archived ? 'none' : '';
  document.getElementById('md-desarquivar').style.display = c.archived ? '' : 'none';

  // Stage select
  const sel = document.getElementById('md-stage-sel');
  sel.innerHTML = G.stages
    .map(s => `<option value="${s.id}" ${s.id === c.stage_id ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');

  // Dados tab
  setField('md-name', c.client_name || '');
  setField('md-cpf', c.client_cpf || '');
  setField('md-empr', c.development || '');
  setField('md-unit', c.unit || '');
  setField('md-block', c.block || '');
  setField('md-valor', c.contract_value || '');
  setField('md-banco', p.banco_name || '');
  setField('md-manager', c.manager_name || '');
  // Os seletores são REMONTADOS com o processo aberto, e não só preenchidos:
  // é o que faz o dossiê abrir já marcando o vínculo que está gravado.
  const vinc = document.getElementById('md-vinculos');
  if (vinc) vinc.innerHTML = camposDeVinculo(c, 'md-');
  setField('md-obs', c.observations || '');

  // ITBI tab
  setField('md-itbi-valor', p.itbi_valor || '');
  setField('md-itbi-venc', p.itbi_venc || '');
  setField('md-itbi-pago-em', p.itbi_pago_em || '');
  setField('md-itbi-url', p.itbi_url || '');
  G.itbiStatus = p.itbi_status || '';
  document.querySelectorAll('.itbi-radio-btn').forEach(btn => {
    btn.className = 'itbi-radio-btn' + (btn.dataset.val === G.itbiStatus ? ` active-${G.itbiStatus}` : '');
  });

  // Cartório tab
  setField('md-cartorio', p.cartorio_name || '');
  setField('md-protocolo-dt', p.data_protocolo || '');
  setField('md-prenotacao', p.num_prenotacao || '');
  setField('md-exig-dt', p.exig_dt || '');
  setField('md-exig-desc', p.exig_desc || '');
  setField('md-matricula', p.num_matricula || '');
  setField('md-registro-dt', p.data_registro || '');
  setField('md-entrega-banco-dt', p.data_entrega_banco || '');

  // Mark as seen
  if (c.is_new) {
    fetch(`${A1.rest('a1_cases')}?id=eq.${c.id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ is_new: false })
    });
    c.is_new = false;
  }

  loadEvents(id);
  switchModalTab('dados', document.querySelector('.modal-tab'));
  openModal('modal-det-bg');
}

async function saveCase() {
  const c = G.activeCase;
  if (!c) return;

  const payload = {
    ...(c.payload || {}),
    banco_name: val('md-banco'),
    itbi_valor: val('md-itbi-valor') || null,
    itbi_venc: val('md-itbi-venc') || null,
    itbi_status: G.itbiStatus || null,
    itbi_pago_em: val('md-itbi-pago-em') || null,
    itbi_url: val('md-itbi-url') || null,
    cartorio_name: val('md-cartorio'),
    data_protocolo: val('md-protocolo-dt') || null,
    num_prenotacao: val('md-prenotacao') || null,
    exig_dt: val('md-exig-dt') || null,
    exig_desc: val('md-exig-desc') || null,
    num_matricula: val('md-matricula') || null,
    data_registro: val('md-registro-dt') || null,
    data_entrega_banco: val('md-entrega-banco-dt') || null
  };

  const body = {
    client_name: val('md-name'),
    client_cpf: val('md-cpf'),
    development: val('md-empr'),
    unit: val('md-unit'),
    block: val('md-block'),
    contract_value: val('md-valor') || null,
    manager_name: val('md-manager'),
    empresa_id: idOuNulo('md-empresa'),
    correspondente_id: idOuNulo('md-correspondente'),
    analista_id: idOuNulo('md-analista'),
    observations: val('md-obs'),
    payload
  };

  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${c.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    toast('Não foi possível salvar o processo.', 'error');
    return;
  }
  await fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: c.id,
      type: 'edit',
      description: 'Cadastro do Registro atualizado',
      actor_name: G.user.name
    })
  });

  Object.assign(c, body);
  toast('Salvo.', 'success');
  closeModal('modal-det-bg');
  desenharVistas();
}

async function changeStage() {
  if (!G.activeCase) return;
  const c = G.activeCase;
  const stageId = document.getElementById('md-stage-sel').value;
  const stage = G.stages.find(s => s.id === stageId);
  // Recusado, o seletor volta a dizer a etapa em que o processo está de fato.
  if (!(await updateStage(c, stageId, stage?.name)))
    document.getElementById('md-stage-sel').value = c.stage_id || '';
  document.getElementById('md-sub').textContent = [c.development, c.unit].filter(Boolean).join(' / ') || '—';
}

async function archiveCase() {
  if (!G.activeCase) return;
  if (
    !confirm(
      'Arquivar este processo? Ele sai do quadro e da listagem. Nada é apagado: pelo botão Arquivados você o encontra e traz de volta.'
    )
  )
    return;
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.activeCase.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ archived: true })
  }).catch(() => null);
  // A resposta não era conferida: o cartão sumia da tela e o gestor ouvia
  // "Arquivado." mesmo quando o banco recusava. Na volta seguinte ele estava
  // lá de novo, e ninguém liga uma coisa à outra.
  if (!res || !res.ok) {
    toast(await motivoDoArquivar(res), 'error');
    return;
  }
  await fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: G.activeCase.id,
      type: 'edit',
      description: 'Processo de Registro arquivado',
      actor_name: G.user.name
    })
  });
  G.cases = G.cases.filter(c => c.id !== G.activeCase.id);
  closeModal('modal-det-bg');
  desenharVistas();
  toast('Arquivado. Pode ser trazido de volta pelo botão Arquivados.', 'success');
}

async function unarchiveCase() {
  const c = G.activeCase;
  if (!c) return;
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${c.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ archived: false })
  }).catch(() => null);
  if (!res || !res.ok) {
    const semAcesso = res && (res.status === 401 || res.status === 403);
    toast(
      semAcesso
        ? 'O banco recusou para o seu acesso. Fale com o gestor.'
        : 'Não foi possível desarquivar. O processo continua arquivado. Tente de novo.',
      'error'
    );
    return;
  }
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: c.id,
      type: 'edit',
      description: 'Processo de Registro desarquivado',
      actor_name: G.user.name
    })
  }).catch(() => {});
  G.cases = G.cases.filter(x => x.id !== c.id);
  closeModal('modal-det-bg');
  desenharVistas();
  toast('Desarquivado. Voltou para o quadro.', 'success');
}

// Alterna entre os ativos e os guardados, no quadro e na listagem. Lê de novo do
// servidor: a carga só trouxe uma das duas metades.
async function toggleArquivados() {
  G.verArquivados = !G.verArquivados;
  const botoes = document.querySelectorAll('.rg-arquivados');
  botoes.forEach(b => {
    b.textContent = G.verArquivados ? 'Ver ativos' : 'Arquivados';
    b.classList.toggle('btn-primary', G.verArquivados);
    b.classList.toggle('btn-ghost', !G.verArquivados);
    b.disabled = true;
  });
  await loadData();
  botoes.forEach(b => (b.disabled = false));
  // O filtro escolhido pode não existir na outra metade: o seletor volta para
  // "Todos", e a conta do quadro tem de voltar junto.
  popularFiltros();
  G.filters.empr = val('rg-filter-empr');
  G.filters.banco = val('rg-filter-banco');
  if (!avisarLeitura()) desenharVistas();
}

// A coluna `archived` é criada por SQL que o dono roda à mão. Entre publicar a
// tela e rodar o arquivo existe uma janela, e nela o erro é ESTE — dizer qual
// arquivo resolve poupa a investigação inteira.
async function motivoDoArquivar(res) {
  if (!res) return 'Sem resposta do servidor. Verifique a conexão e tente de novo.';
  let m = '';
  try {
    const j = await res.json();
    m = (j && (j.message || j.hint || j.details)) || '';
  } catch {}
  if (/archived/.test(m) && /column|coluna/i.test(m))
    return (
      'O banco deste cliente ainda não tem a coluna `archived`. ' +
      'Rode sql/2026-09-11_registro_arquivar.sql no Supabase — até lá, arquivar não funciona.'
    );
  if (res.status === 401 || res.status === 403 || /row-level security|permission denied/i.test(m))
    return 'O banco recusou o arquivamento para o seu acesso. Fale com o gestor.';
  return m || 'Não foi possível arquivar. O processo continua no quadro.';
}

async function loadEvents(caseId) {
  const events = await fetch(`${A1.rest('a1_events')}?case_id=eq.${caseId}&order=created_at.desc&limit=30`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);

  document.getElementById('md-events').innerHTML = events.length
    ? events
        .map(
          e => `<div class="evt-item">
        <div class="evt-date">${new Date(e.created_at).toLocaleString('pt-BR')}</div>
        <div>${esc(e.description || e.type)}</div>
        ${a1AtorHistorico(e) ? `<div class="evt-date">${esc(a1AtorHistorico(e))}</div>` : ''}
      </div>`
        )
        .join('')
    : '<div style="color:var(--t3);font-size:.78rem">Sem histórico.</div>';
}

function selectItbi(btn) {
  G.itbiStatus = btn.dataset.val;
  document.querySelectorAll('.itbi-radio-btn').forEach(b => {
    b.className = 'itbi-radio-btn' + (b === btn ? ` active-${G.itbiStatus}` : '');
  });
}

// ─── New Case Modal ────────────────────────────────────────────────────────────
function openNewModal() {
  ['n-name', 'n-cpf', 'n-phone', 'n-empr', 'n-block', 'n-unit', 'n-valor', 'n-banco', 'n-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  // Montados a cada abertura, e não uma vez no carregamento: assim um cadastro
  // novo de analista aparece sem o despachante ter de recarregar a página.
  const vinc = document.getElementById('n-vinculos');
  if (vinc) vinc.innerHTML = camposDeVinculo(null, 'n-');
  const sel = document.getElementById('n-stage');
  sel.innerHTML = G.stages
    .map(s => `<option value="${s.id}" ${s.is_initial ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');
  openModal('modal-new-bg');
}

async function createCase() {
  const name = val('n-name').trim();
  if (!name) {
    toast('Informe o nome do cliente.', 'error');
    return;
  }
  const stageId = val('n-stage');
  const stage = G.stages.find(s => s.id === stageId) || G.stages[0];

  const payload = {
    banco_name: val('n-banco') || null
  };

  const body = {
    tenant_id: G.user?.tenant_id,
    module_key: 'registro',
    client_name: name,
    client_cpf: val('n-cpf') || null,
    development: val('n-empr') || null,
    block: val('n-block') || null,
    unit: val('n-unit') || null,
    contract_value: val('n-valor') || null,
    manager_name: val('n-manager') || null,
    // O formulário sempre teve o campo Telefone e o corpo nunca o levou: o
    // despachante digitava e o dado sumia no envio. client_phone existe na
    // tabela desde sempre.
    client_phone: val('n-phone') || null,
    empresa_id: idOuNulo('n-empresa'),
    correspondente_id: idOuNulo('n-correspondente'),
    analista_id: idOuNulo('n-analista'),
    observations: val('n-obs') || null,
    stage_id: stage?.id,
    stage_name: stage?.name,
    stage_entered_at: new Date().toISOString(),
    is_new: true,
    archived: false,
    payload
  };

  const res = await fetch(A1.rest('a1_cases'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(body)
  });
  const created = await res.json();
  const card = Array.isArray(created) ? created[0] : created;
  if (!card?.id) {
    toast('Erro ao criar processo.', 'error');
    return;
  }

  G.cases.unshift(card);
  closeModal('modal-new-bg');
  desenharVistas();
  toast('Processo criado.', 'success');
  openCase(card.id);
}

function switchModalTab(tab, el) {
  document.querySelectorAll('.modal-tab').forEach(b => b.classList.remove('active'));
  if (el) el.classList.add('active');
  else document.querySelector(`.modal-tab[data-mtab="${tab}"]`)?.classList.add('active');
  document.querySelectorAll('.modal-tab-content').forEach(c => c.classList.remove('active'));
  const target = document.getElementById(`mtab-${tab}`);
  if (target) target.classList.add('active');
  if (tab === 'hist' && G.activeCase) loadEvents(G.activeCase.id);
}
