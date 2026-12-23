// @ts-check
// ─── Um campo de planilha (CSV com ;) ────────────────────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// O Excel executa a célula que começa com = + - @. Um lead chamado
// "=HYPERLINK(...)" entra pelo formulário do site e roda no computador do gestor
// que exportou a lista. O Financeiro do superadmin já se protegia; a listagem do
// Repasse e a de Leads, não. Uma função só, usada pelas três.
//
// O apóstrofo na frente é o jeito do Excel de dizer "isto é texto". Número e
// telefone (+55 98..., -12,50) passam sem ele: só têm dígitos e pontuação, não
// há fórmula possível, e o apóstrofo sujaria a planilha inteira.
const SO_NUMERO = /^[+-]?[\d\s().,/-]*$/;

/** O valor pronto para entrar entre dois ";", sempre entre aspas. */
export function campoCsv(/** @type {any} */ v) {
  const t = String(v == null ? '' : v);
  const seguro = /^[=+\-@\t\r]/.test(t) && !SO_NUMERO.test(t) ? "'" + t : t;
  return '"' + seguro.replace(/"/g, '""') + '"';
}
