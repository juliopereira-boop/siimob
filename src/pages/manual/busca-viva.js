// @ts-check
// ─── O campo de busca, com os resultados embaixo enquanto se digita ──────────
//
// O mesmo campo aparece grande no início e pequeno no topo das outras telas. É
// um combobox: seta para baixo e para cima andam pelos resultados, Enter abre,
// Esc fecha. Enter sem escolher nada leva para a página com todos.
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { buscar } from '../../modules/manual/dados.js';
import { enderecoDe, realcado } from './base.js';

const VISIVEIS = 7;
/** @type {ReturnType<typeof setTimeout>|undefined} */ let espera;
let pedido = 0;

acoes({
  mnBuscar: el => digitar(/** @type {HTMLInputElement} */ (el)),
  mnBuscarFoco: el => {
    const campo = /** @type {HTMLInputElement} */ (el);
    if (campo.value.trim() && lista(campo).innerHTML) mostrar(campo, true);
  }
});

export function campoDeBusca(/** @type {string} */ id, /** @type {string} */ dica, valor = '') {
  return `<form class="mn-busca" role="search" action="/manual/busca" data-busca>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>
    <input id="${id}" name="q" type="search" autocomplete="off" spellcheck="false" maxlength="120"
      placeholder="${esc(dica)}" aria-label="${esc(dica)}" value="${esc(valor)}" role="combobox"
      aria-expanded="false" aria-autocomplete="list" aria-controls="${id}-lista"
      data-acao-input="mnBuscar" data-acao-focus="mnBuscarFoco">
    <div class="mn-achados" id="${id}-lista" role="listbox" aria-label="Resultados" hidden></div>
  </form>`;
}

const lista = (/** @type {HTMLInputElement} */ campo) =>
  /** @type {HTMLElement} */ (document.getElementById(campo.id + '-lista'));

function mostrar(/** @type {HTMLInputElement} */ campo, /** @type {boolean} */ sim) {
  lista(campo).hidden = !sim;
  campo.setAttribute('aria-expanded', String(sim));
  if (!sim) campo.removeAttribute('aria-activedescendant');
}

function digitar(/** @type {HTMLInputElement} */ campo) {
  clearTimeout(espera);
  const termo = campo.value.trim();
  // Resposta de uma busca mais velha não pode cobrir a mais nova.
  const meu = ++pedido;
  if (termo.length < 2) {
    lista(campo).innerHTML = '';
    return mostrar(campo, false);
  }
  espera = setTimeout(async () => {
    let html;
    try {
      const r = await buscar(termo, VISIVEIS);
      html = r.itens.length
        ? r.itens
            .map(
              (
                a,
                i
              ) => `<a class="mn-achado" role="option" id="${campo.id}-op${i}" aria-selected="false" tabindex="-1"
                href="${esc(enderecoDe(a.categoria, a.slug))}"><span>${realcado(a.titulo, r.palavras)}</span>
                <small>${esc(a.categoria_nome)}</small></a>`
            )
            .join('') +
          (r.total > r.itens.length
            ? `<a class="mn-achado mn-achado-todos" role="option" id="${campo.id}-op${r.itens.length}" aria-selected="false" tabindex="-1"
                href="/manual/busca?q=${encodeURIComponent(termo)}">Ver os ${r.total} resultados</a>`
            : '')
        : `<p class="mn-achado-nada">Nada com essas palavras. Tente o nome da tela ou do botão.</p>`;
    } catch {
      html = `<p class="mn-achado-nada">A busca não respondeu. Tente de novo em instantes.</p>`;
    }
    if (meu !== pedido || !campo.isConnected) return;
    lista(campo).innerHTML = html;
    campo.removeAttribute('aria-activedescendant');
    mostrar(campo, true);
  }, 160);
}

/** Desiste da busca em curso e fecha qualquer lista aberta (troca de tela). */
export function fecharBuscas() {
  clearTimeout(espera);
  pedido++;
  document
    .querySelectorAll('[data-busca] input')
    .forEach(c => mostrar(/** @type {HTMLInputElement} */ (c), false));
}

function andar(/** @type {HTMLInputElement} */ campo, /** @type {number} */ passo) {
  const ops = /** @type {HTMLElement[]} */ ([...lista(campo).querySelectorAll('[role=option]')]);
  if (!ops.length) return;
  mostrar(campo, true);
  const atual = ops.findIndex(o => o.getAttribute('aria-selected') === 'true');
  const novo = atual < 0 ? (passo > 0 ? 0 : ops.length - 1) : (atual + passo + ops.length) % ops.length;
  ops.forEach((o, i) => o.setAttribute('aria-selected', String(i === novo)));
  campo.setAttribute('aria-activedescendant', ops[novo].id);
  ops[novo].scrollIntoView({ block: 'nearest' });
}

/** Liga teclado, clique fora e envio. Uma vez por página. @param {(url: string) => void} ir */
export function ligarBuscas(ir) {
  document.addEventListener('keydown', ev => {
    const alvo = /** @type {HTMLElement} */ (ev.target);
    if (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName)) {
      ev.preventDefault();
      /** @type {HTMLElement|null} */ (document.querySelector('[data-busca] input'))?.focus();
      return;
    }
    if (!alvo.matches('[data-busca] input')) return;
    const campo = /** @type {HTMLInputElement} */ (alvo);
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      andar(campo, ev.key === 'ArrowDown' ? 1 : -1);
    } else if (ev.key === 'Escape') mostrar(campo, false);
  });
  document.addEventListener('submit', ev => {
    const form = /** @type {HTMLElement} */ (ev.target);
    if (!form.matches('[data-busca]')) return;
    ev.preventDefault();
    const campo = /** @type {HTMLInputElement} */ (form.querySelector('input'));
    const escolhido = lista(campo).hidden ? null : form.querySelector('[aria-selected=true]');
    const termo = campo.value.trim();
    if (escolhido) ir(/** @type {HTMLAnchorElement} */ (escolhido).href);
    else if (termo) ir('/manual/busca?q=' + encodeURIComponent(termo));
  });
  document.addEventListener('pointerdown', ev => {
    const dentro = /** @type {HTMLElement} */ (ev.target).closest('[data-busca]');
    document.querySelectorAll('[data-busca] input').forEach(c => {
      if (c.closest('[data-busca]') !== dentro) mostrar(/** @type {HTMLInputElement} */ (c), false);
    });
  });
}
