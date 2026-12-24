// @ts-check
// ─── /manual/busca?q=: todos os resultados ───────────────────────────────────
import { esc } from '../../../shared/utils/texto.js';
import { buscar } from '../../../modules/manual/dados.js';
import { definirPagina, enderecoDe, principal, realcado, trilha } from '../base.js';

/** @param {string} termo @param {() => boolean} aindaAqui */
export async function telaBusca(termo, aindaAqui) {
  definirPagina(termo ? `Busca por ${termo}` : 'Busca');
  const moldura = (/** @type {string} */ titulo, /** @type {string} */ dentro) => {
    if (!aindaAqui()) return;
    principal().innerHTML = `<div class="sx-wrap">${trilha([['Busca', '']])}
      <header class="mn-cab"><div><h1>${titulo}</h1></div></header>${dentro}</div>`;
  };
  if (!termo) return moldura('Escreva o que procura no campo do topo', '');
  moldura(`Procurando “${esc(termo)}”`, '');
  try {
    const r = await buscar(termo, 100);
    moldura(
      `${r.total === 1 ? '1 resultado' : r.total + ' resultados'} para “${esc(termo)}”`,
      r.itens.length
        ? `<ul class="mn-resultados">${r.itens
            .map(
              a => `<li><a href="${esc(enderecoDe(a.categoria, a.slug))}"><small>${esc(a.categoria_nome)}</small>
                <strong>${realcado(a.titulo, r.palavras)}</strong>
                <span>${realcado(a.trecho || a.resumo, r.palavras)}</span></a></li>`
            )
            .join('')}</ul>`
        : `<p class="mn-vazio">Nenhum artigo tem todas essas palavras. Tente menos palavras, ou o nome que aparece na tela ou no botão.</p>`
    );
  } catch {
    moldura('A busca não respondeu', '<p class="mn-vazio">Confira a conexão e tente de novo.</p>');
  }
}
