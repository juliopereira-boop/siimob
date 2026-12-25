// ─── Leads › Tags ────────────────────────────────────────────────────────
// As etiquetas de Configurações › Leads › Tags de lead, usadas no lead.
//
// O lead guarda [{ id, name }] em payload.tags. O id acompanha a tag que o gestor
// renomeia ou troca de cor; o nome é o que sobra quando ela sai do cadastro: o
// aviso de exclusão promete que o lead continua com ela.
import { cor, esc } from '../../../shared/utils/texto.js';
import { G } from '../estado.js';
import { cadAtivos, getCad } from './cadastros.js';

const mesma = (a, b) => (a.id && b.id ? String(a.id) === String(b.id) : a.name === b.name);

/** As tags do lead, com o nome e a cor que valem hoje no cadastro. */
export function tagsDoLead(l) {
  const gravadas = l && l.payload && l.payload.tags;
  return (Array.isArray(gravadas) ? gravadas : [])
    .filter(t => t && t.name)
    .map(t => {
      // Pelo id; e pelo nome para a tag que foi excluída e cadastrada de novo.
      const cad = getCad('tags').filter(x => x && x.name);
      const c = cad.find(x => t.id && String(x.id) === String(t.id)) || cad.find(x => x.name === t.name);
      return c
        ? { id: c.id || null, name: String(c.name), color: c.color }
        : { id: t.id || null, name: String(t.name), color: '' };
    });
}
const bolinha = t => `<i style="background:${cor(t.color, '#94a3b8')}"></i>`;
export function chipsDeTags(l) {
  return tagsDoLead(l)
    .map(t => `<span class="chip tag">${bolinha(t)}${esc(t.name)}</span>`)
    .join('');
}

// O campo da ficha e do Novo lead. Sem tag cadastrada e sem tag no lead ele não
// existe: campo vazio que não dá para preencher parece defeito.
export function campoDeTags(/** @type {string} */ id, l) {
  const doLead = tagsDoLead(l);
  const lista = cadAtivos('tags').map(t => ({ id: t.id || null, name: String(t.name), color: t.color }));
  for (const t of doLead) if (!lista.some(x => mesma(x, t))) lista.push(t);
  if (!lista.length) return '';
  return `<div class="fg full"><label>Tags</label><div class="tags-campo" id="${esc(id)}">${lista
    .map(
      t =>
        `<label class="tag-op"><input type="checkbox" data-id="${esc(t.id || '')}" data-nome="${esc(t.name)}"${
          doLead.some(x => mesma(x, t)) ? ' checked' : ''
        }><span>${bolinha(t)}${esc(t.name)}</span></label>`
    )
    .join('')}</div></div>`;
}
/** O que está marcado no campo; null quando o campo não existe (não há o que gravar). */
export function tagsMarcadas(/** @type {string} */ id) {
  const campo = document.getElementById(id);
  if (!campo) return null;
  return /** @type {HTMLInputElement[]} */ ([...campo.querySelectorAll('input:checked')]).map(i => ({
    id: i.dataset.id || null,
    name: i.dataset.nome
  }));
}

// Os filtros do Andamento e da Listagem: só aparecem quando há tag para escolher.
export function encherFiltroDeTags(/** @type {string} */ id) {
  const el = /** @type {HTMLSelectElement|null} */ (document.getElementById(id));
  if (!el) return;
  const nomes = [
    ...new Set([
      ...cadAtivos('tags').map(t => String(t.name)),
      ...G.leads.flatMap(tagsDoLead).map(t => t.name)
    ])
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const atual = el.value;
  el.innerHTML =
    '<option value="">Todas as tags</option>' +
    nomes.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');
  el.value = nomes.includes(atual) ? atual : '';
  el.style.display = nomes.length ? '' : 'none';
}
export const temTag = (l, /** @type {string} */ nome) => !nome || tagsDoLead(l).some(t => t.name === nome);
