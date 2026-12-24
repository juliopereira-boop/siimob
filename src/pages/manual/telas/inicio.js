// @ts-check
// ─── /manual: a pergunta, a busca e os assuntos ──────────────────────────────
import { esc } from '../../../shared/utils/texto.js';
import { iconeManual } from '../../../modules/manual/icones.js';
import { definirPagina, enderecoDe, principal, quantos } from '../base.js';
import { campoDeBusca } from '../busca-viva.js';

/** @param {import('../base.js').Indice} ind */
export function telaInicio(ind) {
  definirPagina('');
  const doAssunto = (/** @type {string} */ id) => ind.artigos.filter(a => a.categoria_id === id);
  // Assunto sem artigo publicado não leva a lugar nenhum: não aparece.
  const cats = ind.categorias.filter(c => doAssunto(c.id).length);
  const [primeira, ...outras] = cats;
  principal().innerHTML = `
    <section class="mn-abre">
      <div class="mn-luz" aria-hidden="true">
        <span class="mn-luz-fio"></span>
        <svg viewBox="0 0 24 24" width="54" height="54" fill="none" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">
          <g transform="rotate(180 12 12)"><path class="mn-luz-cupula" d="M12 2.6a6.9 6.9 0 0 0-4.3 12.3c.8.7 1.3 1.5 1.5 2.4h5.6c.2-.9.7-1.7 1.5-2.4A6.9 6.9 0 0 0 12 2.6z"/>
          <path class="mn-luz-filamento" d="M9.7 10.2l1.5 1.5.8-1.5.8 1.5 1.5-1.5M12 11.9v5.2"/><path class="mn-luz-rosca" d="M9.6 19.4h4.8M10.6 21.5h2.8"/></g></svg>
        <span class="mn-luz-facho"></span>
      </div>
      <div class="sx-wrap mn-abre-in">
        <h1>O que você quer fazer?</h1>
        ${campoDeBusca('mn-busca-inicio', 'Escreva a tarefa, a tela ou o botão')}
        <p>${ind.artigos.length ? `${quantos(ind.artigos.length)} com o passo a passo e as imagens das telas.` : 'O passo a passo de cada tela, com imagens.'}</p>
      </div>
    </section>
    <section class="sx-wrap mn-assuntos" aria-label="Assuntos">
      ${
        primeira
          ? `<div class="mn-primeiro">
              <a class="mn-assunto" href="${esc(enderecoDe(primeira.slug))}">
                <span class="mn-assunto-ic">${iconeManual(primeira.icone, 26)}</span>
                <h2>${esc(primeira.nome)}</h2><p>${esc(primeira.descricao || '')}</p>
                <small>${quantos(doAssunto(primeira.id).length)}</small></a>
              <ul>${doAssunto(primeira.id)
                .slice(0, 6)
                .map(a => `<li><a href="${esc(enderecoDe(primeira.slug, a.slug))}">${esc(a.titulo)}</a></li>`)
                .join('')}</ul>
            </div>
            <div class="mn-grade">${outras
              .map(
                c => `<a class="mn-assunto" href="${esc(enderecoDe(c.slug))}">
                  <span class="mn-assunto-ic">${iconeManual(c.icone)}</span>
                  <h2>${esc(c.nome)}</h2><p>${esc(c.descricao || '')}</p>
                  <small>${quantos(doAssunto(c.id).length)}</small></a>`
              )
              .join('')}</div>`
          : '<p class="mn-vazio">Os artigos estão sendo publicados. Volte em instantes.</p>'
      }
    </section>`;
}
