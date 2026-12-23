// @ts-check
// ─── O arquivo pode entrar? (documento do cliente) ───────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// O Repasse pedia PDF/PNG/JPG, a Pré-análise e a Venda aceitavam qualquer coisa
// de até 20 MB. Documento de cliente é aberto depois por outra pessoa, no
// navegador dela: um .html ou .svg enviado como "documento" é uma página que
// roda ali. As três telas agora fazem a mesma pergunta, com a mesma resposta.
// O bucket repete a regra; aqui é para a pessoa saber o motivo antes de esperar
// o envio.
export const LIMITE_DOC_MB = 15;
/** Para o atributo accept do seletor de arquivo. */
export const ACEITA_DOC = '.pdf,.png,.jpg,.jpeg';

const TIPOS = ['application/pdf', 'image/png', 'image/jpeg', 'image/jpg'];

/**
 * O motivo da recusa, pronto para mostrar, ou '' quando o arquivo serve.
 * @param {{name?: string, type?: string, size?: number}} arq
 */
export function recusaDoDocumento(arq) {
  const nome = String((arq && arq.name) || '');
  const tipo = String((arq && arq.type) || '').toLowerCase();
  // O tipo vazio acontece (o Windows não conhece a extensão): vale a extensão.
  if (!/\.(pdf|png|jpe?g)$/i.test(nome) || (tipo && !TIPOS.includes(tipo)))
    return 'Envie o documento em PDF, PNG ou JPG.';
  if (Number(arq.size) > LIMITE_DOC_MB * 1024 * 1024) return `Arquivo acima de ${LIMITE_DOC_MB} MB.`;
  return '';
}
