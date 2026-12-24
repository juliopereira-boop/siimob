// @ts-check
// ─── /manual/:categoria/:artigo ──────────────────────────────────────────────
//
// À esquerda, os outros artigos do assunto; à direita, o índice deste. O texto é
// Markdown e passa pelo renderizador que escapa tudo antes.
import { esc } from '../../../shared/utils/texto.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { lerArtigo } from '../../../modules/manual/dados.js';
import { markdown } from '../../../modules/site/markdown.js';
import { definirPagina, enderecoDe, porGrupo, principal, recado, trilha } from '../base.js';

/** @type {IntersectionObserver|null} */ let olheiro = null;

acoes({
  mnCopiar: () => copiar(),
  mnZoom: el => ampliar(/** @type {HTMLImageElement} */ (el.querySelector('img'))),
  mnZoomFechar: () => /** @type {HTMLDialogElement} */ (document.getElementById('mn-zoom')).close()
});

/** @param {import('../base.js').Indice} ind @param {string} cat @param {string} slug @param {() => boolean} aindaAqui */
export async function telaArtigo(ind, cat, slug, aindaAqui) {
  const c = ind.categorias.find(x => x.slug === cat);
  const item = c && ind.artigos.find(a => a.categoria_id === c.id && a.slug === slug);
  if (!c || !item) return naoAchei();
  /** @type {import('../../../modules/manual/dados.js').Artigo|null} */ let a;
  try {
    a = await lerArtigo(item.id);
  } catch {
    if (aindaAqui())
      principal().innerHTML = recado('Não deu para abrir o artigo', 'Confira a conexão e tente de novo.');
    return;
  }
  if (!aindaAqui()) return;
  if (!a) return naoAchei();

  const irmaos = ind.artigos.filter(x => x.categoria_id === c.id);
  // A ordem de leitura é a que aparece na lista: grupo por grupo.
  const fila = porGrupo(irmaos).flatMap(([, l]) => l);
  const onde = fila.findIndex(x => x.id === item.id);
  const anterior = fila[onde - 1];
  const proximo = fila[onde + 1];
  definirPagina(a.titulo, a.resumo || undefined);
  principal().innerHTML = `
    <div class="sx-wrap mn-artigo">
      ${trilha([
        [c.nome, enderecoDe(c.slug)],
        [a.titulo, '']
      ])}
      <aside class="mn-irmaos">
        <details open><summary>Artigos de ${esc(c.nome)}</summary>
          ${porGrupo(irmaos)
            .map(
              ([g, l]) =>
                `${g ? `<h2>${esc(g)}</h2>` : ''}<ul>${l
                  .map(
                    x =>
                      `<li><a href="${esc(enderecoDe(c.slug, x.slug))}"${x.id === item.id ? ' aria-current="page"' : ''}>${esc(x.titulo)}</a></li>`
                  )
                  .join('')}</ul>`
            )
            .join('')}
        </details>
      </aside>
      <article>
        <header>
          <h1>${esc(a.titulo)}</h1>
          ${a.resumo ? `<p class="mn-resumo">${esc(a.resumo)}</p>` : ''}
          <div class="mn-ficha"><span>${esc(a.autor)}</span><span>Revisado em ${esc(
            new Date(a.atualizado_em).toLocaleDateString('pt-BR', {
              day: 'numeric',
              month: 'long',
              year: 'numeric'
            })
          )}</span><button type="button" data-acao="mnCopiar">Copiar link</button></div>
        </header>
        <nav class="mn-indice" aria-label="Neste artigo" hidden></nav>
        <div class="mn-texto">${markdown(a.conteudo, { manual: true })}</div>
        <nav class="mn-vizinhos" aria-label="Outros artigos">
          ${anterior ? `<a href="${esc(enderecoDe(c.slug, anterior.slug))}"><small>Anterior</small>${esc(anterior.titulo)}</a>` : '<span></span>'}
          ${proximo ? `<a href="${esc(enderecoDe(c.slug, proximo.slug))}"><small>Próximo</small>${esc(proximo.titulo)}</a>` : ''}
        </nav>
      </article>
    </div>`;
  // No celular a lista de irmãos vem antes do texto: nasce fechada para não empurrá-lo.
  if (matchMedia('(max-width: 900px)').matches) principal().querySelector('details')?.removeAttribute('open');
  principal().querySelector('[aria-current=page]')?.scrollIntoView({ block: 'nearest' });
  montarIndice();
  prepararImagens();
  const alvo = location.hash && document.getElementById(decodeURIComponent(location.hash.slice(1)));
  if (alvo) alvo.scrollIntoView();
  else scrollTo(0, 0);
}

function naoAchei() {
  definirPagina('Artigo não encontrado');
  principal().innerHTML = recado(
    'Artigo não encontrado',
    'O endereço pode ter mudado ou o artigo saiu do ar. Procure pela busca.'
  );
}

function montarIndice() {
  olheiro?.disconnect();
  const nav = /** @type {HTMLElement} */ (principal().querySelector('.mn-indice'));
  const titulos = /** @type {HTMLElement[]} */ ([...principal().querySelectorAll('.mn-texto h2')]);
  if (titulos.length < 2) return;
  nav.hidden = false;
  nav.innerHTML = `<strong>Neste artigo</strong><ol>${titulos
    .map(t => `<li><a href="#${esc(t.id)}">${esc(t.textContent || '')}</a></li>`)
    .join('')}</ol>`;
  const links = [...nav.querySelectorAll('a')];
  olheiro = new IntersectionObserver(
    vistos =>
      vistos.forEach(v => {
        if (!v.isIntersecting) return;
        links.forEach(l => l.classList.toggle('aqui', l.hash === '#' + v.target.id));
      }),
    { rootMargin: '-80px 0px -70% 0px' }
  );
  titulos.forEach(t => /** @type {IntersectionObserver} */ (olheiro).observe(t));
}

// A imagem vira botão: clicar amplia. A legenda já diz o que ela mostra.
function prepararImagens() {
  principal()
    .querySelectorAll('.mn-texto figure > img')
    .forEach(img => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.acao = 'mnZoom';
      b.setAttribute('aria-label', 'Ampliar imagem: ' + (img.getAttribute('alt') || ''));
      img.replaceWith(b);
      b.append(img);
    });
}

function ampliar(/** @type {HTMLImageElement|null} */ img) {
  if (!img) return;
  const d = /** @type {HTMLDialogElement} */ (document.getElementById('mn-zoom'));
  const copia = /** @type {HTMLImageElement} */ (img.cloneNode());
  copia.loading = 'eager';
  d.replaceChildren(copia);
  d.showModal();
}

async function copiar() {
  const aviso = /** @type {HTMLElement} */ (document.getElementById('mn-aviso'));
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname);
    aviso.textContent = 'Link copiado';
  } catch {
    aviso.textContent = 'O navegador não deixou copiar. Copie da barra de endereço.';
  }
  aviso.classList.add('on');
  setTimeout(() => aviso.classList.remove('on'), 2400);
}
