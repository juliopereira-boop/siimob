// ─── portais-leads: ZAP, VivaReal e OLX entregam o lead aqui ─────────────────
//
// O Grupo OLX só olha o código HTTP: 2xx é "recebido", o resto é falha. Ele
// tenta 3 vezes, guarda por 14 dias e desiste de esperar em 30 segundos.
// Por isso cada resposta aqui é uma decisão:
//   200  entrou, já tinha entrado, ou ficou guardado para o gestor resolver
//   400  não é um lead (falta o originLeadId, corpo que não é JSON)
//   401  a chave do Grupo OLX não confere (só quando PORTAIS_OLX_SECRET existe)
//   404  endereço que não é de empresa nenhuma, ou que já foi trocado
//   422  lead de anúncio sem o código do anúncio: o Grupo OLX pede 4xx
//   429  passou do limite do dia
//   500  falha nossa: que tente de novo (tudo aqui é idempotente)
//
// A empresa sai do código no fim do endereço. A chave do Grupo OLX é uma só para
// o SIIMOB inteiro: diz que foi o portal que mandou, nunca de quem é o lead.
// O log nunca leva nome, telefone, e-mail nem o código do endereço.
import { arrumar } from './arruma.mjs';

const MAXIMO = 64 * 1024;
const enc = new TextEncoder();
const RESPOSTA = { endereco_invalido: 404, dados_invalidos: 400, sem_anuncio: 422, limite: 429 };

const responder = (status, corpo) =>
  new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

async function iguais(a, b) {
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest('SHA-256', enc.encode(v))));
  const p = new Uint8Array(x);
  const q = new Uint8Array(y);
  let dif = 0;
  for (let i = 0; i < p.length; i++) dif |= p[i] ^ q[i];
  return dif === 0;
}

/** Authorization: Basic base64("vivareal:CHAVE"). */
export async function chaveConfere(cabecalho, chave) {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)$/i.exec(String(cabecalho || '').trim());
  if (!m) return false;
  let par;
  try {
    par = new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)));
  } catch {
    return false;
  }
  const i = par.indexOf(':');
  return i >= 0 && iguais(par.slice(i + 1), chave);
}

/** Lê o corpo até o limite. null = grande demais. */
async function lerCorpo(req) {
  if (Number(req.headers.get('content-length')) > MAXIMO) return null;
  if (!req.body) return '';
  const leitor = req.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.length;
    if (total > MAXIMO) {
      await leitor.cancel().catch(() => {});
      return null;
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let i = 0;
  for (const p of partes) {
    tudo.set(p, i);
    i += p.length;
  }
  return new TextDecoder().decode(tudo);
}

export function createHandler({ receber, chave = '', log = console.log }) {
  return async req => {
    if (req.method !== 'POST') return responder(405, { ok: false, erro: 'use_post' });
    if (chave && !(await chaveConfere(req.headers.get('authorization'), chave)))
      return responder(401, { ok: false, erro: 'nao_autorizado' });
    const codigo = new URL(req.url).pathname.replace(/\/+$/, '').split('/').pop() || '';
    if (!/^[0-9a-f]{48}$/.test(codigo)) return responder(404, { ok: false, erro: 'endereco_invalido' });

    let lead;
    try {
      const corpo = await lerCorpo(req);
      if (corpo === null) return responder(413, { ok: false, erro: 'grande_demais' });
      lead = arrumar(JSON.parse(corpo));
    } catch {
      lead = null;
    }
    if (!lead) return responder(400, { ok: false, erro: 'dados_invalidos' });

    try {
      const r = await receber(codigo, lead);
      log(`portais-leads: ${(r && (r.erro || r.situacao)) || 'sem resposta'}`);
      if (r && r.ok) return responder(200, { ok: true, situacao: r.situacao });
      return responder((r && RESPOSTA[r.erro]) || 500, { ok: false, erro: (r && r.erro) || 'falha_interna' });
    } catch (e) {
      log(`portais-leads: falha ${e instanceof Error ? e.message.slice(0, 120) : ''}`);
      return responder(500, { ok: false, erro: 'falha_interna' });
    }
  };
}
