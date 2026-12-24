// @ts-check
// ─── /manual/:categoria: todos os artigos de um assunto ──────────────────────
import { esc } from '../../../shared/utils/texto.js';
import { iconeManual } from '../../../modules/manual/icones.js';
import { definirPagina, enderecoDe, porGrupo, principal, quantos, recado, trilha } from '../base.js';

/** @param {import('../base.js').Indice} ind @param {string} slug */
export function telaCategoria(ind, slug) {
  const c = ind.categorias.find(x => x.slug === slug);
  if (!c) {
    definirPagina('Assunto não encontrado');
    principal().innerHTML = recado(
      'Assunto não encontrado',
      'O endereço pode ter mudado. Procure pelo início ou pela busca.'
    );
    return;
  }
  const artigos = ind.artigos.filter(a => a.categoria_id === c.id);
  definirPagina(c.nome, c.descricao || undefined);
  principal().innerHTML = `
    <div class="sx-wrap">
      ${trilha([[c.nome, '']])}
      <header class="mn-cab">
        <span class="mn-assunto-ic">${iconeManual(c.icone, 28)}</span>
        <div><h1>${esc(c.nome)}</h1><p>${esc(c.descricao || '')}</p></div>
        <small>${quantos(artigos.length)}</small>
      </header>
      ${
        artigos.length
          ? porGrupo(artigos)
              .map(
                ([grupo, lista]) => `<section class="mn-grupo">
                  <h2>${esc(grupo || 'Artigos')}</h2>
                  <ul>${lista
                    .map(
                      a => `<li><a href="${esc(enderecoDe(c.slug, a.slug))}"><strong>${esc(a.titulo)}</strong>
                        ${a.resumo ? `<span>${esc(a.resumo)}</span>` : ''}</a></li>`
                    )
                    .join('')}</ul>
                </section>`
              )
              .join('')
          : '<p class="mn-vazio">Este assunto ainda não tem artigo publicado.</p>'
      }
    </div>`;
}
