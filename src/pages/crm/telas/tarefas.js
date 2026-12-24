// ─── Leads › Tarefas ─────────────────────────────────────────────────────
// O que está pendente.
import { a1Svg } from '../../../shared/ui/modulo-shell.js';
import { esc } from '../../../shared/utils/texto.js';
import { fmtDate } from '../base.js';
import { G } from '../estado.js';
import { taskState } from './quadro.js';

// ─── Tarefas ─────────────────────────────────────────────────────────────────
function pendingTasks() {
  return G.leads
    .filter(l => !(l.payload && l.payload.archived))
    .map(l => ({ l, t: taskState(l) }))
    .filter(x => x.t)
    .sort((a, b) => new Date(a.t.date) - new Date(b.t.date));
}
export function refreshTaskBadge() {
  const over = pendingTasks().filter(x => x.t.over || x.t.today).length;
  // O selo mora na sub-barra, que e desenhada pelo casco DEPOIS que esta tela
  // carrega os dados. Se ainda nao existe, nao ha o que atualizar — e derrubar
  // a tela inteira por causa de um contador seria trocar um numero por nada.
  const el = document.getElementById('task-badge');
  if (el) el.textContent = over ? String(over) : '';
}
export function renderTarefas() {
  const el = document.getElementById('tab-tarefas');
  const list = pendingTasks();
  if (!list.length) {
    el.innerHTML =
      '<div class="panel" style="padding:2rem;text-align:center;color:var(--t3)">Nenhuma tarefa/follow-up agendado.</div>';
    return;
  }
  el.innerHTML = `<div class="panel" style="overflow:hidden"><table class="pt-table"><thead><tr><th>Quando</th><th>Lead</th><th>Ação</th><th>Corretor</th><th></th></tr></thead><tbody>${list
    .map(
      ({ l, t }) => `<tr>
      <td><span class="pt-badge ${t.over ? 'pt-off' : t.today ? '' : 'pt-on'}" style="${t.today && !t.over ? 'background:#fef9c3;color:#854d0e' : ''}">${t.over ? 'Atrasada · ' : t.today ? 'Hoje · ' : ''}${fmtDate(t.date)}</span></td>
      <td><b>${esc(l.client_name || '')}</b>${l.client_phone ? `<div style="font-size:.7rem;color:var(--t3)">${esc(l.client_phone)}</div>` : ''}</td>
      <td>${esc(t.desc || '—')}</td>
      <td>${esc(l.broker_name || '—')}</td>
      <td style="text-align:right;white-space:nowrap">${(l.client_phone || '').replace(/\\D/g, '') ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waTo" data-phone="${esc((l.client_phone || '').replace(/\\D/g, ''))}" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button> ` : ''}<button class="mini-btn" data-acao="openLead" data-id="${esc(l.id)}">Abrir</button></td>
    </tr>`
    )
    .join('')}</tbody></table></div>`;
}
