// ─── Registro › Listagem ─────────────────────────────────────────────────
// /registro/listagem
import { cor, esc, fmtCpf } from '../../../shared/utils/texto.js';
import { fmtMoney } from '../base.js';
import { G } from '../estado.js';

// ─── List View ─────────────────────────────────────────────────────────────────
export function renderList() {
  const search = (document.getElementById('rg-list-search')?.value || '').toLowerCase();
  const stageFilter = document.getElementById('rg-list-stage')?.value || '';
  const itbiFilter = document.getElementById('rg-list-itbi')?.value || '';

  const cases = G.cases.filter(c => {
    if (stageFilter && c.stage_name !== stageFilter) return false;
    if (itbiFilter && (c.payload?.itbi_status || '') !== itbiFilter) return false;
    if (search) {
      return (
        (c.client_name || '').toLowerCase().includes(search) ||
        (c.client_cpf || '').includes(search) ||
        (c.development || '').toLowerCase().includes(search)
      );
    }
    return true;
  });

  document.getElementById('rg-list-count').textContent =
    cases.length !== G.cases.length ? `${cases.length} de ${G.cases.length}` : '';

  const now = new Date();
  document.getElementById('rg-list-tbody').innerHTML = cases.length
    ? cases
        .map(c => {
          const p = c.payload || {};
          const days = Math.floor((now - new Date(c.created_at)) / 86400000);
          const itbi = p.itbi_status || '—';
          const itbiCls =
            itbi === 'pago' ? 'itbi-pill-pago' : itbi === 'vencido' ? 'itbi-pill-venc' : 'itbi-pill-pend';
          const st = G.stages.find(s => s.id === c.stage_id);
          const stClr = st?.color || '#6B827D';
          return `<tr data-acao="openCase" data-id="${esc(c.id)}" style="cursor:pointer">
          <td><span class="tbl-name">${esc(c.client_name)}</span></td>
          <td><span class="tbl-cpf">${esc(fmtCpf(c.client_cpf) || '—')}</span></td>
          <td>${esc(c.development || '—')}${c.unit ? ' · ' + esc(c.unit) : ''}</td>
          <td><span style="display:inline-flex;align-items:center;gap:.3rem">
            <span style="width:7px;height:7px;border-radius:50%;background:${cor(stClr)};display:inline-block"></span>
            ${esc(c.stage_name || '—')}</span></td>
          <td>${esc(p.banco_name || '—')}</td>
          <td>${esc(p.cartorio_name || '—')}</td>
          <td><span class="stage-pill ${itbiCls}">${esc(itbi)}</span></td>
          <td class="tbl-mono">${p.itbi_valor ? 'R$' + fmtMoney(p.itbi_valor) : '—'}</td>
          <td class="tbl-mono">${esc(p.num_prenotacao || '—')}</td>
          <td class="tbl-mono">${esc(p.num_matricula || '—')}</td>
          <td class="tbl-mono">${days}d</td>
          <td><button class="btn btn-ghost btn-xs">Abrir</button></td>
        </tr>`;
        })
        .join('')
    : '<tr><td colspan="12" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum processo encontrado.</td></tr>';
}
