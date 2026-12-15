// ─── Cliente da API do Asaas (v3) ───────────────────────────────────────────
//
// Conferido na documentação oficial (docs.asaas.com, dezembro de 2026):
//   * chave no cabeçalho access_token; User-Agent obrigatório para contas novas;
//   * a chave diz o ambiente: $aact_prod_ -> api.asaas.com, $aact_hmlg_ ->
//     api-sandbox.asaas.com (chave de um ambiente no outro dá 401);
//   * POST /customers, PUT /customers/{id};
//   * POST /subscriptions (billingType UNDEFINED = o cliente escolhe Pix,
//     boleto ou cartão na fatura), PUT /subscriptions/{id} (com
//     updatePendingPayments), DELETE /subscriptions/{id};
//   * POST /payments (cobrança avulsa); GET /payments?customer= (lista com
//     offset/limit até 100 e hasMore);
//   * GET/POST /webhooks (authToken de 32 a 255 caracteres, sendType).
//   * Erros: { errors: [{ code, description }] }; 429 quando passa do limite.
//
// JavaScript puro, sem Deno: testado em Node (testes/conectores/cobranca.test.mjs).

export class ErroAsaas extends Error {
  /** @param {string} codigo @param {string} descricao @param {number} status */
  constructor(codigo, descricao, status) {
    super(descricao || codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

/** Ambiente pela chave. Chave em branco ou de formato estranho: null. */
export function ambienteDaChave(chave) {
  const c = String(chave || '');
  if (/^\$?aact_prod_/.test(c)) return 'producao';
  if (/^\$?aact_hmlg_/.test(c)) return 'sandbox';
  return null;
}

/**
 * @param {{chave: string, fetch?: typeof fetch, agente?: string, prazoMs?: number, paginas?: number}} cfg
 */
export function criarAsaas(cfg) {
  const chave = String(cfg.chave || '');
  const ambiente = ambienteDaChave(chave);
  const base = ambiente === 'producao' ? 'https://api.asaas.com/v3' : 'https://api-sandbox.asaas.com/v3';
  const buscar = cfg.fetch || fetch;
  const agente = cfg.agente || 'SIIMOB';
  const prazoMs = cfg.prazoMs || 20000;
  const maxPaginas = cfg.paginas || 20;

  async function pedir(metodo, caminho, corpo) {
    if (!ambiente) throw new ErroAsaas('chave_ausente', 'Chave do Asaas não configurada', 0);
    let r;
    try {
      r = await buscar(base + caminho, {
        method: metodo,
        headers: { 'Content-Type': 'application/json', 'User-Agent': agente, access_token: chave },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        signal: AbortSignal.timeout(prazoMs)
      });
    } catch (e) {
      throw new ErroAsaas('sem_conexao', String((e && e.message) || e), 0);
    }
    const txt = await r.text();
    let j = null;
    try {
      j = txt ? JSON.parse(txt) : null;
    } catch {
      j = null;
    }
    if (!r.ok) {
      const e0 = j && Array.isArray(j.errors) && j.errors[0];
      const codigo = r.status === 429 ? 'limite_asaas' : (e0 && e0.code) || `http_${r.status}`;
      throw new ErroAsaas(String(codigo), String((e0 && e0.description) || ''), r.status);
    }
    return j;
  }

  async function listar(caminho) {
    const tudo = [];
    for (let p = 0, offset = 0; p < maxPaginas; p++) {
      const sep = caminho.includes('?') ? '&' : '?';
      const j = await pedir('GET', `${caminho}${sep}offset=${offset}&limit=100`);
      const dados = (j && Array.isArray(j.data) && j.data) || [];
      tudo.push(...dados);
      if (!j || !j.hasMore || !dados.length) return { itens: tudo, completa: true };
      offset += dados.length;
    }
    return { itens: tudo, completa: false };
  }

  const id = v => encodeURIComponent(String(v || ''));

  return {
    ambiente,
    clienteCriar: dados => pedir('POST', '/customers', dados),
    clienteAtualizar: (cliente, dados) => pedir('PUT', `/customers/${id(cliente)}`, dados),
    assinaturaCriar: dados => pedir('POST', '/subscriptions', dados),
    assinaturaAtualizar: (sub, dados) => pedir('PUT', `/subscriptions/${id(sub)}`, dados),
    assinaturaRemover: sub => pedir('DELETE', `/subscriptions/${id(sub)}`),
    cobrancaCriar: dados => pedir('POST', '/payments', dados),
    cobrancaLer: pag => pedir('GET', `/payments/${id(pag)}`),
    cobrancasDoCliente: cliente => listar(`/payments?customer=${id(cliente)}`),
    webhooks: () => listar('/webhooks'),
    webhookCriar: dados => pedir('POST', '/webhooks', dados)
  };
}
