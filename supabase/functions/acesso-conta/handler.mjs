// ─── acesso-conta: esqueci a senha e e-mail de recuperação ──────────────────
//
// Pública (o login chama sem sessão). POST JSON { acao, ... }:
//   senha_pedir      {empresa, cpf}            manda o link. Responde SEMPRE a
//                    mesma coisa, na hora: o envio segue por trás. Resposta ou
//                    demora diferentes contariam quem é cliente.
//   senha_trocar     {token, senha, codigo?}   troca pelo link do e-mail.
//   email_pedir      {email, senha}            com sessão: manda o código.
//   email_confirmar  {codigo}                  com sessão: confirma.
// Toda regra (limite, validade, 2FA) é do banco: 2026-12-24_senha_e_2fa.sql.
// Aqui só se entrega o que o banco mandou entregar, e o link ou o código nunca
// voltam na resposta: quem prova que o e-mail é da pessoa é a caixa de entrada.
//
// Sem rede e sem banco aqui: tudo injetado (testes/conectores/acesso-conta.test.mjs).
import { cartaAviso, cartaCodigo, cartaSenha } from './correio.mjs';

const ORIGENS_PADRAO = [
  'https://siimob.com',
  'https://www.siimob.com',
  'https://siimob.com.br',
  'https://www.siimob.com.br'
];
const MAX_CORPO = 4 * 1024;
const texto = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/** cf-connecting-ip primeiro: o x-forwarded-for começa pelo que o cliente quiser. */
export function ipDe(headers) {
  return (headers.get('cf-connecting-ip') || headers.get('x-forwarded-for') || '').split(',')[0].trim();
}

/**
 * @param {{rpc:(fn:string, args:any, sessao?:string)=>Promise<any>, enviar:(m:any)=>Promise<any>,
 *   origem:(req:Request)=>Promise<string>, depois:(p:Promise<any>)=>void, site:string,
 *   origens?:string, log?:(m:string)=>void}} d
 */
export function createHandler(d) {
  const log = d.log || (() => {});
  const origens = d.origens ? d.origens.split(',').map(s => s.trim()) : ORIGENS_PADRAO;

  async function mandar(tipo, para, carta) {
    const r = await d.enviar({ para, ...carta });
    if (!r.ok) log(`acesso-conta: envio ${tipo} falhou: ${r.erro}`);
    // O registro é acessório: sem ele o e-mail já foi.
    await d
      .rpc('a1_email_registrar', { p_tipo: tipo, p_ok: r.ok, p_erro: r.erro, p_restante: r.restante })
      .catch(() => {});
    return r.ok;
  }
  const porTras = p => d.depois(p.catch(e => log(`acesso-conta: ${e?.message || e}`)));

  const acoes = {
    async senha_pedir(b, req) {
      const origem = await d.origem(req);
      porTras(
        (async () => {
          const r = await d.rpc('a1_senha_pedir', {
            p_slug: texto(b.empresa, 80),
            p_cpf: texto(b.cpf, 20),
            p_origem: origem
          });
          if (!r?.enviar) return;
          await mandar('senha', r.email, cartaSenha({ ...r, link: `${d.site}/redefinir-senha#${r.token}` }));
        })()
      );
      return { ok: true };
    },
    async senha_trocar(b) {
      const r = await d.rpc('a1_senha_trocar', {
        p_token: texto(b.token, 100),
        p_senha: texto(b.senha, 201),
        p_codigo: texto(b.codigo, 40) || null
      });
      if (r?.ok !== true) return { error: r?.error || 'falhou' };
      porTras(mandar('aviso', r.email, cartaAviso({ ...r, oQue: 'A senha foi trocada' })));
      return { ok: true, empresa: r.slug };
    },
    async email_pedir(b, _req, sessao) {
      const r = await d.rpc(
        'a1_email_pedir',
        { p_email: texto(b.email, 201), p_senha: texto(b.senha, 201) },
        sessao
      );
      if (r?.ok !== true) return { error: r?.error || 'falhou' };
      // Aqui a pessoa está dentro e esperando o código: se não saiu, ela sabe.
      return (await mandar('codigo', r.email, cartaCodigo(r))) ? { ok: true } : { error: 'envio_falhou' };
    },
    async email_confirmar(b, _req, sessao) {
      const r = await d.rpc('a1_email_confirmar', { p_codigo: texto(b.codigo, 20) }, sessao);
      if (r?.ok !== true) return { error: r?.error || 'falhou' };
      if (r.antigo)
        porTras(mandar('aviso', r.antigo, cartaAviso({ ...r, oQue: 'O e-mail de recuperação foi trocado' })));
      return { ok: true, email: r.email };
    }
  };

  return async function handler(req) {
    const o = req.headers.get('origin') || '';
    const h = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type, x-session-token',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin'
    };
    if (origens.includes(o)) h['Access-Control-Allow-Origin'] = o;
    const resp = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: h });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return resp({ error: 'metodo' }, 405);
    try {
      const bruto = await req.text();
      if (bruto.length > MAX_CORPO) return resp({ error: 'pedido_invalido' }, 413);
      let b = null;
      try {
        b = JSON.parse(bruto);
      } catch {
        /* tratado abaixo */
      }
      const acao = b && typeof b === 'object' && Object.hasOwn(acoes, b.acao) ? acoes[b.acao] : null;
      if (!acao) return resp({ error: 'pedido_invalido' }, 400);
      return resp(await acao(b, req, texto(req.headers.get('x-session-token') || '', 100)));
    } catch (e) {
      log(`acesso-conta: ${e?.message || e}`);
      return resp({ error: 'indisponivel' }, 502);
    }
  };
}
