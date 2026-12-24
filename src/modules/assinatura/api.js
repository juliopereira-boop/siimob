// @ts-check
// ─── Assinatura eletrônica: conversa com o banco e com a função ──────────────
//
// Ler (contas, opções, andamento) é direto no banco. Tudo o que fala com o
// provedor passa pela função assinaturas: a chave dele nunca chega ao navegador.
import { A1, A1_URL } from '../../shared/api/config.js';

export const PROVEDOR = /** @type {Record<string,string>} */ ({
  clicksign: 'Clicksign',
  docusign: 'DocuSign',
  zapsign: 'ZapSign'
});
export const PAPEL = /** @type {Record<string,string>} */ ({
  parte: 'Parte',
  comprador: 'Comprador',
  vendedor: 'Vendedor',
  locador: 'Locador',
  locatario: 'Locatário',
  fiador: 'Fiador',
  corretor: 'Corretor',
  representante: 'Representante legal',
  testemunha: 'Testemunha'
});

const ERROS = /** @type {Record<string,string>} */ ({
  sem_permissao: 'Você não tem permissão para isso. Fale com o gestor da empresa.',
  modulo_desabilitado: 'A assinatura eletrônica faz parte dos módulos Comercial e Locação.',
  chave_invalida: 'A chave não parece completa. Copie de novo no provedor e cole inteira.',
  credencial_recusada:
    'O provedor não aceitou a chave da empresa. O gestor precisa conectar a conta de novo.',
  api_nao_liberada:
    'Esta conta da Clicksign não tem a API de envelopes liberada. Peça a liberação ao suporte da Clicksign.',
  plano_sem_api: 'O plano desta conta no provedor não inclui envio pela API.',
  conta_nao_conectada: 'Esta conta não está conectada. O gestor conecta em Configurações › Integrações.',
  conta_nao_encontrada: 'Não encontramos uma conta DocuSign ativa neste usuário.',
  docusign_indisponivel: 'A DocuSign ainda não foi liberada no SIIMOB.',
  autorizacao_invalida: 'A autorização venceu ou foi aberta em outra sessão. Conecte de novo.',
  contrato_encerrado: 'Este contrato já está assinado ou cancelado.',
  contrato_sem_arquivo: 'Este contrato não tem arquivo. Registre o contrato com o PDF.',
  arquivo_nao_pdf: 'Só PDF vai para assinatura. Registre o contrato com o arquivo em PDF.',
  arquivo_grande: 'O PDF passa de 10 MB, o limite dos provedores. Reduza o arquivo e registre de novo.',
  arquivo_invalido: 'O arquivo deste contrato não pode ser enviado. Registre o contrato de novo.',
  arquivo_indisponivel: 'Não foi possível ler o arquivo agora. Tente de novo.',
  ja_em_assinatura: 'Este documento já está em assinatura.',
  assinatura_encerrada: 'Esta assinatura já terminou. Atualize a tela.',
  sem_signatarios: 'Informe de 1 a 20 pessoas para assinar.',
  prazo_invalido: 'Escolha um prazo de até 60 dias.',
  dados_invalidos: 'Confira os dados e tente de novo.',
  muitas_chamadas: 'O provedor pediu para esperar. Tente de novo em um minuto.',
  provedor_fora: 'O provedor não respondeu e nada foi enviado. Tente de novo em alguns minutos.',
  sem_resposta:
    'O provedor não confirmou o envio. Confira na conta de vocês lá se o documento chegou antes de enviar de novo.'
});

/** @param {string} codigo @param {string} [detalhe] */
export function frase(codigo, detalhe = '') {
  const [c, n] = String(codigo || '').split(':');
  if (c === 'nome_invalido') return `Pessoa ${n}: escreva nome e sobrenome, sem números.`;
  if (c === 'email_invalido') return `Pessoa ${n}: confira o e-mail.`;
  if (c === 'email_repetido')
    return `Pessoa ${n}: este e-mail já está na lista. Cada pessoa assina com o próprio e-mail.`;
  if (c === 'recusado') return `O provedor recusou o pedido${detalhe ? `: ${detalhe}` : '.'}`;
  if (Object.prototype.hasOwnProperty.call(ERROS, c)) return ERROS[c];
  return 'Não foi possível concluir agora. Tente de novo.';
}

/** @param {string} url @param {any} corpo @param {number} prazo */
async function postar(url, corpo, prazo) {
  /** @type {Response} */
  let r;
  try {
    r = await fetch(url, {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(prazo)
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor agora. Confira a internet e atualize a tela.');
  }
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(frase((b && (b.erro || b.message)) || '', (b && b.detalhe) || ''));
  return b;
}
export const rpc = (/** @type {string} */ fn, params = {}) => postar(A1.rpc(fn), params, 20000);
export const funcao = (/** @type {string} */ acao, dados = {}) =>
  postar(`${A1_URL}/functions/v1/assinaturas`, { ...dados, acao }, 140000);
