// assinaturas: envia contratos para Clicksign, DocuSign e ZapSign e acompanha.
// Publicada com verify_jwt desligado: o provedor chama /webhook/{codigo} e o
// pg_cron chama /agenda. A tela é conferida pela sessão, no banco.
// Segredos: DOCUSIGN_INTEGRATION_KEY, DOCUSIGN_SECRET_KEY e DOCUSIGN_AMBIENTE
// (producao ou teste). Sem eles a DocuSign fica indisponível e o resto funciona.
import { Falha } from './comum.mjs';
import { clicksign } from './clicksign.mjs';
import { zapsign } from './zapsign.mjs';
import { criarDocusign } from './docusign.mjs';
import { createHandler } from './handler.mjs';

const base = Deno.env.get('SUPABASE_URL') || '';
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
const chave = { apikey: key, Authorization: `Bearer ${key}` };
const arquivo = (caminho: string) =>
  `${base}/storage/v1/object/case-documents/${caminho.split('/').map(encodeURIComponent).join('/')}`;

Deno.serve(
  createHandler({
    provedores: {
      clicksign,
      zapsign,
      docusign: criarDocusign({
        chave: Deno.env.get('DOCUSIGN_INTEGRATION_KEY') || '',
        segredo: Deno.env.get('DOCUSIGN_SECRET_KEY') || '',
        ambiente: Deno.env.get('DOCUSIGN_AMBIENTE') === 'producao' ? 'producao' : 'teste'
      })
    },
    enderecoAviso: (codigo: string) => `${base}/functions/v1/assinaturas/webhook/${codigo}`,
    async banco(fn: string, args: unknown, sessao?: string) {
      const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: {
          ...chave,
          'Content-Type': 'application/json',
          ...(sessao ? { 'x-session-token': sessao } : {})
        },
        body: JSON.stringify(args),
        signal: AbortSignal.timeout(15000)
      });
      const texto = await r.text();
      const corpo = texto ? JSON.parse(texto) : null;
      if (r.ok) return corpo;
      // O raise exception do banco é um código nosso ("ja_em_assinatura",
      // "email_invalido:2"): chega à tela. O resto é erro interno.
      const m = String(corpo?.message || '');
      if (corpo?.code === 'P0001' && /^[a-z_]{4,60}(:\d+)?$/.test(m)) throw new Falha(m);
      throw new Error(`banco ${fn} ${r.status}`);
    },
    async ler(caminho: string) {
      const r = await fetch(arquivo(caminho), { headers: chave, signal: AbortSignal.timeout(30000) });
      if (!r.ok) throw new Falha('arquivo_indisponivel');
      return new Uint8Array(await r.arrayBuffer());
    },
    async guardar(caminho: string, bytes: Uint8Array) {
      const r = await fetch(arquivo(caminho), {
        method: 'POST',
        headers: { ...chave, 'Content-Type': 'application/pdf', 'x-upsert': 'true' },
        body: bytes as unknown as BodyInit,
        signal: AbortSignal.timeout(30000)
      });
      if (!r.ok) throw new Falha('arquivo_nao_guardado');
    },
    depois(p: Promise<unknown>) {
      // deno-lint-ignore no-explicit-any
      const rt = (globalThis as any).EdgeRuntime;
      if (rt && typeof rt.waitUntil === 'function') rt.waitUntil(p);
    },
    log: (m: string) => console.error(m)
  })
);
