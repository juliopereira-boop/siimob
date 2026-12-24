// @ts-check
// ─── O manual lê o banco com a chave pública ─────────────────────────────────
//
// Quem abre /manual pode não ter login. A RLS (2026-12-26_manual_de_uso.sql)
// entrega só o que está publicado; aqui não há filtro de segurança.
import { A1_KEY, A1_URL } from '../../shared/api/config.js';

const H = { apikey: A1_KEY, Authorization: 'Bearer ' + A1_KEY, 'Content-Type': 'application/json' };

/**
 * @typedef {{id: string, slug: string, nome: string, descricao: string|null, icone: string|null, ordem: number}} Categoria
 * @typedef {{id: string, categoria_id: string, slug: string, titulo: string, resumo: string|null, grupo: string|null, ordem: number}} ItemArtigo
 * @typedef {ItemArtigo & {conteudo: string, autor: string, atualizado_em: string}} Artigo
 * @typedef {{categoria: string, categoria_nome: string, slug: string, titulo: string, resumo: string|null, trecho: string|null}} Achado
 * @typedef {{categorias: Categoria[], artigos: ItemArtigo[]}} Indice
 */

/** @param {string} caminho @param {RequestInit=} opc @returns {Promise<any>} */
async function pedir(caminho, opc) {
  const r = await fetch(`${A1_URL}/rest/v1/${caminho}`, { headers: H, ...opc });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}

/** @type {Promise<Indice>|null} */
let indice = null;
/** Categorias e títulos de todos os artigos. Pedido uma vez por visita. */
export function lerIndice() {
  if (!indice) {
    indice = Promise.all([
      pedir('a1_manual_categorias?select=id,slug,nome,descricao,icone,ordem&order=ordem.asc,nome.asc'),
      pedir(
        'a1_manual_artigos?select=id,categoria_id,slug,titulo,resumo,grupo,ordem&order=ordem.asc,titulo.asc&limit=1000'
      )
    ]).then(([categorias, artigos]) => ({ categorias, artigos }));
    // Falhou agora, tenta de novo na próxima tela em vez de guardar o erro.
    indice.catch(() => (indice = null));
  }
  return indice;
}

/** O texto de um artigo. null quando ele não existe ou saiu do ar. @returns {Promise<Artigo|null>} */
export async function lerArtigo(/** @type {string} */ id) {
  const l = await pedir(`a1_manual_artigos?id=eq.${encodeURIComponent(id)}&select=*`);
  return l[0] || null;
}

/** @returns {Promise<{total: number, palavras: string[], itens: Achado[]}>} */
export function buscar(/** @type {string} */ termo, limite = 40) {
  return pedir('rpc/a1_manual_buscar', {
    method: 'POST',
    body: JSON.stringify({ p_termo: termo, p_limite: limite })
  });
}

const semAcento = (/** @type {string} */ s) =>
  s
    .normalize('NFC')
    .replace(/./gsu, c => c.normalize('NFD')[0])
    .toLowerCase();

/**
 * Onde as palavras procuradas aparecem no texto, em pedaços [texto, achou?].
 * @param {string} texto @param {string[]} palavras @returns {[string, boolean][]}
 */
export function realcar(texto, palavras) {
  const alvo = semAcento(texto);
  // Se tirar acento mudou o tamanho (emoji, letra rara), não dá para apontar a posição.
  if (alvo.length !== texto.normalize('NFC').length || !palavras.length) return [[texto, false]];
  const t = texto.normalize('NFC');
  const marcado = new Array(t.length).fill(false);
  for (const p of palavras) {
    for (let i = alvo.indexOf(p); p && i >= 0; i = alvo.indexOf(p, i + p.length))
      marcado.fill(true, i, i + p.length);
  }
  /** @type {[string, boolean][]} */ const sai = [];
  for (let i = 0; i < t.length; i++) {
    const ultimo = sai[sai.length - 1];
    if (ultimo && ultimo[1] === marcado[i]) ultimo[0] += t[i];
    else sai.push([t[i], marcado[i]]);
  }
  return sai;
}
