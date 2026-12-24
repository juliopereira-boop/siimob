// Peças comuns aos três provedores: falar com a API de fora sem travar, sem
// vazar chave no log e com o erro já traduzido para um código nosso.

/** Erro com código estável: a tela traduz, o log mostra, a chave não aparece. */
export class Falha extends Error {
  constructor(codigo, detalhe = '', status = 0) {
    super(codigo);
    this.codigo = codigo;
    this.detalhe = String(detalhe || '')
      .replace(/\s+/g, ' ')
      .slice(0, 200);
    this.status = status;
  }
}

export const PDF_MAXIMO = 10 * 1024 * 1024;
const enc = new TextEncoder();

export const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
export const aleatorio = n => hex(crypto.getRandomValues(new Uint8Array(n)));
export const sha256 = async t => hex(await crypto.subtle.digest('SHA-256', enc.encode(t)));

export async function hmac(corpo, segredo) {
  const k = await crypto.subtle.importKey(
    'raw',
    enc.encode(segredo),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(corpo)));
}

/** Compara pelo resumo: o tempo não conta onde a chave difere. */
export async function iguais(a, b) {
  if (!a || !b) return false;
  return (await sha256(String(a))) === (await sha256(String(b)));
}

export function base64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export const ehPdf = b => b.length > 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46;

/** Primeiro texto útil de uma resposta de erro, em qualquer formato dos três. */
export function motivo(corpo) {
  if (!corpo || typeof corpo !== 'object') return '';
  const e = Array.isArray(corpo.errors) ? corpo.errors[0] : null;
  if (e) return typeof e === 'string' ? e : e.detail || e.title || '';
  for (const k of ['detail', 'message', 'error_description', 'error', 'errorCode'])
    if (typeof corpo[k] === 'string') return corpo[k];
  const v = Object.values(corpo)[0];
  return typeof v === 'string' ? v : Array.isArray(v) && typeof v[0] === 'string' ? v[0] : '';
}

/**
 * Uma chamada à API do provedor. O endereço vem sempre de constante nossa (ou
 * do domínio da DocuSign já conferido); redirecionamento é erro.
 */
export async function pedir(url, { metodo = 'GET', cabecalhos = {}, corpo, prazo = 25000 } = {}) {
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { Accept: 'application/json', 'User-Agent': 'SIIMOB/1.0', ...cabecalhos },
      body: corpo,
      redirect: 'error',
      signal: AbortSignal.timeout(prazo)
    });
  } catch {
    // Num envio, "sem resposta" não é "não foi": o provedor pode ter recebido.
    throw new Falha('sem_resposta');
  }
  const texto = await r.text().catch(() => '');
  let dados = null;
  try {
    dados = texto ? JSON.parse(texto) : null;
  } catch {
    dados = null;
  }
  if (r.ok) return dados;
  const m = motivo(dados);
  if (r.status === 401) throw new Falha('credencial_recusada', m, 401);
  if (r.status === 402) throw new Falha('plano_sem_api', m, 402);
  if (r.status === 404) throw new Falha('nao_encontrado', m, 404);
  if (r.status === 429) throw new Falha('muitas_chamadas', m, 429);
  if (r.status >= 500) throw new Falha('provedor_fora', m, r.status);
  throw new Falha('recusado', m, r.status);
}

/** Baixa o PDF assinado e confere que é PDF antes de guardar. */
export async function baixarPdf(url, cabecalhos = {}) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Falha('arquivo_indisponivel');
  }
  if (u.protocol !== 'https:') throw new Falha('arquivo_indisponivel');
  let bytes;
  try {
    const r = await fetch(u, { headers: cabecalhos, signal: AbortSignal.timeout(45000) });
    if (!r.ok) throw new Error(String(r.status));
    if (Number(r.headers.get('content-length') || 0) > 15 * 1024 * 1024) throw new Error('grande');
    bytes = new Uint8Array(await r.arrayBuffer());
  } catch {
    throw new Falha('arquivo_indisponivel');
  }
  if (!ehPdf(bytes) || bytes.length > 15 * 1024 * 1024) throw new Falha('arquivo_indisponivel');
  return bytes;
}

/** Acha a pessoa pelo número do provedor e, na falta dele, pelo e-mail. */
export function acharPessoa(pedido, externoId, email) {
  const e = String(email || '').toLowerCase();
  return (
    pedido.pessoas.find(p => externoId && p.externo_id === externoId) ||
    pedido.pessoas.find(p => e && p.email === e)
  );
}
export const marca = (p, situacao, quando) => ({
  externo_id: p.externo_id || null,
  email: p.email,
  situacao,
  quando: quando || null
});

/** 23:59:59 do último dia, no horário de Brasília. */
export const fimDoDia = prazo => `${String(prazo).slice(0, 10)}T23:59:59-03:00`;
export const passouDoPrazo = (prazo, agora) => agora > Date.parse(fimDoDia(prazo));
