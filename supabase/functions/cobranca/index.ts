// cobranca: assinatura dos clientes do SIIMOB no Asaas (ver handler.mjs).
// Publicada com verify_jwt desligado: quem chama é o superadmin (sessão do
// autenticador, conferida no banco) ou o agendador (código de uso único).
// Segredos: ASAAS_API_KEY (a chave diz se é sandbox ou produção),
//           ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres, o mesmo da asaas-webhook),
//           ASAAS_WEBHOOK_EMAIL (opcional: e-mail de aviso de fila parada).
import { createHandler } from './handler.mjs';
import { criarAsaas } from './asaas.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };
const eq = (v: string) => `eq.${encodeURIComponent(v)}`;

async function db(path: string, init: RequestInit = {}) {
  if (!base || !key) throw new Error('not configured');
  const r = await fetch(`${base}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
    signal: AbortSignal.timeout(15000)
  });
  if (!r.ok) throw new Error(`database error ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
const rpc = (fn: string, args: unknown) => db(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(args) });

Deno.serve(
  createHandler({
    asaas: criarAsaas({ chave: Deno.env.get('ASAAS_API_KEY') || '', agente: 'SIIMOB' }),
    saValida: async (t: string) => (await rpc('a1_sa_sessao_valida', { p_token: t })) === true,
    codigoValido: async (c: string) => (await rpc('a1_cob_codigo_valido', { p_codigo: c })) === true,
    async assinaturaLer(t: string) {
      const r = await db(`a1_cob_assinaturas?tenant_id=${eq(t)}&select=*`);
      return r?.[0] || null;
    },
    async tenantLer(t: string) {
      const r = await db(`a1_tenants?id=${eq(t)}&select=id,name,slug`);
      return r?.[0] || null;
    },
    ativas: () =>
      db('a1_cob_assinaturas?ativa=is.true&asaas_customer_id=not.is.null&select=tenant_id,asaas_customer_id'),
    vincular: (t: string, c: string | null, s: string | null, ativa: boolean) =>
      rpc('a1_cob_sa_vincular', { p_tenant: t, p_customer: c, p_subscription: s, p_ativa: ativa }),
    sincronizar: (t: string, lista: unknown[], completa: boolean) =>
      rpc('a1_cob_sincronizar', { p_tenant: t, p_pagamentos: lista, p_completa: completa }),
    sincronizado: () => rpc('a1_cob_sincronizado', {}),
    reavaliar: (t: string) => rpc('a1_cob_reavaliar', { p_tenant: t }),
    reavaliarTodos: () => rpc('a1_cob_reavaliar_todos', {}),
    hoje: () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10),
    webhookUrl: base ? `${base}/functions/v1/asaas-webhook` : '',
    webhookToken: Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '',
    webhookEmail: Deno.env.get('ASAAS_WEBHOOK_EMAIL') || '',
    // Mesma lista de origens do painel que a sa-proxy usa (opcional).
    origens: Deno.env.get('SA_ORIGENS') || undefined,
    log: (m: string) => console.error(m)
  })
);
