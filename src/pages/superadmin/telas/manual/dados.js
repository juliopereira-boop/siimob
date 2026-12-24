// @ts-check
// ─── Superadmin › Manual: leituras e escritas ────────────────────────────────
// Escreve com o acesso do superadmin: a chave pública só lê o que está no ar
// (database/migrations/2026-12-26_manual_de_uso.sql).
import { saHeaders, saRest } from '../../base.js';

/** @typedef {{id: string, slug: string, nome: string, descricao: string|null, icone: string|null, ordem: number, publicado: boolean, origem: string}} Assunto */
/** @typedef {{id: string, categoria_id: string, slug: string, titulo: string, resumo: string|null, grupo: string|null, termos: string|null, ordem: number, publicado: boolean, autor: string, origem: string, editado: boolean, atualizado_em: string, conteudo?: string}} Artigo */

/** @type {{assuntos: Assunto[], artigos: Artigo[]}} */
export const M = { assuntos: [], artigos: [] };

async function pedir(
  /** @type {string} */ caminho,
  /** @type {string=} */ metodo,
  /** @type {any=} */ corpo
) {
  const r = await fetch(saRest(caminho), {
    method: metodo || 'GET',
    headers: saHeaders(
      metodo === 'POST' && !caminho.startsWith('rpc/') ? { Prefer: 'return=representation' } : {}
    ),
    body: corpo === undefined ? undefined : JSON.stringify(corpo)
  });
  if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
  const e = await r.json().catch(() => ({}));
  const m = String(e.message || e.error || 'HTTP ' + r.status);
  throw new Error(
    /does not exist|schema cache|could not find/i.test(m)
      ? 'O manual ainda não existe no banco. Rode database/migrations/2026-12-26_manual_de_uso.sql no Supabase.'
      : /duplicate|unique/i.test(m)
        ? 'Já existe outro com esse endereço. Troque o endereço.'
        : /foreign key/i.test(m)
          ? 'Este assunto ainda tem artigos. Mova ou exclua os artigos antes.'
          : m
  );
}

/** Tudo menos o texto dos artigos, que pesa e só o editor usa. */
export async function carregarManual() {
  const [assuntos, artigos] = await Promise.all([
    pedir('a1_manual_categorias?select=*&order=ordem.asc,nome.asc'),
    pedir(
      'a1_manual_artigos?select=id,categoria_id,slug,titulo,resumo,grupo,termos,ordem,publicado,autor,origem,editado,atualizado_em&order=ordem.asc,titulo.asc&limit=1000'
    )
  ]);
  M.assuntos = assuntos || [];
  M.artigos = artigos || [];
}

/** @returns {Promise<Artigo|null>} */
export const lerArtigoInteiro = async (/** @type {string} */ id) =>
  ((await pedir(`a1_manual_artigos?id=eq.${encodeURIComponent(id)}&select=*`)) || [])[0] || null;

export const criar = async (/** @type {string} */ tabela, /** @type {any} */ corpo) =>
  ((await pedir(tabela, 'POST', corpo)) || [])[0];
export const mudar = (/** @type {string} */ tabela, /** @type {string} */ id, /** @type {any} */ corpo) =>
  pedir(`${tabela}?id=eq.${encodeURIComponent(id)}`, 'PATCH', corpo);
export const excluir = (/** @type {string} */ tabela, /** @type {string} */ id) =>
  pedir(`${tabela}?id=eq.${encodeURIComponent(id)}`, 'DELETE');

/**
 * Troca um item de lugar com o vizinho e regrava de 10 em 10 só quem mudou.
 * @param {string} tabela @param {{id: string, ordem: number}[]} lista na ordem atual
 * @param {string} id @param {number} passo
 */
export async function mover(tabela, lista, id, passo) {
  const i = lista.findIndex(x => x.id === id);
  const j = i + passo;
  if (i < 0 || j < 0 || j >= lista.length) return;
  const nova = lista.slice();
  [nova[i], nova[j]] = [nova[j], nova[i]];
  await Promise.all(
    nova.flatMap((x, k) => (x.ordem === (k + 1) * 10 ? [] : [mudar(tabela, x.id, { ordem: (k + 1) * 10 })]))
  );
}

/** Os artigos que vieram com esta versão do site. */
async function pacoteDoSistema() {
  const r = await fetch('/manual-conteudo.json', { cache: 'no-store' });
  if (!r.ok) throw new Error('Não achei os artigos do sistema nesta versão do site.');
  return /** @type {{categorias: any[]}} */ (await r.json());
}

/**
 * Manda um assunto por vez: o pedido fica pequeno e, se a rede cair no meio, o que
 * já entrou está certo e repetir continua de onde parou.
 * @param {(feitos: number, total: number) => void} aoAndar
 */
export async function importarDoSistema(aoAndar) {
  const { categorias } = await pacoteDoSistema();
  const soma = { novos: 0, atualizados: 0, iguais: 0, mantidos: /** @type {{titulo: string}[]} */ ([]) };
  for (const [i, c] of categorias.entries()) {
    aoAndar(i, categorias.length);
    const r = await pedir('rpc/a1_manual_importar', 'POST', { p: { categorias: [c] } });
    soma.novos += r.novos;
    soma.atualizados += r.atualizados;
    soma.iguais += r.iguais;
    soma.mantidos.push(...r.mantidos);
  }
  return soma;
}

/** Desfaz a edição à mão: o artigo volta ao texto que veio com o sistema. */
export async function voltarAoSistema(/** @type {Artigo} */ a) {
  const assunto = M.assuntos.find(c => c.id === a.categoria_id);
  const { categorias } = await pacoteDoSistema();
  const c = categorias.find(x => assunto && x.slug === assunto.slug);
  const original = c && c.artigos.find((/** @type {any} */ x) => x.slug === a.slug);
  if (!original) throw new Error('Este artigo não veio com esta versão do sistema.');
  await mudar('a1_manual_artigos', a.id, { editado: false });
  await pedir('rpc/a1_manual_importar', 'POST', { p: { categorias: [{ ...c, artigos: [original] }] } });
}
