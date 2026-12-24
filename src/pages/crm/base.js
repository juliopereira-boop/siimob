// ─── O que toda tela de Leads usa ────────────────────────────────────────
// Aviso, janela, campo e formatação.
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { G } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeModal,
  toast,
  val
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeModal: el => closeModal(el.dataset.id)
});

export function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'modal-lead') {
    G.editingId = null;
    G.editingData = null;
  }
}
export function val(id) {
  const el = document.getElementById(id);
  return el ? String(el.value).trim() : '';
}
export function fmtBRL(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
export function fmtDate(d) {
  if (!d) return '—';
  const x = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}
export function fmtDT(d) {
  return d
    ? new Date(d).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '—';
}
export function toast(msg, type = 'info') {
  const w = document.getElementById('toast-wrap');
  const d = document.createElement('div');
  d.className = `toast toast-${type}`;
  d.textContent = msg;
  w.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}
