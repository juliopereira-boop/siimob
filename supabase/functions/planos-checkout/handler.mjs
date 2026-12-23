// ─── planos-checkout: assinatura pelo site, sem falar com ninguém ───────────
//
// Pública (o site chama sem login). Três ações, POST JSON { acao, ... }:
//   criar      o lead escolheu o plano e informou nome, e-mail, CPF/CNPJ e
//              celular: o banco calcula o preço oficial e grava o pedido; aqui
//              cria o cliente no Asaas e a cobrança da 1ª mensalidade (Pix,
//              boleto ou cartão), que devolve o lead para /cadastro?pedido=...
//              depois de pagar. Limite de 8 pedidos por hora por origem e de 60
//              por hora no total.
//   conferir   "Já paguei": consulta a cobrança no Asaas e marca o pedido
//              (o webhook normalmente já marcou). Limite de 30 por hora por
//              pedido; passou disso, responde o que o banco sabe.
//   cadastrar  com o pedido pago, o banco cria o cliente, o dono e as licenças;
//              aqui a assinatura mensal é criada no Asaas a partir do mês
//              seguinte e ligada na cobrança do SIIMOB.
// O preço nunca vem do navegador: é sempre o do banco (a1_vendas_preco).
//
// Sem rede e sem banco aqui: tudo injetado (testes/conectores/planos-checkout.test.mjs).
import { ErroAsaas } from '../cobranca/asaas.mjs';

const TOKEN = /^[0-9a-f]{48}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORIGENS_PADRAO = [
  'https://siimob.com',
  'https://www.siimob.com',
  'https://siimob.com.br',
  'https://www.siimob.com.br',
  'http://localhost:3000',
  'http://localhost:4173',
  'http://localhost:8097',
  'http://localhost:8098',
  'http://localhost:8099',
  'http://127.0.0.1:8098',
  'http://127.0.0.1:8099'
];
const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'];
// Nome, e-mail, documento e módulos cabem com folga: a função é pública.
const MAX_CORPO = 32 * 1024;

/**
 * De onde veio o pedido, para o limite. cf-connecting-ip primeiro: quem escreve
 * é a Cloudflare, na frente do Supabase, por cima do que o cliente mandar. O
 * x-forwarded-for começa pelo que o cliente quiser: trocando o valor a cada
 * pedido, o limite por origem não valia.
 */
export function ipDe(headers) {
  return (headers.get('cf-connecting-ip') || headers.get('x-forwarded-for') || '').split(',')[0].trim();
}

/** Mesmo dia do mês seguinte (ou o último dia, se o mês for mais curto). */
export function mesSeguinte(iso) {
  const [a, m, d] = String(iso).split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(a, m, Math.min(d, ultimo))).toISOString().slice(0, 10);
}

class Recusa extends Error {
  constructor(codigo, status = 400) {
    super(codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

/**
 * @param {{asaas:any, site:string, hoje:()=>string, origem:(req:Request)=>Promise<string>,
 *          tentativa:(chave:string)=>Promise<boolean>, consulta?:(token:string)=>Promise<boolean>,
 *          pedidoCriar:(p:any)=>Promise<any>,
 *          pedidoAsaas:(id:string, cus:string, pag:string, link:string)=>Promise<any>,
 *          pedidoLer:(token:string)=>Promise<any>, pagamento:(id:string, pag:any)=>Promise<any>,
 *          cadastrar:(token:string, dados:any)=>Promise<any>,
 *          vincular:(t:string, c:string, s:string|null, ativa:boolean)=>Promise<any>,
 *          origens?:string, log?:(m:string)=>void}} d
 */
export function createHandler(d) {
  const log = d.log || (() => {});
  const origens = d.origens
    ? d.origens
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)
    : ORIGENS_PADRAO;
  const cors = req => {
    const o = req.headers.get('origin') || '';
    const h = {
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
      'Access-Control-Max-Age': '600',
      Vary: 'Origin'
    };
    if (origens.includes(o)) h['Access-Control-Allow-Origin'] = o;
    return h;
  };
  const json = (req, v, status = 200) =>
    new Response(JSON.stringify(v), {
      status,
      headers: { ...cors(req), 'Content-Type': 'application/json' }
    });

  // Erro do banco chega como "raise exception 'codigo'": vira resposta 400.
  const doBanco = e => {
    const m = String((e && e.message) || e);
    const c = /([a-z0-9_]{4,40})/.exec(m.replace(/^.*?:\s*/, ''));
    return new Recusa(c ? c[1] : 'falha', 400);
  };

  const acoes = {
    async criar(b, req) {
      if (!(await d.tentativa(await d.origem(req)))) throw new Recusa('muitas_tentativas', 429);
      const dados = {
        tipo: String(b.tipo || ''),
        plano: String(b.plano || ''),
        usuarios: b.usuarios == null ? null : Number(b.usuarios),
        modulos: Array.isArray(b.modulos) ? b.modulos.map(String).slice(0, 20) : [],
        nome: String(b.nome || '').slice(0, 120),
        email: String(b.email || '').slice(0, 160),
        cpf_cnpj: String(b.cpf_cnpj || '').slice(0, 20),
        telefone: String(b.telefone || '').slice(0, 20)
      };
      let p;
      try {
        p = await d.pedidoCriar(dados);
      } catch (e) {
        throw doBanco(e);
      }
      const ref = `pedido:${p.id}`;
      const cliente = {
        name: p.nome,
        cpfCnpj: p.cpf_cnpj,
        email: p.email,
        externalReference: ref,
        // Até virar cliente do SIIMOB, o Asaas não manda lembretes para o lead.
        notificationDisabled: true
      };
      if (p.telefone) cliente.mobilePhone = p.telefone;
      const cus = (await d.asaas.clienteCriar(cliente)).id;
      const cobranca = {
        customer: cus,
        billingType: 'UNDEFINED',
        value: Number(p.valor),
        dueDate: d.hoje(),
        description: `${p.descricao} · 1ª mensalidade`,
        externalReference: ref
      };
      let pag;
      try {
        pag = await d.asaas.cobrancaCriar({
          ...cobranca,
          callback: { successUrl: `${d.site}/cadastro?pedido=${p.token}`, autoRedirect: true }
        });
      } catch (e) {
        // Domínio ainda não cadastrado na conta Asaas: cobra sem o retorno
        // automático (a página de cadastro também acha o pedido pelo navegador).
        if (!(e instanceof ErroAsaas && e.status === 400)) throw e;
        log(`planos-checkout: cobrança sem retorno automático (${e.codigo}: ${e.message})`);
        pag = await d.asaas.cobrancaCriar(cobranca);
      }
      await d.pedidoAsaas(p.id, cus, pag.id, pag.invoiceUrl || '');
      return {
        ok: true,
        token: p.token,
        link: pag.invoiceUrl || null,
        valor: p.valor,
        descricao: p.descricao
      };
    },

    async conferir(b) {
      const token = String(b.token || '');
      if (!TOKEN.test(token)) throw new Recusa('pedido_invalido');
      const p = await d.pedidoLer(token);
      if (!p) throw new Recusa('pedido_invalido', 404);
      if (p.status !== 'aguardando_pagamento' || !p.asaas_payment_id) return { ok: true, situacao: p.status };
      // Clique demais: não consulta o Asaas de novo. Não é erro para a tela; o
      // webhook marca o pedido como pago do mesmo jeito.
      if (d.consulta && !(await d.consulta(token))) return { ok: true, situacao: p.status, pago: false };
      const pag = await d.asaas.cobrancaLer(p.asaas_payment_id);
      const status = await d.pagamento(p.id, pag);
      return { ok: true, situacao: status || p.status, pago: PAGO.includes(pag && pag.status) };
    },

    async cadastrar(b) {
      const token = String(b.token || '');
      if (!TOKEN.test(token)) throw new Recusa('pedido_invalido');
      const dados = b.dados && typeof b.dados === 'object' ? b.dados : {};
      let r;
      try {
        r = await d.cadastrar(token, dados);
      } catch (e) {
        throw doBanco(e);
      }
      if (!r || !UUID.test(String(r.tenant_id || ''))) throw new Recusa('falha', 500);
      let assinatura = false;
      if (r.customer) {
        const c = r.cliente || {};
        const atualizar = {
          name: String(c.nome || '').slice(0, 120),
          cpfCnpj: String(c.cpf_cnpj || ''),
          email: c.email || undefined,
          externalReference: r.tenant_id,
          notificationDisabled: false
        };
        if (c.telefone) atualizar.mobilePhone = c.telefone;
        await d.asaas
          .clienteAtualizar(r.customer, atualizar)
          .catch(e => log(`planos-checkout: cliente Asaas: ${e && e.codigo}`));
        try {
          const sub = await d.asaas.assinaturaCriar({
            customer: r.customer,
            billingType: 'UNDEFINED',
            value: Number(r.valor),
            nextDueDate: mesSeguinte(r.vencimento),
            cycle: 'MONTHLY',
            description: 'SIIMOB: assinatura mensal',
            externalReference: r.tenant_id
          });
          await d.vincular(r.tenant_id, r.customer, sub.id, true);
          assinatura = true;
        } catch (e) {
          // O cliente já existe e pagou o 1º mês: o superadmin liga a cobrança
          // na aba Financeiro (o histórico mostra "assinou_site").
          log(`planos-checkout: assinatura de ${r.tenant_id} não criada: ${(e && e.codigo) || e}`);
        }
      }
      return { ok: true, slug: r.slug, cpf: r.cpf, assinatura };
    }
  };

  return async function handler(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== 'POST') return json(req, { erro: 'metodo' }, 405);
    if (Number(req.headers.get('content-length') || 0) > MAX_CORPO)
      return json(req, { erro: 'corpo_invalido' }, 413);
    const txt = await req.text().catch(() => '');
    if (txt.length > MAX_CORPO) return json(req, { erro: 'corpo_invalido' }, 413);
    let b = null;
    try {
      b = JSON.parse(txt);
    } catch {
      /* cai na recusa abaixo */
    }
    if (!b || typeof b !== 'object') return json(req, { erro: 'corpo_invalido' }, 400);
    const f = Object.prototype.hasOwnProperty.call(acoes, b.acao) ? acoes[b.acao] : null;
    if (!f) return json(req, { erro: 'acao_desconhecida' }, 400);
    try {
      return json(req, await f(b, req));
    } catch (e) {
      if (e instanceof Recusa) return json(req, { erro: e.codigo }, e.status);
      if (e instanceof ErroAsaas) {
        log(`planos-checkout: Asaas ${e.status} ${e.codigo}: ${String(e.message).slice(0, 300)}`);
        return json(req, { erro: 'asaas', codigo: e.codigo, mensagem: e.message }, 502);
      }
      log(`planos-checkout: ${String((e && e.message) || e)}`);
      return json(req, { erro: 'falha' }, 500);
    }
  };
}
