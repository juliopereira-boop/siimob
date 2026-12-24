// ─── Editor de Workflow › O quadro ───────────────────────────────────────
// Os nós, as setas e o mouse.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { toast } from '../base.js';
import {
  MODULE,
  NODE_W,
  PORT_Y,
  WF_USER,
  conn,
  counts,
  definirConn,
  definirDrag,
  definirEdges,
  definirMouseCanvas,
  drag,
  edges,
  mouseCanvas,
  selected,
  stages
} from '../estado.js';
import { acertarFunil, etapasDoQuadro } from '../funil.js';
import { ROTULO_SELO_LEADS, drv, ehEsteira } from '../modulos.js';
import { pintarVazio } from './esteira-padrao.js';
import { closeEditPanel } from './etapa.js';
import { abrirTransicao } from './transicao.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  render
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  autoLayout: () => autoLayout()
});

// ─── Render ───────────────────────────────────────────────────────────────────
export function render() {
  const canvas = document.getElementById('wf-canvas');
  canvas.querySelectorAll('.wf-node').forEach(el => el.remove());

  acertarFunil();
  etapasDoQuadro().forEach(s => {
    const el = document.createElement('div');
    el.className = 'wf-node' + (selected === s.id ? ' selected' : '');
    el.id = `node-${s.id}`;
    el.style.left = `${s.pos_x}px`;
    el.style.top = `${s.pos_y}px`;
    el.style.borderColor = s.color || '#6366f1';
    el.style.color = s.color || '#6366f1';

    const cnt = counts[s.id] || 0;
    // Nas esteiras, o desenho obedece ao SELO salvo. `flag` classifica a
    // situação, mas não transforma visualmente uma etapa em início/fim. Antes,
    // tirar o selo mantinha o ícone Fim porque ele vinha da flag APROVADO.
    const inicioVisual = ehEsteira() ? s.selo === 'INICIO' : s.is_initial;
    const fimVisual = ehEsteira() ? ['FIM_POSITIVO', 'FIM_NEGATIVO', 'VENDIDO'].includes(s.selo) : s.is_final;
    const badges = [
      MODULE === 'crm' && s.selo
        ? `<span class="stag stag-selo">${esc(ROTULO_SELO_LEADS[s.selo] || s.selo)}</span>`
        : '',
      inicioVisual ? '<span class="stag stag-init">Início</span>' : '',
      fimVisual ? '<span class="stag stag-final">Fim</span>' : '',
      s.is_pending ? '<span class="stag stag-pending">Pendente</span>' : ''
    ].join('');

    el.innerHTML = `
      <div class="node-top-bar" style="background:${cor(s.color, '#6366f1')}"></div>
      <div class="node-header">
        <div class="node-name">${esc(s.name)}</div>
        <div class="node-meta">Ordem: ${s.position} · ${cnt} card${cnt !== 1 ? 's' : ''}</div>
      </div>
      <div class="node-badges">${badges}</div>
      <div class="node-foot">
        <button class="node-btn" data-acao="openEdit" data-stage-id="${esc(s.id)}">✏ Editar</button>
      </div>
      <div class="port port-l" data-id="${s.id}" data-side="left"  style="color:${cor(s.color, '#6366f1')}" title="Destino da conexão"></div>
      <div class="port port-r" data-id="${s.id}" data-side="right" style="color:${cor(s.color, '#6366f1')}" title="Clique para iniciar conexão"></div>`;

    // Drag on header
    el.querySelector('.node-header').addEventListener('mousedown', e => startDrag(e, s.id));
    canvas.appendChild(el);
  });

  pintarVazio();
  drawEdges();
}

export function drawEdges() {
  const svg = document.getElementById('wf-svg');
  // Remove paths/lines (keep defs)
  Array.from(svg.children).forEach(c => {
    if (c.tagName !== 'defs') c.remove();
  });

  // Existing edges
  const naTela = etapasDoQuadro();
  edges.forEach(e => {
    const from = naTela.find(s => s.id === e.from_id);
    const to = naTela.find(s => s.id === e.to_id);
    if (!from || !to) return;

    const p1 = { x: from.pos_x + NODE_W, y: from.pos_y + PORT_Y };
    const p2 = { x: to.pos_x, y: to.pos_y + PORT_Y };
    const path = makePath(p1, p2, from.color || '#6366f1', false);

    path.style.pointerEvents = 'visibleStroke';
    path.style.cursor = 'pointer';
    path.addEventListener('click', ev => {
      ev.stopPropagation();
      confirmDeleteEdge(e.id);
    });
    svg.appendChild(path);
  });

  // Temp connection line
  if (conn) {
    const from = stages.find(s => s.id === conn.fromId);
    if (from) {
      const p1 = { x: from.pos_x + NODE_W, y: from.pos_y + PORT_Y };
      svg.appendChild(makePath(p1, mouseCanvas, 'rgba(255,255,255,.4)', true));
    }
  }
}

function makePath(p1, p2, color, dashed) {
  const dx = Math.max(Math.abs(p2.x - p1.x) * 0.5, 80);
  const d = `M${p1.x},${p1.y} C${p1.x + dx},${p1.y} ${p2.x - dx},${p2.y} ${p2.x},${p2.y}`;
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', 'none');
  path.setAttribute('stroke', color);
  path.setAttribute('stroke-width', dashed ? '1.5' : '2.5');
  path.setAttribute('stroke-opacity', dashed ? '.5' : '.75');
  if (dashed) path.setAttribute('stroke-dasharray', '7 4');
  path.setAttribute('marker-end', dashed ? 'url(#arr-temp)' : 'url(#arr)');
  return path;
}

// ─── Drag ─────────────────────────────────────────────────────────────────────
function startDrag(e, stageId) {
  if (conn) return;
  e.preventDefault();
  const stage = stages.find(s => s.id === stageId);
  definirDrag({
    stageId,
    startMouseX: e.clientX,
    startMouseY: e.clientY,
    origX: stage.pos_x,
    origY: stage.pos_y
  });
  document.getElementById(`node-${stageId}`).style.zIndex = 30;
  document.getElementById('wf-canvas').style.cursor = 'grabbing';
}

// ─── Mouse tracking ───────────────────────────────────────────────────────────
export function bindEvents() {
  const wrap = document.getElementById('wf-wrap');

  document.addEventListener('mousemove', e => {
    if (drag) {
      const dx = e.clientX - drag.startMouseX;
      const dy = e.clientY - drag.startMouseY;
      const stage = stages.find(s => s.id === drag.stageId);
      stage.pos_x = Math.max(0, drag.origX + dx);
      stage.pos_y = Math.max(0, drag.origY + dy);
      const el = document.getElementById(`node-${stage.id}`);
      el.style.left = `${stage.pos_x}px`;
      el.style.top = `${stage.pos_y}px`;
      drawEdges();
    }

    if (conn) {
      const rect = document.getElementById('wf-canvas').getBoundingClientRect();
      const wrapEl = document.getElementById('wf-wrap');
      definirMouseCanvas({
        x: e.clientX - rect.left + wrapEl.scrollLeft,
        y: e.clientY - rect.top + wrapEl.scrollTop
      });
      drawEdges();
    }
  });

  document.addEventListener('mouseup', async e => {
    if (drag) {
      const stage = stages.find(s => s.id === drag.stageId);
      document.getElementById(`node-${stage.id}`).style.zIndex = 10;
      document.getElementById('wf-canvas').style.cursor = '';
      // Save position
      await fetch(`${A1.rest(drv().tabelaNo)}?id=eq.${stage.id}`, {
        method: 'PATCH',
        headers: A1.headers(),
        body: JSON.stringify({ pos_x: Math.round(stage.pos_x), pos_y: Math.round(stage.pos_y) })
      });
      definirDrag(null);
    }
  });

  // Port clicks
  document.getElementById('wf-canvas').addEventListener('click', async e => {
    const port = e.target.closest('.port');
    if (!port) return;
    const nodeId = port.dataset.id;
    const side = port.dataset.side;

    if (side === 'right') {
      // Start connection
      definirConn({ fromId: nodeId });
      document.getElementById('conn-indicator').style.display = 'block';
      e.stopPropagation();
      return;
    }

    if (side === 'left' && conn) {
      // Complete connection
      if (conn.fromId === nodeId) {
        cancelConn();
        return;
      }
      // Check duplicate
      const exists = edges.some(ed => ed.from_id === conn.fromId && ed.to_id === nodeId);
      if (!exists) {
        const d = drv();
        const res = await fetch(A1.rest(d.tabelaLigacao), {
          method: 'POST',
          headers: A1.returnHeaders(),
          body: JSON.stringify({ tenant_id: WF_USER.tenant_id, ...d.novaLigacao(conn.fromId, nodeId) })
        });
        if (res.ok) {
          const [criada] = await res.json();
          edges.push(
            d.tabelaLigacao === 'a1_stage_edges'
              ? criada
              : {
                  id: criada.id,
                  from_id: criada.de_id,
                  to_id: criada.para_id,
                  acao: criada.acao || '',
                  acao_modo: criada.acao_modo || 'CONFIRMAR',
                  requisitos: criada.requisitos || {},
                  papeis: criada.papeis || []
                }
          );
        } else {
          toast('Não foi possível criar a conexão.', 'error');
        }
      }
      cancelConn();
      drawEdges();
      e.stopPropagation();
    }
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      cancelConn();
      closeEditPanel();
    }
  });
}

function cancelConn() {
  definirConn(null);
  document.getElementById('conn-indicator').style.display = 'none';
  drawEdges();
}

// ─── Edge delete ──────────────────────────────────────────────────────────────
async function confirmDeleteEdge(edgeId) {
  // Nos módulos novos a seta não é só um traço: ela carrega a ação, o requisito
  // e os papéis. Apagar sem mostrar isso apagaria a regra junto, em silêncio.
  if (ehEsteira()) {
    abrirTransicao(edgeId);
    return;
  }
  if (!confirm('Remover esta conexão?')) return;
  await fetch(`${A1.rest(drv().tabelaLigacao)}?id=eq.${edgeId}`, { method: 'DELETE', headers: A1.headers() });
  definirEdges(edges.filter(e => e.id !== edgeId));
  drawEdges();
  toast('Conexão removida', 'success');
}

// ─── Auto layout ──────────────────────────────────────────────────────────────
async function autoLayout() {
  // Group by group_key, then layout left-to-right following edges (topological sort)
  const naTela = etapasDoQuadro();
  const groups = {};
  naTela.forEach(s => {
    const g = s.group_key || '__default';
    if (!groups[g]) groups[g] = [];
    groups[g].push(s);
  });

  let rowY = 80;
  for (const [, gs] of Object.entries(groups)) {
    gs.sort((a, b) => a.position - b.position);
    gs.forEach((s, i) => {
      s.pos_x = 60 + i * 270;
      s.pos_y = rowY;
    });
    rowY += 200;
  }

  // Batch save positions
  await Promise.all(
    naTela.map(s =>
      fetch(`${A1.rest(drv().tabelaNo)}?id=eq.${s.id}`, {
        method: 'PATCH',
        headers: A1.headers(),
        body: JSON.stringify({ pos_x: Math.round(s.pos_x), pos_y: Math.round(s.pos_y) })
      })
    )
  );

  render();
  toast('Layout organizado', 'success');
}
