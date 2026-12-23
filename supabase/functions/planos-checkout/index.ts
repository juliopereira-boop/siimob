// planos-checkout: assinatura pelo site (ver handler.mjs). Publicada com
// verify_jwt desligado: é o site que chama, sem login. Segredos: os mesmos da
// função cobranca (ASAAS_API_KEY). SITE_URL (opcional): endereço do site para o
// retorno depois do pagamento (padrão https://siimob.com).
import { createHandler, ipDe } from './handler.mjs';
import { criarAsaas } from '../cobranca/asaas.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

async function db(path: string, init: RequestInit = {}) {
  if (!base || !key) throw new Error('not configured');
  const r = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
    signal: AbortSignal.timeout(15000)
  });
  const t = await r.text();
  if (!r.ok) {
    let msg = t.slice(0, 200);
    try {
      msg = JSON.parse(t).message || msg;
    } catch {
      /* texto puro */
    }
    throw Object.assign(new Error(msg), { status: r.status });
  }
  return t ? JSON.parse(t) : null;
}
const rpc = (fn: string, args: unknown) => db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });

async function sha256(s: string) {
  const dig = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(dig))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(
  createHandler({
    asaas: criarAsaas({ chave: Deno.env.get('ASAAS_API_KEY') || '', agente: 'SIIMOB' }),
    site: (Deno.env.get('SITE_URL') || 'https://siimob.com').replace(/\/$/, ''),
    hoje: () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10),
    origem: (req: Request) => sha256('siimob-planos:' + ipDe(req.headers)),
    tentativa: async (c: string) => (await rpc('a1_vendas_tentativa', { p_chave: c })) === true,
    // Vai o hash: o token do pedido abre o cadastro e não fica em outra tabela.
    async consulta(token: string) {
      try {
        return (
          (await rpc('a1_vendas_consulta', { p_chave: await sha256('siimob-pedido:' + token) })) === true
        );
      } catch (e) {
        // 404: função ainda não publicada neste banco; sem limite, como era.
        if ((e as { status?: number })?.status === 404) return true;
        throw e;
      }
    },
    pedidoCriar: (p: unknown) => rpc('a1_vendas_pedido_criar', { p }),
    pedidoAsaas: (id: string, cus: string, pag: string, link: string) =>
      rpc('a1_vendas_pedido_asaas', { p_id: id, p_customer: cus, p_payment: pag, p_link: link }),
    async pedidoLer(token: string) {
      const r = await db(
        `a1_vendas_pedidos?token=eq.${encodeURIComponent(token)}&select=id,status,asaas_payment_id`
      );
      return r?.[0] || null;
    },
    pagamento: (id: string, pag: unknown) => rpc('a1_vendas_pagamento', { p_id: id, p_pag: pag }),
    cadastrar: (token: string, dados: unknown) => rpc('a1_vendas_cadastrar', { p_token: token, p: dados }),
    vincular: (t: string, c: string, s: string | null, ativa: boolean) =>
      rpc('a1_cob_sa_vincular', { p_tenant: t, p_customer: c, p_subscription: s, p_ativa: ativa }),
    origens: Deno.env.get('SITE_ORIGENS') || undefined,
    log: (m: string) => console.error(m)
  })
);
