// ─── O que toda aba do superadmin usa ────────────────────────────────────
// Acesso ao banco, aviso e janela.
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { SA_KEY, SA_URL } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeModal,
  toast
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeModal: el => closeModal(el.dataset.id)
});

export function saHeaders(extra = {}) {
  return { 'Content-Type': 'application/json', apikey: SA_KEY, Authorization: `Bearer ${SA_KEY}`, ...extra };
}
export function saRest(table) {
  return `${SA_URL}/rest/v1/${table}`;
}
export const brlSA = n => (Number(n) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

// ─── Password hash ────────────────────────────────────────────────────────────
export async function saHash(plain) {
  const enc = new TextEncoder().encode(plain + '::a1');
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

export function setEl(id, v) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}

export function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}
export function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

export function toast(msg, type = 'info') {
  const el = document.getElementById('sa-toast');
  const item = document.createElement('div');
  item.className = `toast-item toast-${type}`;
  item.textContent = msg;
  el.appendChild(item);
  setTimeout(() => item.remove(), 4500);
}
