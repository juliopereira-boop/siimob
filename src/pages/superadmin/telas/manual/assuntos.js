// @ts-check
// ─── /superadmin/manual/assuntos: as categorias do manual ────────────────────
import { ICONES_MANUAL, iconeManual } from '../../../../modules/manual/icones.js';
import { slugDe } from '../../../../modules/site/markdown.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { M, criar, excluir, mover, mudar } from './dados.js';
import { corpo, pintar } from './index.js';

const T = 'a1_manual_categorias';
/** '' fechado, 'novo', ou o id em edição */
let aberto = '';

acoes({
  mnaAssunto: el => {
    aberto = el.dataset.id || '';
    telaAssuntos();
    document.getElementById('mna-a-nome')?.focus();
  },
  mnaAssuntoSalvar: () => fazer(salvar),
  mnaAssuntoLigar: el => {
    const c = M.assuntos.find(x => x.id === el.dataset.id);
    if (c)
      fazer(
        () => mudar(T, c.id, { publicado: !c.publicado }),
        c.publicado ? 'Assunto fora do ar, com os artigos dele' : 'Assunto no ar'
      );
  },
  mnaAssuntoMover: el => fazer(() => mover(T, M.assuntos, el.dataset.id || '', Number(el.dataset.d))),
  mnaAssuntoExcluir: el => {
    const c = M.assuntos.find(x => x.id === el.dataset.id);
    if (c && confirm(`Excluir o assunto "${c.nome}"?`)) fazer(() => excluir(T, c.id), 'Assunto excluído');
  }
});

async function fazer(/** @type {() => Promise<any>} */ acao, /** @type {string=} */ aviso) {
  try {
    if ((await acao()) === false) return;
    if (aviso) toast(aviso, 'success');
    await pintar(true);
  } catch (e) {
    toast(/** @type {Error} */ (e).message, 'error');
  }
}

const val = (/** @type {string} */ id) =>
  /** @type {HTMLInputElement} */ (document.getElementById(id)).value.trim();

async function salvar() {
  const nome = val('mna-a-nome');
  const dados = { nome, descricao: val('mna-a-desc') || null, icone: val('mna-a-icone') };
  if (!nome) {
    toast('Escreva o nome do assunto.', 'error');
    return false;
  }
  if (aberto === 'novo') {
    const slug = slugDe(nome);
    // /manual/busca é a página de resultados.
    if (!slug || slug === 'busca') {
      toast('Escolha outro nome: este não pode virar endereço.', 'error');
      return false;
    }
    await criar(T, { ...dados, slug, ordem: M.assuntos.reduce((m, c) => Math.max(m, c.ordem), 0) + 10 });
  } else await mudar(T, aberto, dados);
  aberto = '';
  toast('Assunto salvo', 'success');
}

function formulario(/** @type {import('./dados.js').Assunto|undefined} */ c) {
  return `<div class="mna-form">
    <div class="form-group"><label for="mna-a-nome">Nome *</label><input id="mna-a-nome" maxlength="60" value="${esc(c?.nome || '')}" placeholder="Ex.: Novidades"></div>
    <div class="form-group"><label for="mna-a-desc">Descrição</label><input id="mna-a-desc" maxlength="120" value="${esc(c?.descricao || '')}" placeholder="Uma frase que diz o que tem aqui"></div>
    <div class="form-group"><label for="mna-a-icone">Ícone</label><select id="mna-a-icone">${Object.entries(
      ICONES_MANUAL
    )
      .map(
        ([k, [r]]) =>
          `<option value="${k}"${k === (c?.icone || 'livro') ? ' selected' : ''}>${esc(r)}</option>`
      )
      .join('')}</select></div>
    <button class="btn btn-primary" data-acao="mnaAssuntoSalvar">Salvar assunto</button>
    <button class="btn btn-ghost" data-acao="mnaAssunto" data-id="">Cancelar</button>
  </div>`;
}

export function telaAssuntos() {
  const n = (/** @type {string} */ id) => M.artigos.filter(a => a.categoria_id === id).length;
  corpo().innerHTML = `<div class="panel st-card">
    <div class="section-hdr"><div class="section-title">Assuntos (${M.assuntos.length})</div>
      <button class="btn btn-primary" data-acao="mnaAssunto" data-id="novo">+ Novo assunto</button></div>
    ${aberto === 'novo' ? formulario(undefined) : ''}
    <div class="st-tabela"><table><thead><tr><th></th><th>Assunto</th><th class="st-num">Artigos</th><th>Situação</th><th></th></tr></thead><tbody>${M.assuntos
      .map((c, i) =>
        c.id === aberto
          ? `<tr><td colspan="5">${formulario(c)}</td></tr>`
          : `<tr><td class="st-ordem">
              <button class="st-mini" data-acao="mnaAssuntoMover" data-id="${esc(c.id)}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Subir">↑</button>
              <button class="st-mini" data-acao="mnaAssuntoMover" data-id="${esc(c.id)}" data-d="1" ${i < M.assuntos.length - 1 ? '' : 'disabled'} aria-label="Descer">↓</button></td>
            <td><div class="st-item"><span class="st-ic">${iconeManual(c.icone, 18)}</span><div><b>${esc(c.nome)}</b><small>${esc(c.descricao || '')}</small></div></div></td>
            <td class="st-num">${n(c.id)}</td>
            <td><span class="st-st ${c.publicado ? 'st-st-on' : 'st-st-off'}">${c.publicado ? 'No ar' : 'Fora do ar'}</span></td>
            <td class="st-acoes"><button class="btn btn-ghost btn-sm" data-acao="mnaAssunto" data-id="${esc(c.id)}">Editar</button>
              <button class="btn btn-ghost btn-sm" data-acao="mnaAssuntoLigar" data-id="${esc(c.id)}">${c.publicado ? 'Tirar do ar' : 'Pôr no ar'}</button>
              ${n(c.id) ? '' : `<button class="btn btn-ghost btn-sm st-perigo" data-acao="mnaAssuntoExcluir" data-id="${esc(c.id)}">Excluir</button>`}</td></tr>`
      )
      .join('')}</tbody></table></div>
    <p class="st-dica">Assunto sem artigo no ar não aparece no início do manual.</p></div>`;
}
