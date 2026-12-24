// ─── Registro › Dashboard ────────────────────────────────────────────────
// /registro
import { hojeISO } from '../../../shared/utils/datas.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { fmtMoney, setEl } from '../base.js';
import { dashCases, popularFiltros } from '../dados.js';
import { G } from '../estado.js';
import { renderList } from './listagem.js';
import { renderKanban } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  renderDashboard
});

// ─── Dashboard ──────────────────────────────────────────────────────────────────
export function renderDashboard() {
  const cases = dashCases();
  const now = new Date();
  const thisMonth = hojeISO(now).slice(0, 7);

  popularFiltros();

  const finalStageIds = new Set(G.stages.filter(s => s.is_final).map(s => s.id));
  const andamento = cases.filter(c => !finalStageIds.has(c.stage_id));
  const finalizados = cases.filter(
    c => finalStageIds.has(c.stage_id) && (c.updated_at || '').startsWith(thisMonth)
  );
  const itbiPend = cases.filter(c => (c.payload?.itbi_status || '') === 'pendente');
  const comExig = cases.filter(c => !!c.payload?.exig_desc);

  setEl('dkpi-total', cases.length);
  setEl('dkpi-andamento', andamento.length);
  setEl('dkpi-finalizados', finalizados.length);
  setEl('dkpi-itbi-pend', itbiPend.length);
  setEl('dkpi-exig', comExig.length);

  // VGV
  const vgv = cases.reduce((s, c) => s + (Number(c.contract_value) || 0), 0);
  setEl('dkpi-vgv', vgv ? 'R$ ' + fmtMoney(vgv) : '—');

  // Avg days
  const days = cases.map(c => (now - new Date(c.created_at)) / 86400000).filter(d => d >= 0);
  setEl('dkpi-tempo', days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length) + 'd' : '—');

  // ITBI pago count
  setEl('dkpi-itbi-pago', cases.filter(c => (c.payload?.itbi_status || '') === 'pago').length);

  // New (30 days)
  const since30 = new Date(now - 30 * 86400000).toISOString();
  setEl('dkpi-novos', cases.filter(c => c.created_at >= since30).length);

  // Stage counts for donut + funil
  const stageMap = {};
  G.stages.forEach(s => {
    stageMap[s.id] = { stage: s, count: 0 };
  });
  cases.forEach(c => {
    if (stageMap[c.stage_id]) stageMap[c.stage_id].count++;
  });
  const stageData = Object.values(stageMap).filter(x => x.count > 0);

  renderDonutChart(
    stageData,
    document.getElementById('dg-donut-svg'),
    document.getElementById('dg-donut-legend'),
    cases.length
  );
  renderFunil(stageData, cases.length);
  renderDistList(
    'dg-empr-list',
    groupBy(cases, c => c.development),
    '#3F6F9E'
  );
  renderDistList(
    'dg-banco-list',
    groupBy(cases, c => c.payload?.banco_name),
    '#0E8C7F'
  );
  renderDistList(
    'dg-cartorio-list',
    groupBy(cases, c => c.payload?.cartorio_name),
    '#3FB8A6'
  );

  // Gargalo = non-final stage with most cases
  const nonFinal = stageData.filter(x => !x.stage.is_final);
  const gargalo = nonFinal.sort((a, b) => b.count - a.count)[0];
  setEl('dkpi-gargalo', gargalo ? gargalo.count : '—');
  setEl('dkpi-gargalo-sub', gargalo ? gargalo.stage.name : '—');
}

const STAGE_COLORS = [
  '#0E8C7F',
  '#3F6F9E',
  '#3FB8A6',
  '#0B7568',
  '#C87E12',
  '#B8433A',
  '#6366f1',
  '#0891b2',
  '#84cc16',
  '#f97316',
  '#8b5cf6',
  '#ec4899'
];

function renderDonutChart(stageData, svgEl, legendEl, total) {
  const R = 46,
    cx = 56,
    cy = 56,
    sw = 14;
  const circ = 2 * Math.PI * R;
  svgEl.innerHTML =
    stageData.length === 0
      ? `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#E2E8E5" stroke-width="${sw}"/>`
      : '';

  let cumLen = 0;
  stageData.forEach((item, i) => {
    const arcLen = (item.count / (total || 1)) * circ;
    const color = item.stage.color || STAGE_COLORS[i % STAGE_COLORS.length];
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', cx);
    circle.setAttribute('cy', cy);
    circle.setAttribute('r', R);
    circle.setAttribute('fill', 'none');
    circle.setAttribute('stroke', color);
    circle.setAttribute('stroke-width', sw);
    circle.setAttribute('stroke-dasharray', `${arcLen} ${circ - arcLen}`);
    circle.setAttribute('stroke-dashoffset', circ - cumLen);
    circle.setAttribute('transform', `rotate(-90 ${cx} ${cy})`);
    circle.setAttribute('stroke-linecap', 'butt');
    svgEl.appendChild(circle);
    cumLen += arcLen;
  });

  // Center text
  const wrap = svgEl.parentElement.querySelector('.donut-center');
  if (wrap) {
    wrap.querySelector('.donut-total').textContent = total;
  } else {
    const div = document.createElement('div');
    div.className = 'donut-center';
    div.innerHTML = `<div class="donut-total">${total}</div><div class="donut-total-lbl">processos</div>`;
    svgEl.parentElement.style.position = 'relative';
    svgEl.parentElement.appendChild(div);
  }

  legendEl.innerHTML = stageData
    .map((item, i) => {
      const color = item.stage.color || STAGE_COLORS[i % STAGE_COLORS.length];
      const pct = total ? Math.round((item.count / total) * 100) : 0;
      return `<div class="donut-leg-row">
      <div class="donut-leg-dot" style="background:${cor(color)}"></div>
      <div class="donut-leg-name">${esc(item.stage.name)}</div>
      <div class="donut-leg-count">${item.count}</div>
      <div class="donut-leg-pct">${pct}%</div>
    </div>`;
    })
    .join('');
}

function renderFunil(stageData, total) {
  const maxCount = Math.max(...stageData.map(x => x.count), 1);
  const nonFinalData = stageData.filter(x => !x.stage.is_final);
  const gargaloIdx = nonFinalData.length
    ? nonFinalData.indexOf(nonFinalData.reduce((a, b) => (b.count > a.count ? b : a)))
    : -1;

  document.getElementById('dg-funil-list').innerHTML =
    stageData
      .map((item, i) => {
        const color = item.stage.color || STAGE_COLORS[i % STAGE_COLORS.length];
        const pct = maxCount ? Math.round((item.count / maxCount) * 100) : 0;
        const pctTot = total ? Math.round((item.count / total) * 100) : 0;
        const isGarg = !item.stage.is_final && item === nonFinalData[gargaloIdx];
        return `<div class="funil-row2">
      <div class="funil2-name" style="color:${cor(color)}">${esc(item.stage.name)}</div>
      <div class="funil2-bar-wrap"><div class="funil2-bar" style="width:${pct}%;background:${cor(color)}"></div></div>
      <div class="funil2-count">${item.count}</div>
      <div class="funil2-pct">${pctTot}%</div>
      <div class="funil2-badges">${isGarg ? '<span class="badge-gargalo">GARGALO</span>' : ''}</div>
    </div>`;
      })
      .join('') || '<div style="color:var(--t3);font-size:.78rem">Nenhum processo.</div>';
}

function groupBy(cases, fn) {
  const map = {};
  cases.forEach(c => {
    const key = fn(c) || '(sem informação)';
    map[key] = (map[key] || 0) + 1;
  });
  return Object.entries(map)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
}

function renderDistList(elId, items, color) {
  const el = document.getElementById(elId);
  if (!el) return;
  const max = items.length ? items[0][1] : 1;
  el.innerHTML =
    items
      .map(
        ([name, count], i) => `
    <div class="dist-row">
      <div class="dist-num">${i + 1}</div>
      <div class="dist-name">${esc(name)}</div>
      <div class="dist-bar-wrap"><div class="dist-bar" style="width:${Math.round((count / max) * 100)}%;background:${cor(color)}"></div></div>
      <div class="dist-val">${count}</div>
    </div>`
      )
      .join('') || '<div style="color:var(--t3);font-size:.75rem">Sem dados.</div>';
}

// Só a vista que está na tela. Quadro, lista e painel eram redesenhados os três a
// cada gravação, e dois deles estavam escondidos. Quem troca de vista passa por
// switchTab, que desenha a nova.
export function desenharVistas() {
  const aVista = id => {
    const n = document.getElementById(id);
    return !!n && n.style.display !== 'none';
  };
  if (aVista('tab-kanban')) renderKanban();
  if (aVista('tab-lista')) renderList();
  if (aVista('tab-dashboard')) renderDashboard();
  else popularFiltros(); // o cadastro novo aparece no filtro mesmo sem o painel
}
