// portais-leads: recebe os leads do Grupo OLX (ZAP, VivaReal e OLX).
// Publicada com verify_jwt desligado: quem chama é o portal. A empresa é
// reconhecida pelo código no fim do endereço (a1_portais_conexao).
// PORTAIS_OLX_SECRET: a chave que o Grupo OLX entrega na homologação. Enquanto
// ela não existir, vale só o código do endereço.
import { createHandler } from './handler.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

Deno.serve(
  createHandler({
    chave: Deno.env.get('PORTAIS_OLX_SECRET') || '',
    receber: async (codigo: string, lead: unknown) => {
      if (!base || !key) throw new Error('sem configuração');
      const r = await fetch(`${base}/rest/v1/rpc/a1_portais_receber`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_codigo: codigo, p_lead: lead }),
        signal: AbortSignal.timeout(20000)
      });
      if (!r.ok) throw new Error(`banco ${r.status}`);
      return r.json();
    }
  })
);
