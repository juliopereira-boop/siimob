// @ts-check
// ─── O que as telas do manual dividem ────────────────────────────────────────
import { esc } from '../../shared/utils/texto.js';
import { realcar } from '../../modules/manual/dados.js';

/** @typedef {import('../../modules/manual/dados.js').Indice} Indice */

export const principal = () => /** @type {HTMLElement} */ (document.getElementById('conteudo'));

/** Texto com as palavras procuradas marcadas. Escapa cada pedaço. */
export function realcado(/** @type {string|null} */ texto, /** @type {string[]} */ palavras) {
  return realcar(texto || '', palavras)
    .map(([t, achou]) => (achou ? `<mark>${esc(t)}</mark>` : esc(t)))
    .join('');
}

export const enderecoDe = (/** @type {string} */ categoria, /** @type {string=} */ artigo) =>
  `/manual/${encodeURIComponent(categoria)}${artigo ? '/' + encodeURIComponent(artigo) : ''}`;

export const quantos = (/** @type {number} */ n) => `${n} ${n === 1 ? 'artigo' : 'artigos'}`;

/** Título e descrição da aba do navegador e do link compartilhado. */
export function definirPagina(/** @type {string} */ titulo, /** @type {string=} */ descricao) {
  document.title = titulo ? `${titulo} | Manual do SIIMOB` : 'Manual de uso | SIIMOB';
  const d =
    descricao || 'Manual de uso do SIIMOB: passo a passo de cada tela, com imagens, do lead ao registro.';
  document.head.querySelector('meta[name="description"]')?.setAttribute('content', d);
  document.head.querySelector('meta[property="og:title"]')?.setAttribute('content', document.title);
  document.head.querySelector('meta[property="og:description"]')?.setAttribute('content', d);
}

/** @param {[string, string][]} passos [rótulo, endereço]; o último é onde a pessoa está */
export function trilha(passos) {
  return `<nav class="mn-trilha" aria-label="Você está em"><ol>
    <li><a href="/manual">Início</a></li>
    ${passos
      .map(([rotulo, url], i) =>
        i === passos.length - 1
          ? `<li aria-current="page">${esc(rotulo)}</li>`
          : `<li><a href="${esc(url)}">${esc(rotulo)}</a></li>`
      )
      .join('')}
  </ol></nav>`;
}

/** Tela de "não achei" ou "não deu para abrir". */
export function recado(/** @type {string} */ titulo, /** @type {string} */ texto) {
  return `<section class="sx-wrap mn-recado"><h1>${esc(titulo)}</h1><p>${esc(texto)}</p>
    <a class="sx-btn sx-btn-mar" href="/manual">Ir para o início do manual</a></section>`;
}

/** Artigos de uma categoria, separados pelo grupo e na ordem do superadmin. */
export function porGrupo(/** @type {Indice['artigos']} */ artigos) {
  /** @type {Map<string, Indice['artigos']>} */ const grupos = new Map();
  for (const a of artigos) {
    const g = a.grupo || '';
    const lista = grupos.get(g);
    if (lista) lista.push(a);
    else grupos.set(g, [a]);
  }
  return [...grupos];
}
