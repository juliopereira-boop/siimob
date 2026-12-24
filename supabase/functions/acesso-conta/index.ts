// acesso-conta: esqueci a senha e e-mail de recuperação (ver handler.mjs).
// Publicada com verify_jwt desligado: o login chama sem sessão. Segredos:
//   CORREIO_URL      endereço /exec do Apps Script (docs/apps-script/LEIA-ME.md)
//   CORREIO_SEGREDO  o mesmo que está nas propriedades do script (32+ caracteres)
//   SITE_URL         opcional; padrão https://siimob.com
import { createHandler, ipDe } from './handler.mjs';
import { criarCorreio } from './correio.mjs';

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';

async function rpc(fn: string, args: unknown, sessao?: string) {
  if (!base || !key) throw new Error('sem configuração');
  const headers: Record<string, string> = {
    apikey: key,
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json'
  };
  // O banco reconhece a pessoa pelo mesmo cabeçalho que a tela manda.
  if (sessao) headers['x-session-token'] = sessao;
  const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(15000)
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`${fn} ${r.status}`);
  return t ? JSON.parse(t) : null;
}

async function origem(req: Request) {
  const dig = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode('siimob-acesso:' + ipDe(req.headers))
  );
  return Array.from(new Uint8Array(dig).slice(0, 16))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

Deno.serve(
  createHandler({
    rpc,
    origem,
    enviar: criarCorreio({
      url: Deno.env.get('CORREIO_URL') || '',
      segredo: Deno.env.get('CORREIO_SEGREDO') || ''
    }),
    depois: (p: Promise<unknown>) => {
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(p);
    },
    site: (Deno.env.get('SITE_URL') || 'https://siimob.com').replace(/\/$/, ''),
    origens: Deno.env.get('SITE_ORIGENS') || undefined,
    log: (m: string) => console.error(m)
  })
);
