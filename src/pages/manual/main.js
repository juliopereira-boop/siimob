// @ts-check
// ─── /manual: o manual de uso ────────────────────────────────────────────────
//
// Uma página para as quatro telas; o endereço decide:
//   /manual                        telas/inicio.js
//   /manual/busca?q=               telas/busca.js
//   /manual/:categoria             telas/categoria.js
//   /manual/:categoria/:artigo     telas/artigo.js
// Aberta pela lâmpada do cabeçalho e por quem ainda não é cliente: não pede
// login nem carrega o casco do sistema. O conteúdo é do superadmin › Manual.
import { marcaSvg, NOME_MARCA } from '../../modules/site/marca.js';
import { lerIndice } from '../../modules/manual/dados.js';
import { principal, recado } from './base.js';
import { campoDeBusca, fecharBuscas, ligarBuscas } from './busca-viva.js';
import { telaArtigo } from './telas/artigo.js';
import { telaBusca } from './telas/busca.js';
import { telaCategoria } from './telas/categoria.js';
import { telaInicio } from './telas/inicio.js';

let visita = 0;
// O endereço da tela desenhada, sem a âncora.
let desenhado = '';

async function pintar() {
  const minha = ++visita;
  const aindaAqui = () => minha === visita;
  desenhado = location.pathname + location.search;
  fecharBuscas();
  const [, , cat = '', artigo = ''] = location.pathname.split('/').map(p => {
    try {
      return decodeURIComponent(p);
    } catch {
      return p;
    }
  });
  const termo = cat === 'busca' ? new URLSearchParams(location.search).get('q') || '' : '';
  topo(!cat, termo);
  if (cat === 'busca') return telaBusca(termo.trim(), aindaAqui);
  /** @type {import('./base.js').Indice} */ let indice;
  try {
    indice = await lerIndice();
  } catch {
    if (aindaAqui())
      principal().innerHTML = recado('O manual não respondeu', 'Confira a conexão e abra de novo.');
    return;
  }
  if (!aindaAqui()) return;
  if (artigo) return telaArtigo(indice, cat, artigo, aindaAqui);
  if (cat) telaCategoria(indice, cat);
  else telaInicio(indice);
}

// No início a busca é a do meio da tela; nas outras, mora no topo.
function topo(/** @type {boolean} */ inicio, /** @type {string} */ termo) {
  const t = /** @type {HTMLElement} */ (document.getElementById('mn-topo'));
  t.classList.toggle('mn-topo-inicio', inicio);
  t.innerHTML = `<div class="sx-wrap sx-escuro">
    <a class="sx-marca" href="/manual" aria-label="SIIMOB, início do manual">${marcaSvg({ id: 'mnm', tamanho: 28, claro: true })}${NOME_MARCA}<b>Manual de uso</b></a>
    ${inicio ? '' : campoDeBusca('mn-busca-topo', 'Buscar no manual', termo)}
    <a class="mn-entrar" href="/login">Entrar no sistema</a>
  </div>`;
}

function ir(/** @type {string} */ url) {
  const u = new URL(url, location.href);
  if (u.href !== location.href) history.pushState(null, '', u);
  pintar();
  scrollTo(0, 0);
  // Quem usa leitor de tela precisa saber que a tela trocou.
  principal().focus({ preventScroll: true });
}

ligarBuscas(ir);

// Link do próprio manual troca a tela sem recarregar. Ctrl, Shift, botão do meio
// e target continuam sendo do navegador; âncora (#) também.
document.addEventListener('click', ev => {
  if (ev.defaultPrevented || ev.button || ev.ctrlKey || ev.metaKey || ev.shiftKey || ev.altKey) return;
  const a = /** @type {HTMLAnchorElement|null} */ (/** @type {HTMLElement} */ (ev.target).closest('a[href]'));
  if (!a || a.target || a.origin !== location.origin || !/^\/manual(\/|$)/.test(a.pathname)) return;
  if (a.hash && a.pathname === location.pathname) return;
  ev.preventDefault();
  ir(a.href);
});
// Voltar do navegador. Trocar só a âncora também dispara popstate: a tela é a mesma.
window.addEventListener('popstate', () => {
  if (location.pathname + location.search !== desenhado) pintar();
});

pintar();
