// asaas-webhook: recebe os eventos de cobrança do Asaas (ver handler.mjs).
// Publicada com verify_jwt desligado: quem chama é o Asaas, autenticado pelo
// cabeçalho asaas-access-token. Segredo: ASAAS_WEBHOOK_TOKEN (o mesmo que a
// função cobranca cadastra no Asaas).
import { createHandler } from './handler.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

Deno.serve(
  createHandler({
    token: Deno.env.get('ASAAS_WEBHOOK_TOKEN') || '',
    async registrar(evento: unknown) {
      if (!base || !key) throw new Error('not configured');
      const r = await fetch(`${base}/rest/v1/rpc/a1_cob_evento`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_evento: evento }),
        signal: AbortSignal.timeout(15000)
      });
      if (!r.ok) throw new Error(`database error ${r.status}`);
      return await r.json();
    },
    log: (m: string) => console.error(m)
  })
);
