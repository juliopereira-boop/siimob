// ─── A trava do workflow (Workflow bloqueado) ────────────────────────────
//
// No Editor de Workflow o gestor pode bloquear o fluxo: com a trava ligada, o
// cartão só anda para uma etapa ligada por uma seta saindo da etapa atual. O
// botão existe em Leads, Repasse e Registro, um valor por módulo em a1_config
// ('wf_lock_<módulo>'), e as setas moram em a1_stage_edges.
//
// Quem nunca mexeu no botão não tem linha nenhuma em a1_config, e isso quer
// dizer LIVRE. Também fica livre quando a leitura falha: a trava organiza o
// quadro, não é segurança, e uma oscilação da rede não pode prender a equipe.
import { A1 } from '../api/config.js';

/** @typedef {{ligada: boolean, saidas: Record<string, string[]>}} TravaDoWorkflow */

/** @returns {TravaDoWorkflow} */
export function workflowLivre() {
  return { ligada: false, saidas: {} };
}

/**
 * Lê a trava e as setas de um módulo (o module_key das etapas: 'crm', 'registro').
 * @param {string} modulo
 * @returns {Promise<TravaDoWorkflow>}
 */
export async function lerTravaDoWorkflow(modulo) {
  const ler = url =>
    fetch(url, { headers: A1.headers() })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
  const [linhas, setas] = await Promise.all([
    ler(`${A1.rest('a1_config')}?key=eq.wf_lock_${encodeURIComponent(modulo)}&select=value`),
    ler(`${A1.rest('a1_stage_edges')}?select=from_id,to_id`)
  ]);
  const ligada = Array.isArray(linhas) && !!linhas[0] && String(linhas[0].value) === 'true';
  if (!ligada || !Array.isArray(setas)) return workflowLivre();
  /** @type {Record<string, string[]>} */
  const saidas = {};
  for (const s of setas) (saidas[s.from_id] = saidas[s.from_id] || []).push(s.to_id);
  return { ligada, saidas };
}

/**
 * O cartão pode ir de uma etapa para a outra? Sem etapa de origem não há seta
 * que sirva: o cartão entra em qualquer uma.
 * @param {TravaDoWorkflow} trava
 * @param {string|null|undefined} de
 * @param {string} para
 */
export function podeMoverNoWorkflow(trava, de, para) {
  if (!trava.ligada || !de || de === para) return true;
  return (trava.saidas[de] || []).includes(para);
}

/**
 * O aviso de quando a trava barra, dizendo para onde dá para ir.
 * @param {TravaDoWorkflow} trava
 * @param {string} de
 * @param {{id: string, name: string}[]} etapas
 */
export function avisoDaTrava(trava, de, etapas) {
  const nomes = (trava.saidas[de] || [])
    .map(id => (etapas.find(s => s.id === id) || {}).name)
    .filter(Boolean);
  return nomes.length
    ? `Workflow bloqueado. Desta etapa só é possível ir para: ${nomes.join(', ')}.`
    : 'Workflow bloqueado e esta etapa não tem saída desenhada. Ajuste o workflow.';
}
