// @ts-check
// ─── A configuração do link do comprador ─────────────────────────────────────
//
// Uma leitura só para as duas telas que precisam dela: Configurações (que
// escreve) e a janela do processo (que mostra o que o comprador está vendo). O
// banco lê a mesma chave em a1_comprador_ver.
import { A1 } from '../../shared/api/config.js';

/** @typedef {{id: string, nome: string, texto: string}} Fase */
/** @typedef {{ligado: boolean, dias: number, whatsapp: string, fases: Fase[], etapas: Record<string, string>}} ConfigLink */

/** Etapa que não mostra fase nenhuma: o comprador lê "fale com a gente". */
export const CONTATO = 'contato';

export const FASES_INICIAIS = [
  { id: 'documentos', nome: 'Documentação', texto: 'Estamos reunindo e conferindo os seus documentos.' },
  { id: 'banco', nome: 'Análise do banco', texto: 'O banco está analisando o seu financiamento.' },
  { id: 'contrato', nome: 'Contrato', texto: 'O seu contrato está na fase de assinatura.' },
  { id: 'registro', nome: 'Registro em cartório', texto: 'O contrato assinado está no cartório.' },
  { id: 'concluido', nome: 'Concluído', texto: 'O seu processo terminou.' }
];

/** Aceita o que vier do banco: valor estragado vira desligado, nunca erro. */
export function normalizar(/** @type {unknown} */ valor) {
  /** @type {any} */
  let c = null;
  try {
    c = typeof valor === 'string' ? JSON.parse(valor) : valor;
  } catch {
    /* texto estragado: vale como nunca configurado */
  }
  if (!c || typeof c !== 'object' || Array.isArray(c)) c = {};
  const dias = Number(c.dias);
  /** @type {ConfigLink} */
  const limpa = {
    ligado: c.ligado === true,
    dias: Number.isInteger(dias) && dias > 0 && dias <= 365 ? dias : 90,
    whatsapp: String(c.whatsapp || ''),
    fases: (Array.isArray(c.fases) ? c.fases : [])
      .filter((/** @type {any} */ f) => f && f.id && f.nome)
      .map((/** @type {any} */ f) => ({
        id: String(f.id),
        nome: String(f.nome),
        texto: String(f.texto || '')
      })),
    etapas: c.etapas && typeof c.etapas === 'object' && !Array.isArray(c.etapas) ? { ...c.etapas } : {}
  };
  return limpa;
}

/** null quando o servidor não respondeu: "não consegui perguntar" não é "desligado". */
export async function lerConfig() {
  const linhas = await fetch(`${A1.rest('a1_config')}?key=eq.link_comprador&select=value`, {
    headers: A1.headers()
  })
    .then(r => (r.ok ? r.json() : null))
    .catch(() => null);
  if (!Array.isArray(linhas)) return null;
  return { existe: !!linhas[0], ...normalizar(linhas[0] && linhas[0].value) };
}
