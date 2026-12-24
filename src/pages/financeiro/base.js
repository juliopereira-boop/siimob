// @ts-check
// ─── O que toda tela do Financeiro usa ───────────────────────────────────
// Formatação, aviso, janela e tabela.
import { acoes } from '../../shared/ui/acoes.js';
import { hojeISO } from '../../shared/utils/datas.js';
import { esc } from '../../shared/utils/texto.js';
import { recarregar } from './banco.js';
import { ERROS, G, ST_COM } from './estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnFechar: () => fecharModal(),
  fnFecharFundo: (el, ev) => {
    if (ev.target === el) fecharModal();
  },
  fnSalvarModal: () => salvarModal()
});

export const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

// ─── Formatação ──────────────────────────────────────────────────────────────
export const brl = (/** @type {any} */ v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const data = (/** @type {string|null|undefined} */ d) =>
  d ? d.slice(0, 10).split('-').reverse().join('/') : '';
export const mes = (/** @type {string} */ d) => {
  const [a, m] = String(d || '').split('-');
  return a && m ? `${m}/${a}` : '';
};
export const num = (/** @type {string} */ s) => {
  const t = String(s ?? '').trim();
  if (!t) return NaN;
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
};
export const pct = (/** @type {any} */ v) =>
  `${Number(v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}%`;
export const somaMes = (/** @type {string} */ ym, /** @type {number} */ n) => {
  const [a, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
export const idNeg = (/** @type {any} */ n) =>
  n && n.seq ? `NG-${String(n.seq).padStart(4, '0')}` : 'NG-····';
export const negocio = (/** @type {string|null} */ id) => G.negocios.find(n => n.id === id) || null;
export const categoria = (/** @type {string|null} */ id) => G.categorias.find(c => c.id === id) || null;
export const conta = (/** @type {string|null} */ id) => G.contas.find(c => c.id === id) || null;
export const selo = (/** @type {string} */ tipo, /** @type {string} */ texto) =>
  `<span class="lc-selo lc-selo-${esc(tipo)}">${esc(texto)}</span>`;
export const vencido = (/** @type {any} */ l) => l.status === 'aberto' && l.vencimento < hojeISO();
export const stLanc = (/** @type {any} */ l) => (vencido(l) ? 'vencido' : l.status);
export const ROT_LANC = /** @type {Record<string,string>} */ ({
  aberto: 'Em aberto',
  vencido: 'Vencido',
  pago: 'Pago',
  cancelado: 'Cancelado'
});
export const seloLanc = (/** @type {any} */ l) => {
  const s = stLanc(l);
  return selo(s === 'pago' ? 'ok' : s === 'vencido' ? 'erro' : s === 'aberto' ? 'info' : 'off', ROT_LANC[s]);
};
export const seloCom = (/** @type {any} */ c) =>
  selo(
    c.status === 'paga'
      ? 'ok'
      : c.status === 'liberada'
        ? 'alerta'
        : c.status === 'prevista'
          ? 'info'
          : 'off',
    ST_COM[c.status] || c.status
  );

export function aviso(/** @type {string} */ msg, tipo = 'ok') {
  const d = document.createElement('div');
  d.className = `lc-toast lc-toast-${tipo}`;
  d.textContent = msg;
  $('lc-toasts').appendChild(d);
  setTimeout(() => d.remove(), 4500);
}
export async function motivo(/** @type {Response} */ r) {
  const t = await r.text().catch(() => '');
  const chave = Object.keys(ERROS).find(k => t.includes(k));
  return chave ? ERROS[chave] : 'Não foi possível concluir agora. Confira os dados e tente de novo.';
}

// ─── Modal ───────────────────────────────────────────────────────────────────
export function abrirModal(
  /** @type {string} */ titulo,
  /** @type {string} */ corpo,
  /** @type {null|(() => Promise<any>)} */ salvar,
  rotulo = 'Salvar'
) {
  $('lc-modal-titulo').textContent = titulo;
  $('lc-modal-corpo').innerHTML = corpo;
  $('lc-modal-erro').hidden = true;
  $('lc-modal-pe').innerHTML = salvar
    ? `<button type="button" class="lc-btn" data-acao="fnFechar">Cancelar</button>
       <button type="button" class="lc-btn lc-btn-forte" data-acao="fnSalvarModal" id="lc-modal-ok">${esc(rotulo)}</button>`
    : '<button type="button" class="lc-btn" data-acao="fnFechar">Fechar</button>';
  G.salvar = salvar;
  // A largura é de cada janela: quem precisa da larga pede depois de abrir. Sem
  // tirar aqui, a janela seguinte herdava a largura da ficha da carteira.
  document.querySelector('.lc-modal')?.classList.remove('fn-modal-largo');
  $('lc-fundo').hidden = false;
  // Janela de formulário começa no 1º campo. A de consulta (sem salvar) não: na
  // ficha da carteira o 1º campo é a caixa de uma parcela lá no meio, e o foco
  // rolava a ficha até ela, escondendo o resumo.
  const primeiro = /** @type {HTMLElement|null} */ (
    salvar
      ? $('lc-modal-corpo').querySelector('input,select,textarea')
      : document.querySelector('.lc-modal .lc-x')
  );
  if (primeiro) primeiro.focus({ preventScroll: true });
  $('lc-fundo').scrollTop = 0;
}
export function fecharModal() {
  $('lc-fundo').hidden = true;
  G.salvar = null;
}
async function salvarModal() {
  if (!G.salvar || G.ocupado) return;
  const b = /** @type {HTMLButtonElement} */ ($('lc-modal-ok'));
  b.disabled = true;
  G.ocupado = true;
  try {
    const r = await G.salvar();
    if (r !== 'manter') fecharModal();
    G.ocupado = false;
    await recarregar();
  } catch (e) {
    const msg = /** @type {Error} */ (e).message;
    if (msg === ERROS.versao_desatualizada || msg === ERROS.lancamento_nao_aberto) {
      fecharModal();
      aviso(msg, 'erro');
      G.ocupado = false;
      await recarregar();
      return;
    }
    $('lc-modal-erro').textContent = msg;
    $('lc-modal-erro').hidden = false;
  } finally {
    G.ocupado = false;
    b.disabled = false;
  }
}
export const campo = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ ($(id)).value.trim();
export const marcado = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ ($(id)).checked;
export const opcoes = (/** @type {Record<string,string>} */ m, /** @type {string} */ atual) =>
  Object.entries(m)
    .map(([k, v]) => `<option value="${esc(k)}"${k === atual ? ' selected' : ''}>${esc(v)}</option>`)
    .join('');
export const opcoesLista = (/** @type {any[]} */ l, /** @type {string|null} */ atual, vazio = '— nenhum —') =>
  `<option value="">${esc(vazio)}</option>` +
  l
    .map(
      x =>
        `<option value="${esc(x.id)}"${x.id === atual ? ' selected' : ''}>${esc(x.nome || x.name)}</option>`
    )
    .join('');
export const tabela = (
  /** @type {string[]} */ cab,
  /** @type {string[]} */ linhas,
  vazio = 'Nada por aqui ainda.'
) =>
  linhas.length
    ? `<div class="lc-tbl"><table><thead><tr>${cab.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`
    : `<p class="lc-vazio">${esc(vazio)}</p>`;

export const kpi = (/** @type {string} */ r, /** @type {string} */ v, d = '', tipo = '') =>
  `<div class="lc-kpi ${tipo}"><span>${esc(r)}</span><b>${esc(v)}</b>${d ? `<small>${esc(d)}</small>` : ''}</div>`;
export const somaDias = (/** @type {string} */ iso, /** @type {number} */ n) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
/** Mesmo dia, n meses depois (dia 31 vira o último dia do mês). */
export function somaMesData(/** @type {string} */ iso, /** @type {number} */ n) {
  const [a, m, d] = iso.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + n, 0)).getUTCDate();
  return new Date(Date.UTC(a, m - 1 + n, Math.min(d, ultimo))).toISOString().slice(0, 10);
}
