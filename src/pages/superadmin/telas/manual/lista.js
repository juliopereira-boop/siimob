// @ts-check
// ─── /superadmin/manual: os artigos ──────────────────────────────────────────
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { M, excluir, importarDoSistema, mover, mudar } from './dados.js';
import { corpo, irPara, pintar } from './index.js';

const F = { assunto: '', texto: '', so: '' };
const T = 'a1_manual_artigos';

acoes({
  mnaFiltro: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    F[/** @type {keyof typeof F} */ (i.dataset.f)] = i.value;
    pintarTabela();
  },
  mnaEditar: el => irPara('artigo/' + el.dataset.id),
  mnaNovo: () => irPara('artigo/novo'),
  mnaPublicar: el =>
    comAviso(
      el,
      a => mudar(T, a.id, { publicado: !a.publicado }),
      a => (a.publicado ? 'Artigo fora do ar' : 'Artigo no ar')
    ),
  mnaMover: el =>
    comAviso(el, a =>
      mover(
        T,
        M.artigos.filter(x => x.categoria_id === a.categoria_id),
        a.id,
        Number(el.dataset.d)
      )
    ),
  mnaExcluir: el => {
    const a = M.artigos.find(x => x.id === el.dataset.id);
    if (a && confirm(`Excluir "${a.titulo}" do manual? Isso não pode ser desfeito.`))
      comAviso(
        el,
        x => excluir(T, x.id),
        () => 'Artigo excluído'
      );
  },
  mnaImportar: el => importar(/** @type {HTMLButtonElement} */ (el))
});

/**
 * @param {HTMLElement} el @param {(a: import('./dados.js').Artigo) => Promise<any>} fazer
 * @param {((a: import('./dados.js').Artigo) => string)=} dizer
 */
async function comAviso(el, fazer, dizer) {
  const a = M.artigos.find(x => x.id === el.dataset.id);
  if (!a) return;
  try {
    await fazer(a);
    if (dizer) toast(dizer(a), 'success');
    await pintar(true);
  } catch (e) {
    toast(/** @type {Error} */ (e).message, 'error');
  }
}

export function telaLista() {
  corpo().innerHTML = `<div class="panel st-card">
    <div class="section-hdr"><div class="section-title">Artigos (${M.artigos.length})</div>
      <div class="st-hdr-acoes">
        <a class="btn btn-ghost btn-sm" href="/manual" target="_blank" rel="noopener">Ver o manual ↗</a>
        <button class="btn btn-ghost" data-acao="mnaImportar" title="Traz os artigos que vieram com a última versão do sistema. O que você editou aqui não muda.">Importar artigos do sistema</button>
        <button class="btn btn-primary" data-acao="mnaNovo">+ Novo artigo</button></div></div>
    <div class="st-importou" id="mna-importou" role="status" hidden></div>
    <div class="mna-filtros form-group">
      <input type="search" placeholder="Procurar pelo título" aria-label="Procurar pelo título" value="${esc(F.texto)}" data-acao-input="mnaFiltro" data-f="texto">
      <select aria-label="Assunto" data-acao-change="mnaFiltro" data-f="assunto"><option value="">Todos os assuntos</option>${M.assuntos
        .map(
          c => `<option value="${esc(c.id)}"${c.id === F.assunto ? ' selected' : ''}>${esc(c.nome)}</option>`
        )
        .join('')}</select>
      <select aria-label="Situação" data-acao-change="mnaFiltro" data-f="so">${[
        ['', 'Todas as situações'],
        ['fora', 'Fora do ar'],
        ['editado', 'Editados aqui'],
        ['criado', 'Criados aqui']
      ]
        .map(([v, r]) => `<option value="${v}"${v === F.so ? ' selected' : ''}>${r}</option>`)
        .join('')}</select>
    </div>
    <div id="mna-tabela"></div></div>`;
  pintarTabela();
}

const origem = (/** @type {import('./dados.js').Artigo} */ a) =>
  a.origem === 'manual' ? 'Criado aqui' : a.editado ? 'Editado aqui' : 'Do sistema';

function pintarTabela() {
  const alvo = document.getElementById('mna-tabela');
  if (!alvo) return;
  const t = F.texto.trim().toLowerCase();
  const nomeDe = new Map(M.assuntos.map(c => [c.id, c]));
  const lista = M.artigos
    .filter(
      a =>
        (!F.assunto || a.categoria_id === F.assunto) &&
        (!t || a.titulo.toLowerCase().includes(t)) &&
        (!F.so ||
          (F.so === 'fora'
            ? !a.publicado
            : F.so === 'criado'
              ? a.origem === 'manual'
              : a.origem !== 'manual' && a.editado))
    )
    .sort((a, b) => (nomeDe.get(a.categoria_id)?.ordem || 0) - (nomeDe.get(b.categoria_id)?.ordem || 0));
  if (!lista.length) {
    alvo.innerHTML = `<div class="st-vazio">${M.artigos.length ? 'Nenhum artigo com esse filtro.' : 'O manual está vazio. Importe os artigos do sistema ou escreva o primeiro.'}</div>`;
    return;
  }
  // A ordem é dentro do assunto: só faz sentido mexer vendo o assunto inteiro.
  const ordenar = F.assunto && !t && !F.so;
  alvo.innerHTML = `<div class="st-tabela"><table><thead><tr>${ordenar ? '<th></th>' : ''}<th>Artigo</th><th>Assunto</th><th>Situação</th><th>Texto</th><th></th></tr></thead><tbody>${lista
    .map((a, i) => {
      const c = nomeDe.get(a.categoria_id);
      const url = `/manual/${c?.slug || ''}/${a.slug}`;
      return `<tr>
        ${
          ordenar
            ? `<td class="st-ordem"><button class="st-mini" data-acao="mnaMover" data-id="${esc(a.id)}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button>
          <button class="st-mini" data-acao="mnaMover" data-id="${esc(a.id)}" data-d="1" ${i < lista.length - 1 ? '' : 'disabled'} aria-label="Descer">↓</button></td>`
            : ''
        }
        <td><div class="st-item"><div><b>${esc(a.titulo)}</b><small>${esc(url)}</small></div></div></td>
        <td>${esc(c?.nome || '')}${a.grupo ? `<small class="st-quando">${esc(a.grupo)}</small>` : ''}</td>
        <td><span class="st-st ${a.publicado ? 'st-st-on' : 'st-st-off'}">${a.publicado ? 'No ar' : 'Fora do ar'}</span></td>
        <td>${origem(a)}<small class="st-quando">${esc(new Date(a.atualizado_em).toLocaleDateString('pt-BR'))}</small></td>
        <td class="st-acoes">
          ${a.publicado && c?.publicado ? `<a class="btn btn-ghost btn-sm" href="${esc(url)}" target="_blank" rel="noopener">Ver ↗</a>` : ''}
          <button class="btn btn-ghost btn-sm" data-acao="mnaEditar" data-id="${esc(a.id)}">Editar</button>
          <button class="btn btn-ghost btn-sm" data-acao="mnaPublicar" data-id="${esc(a.id)}">${a.publicado ? 'Tirar do ar' : 'Pôr no ar'}</button>
          ${
            // Artigo do sistema excluído voltaria na próxima importação: tira-se do ar.
            a.origem === 'manual'
              ? `<button class="btn btn-ghost btn-sm st-perigo" data-acao="mnaExcluir" data-id="${esc(a.id)}">Excluir</button>`
              : ''
          }</td></tr>`;
    })
    .join('')}</tbody></table></div>`;
}

async function importar(/** @type {HTMLButtonElement} */ btn) {
  btn.disabled = true;
  try {
    const r = await importarDoSistema((n, total) => (btn.textContent = `Importando ${n + 1} de ${total}…`));
    await pintar(true);
    const caixa = /** @type {HTMLElement} */ (document.getElementById('mna-importou'));
    const mantidos = r.mantidos.length
      ? ` ${r.mantidos.length} com texto novo no sistema ficaram como você editou: ${r.mantidos.map(m => m.titulo).join('; ')}.`
      : '';
    caixa.textContent =
      r.novos || r.atualizados
        ? `${r.novos} artigos novos e ${r.atualizados} atualizados.${mantidos}`
        : `Tudo em dia: nenhum artigo novo nesta versão.${mantidos}`;
    caixa.hidden = false;
  } catch (e) {
    toast(
      'A importação parou: ' + /** @type {Error} */ (e).message + ' Pode repetir, nada se perde.',
      'error'
    );
    btn.disabled = false;
    btn.textContent = 'Importar artigos do sistema';
  }
}
