// ─── O que todo o editor usa ─────────────────────────────────────────────
// Aviso e cor.
import { expor } from '../../shared/utils/expor.js';
import { COLORS } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  toast
});

export function buildColorRow() {
  const row = document.getElementById('color-row');
  COLORS.forEach(c => {
    const d = document.createElement('div');
    d.className = 'color-swatch';
    d.style.background = c;
    d.dataset.color = c;
    d.addEventListener('click', () => selectColor(c));
    row.appendChild(d);
  });
}

export function selectColor(c) {
  document
    .querySelectorAll('.color-swatch')
    .forEach(el => el.classList.toggle('active', el.dataset.color === c));
}

export function getSelectedColor() {
  const el = document.querySelector('.color-swatch.active');
  return el ? el.dataset.color : '#6366f1';
}

export function toast(msg, type = 'info') {
  const el = document.getElementById('a1-toast');
  const d = document.createElement('div');
  d.className = `toast-item toast-${type}`;
  d.textContent = msg;
  el.appendChild(d);
  setTimeout(() => d.remove(), 3000);
}
