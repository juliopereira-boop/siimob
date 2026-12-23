// ─── Modelos da OpenAI: o que a chave de cada um pode usar ──────────────────
// Com a chave da própria empresa, ela escolhe o modelo que quiser: ela paga.
// Com a chave da plataforma quem paga é o SIIMOB, e o nome do modelo vem da
// tela: sem esta lista, bastava salvar um modelo caro para gastar na nossa
// conta. Usada pela Configuração (atendimento-conectores) e pela ELIA.

export const MODELOS_PLATAFORMA = ['gpt-4.1-mini', 'gpt-4o-mini', 'gpt-5-mini'];
// Preferidos, em ordem: o primeiro que a conta tiver vira o padrão.
export const PREFERIDOS = [...MODELOS_PLATAFORMA, 'gpt-4.1', 'gpt-4o'];

/**
 * O modelo que vai ser usado de verdade.
 * @param {string|null|undefined} modelo  o que está salvo
 * @param {boolean} propria  a empresa tem a própria chave
 * @param {string} padrao  quando não há modelo salvo, ou ele não é permitido
 */
export function modeloPermitido(modelo, propria, padrao = PREFERIDOS[0]) {
  if (!modelo) return padrao;
  return propria || MODELOS_PLATAFORMA.includes(modelo) ? modelo : padrao;
}
