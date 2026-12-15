// ─── cobranca: o superadmin liga/ajusta/desliga a assinatura de um cliente ──
//
// Quem chama:
//   * o painel do superadmin, com a sessão do autenticador (x-sa-sessao), que
//     o banco confere (a1_sa_sessao_valida);
//   * o agendador do banco, uma vez por dia (a1_cob_diario_disparar), com um
//     código de uso único (x-cob-codigo) que o banco confere e queima.
//
// Ações (POST JSON { acao, tenant, ... }):
//   ligar        cria/atualiza o cliente no Asaas e a assinatura mensal
//                (billingType UNDEFINED: Pix, boleto ou cartão na fatura),
//                primeiro vencimento = data escolhida no superadmin.
//   atualizar    dados do cliente, valor (e próximo vencimento, se mandado);
//                as cobranças pendentes acompanham o valor novo.
//   desligar     remove a assinatura no Asaas e desliga aqui (desbloqueia).
//   avulsa       cobrança única (implantação, ajuste), no mesmo cliente.
//   sincronizar  confere as cobranças de um cliente (ou de todos) com o Asaas.
//   webhook      cadastra no Asaas o aviso para asaas-webhook (uma vez).
//   diario       (só pelo agendador) confere todos e reavalia a régua.
//
// Sem rede e sem banco aqui: tudo injetado (testes/conectores/cobranca.test.mjs).
import { ErroAsaas } from './asaas.mjs';

const SESSAO = /^[0-9a-f]{64}$/;
const CODIGO = /^[0-9a-f]{48}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export const EVENTOS_WEBHOOK = [
  'PAYMENT_CREATED',
  'PAYMENT_UPDATED',
  'PAYMENT_CONFIRMED',
  'PAYMENT_RECEIVED',
  'PAYMENT_OVERDUE',
  'PAYMENT_DELETED',
  'PAYMENT_RESTORED',
  'PAYMENT_REFUNDED',
  'PAYMENT_PARTIALLY_REFUNDED',
  'PAYMENT_RECEIVED_IN_CASH_UNDONE',
  'PAYMENT_CHARGEBACK_REQUESTED',
  'PAYMENT_CHARGEBACK_DISPUTE',
  'PAYMENT_AWAITING_CHARGEBACK_REVERSAL',
  'PAYMENT_DUNNING_RECEIVED',
  'SUBSCRIPTION_CREATED',
  'SUBSCRIPTION_UPDATED',
  'SUBSCRIPTION_INACTIVATED',
  'SUBSCRIPTION_DELETED'
];

const ORIGENS_PADRAO = [
  'https://siimob.com',
  'https://www.siimob.com',
  'https://siimob.com.br',
  'https://www.siimob.com.br',
  'http://localhost:3000',
  'http://localhost:4173',
  'http://localhost:8098',
  'http://localhost:8099',
  'http://127.0.0.1:8098',
  'http://127.0.0.1:8099'
];

class Recusa extends Error {
  constructor(codigo, status = 400) {
    super(codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

/** Dados do cliente no formato do Asaas. */
export function dadosCliente(a, t, tenant) {
  const doc = String(a.cpf_cnpj || '').replace(/\D/g, '');
  if (doc.length !== 11 && doc.length !== 14) throw new Recusa('cpf_cnpj_obrigatorio');
  const nome = String(a.nome || (t && t.name) || '').trim();
  if (!nome) throw new Recusa('nome_obrigatorio');
  const c = {
    name: nome.slice(0, 120),
    cpfCnpj: doc,
    externalReference: tenant,
    notificationDisabled: false
  };
  if (a.email) c.email = String(a.email);
  const fone = String(a.telefone || '').replace(/\D/g, '');
  if (fone.length === 10 || fone.length === 11) c.mobilePhone = fone;
  return c;
}

/**
 * @param {{asaas:any, saValida:(t:string)=>Promise<boolean>, codigoValido:(c:string)=>Promise<boolean>,
 *          assinaturaLer:(t:string)=>Promise<any>, tenantLer:(t:string)=>Promise<any>, ativas:()=>Promise<any[]>,
 *          vincular:(t:string, c:string|null, s:string|null, ativa:boolean)=>Promise<any>,
 *          sincronizar:(t:string, lista:any[], completa:boolean)=>Promise<any>, sincronizado:()=>Promise<any>,
 *          reavaliar:(t:string)=>Promise<any>, reavaliarTodos:()=>Promise<any>, hoje:()=>string,
 *          webhookUrl?:string, webhookToken?:string, webhookEmail?:string, origens?:string,
 *          log?:(m:string)=>void}} d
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
      'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, x-sa-sessao, content-type',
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

  async function assinaturaDe(tenant) {
    if (!UUID.test(String(tenant || ''))) throw new Recusa('cliente_invalido');
    const a = await d.assinaturaLer(tenant);
    if (!a) throw new Recusa('sem_dados_de_cobranca');
    return a;
  }

  async function sincronizarUm(tenant, a) {
    if (!a.asaas_customer_id) return { tenant, pulado: 'sem_cliente_asaas' };
    const { itens, completa } = await d.asaas.cobrancasDoCliente(a.asaas_customer_id);
    const r = await d.sincronizar(tenant, itens, completa);
    return { tenant, cobrancas: itens.length, completa, ...(r || {}) };
  }

  async function sincronizarTodos() {
    const lista = (await d.ativas()) || [];
    const res = [];
    let falhas = 0;
    for (const a of lista) {
      try {
        res.push(await sincronizarUm(a.tenant_id, a));
      } catch (e) {
        falhas++;
        res.push({ tenant: a.tenant_id, erro: (e && e.codigo) || String((e && e.message) || e) });
        log(`cobranca: conferência de ${a.tenant_id} falhou: ${(e && e.codigo) || e}`);
      }
    }
    return { clientes: lista.length, falhas, res };
  }

  const acoes = {
    async ligar(b) {
      const a = await assinaturaDe(b.tenant);
      if (a.ativa && a.asaas_subscription_id) throw new Recusa('ja_ligada', 409);
      if (a.isento) throw new Recusa('cliente_isento');
      const valor = Number(a.valor);
      if (!(valor > 0)) throw new Recusa('valor_obrigatorio');
      const primeira = String(a.primeira_fatura || '');
      if (!DATA.test(primeira) || primeira < d.hoje()) throw new Recusa('primeira_fatura_invalida');
      const t = await d.tenantLer(b.tenant);
      const dados = dadosCliente(a, t, b.tenant);

      let cliente = a.asaas_customer_id;
      if (cliente) await d.asaas.clienteAtualizar(cliente, dados);
      else {
        cliente = (await d.asaas.clienteCriar(dados)).id;
        // Guarda já: se algo falhar daqui em diante, a próxima tentativa
        // reaproveita este cliente em vez de criar outro no Asaas.
        await d.vincular(b.tenant, cliente, null, false);
      }
      const sub = await d.asaas.assinaturaCriar({
        customer: cliente,
        billingType: 'UNDEFINED',
        value: Math.round(valor * 100) / 100,
        nextDueDate: primeira,
        cycle: 'MONTHLY',
        description: 'SIIMOB: assinatura mensal',
        externalReference: b.tenant
      });
      try {
        await d.vincular(b.tenant, cliente, sub.id, true);
      } catch (e) {
        // Não deixa assinatura órfã cobrando no Asaas.
        await d.asaas.assinaturaRemover(sub.id).catch(() => log(`cobranca: assinatura órfã ${sub.id}`));
        throw e;
      }
      let conferencia = null;
      try {
        conferencia = await sincronizarUm(b.tenant, { asaas_customer_id: cliente });
      } catch (e) {
        log(`cobranca: conferência após ligar falhou: ${(e && e.codigo) || e}`);
      }
      return { ok: true, cliente, assinatura: sub.id, ambiente: d.asaas.ambiente, conferencia };
    },

    async atualizar(b) {
      const a = await assinaturaDe(b.tenant);
      if (!a.ativa || !a.asaas_subscription_id) throw new Recusa('nao_ligada', 409);
      const valor = Number(a.valor);
      if (!(valor > 0)) throw new Recusa('valor_obrigatorio');
      const t = await d.tenantLer(b.tenant);
      await d.asaas.clienteAtualizar(a.asaas_customer_id, dadosCliente(a, t, b.tenant));
      const mudar = {
        value: Math.round(valor * 100) / 100,
        description: 'SIIMOB: assinatura mensal',
        updatePendingPayments: true
      };
      if (
        b.proximo_vencimento !== undefined &&
        b.proximo_vencimento !== null &&
        b.proximo_vencimento !== ''
      ) {
        const p = String(b.proximo_vencimento);
        if (!DATA.test(p) || p < d.hoje()) throw new Recusa('vencimento_invalido');
        mudar.nextDueDate = p;
      }
      await d.asaas.assinaturaAtualizar(a.asaas_subscription_id, mudar);
      await sincronizarUm(b.tenant, a).catch(() => null);
      return { ok: true };
    },

    async desligar(b) {
      const a = await assinaturaDe(b.tenant);
      if (a.asaas_subscription_id) {
        try {
          await d.asaas.assinaturaRemover(a.asaas_subscription_id);
        } catch (e) {
          // Já removida no Asaas: segue e desliga aqui.
          if (!(e instanceof ErroAsaas && e.status === 404)) throw e;
        }
      }
      return { ok: true, regua: await d.vincular(b.tenant, a.asaas_customer_id || null, null, false) };
    },

    async avulsa(b) {
      const a = await assinaturaDe(b.tenant);
      if (!a.asaas_customer_id) throw new Recusa('sem_cliente_asaas', 409);
      const valor = Math.round(Number(b.valor) * 100) / 100;
      if (!(valor > 0)) throw new Recusa('valor_obrigatorio');
      const venc = String(b.vencimento || '');
      if (!DATA.test(venc) || venc < d.hoje()) throw new Recusa('vencimento_invalido');
      const desc = String(b.descricao || '').trim();
      if (!desc || desc.length > 200) throw new Recusa('descricao_obrigatoria');
      const p = await d.asaas.cobrancaCriar({
        customer: a.asaas_customer_id,
        billingType: 'UNDEFINED',
        value: valor,
        dueDate: venc,
        description: desc,
        externalReference: b.tenant
      });
      await d.sincronizar(b.tenant, [p], false);
      await d.reavaliar(b.tenant);
      return { ok: true, id: p.id, link: p.invoiceUrl || null };
    },

    async sincronizar(b) {
      if (b.tenant) return { ok: true, ...(await sincronizarUm(b.tenant, await assinaturaDe(b.tenant))) };
      const r = await sincronizarTodos();
      if (!r.falhas) await d.sincronizado();
      await d.reavaliarTodos();
      return { ok: !r.falhas, ...r };
    },

    async webhook() {
      const url = String(d.webhookUrl || '');
      const token = String(d.webhookToken || '');
      if (!url) throw new Recusa('webhook_sem_url', 500);
      if (token.length < 32 || token.length > 255 || /\s/.test(token))
        throw new Recusa('webhook_token_invalido', 500);
      const { itens } = await d.asaas.webhooks();
      const ja = itens.find(w => w && w.url === url);
      if (ja)
        return { ok: true, ja_existe: true, id: ja.id, ativo: ja.enabled, interrompido: ja.interrupted };
      const w = await d.asaas.webhookCriar({
        name: 'SIIMOB cobrança',
        url,
        email: d.webhookEmail || undefined,
        enabled: true,
        interrupted: false,
        apiVersion: 3,
        authToken: token,
        sendType: 'SEQUENTIALLY',
        events: EVENTOS_WEBHOOK
      });
      return { ok: true, id: w && w.id };
    }
  };

  return async function handler(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (req.method !== 'POST') return json(req, { erro: 'metodo' }, 405);
    const b = await req.json().catch(() => null);
    if (!b || typeof b !== 'object') return json(req, { erro: 'corpo_invalido' }, 400);

    const codigo = req.headers.get('x-cob-codigo') || '';
    const sessao = (req.headers.get('x-sa-sessao') || '').trim();
    try {
      if (b.acao === 'diario') {
        if (!CODIGO.test(codigo) || !(await d.codigoValido(codigo)))
          return json(req, { erro: 'nao_autorizado' }, 401);
        return json(req, await acoes.sincronizar({}));
      }
      if (!SESSAO.test(sessao) || !(await d.saValida(sessao)))
        return json(req, { erro: 'nao_autorizado' }, 401);
      const f = Object.prototype.hasOwnProperty.call(acoes, b.acao) ? acoes[b.acao] : null;
      if (!f) return json(req, { erro: 'acao_desconhecida' }, 400);
      return json(req, await f(b));
    } catch (e) {
      if (e instanceof Recusa) return json(req, { erro: e.codigo }, e.status);
      if (e instanceof ErroAsaas) {
        // A descrição do Asaas não traz segredo: explica o campo recusado.
        log(`cobranca: Asaas ${e.status} ${e.codigo}: ${String(e.message).slice(0, 300)}`);
        return json(req, { erro: 'asaas', codigo: e.codigo, mensagem: e.message }, 502);
      }
      log(`cobranca: ${String((e && e.message) || e)}`);
      return json(req, { erro: 'falha', mensagem: String((e && e.message) || e).slice(0, 200) }, 500);
    }
  };
}
