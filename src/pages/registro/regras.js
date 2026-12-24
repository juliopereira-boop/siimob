// ─── Registro › A trava do workflow ──────────────────────────────────────
// A mesma regra do Repasse (src/pages/repasse/regras.js): com o workflow
// bloqueado, o processo só segue as setas desenhadas. O editor já gravava a
// trava do Registro; era esta tela que não lia, e o cadeado não fazia nada.
import { G } from './estado.js';

/** Pode sair desta etapa para aquela? */
export function podeMover(/** @type {string} */ de, /** @type {string} */ para) {
  if (!G.wfLock || !de || de === para) return true;
  return (G.edges[de] || []).includes(para);
}

/** O que dizer quando não pode: a pessoa precisa saber para onde dá para ir. */
export function avisoBloqueio(/** @type {string} */ de) {
  const nomes = (G.edges[de] || [])
    .map(id => (G.stages.find((/** @type {any} */ s) => s.id === id) || {}).name)
    .filter(Boolean);
  return nomes.length
    ? `Workflow bloqueado. Desta etapa só é possível ir para: ${nomes.join(', ')}.`
    : 'Workflow bloqueado e esta etapa não tem saída desenhada. Ajuste o workflow.';
}
