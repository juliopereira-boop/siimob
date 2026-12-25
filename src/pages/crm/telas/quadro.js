// ─── Leads › Andamento ───────────────────────────────────────────────────
// /crm: o quadro por etapa.
import { chipPrazo } from '../../../modules/leads/prazo.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { seloCanalDoLead } from '../../../shared/ui/canal-origem.js';
import { a1Svg } from '../../../shared/ui/modulo-shell.js';
import { emLotes } from '../../../shared/ui/quadro-em-lotes.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { avisoDaTrava, podeMoverNoWorkflow } from '../../../shared/utils/trava-do-workflow.js';
import { fmtBRL, fmtDate, toast } from '../base.js';
import { novosAoVivo, podeSemearFunil } from '../dados.js';
import { G } from '../estado.js';
import { PROP_STAGE_RE, SELO_ROTULO, leadPipe, pipeStages, stageMap } from '../funis.js';
import { pedirMotivoPerda, pedirVisita } from './selo-da-etapa.js';
import { chipsDeTags, temTag } from './tags.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  dDrop: (el, ev) => dDrop(ev, el),
  dOver: (el, ev) => dOver(ev, el),
  dStart: (el, ev) => dStart(ev, el),
  renderFunil: () => renderFunil()
});

export function leadScore(l) {
  let s = 0;
  const q = (l.payload && l.payload.qual) || {};
  if (l.client_phone) s += 15;
  if (l.client_email) s += 10;
  if (l.development) s += 8;
  if (q.finalidade) s += 8;
  if (q.tipo) s += 6;
  if (q.bairro) s += 8;
  if (q.preco_max || q.preco_min) s += 10;
  if (q.fgts) s += 10;
  if (q.permuta) s += 4;
  if (l.contract_value) s += 10;
  if (l.broker_name) s += 5;
  if (l.payload && l.payload.proposta) s += 6;
  return Math.min(100, s);
}
export function leadTemp(s) {
  return s >= 70
    ? { k: 'Quente', c: '#ef4444' }
    : s >= 40
      ? { k: 'Morno', c: '#f59e0b' }
      : { k: 'Frio', c: '#0ea5e9' };
}

// ─── Funil ────────────────────────────────────────────────────────────────────
function filteredLeads() {
  const q = (document.getElementById('lead-search').value || '').toLowerCase();
  const src = document.getElementById('lead-src-filter').value || '';
  const tag = /** @type {HTMLSelectElement} */ (document.getElementById('lead-tag-filter')).value;
  return G.leads.filter(l => {
    if (l.payload && l.payload.archived) return false;
    if (leadPipe(l) !== G.pipe) return false;
    if (src && (l.partner_name || '') !== src) return false;
    if (!temTag(l, tag)) return false;
    if (q) {
      const hay =
        `${l.client_name || ''} ${l.client_phone || ''} ${l.client_email || ''} ${l.development || ''} ${(l.payload && l.payload.qual && l.payload.qual.bairro) || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
export function taskState(l) {
  const ag = G.agendaTasks[l.id];
  const legado = l.payload && l.payload.task;
  const t = ag ? { id: ag.id, date: ag.data, desc: ag.titulo || ag.descricao || '' } : legado;
  if (!t || !t.date) return null;
  // Quando uma tarefa já foi vinculada à Agenda, a Agenda é a fonte de
  // verdade. Se ela foi concluída/excluída por lá, não ressuscitamos a cópia
  // antiga do payload do Lead.
  if (!ag && legado && legado.agenda_id) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(t.date + 'T00:00:00');
  return {
    id: t.id || t.agenda_id || null,
    over: d < today,
    today: d.getTime() === today.getTime(),
    date: t.date,
    desc: t.desc || ''
  };
}

export const estaVisivel = id => {
  const n = document.getElementById(id);
  return !!n && n.style.display !== 'none';
};

// O quadro só é desenhado com a aba dele à vista: na Listagem e no Dashboard,
// montar milhares de cartões escondidos travava a tela por nada. Quem volta para
// o Andamento passa por switchTab, que desenha com o que houver de mais novo.
export function renderFunil() {
  if (!estaVisivel('tab-funil')) return;
  const board = document.getElementById('kanban');
  const sts = pipeStages(G.pipe);
  if (!sts.length) {
    board.innerHTML = `<div style="color:var(--t3);padding:1rem">Nenhuma etapa neste funil. ${
      podeSemearFunil()
        ? `<a href="/${encodeURIComponent(G.slug || '')}/workflow/crm" style="color:var(--green);font-weight:600">Abra o Editor de Workflow de Leads</a> e crie as etapas.`
        : 'Peça ao gestor para criar as etapas no Editor de Workflow.'
    }</div>`;
    return;
  }
  const leads = filteredLeads();
  const byStage = {};
  sts.forEach(s => (byStage[s.id] = []));
  leads.forEach(l => {
    if (byStage[l.stage_id] !== undefined) byStage[l.stage_id].push(l);
  });
  board.innerHTML = sts
    .map(s => {
      const list = byStage[s.id] || [];
      const val = list.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
      return `<div class="k-col">
      <div class="k-col-header" style="background:${cor(s.color)}"><span>${esc(s.name)}${s.selo && SELO_ROTULO[s.selo] ? `<span class="k-col-selo">${esc(SELO_ROTULO[s.selo])}</span>` : ''}</span><span class="k-col-count">${list.length}</span></div>
      <div class="k-col-fin"><span>Valor</span><b>${fmtBRL(val)}</b></div>
      <div class="k-col-body" data-stage="${s.id}" data-acao-dragover="dOver" data-acao-drop="dDrop" data-acao-dragleave="saiuDaColuna">
        ${emLotes('crm:' + s.id, list, leadCard)}
      </div></div>`;
    })
    .join('');
  document.getElementById('lead-count').textContent = `${leads.length} lead${leads.length !== 1 ? 's' : ''}`;
}

export function quandoVisita(v) {
  const [, m, d] = String(v.data).slice(0, 10).split('-');
  return `${d}/${m}` + (v.hora_inicio ? ' ' + String(v.hora_inicio).slice(0, 5) : '');
}
function chipVisita(l) {
  const v = G.visitas[l.id];
  if (!v || !v.data) return '';
  return `<span class="chip visita" title="Visita agendada">Visita ${esc(quandoVisita(v))}</span>`;
}

function leadCard(l) {
  const sm = stageMap()[l.stage_id];
  const sc = leadScore(l);
  const tp = leadTemp(sc);
  const ts = taskState(l);
  const phone = (l.client_phone || '').replace(/\D/g, '');
  return `<div class="lead-card${novosAoVivo.has(l.id) ? ' lead-novo' : ''}" draggable="true" data-id="${l.id}" style="border-left-color:${cor(sm && sm.color, '#6B827D')}"
    data-acao-dragstart="dStart" data-acao-dragend="soltouCartao" data-acao="openLead">
    <div class="lead-top"><div class="lead-name">${seloCanalDoLead(l, 18)}<span>${esc(l.client_name || 'Sem nome')}</span></div><span class="temp" style="background:${tp.c}" title="Score ${sc}/100">${tp.k} ${sc}</span></div>
    ${l.client_phone ? `<div class="lead-line">📞 ${esc(l.client_phone)}</div>` : ''}
    ${l.development ? `<div class="lead-line">🏠 ${esc(l.development)}</div>` : ''}
    <div class="lead-chips">
      ${chipPrazo(G.prazos[l.id])}
      ${l.partner_name ? `<span class="chip src">${esc(l.partner_name)}</span>` : ''}
      ${l.broker_name ? `<span class="chip">${esc(l.broker_name)}</span>` : ''}
      ${l.contract_value ? `<span class="chip val">${fmtBRL(l.contract_value)}</span>` : ''}
      ${ts ? `<span class="chip task ${ts.over ? 'over' : ''}" title="${esc(ts.desc)}">⏰ ${ts.over ? 'atrasada' : fmtDate(ts.date)}</span>` : ''}
      ${chipVisita(l)}
      ${chipsDeTags(l)}
    </div>
    <div class="lead-foot"><span class="date">${fmtDate(l.created_at)}</span>
      <div style="display:flex;gap:.3rem">
        ${phone ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waToSemAbrir" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button>` : ''}
        <button class="mini-btn">Gerenciar</button>
      </div>
    </div></div>`;
}

// ─── Drag & drop ───────────────────────────────────────────────────────────────
export let dragId = null;
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirDragId(valor) {
  dragId = valor;
}
function dStart(e, el) {
  dragId = el.dataset.id;
  el.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}
function dOver(e, col) {
  e.preventDefault();
  col.classList.add('drag-over');
}
function dDrop(e, el) {
  e.preventDefault();
  el.classList.remove('drag-over');
  if (dragId) moveLead(dragId, el.dataset.stage);
}

// Devolve true se o lead mudou de etapa. Etapa com selo pergunta antes: a
// visita (Agendamento) ou o motivo (Perdido). Cancelar deixa o lead onde está.
export async function moveLead(id, stageId) {
  const l = G.leads.find(x => x.id === id);
  const st = G.stages.find(s => s.id === stageId);
  if (!l || !st || l.stage_id === stageId) return false;
  // A trava vem antes dos popups: pedir a data da visita para depois recusar o
  // movimento faria a pessoa preencher à toa.
  if (!podeMoverNoWorkflow(G.trava, l.stage_id, stageId)) {
    toast(avisoDaTrava(G.trava, l.stage_id, G.stages), 'error');
    renderFunil();
    return false;
  }
  if (st.selo === 'AGENDAMENTO' && !(await pedirVisita(l, st))) {
    renderFunil();
    return false;
  }
  let perda = null;
  if (st.selo === 'PERDIDO') {
    perda = await pedirMotivoPerda(l, st);
    if (!perda) {
      renderFunil();
      return false;
    }
  }
  const prev = stageMap()[l.stage_id];
  const antes = {
    stage_id: l.stage_id,
    stage_name: l.stage_name,
    stage_entered_at: l.stage_entered_at,
    payload: l.payload
  };
  l.stage_id = stageId;
  l.stage_name = st.name;
  l.stage_entered_at = new Date().toISOString();
  /** @type {Record<string, any>} */
  const corpo = { stage_id: stageId, stage_name: st.name, stage_entered_at: l.stage_entered_at };
  if (perda) {
    l.payload = { ...(l.payload || {}), perda };
    corpo.payload = l.payload;
  }
  renderFunil();
  const gravou = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  }).catch(() => null);
  // Mudança recusada não entra no histórico (a linha do tempo contaria uma
  // movimentação que não aconteceu), e o cartão volta para onde o lead está.
  if (!gravou || !gravou.ok) {
    Object.assign(l, antes);
    renderFunil();
    toast('O banco recusou a mudança de etapa. O lead continua onde estava.', 'error');
    return false;
  }
  fetch(A1.rest('a1_stage_history'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      stage_id: stageId,
      stage_name: st.name,
      entered_at: l.stage_entered_at
    })
  }).catch(() => {});
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      type: 'stage_change',
      description:
        `Movido de "${prev ? prev.name : '—'}" para "${st.name}"` +
        (perda ? ` · motivo: ${[perda.motivo, perda.obs].filter(Boolean).join(' · ')}` : ''),
      actor_name: G.user.name
    })
  }).catch(() => {});
  if (PROP_STAGE_RE.test(st.name) && !(l.payload && l.payload.proposta))
    toast('Etapa de proposta: registre a proposta na aba Proposta do lead', 'info');
  return true;
}
