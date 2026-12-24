// ─── Registro › Quadro ───────────────────────────────────────────────────
// Os processos por etapa, dentro do Dashboard.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { emLotes } from '../../../shared/ui/quadro-em-lotes.js';
import { cor, esc, fmtCpf } from '../../../shared/utils/texto.js';
import { avisoDaTrava, podeMoverNoWorkflow } from '../../../shared/utils/trava-do-workflow.js';
import { fmtDate, toast } from '../base.js';
import { filteredCases } from '../dados.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  onDragEnd: (el, ev) => onDragEnd(ev, el),
  onDragOver: (el, ev) => onDragOver(ev, el),
  onDragStart: (el, ev) => onDragStart(ev, el.dataset.id, el),
  onDrop: (el, ev) => onDrop(ev, el.dataset.stageId, el)
});

// ─── Kanban ──────────────────────────────────────────────────────────────────────
export function renderKanban() {
  const board = document.getElementById('rg-kanban');
  const cases = filteredCases();
  const now = new Date();
  let total = 0;

  if (!G.stages || G.stages.length === 0) {
    board.innerHTML = `
      <div style="width:100%;padding:4rem 1rem;text-align:center;color:var(--t3)">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" style="margin:0 auto .875rem;display:block;opacity:.45">
          <circle cx="12" cy="12" r="3"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M4.93 4.93a10 10 0 0 0 0 14.14"/>
        </svg>
        <div style="font-weight:700;font-size:.92rem;margin-bottom:.4rem;color:var(--t2)">Workflow ainda não configurado</div>
        <div style="font-size:.8rem;line-height:1.55">Acesse <strong style="color:var(--violet);cursor:pointer" data-acao="switchTab">Configurações → Workflow</strong> para criar as etapas do processo de registro.</div>
      </div>`;
    return;
  }

  board.innerHTML = G.stages
    .map(stage => {
      const stageCases = cases.filter(c => c.stage_id === stage.id);
      total += stageCases.length;
      const color = stage.color || '#0E8C7F';
      return `<div class="k-col">
      <div class="k-col-header" style="background:${cor(color)}">
        <span>${esc(stage.name)}</span>
        <span class="k-col-count">${stageCases.length}</span>
      </div>
      <div class="k-col-body" id="col-${stage.id}" data-acao-dragover="onDragOver" data-acao-drop="onDrop" data-stage-id="${esc(stage.id)}">
        ${
          emLotes('registro:' + stage.id, stageCases, c => renderCard(c, color, now)) ||
          '<div style="color:var(--t3);font-size:.75rem;text-align:center;padding:.75rem">Vazio</div>'
        }
      </div>
    </div>`;
    })
    .join('');

  const fc = cases.length;
  document.getElementById('rg-filter-count').textContent =
    fc !== G.cases.length ? `${fc} de ${G.cases.length} processos` : '';
}

function renderCard(c, color, now) {
  const days = Math.floor((now - new Date(c.created_at)) / 86400000);
  const dCls = days > 30 ? 'alert' : days > 15 ? 'warn' : '';
  const p = c.payload || {};
  const itbi = p.itbi_status || '';
  const exig = p.exig_desc;

  return `<div class="k-card" style="border-left-color:${cor(color)}"
    draggable="true"
    data-acao-dragstart="onDragStart" data-id="${esc(c.id)}"
    data-acao-dragend="onDragEnd"
    data-acao="openCase">
    <div class="kc-top">
      <div class="kc-name">${esc(c.client_name)}</div>
      <div class="kc-badges">
        ${c.is_new ? '<span class="badge-novo">NOVO</span>' : ''}
        ${exig ? '<span class="badge-exig">EXIG</span>' : ''}
        <span class="badge-days ${dCls}">${days}d</span>
      </div>
    </div>
    ${c.client_cpf ? `<div class="kc-cpf" data-acao="copiarCpf" data-cpf="${esc(c.client_cpf)}">${esc(fmtCpf(c.client_cpf))}</div>` : ''}
    ${c.development ? `<div class="kc-sub"><span class="empr">${esc(c.development)}</span>${c.unit ? ' · ' + esc(c.unit) : ''}</div>` : ''}
    <div class="kc-chips">
      ${itbi === 'pago' ? '<span class="chip chip-itbi-pago">ITBI Pago</span>' : ''}
      ${itbi === 'pendente' ? '<span class="chip chip-itbi-pend">ITBI Pendente</span>' : ''}
      ${itbi === 'vencido' ? '<span class="chip" style="background:#fee2e2;color:#991b1b;border:1px solid #fca5a5">ITBI Vencido</span>' : ''}
      ${p.cartorio_name ? `<span class="chip chip-cartorio">${esc(p.cartorio_name)}</span>` : ''}
      ${p.banco_name ? `<span class="chip chip-banco">${esc(p.banco_name)}</span>` : ''}
    </div>
    <div class="kc-footer">
      <span class="kc-date">${fmtDate(c.created_at)}</span>
      <div class="kc-actions">
        <button class="kc-action-btn">Abrir</button>
      </div>
    </div>
  </div>`;
}

// ─── Drag & Drop ───────────────────────────────────────────────────────────────
let dragId = null;
function onDragStart(e, id, card) {
  dragId = id;
  card.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}
function onDragEnd(e, card) {
  card.classList.remove('dragging');
}
function onDragOver(e, col) {
  e.preventDefault();
  col.classList.add('drag-over');
}
function onDrop(e, stageId, col) {
  col.classList.remove('drag-over');
  if (!dragId) return;
  const c = G.cases.find(x => x.id === dragId);
  if (!c || c.stage_id === stageId) {
    dragId = null;
    return;
  }
  const stage = G.stages.find(s => s.id === stageId);
  updateStage(c, stageId, stage?.name);
  dragId = null;
}

/** Muda a etapa. Devolve false quando a mudança não valeu, e aí nada muda na tela. */
export async function updateStage(c, stageId, stageName) {
  if (!podeMoverNoWorkflow(G.trava, c.stage_id, stageId)) {
    toast(avisoDaTrava(G.trava, c.stage_id, G.stages), 'error');
    return false;
  }
  const prev = c.stage_name;
  const antes = { stage_id: c.stage_id, stage_name: c.stage_name, stage_entered_at: c.stage_entered_at };
  c.stage_id = stageId;
  c.stage_name = stageName;
  c.stage_entered_at = new Date().toISOString();
  renderKanban();

  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${c.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ stage_id: stageId, stage_name: stageName, stage_entered_at: c.stage_entered_at })
  }).catch(() => null);
  // Sem conferir, a recusa do banco virava "Etapa atualizada." e o cartão só
  // voltava para o lugar na carga seguinte.
  if (!res || !res.ok) {
    Object.assign(c, antes);
    renderKanban();
    const semAcesso = res && (res.status === 401 || res.status === 403);
    toast(
      semAcesso
        ? 'O seu acesso não permite mudar a etapa. Fale com o gestor.'
        : 'A etapa não foi gravada. O processo continua onde estava. Tente de novo.',
      'error'
    );
    return false;
  }
  // A etapa já mudou: a tela não espera a linha do histórico.
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user?.tenant_id,
      case_id: c.id,
      type: 'stage_change',
      description: `${prev} → ${stageName}`,
      actor_name: G.user?.name
    })
  }).catch(() => {});
  toast('Etapa atualizada.', 'success');
  return true;
}
