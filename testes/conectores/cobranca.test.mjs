// cobranca + asaas-webhook: assinatura dos clientes do SIIMOB no Asaas.
//   supabase/functions/cobranca/{asaas.mjs,handler.mjs}
//   supabase/functions/asaas-webhook/handler.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarAsaas, ambienteDaChave, ErroAsaas } from '../../supabase/functions/cobranca/asaas.mjs';
import { createHandler, dadosCliente, EVENTOS_WEBHOOK } from '../../supabase/functions/cobranca/handler.mjs';
import { createHandler as criarWebhook, iguais } from '../../supabase/functions/asaas-webhook/handler.mjs';

const SESSAO = 'b'.repeat(64);
const CODIGO = 'c'.repeat(48);
const T1 = '11111111-1111-1111-1111-111111111111';
const T2 = '22222222-2222-2222-2222-222222222222';
const TOKEN = 'w'.repeat(40);
const CHAVE_SANDBOX = '$aact_hmlg_000000000000000000000000000000000000';

const pedido = (corpo, h = {}) =>
  new Request('https://x.supabase.co/functions/v1/cobranca', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-sa-sessao': SESSAO, ...h },
    body: JSON.stringify(corpo)
  });

/** Asaas falso: guarda cada chamada e responde o que o teste mandar. */
function asaasFalso(sobrescreve = {}) {
  const chamadas = [];
  const reg =
    nome =>
    (...a) => {
      chamadas.push([nome, ...a]);
      return Promise.resolve(sobrescreve[nome] ? sobrescreve[nome](...a) : padrao[nome](...a));
    };
  const padrao = {
    clienteCriar: () => ({ id: 'cus_novo' }),
    clienteAtualizar: () => ({ id: 'cus_velho' }),
    assinaturaCriar: () => ({ id: 'sub_novo' }),
    assinaturaAtualizar: () => ({}),
    assinaturaRemover: () => ({ deleted: true }),
    cobrancaCriar: dados => ({ id: 'pay_av', invoiceUrl: 'https://www.asaas.com/i/pay_av', ...dados }),
    cobrancasDoCliente: () => ({ itens: [{ id: 'pay_1' }], completa: true }),
    webhooks: () => ({ itens: [], completa: true }),
    webhookCriar: () => ({ id: 'wh_1' })
  };
  const a = { ambiente: 'sandbox', chamadas };
  for (const k of Object.keys(padrao)) a[k] = reg(k);
  return a;
}

function montar(o = {}) {
  const banco = { vinculos: [], sinc: [], sincronizado: 0, reavaliados: [], todos: 0 };
  const assin = {
    [T1]: {
      tenant_id: T1,
      ativa: false,
      isento: false,
      nome: 'Alfa Imóveis LTDA',
      cpf_cnpj: '12345678000190',
      email: 'fin@alfa.com.br',
      telefone: '98999990000',
      valor: '1350.00',
      dia_vencimento: 10,
      primeira_fatura: '2027-01-10',
      asaas_customer_id: null,
      asaas_subscription_id: null
    },
    ...(o.assin || {})
  };
  const asaas = o.asaas || asaasFalso(o.respostas);
  const h = createHandler({
    asaas,
    saValida: async t => t === SESSAO,
    codigoValido: async c => c === CODIGO,
    assinaturaLer: async t => assin[t] || null,
    tenantLer: async t => ({ id: t, name: 'Alfa' }),
    ativas: async () => Object.values(assin).filter(a => a.ativa && a.asaas_customer_id),
    vincular: async (t, c, s, ativa) => {
      if (o.vincularFalha && ativa) throw new Error('banco caiu');
      banco.vinculos.push([t, c, s, ativa]);
      return { ok: true };
    },
    sincronizar: async (t, lista, completa) => {
      banco.sinc.push([t, lista.length, completa]);
      return { ok: true };
    },
    sincronizado: async () => {
      banco.sincronizado++;
    },
    reavaliar: async t => banco.reavaliados.push(t),
    reavaliarTodos: async () => {
      banco.todos++;
    },
    hoje: () => '2026-12-15',
    webhookUrl: 'https://x.supabase.co/functions/v1/asaas-webhook',
    webhookToken: o.webhookToken ?? TOKEN,
    webhookEmail: 'dev@siimob.com.br'
  });
  return { h, asaas, banco, assin };
}

const corpo = async r => ({ status: r.status, ...(await r.json()) });

// ── cliente Asaas ────────────────────────────────────────────────────────────
test('ambiente sai da chave; sem chave não chama ninguém', async () => {
  assert.equal(ambienteDaChave('$aact_prod_abc'), 'producao');
  assert.equal(ambienteDaChave('$aact_hmlg_abc'), 'sandbox');
  assert.equal(ambienteDaChave(''), null);
  let chamou = false;
  const a = criarAsaas({ chave: '', fetch: async () => ((chamou = true), new Response('{}')) });
  await assert.rejects(a.clienteCriar({}), e => e instanceof ErroAsaas && e.codigo === 'chave_ausente');
  assert.equal(chamou, false);
});

test('cabeçalhos, URL de sandbox/produção e PUT na atualização', async () => {
  const vistos = [];
  const f = async (url, init) => {
    vistos.push({ url, init });
    return new Response(JSON.stringify({ id: 'x' }), { status: 200 });
  };
  const s = criarAsaas({ chave: CHAVE_SANDBOX, fetch: f, agente: 'SIIMOB' });
  await s.assinaturaAtualizar('sub_1', { value: 10 });
  assert.equal(vistos[0].url, 'https://api-sandbox.asaas.com/v3/subscriptions/sub_1');
  assert.equal(vistos[0].init.method, 'PUT');
  assert.equal(vistos[0].init.headers.access_token, CHAVE_SANDBOX);
  assert.equal(vistos[0].init.headers['User-Agent'], 'SIIMOB');
  const p = criarAsaas({ chave: '$aact_prod_zzz', fetch: f });
  await p.assinaturaRemover('sub/../x');
  assert.equal(vistos[1].url, 'https://api.asaas.com/v3/subscriptions/sub%2F..%2Fx');
  assert.equal(vistos[1].init.method, 'DELETE');
});

test('erro do Asaas vira ErroAsaas com código; 429 vira limite_asaas', async () => {
  const f = async () =>
    new Response(JSON.stringify({ errors: [{ code: 'invalid_cpfCnpj', description: 'CPF inválido' }] }), {
      status: 400
    });
  const a = criarAsaas({ chave: CHAVE_SANDBOX, fetch: f });
  await assert.rejects(a.clienteCriar({}), e => e.codigo === 'invalid_cpfCnpj' && e.status === 400);
  const b = criarAsaas({ chave: CHAVE_SANDBOX, fetch: async () => new Response('', { status: 429 }) });
  await assert.rejects(b.clienteCriar({}), e => e.codigo === 'limite_asaas');
  const c = criarAsaas({
    chave: CHAVE_SANDBOX,
    fetch: async () => {
      throw new Error('rede');
    }
  });
  await assert.rejects(c.clienteCriar({}), e => e.codigo === 'sem_conexao');
});

test('lista pagina com offset/limit até hasMore=false', async () => {
  const urls = [];
  const f = async url => {
    urls.push(url);
    const off = Number(new URL(url).searchParams.get('offset'));
    const data = off === 0 ? Array.from({ length: 100 }, (_, i) => ({ id: 'p' + i })) : [{ id: 'p100' }];
    return new Response(JSON.stringify({ hasMore: off === 0, data }));
  };
  const a = criarAsaas({ chave: CHAVE_SANDBOX, fetch: f });
  const r = await a.cobrancasDoCliente('cus_1');
  assert.equal(r.itens.length, 101);
  assert.equal(r.completa, true);
  assert.match(urls[0], /payments\?customer=cus_1&offset=0&limit=100$/);
  assert.match(urls[1], /offset=100&limit=100$/);
  const g = async () => new Response(JSON.stringify({ hasMore: true, data: [{ id: 'x' }] }));
  const r2 = await criarAsaas({ chave: CHAVE_SANDBOX, fetch: g, paginas: 3 }).cobrancasDoCliente('c');
  assert.equal(r2.completa, false, 'lista cortada não pode marcar cobrança sumida');
});

test('dadosCliente: documento e nome obrigatórios, telefone só se válido', () => {
  const c = dadosCliente(
    { cpf_cnpj: '12.345.678/0001-90', telefone: '123', email: 'a@b.co' },
    { name: 'Alfa' },
    T1
  );
  assert.deepEqual(c, {
    name: 'Alfa',
    cpfCnpj: '12345678000190',
    externalReference: T1,
    notificationDisabled: false,
    email: 'a@b.co'
  });
  assert.throws(() => dadosCliente({ cpf_cnpj: '123' }, { name: 'x' }, T1), /cpf_cnpj_obrigatorio/);
});

// ── autorização ──────────────────────────────────────────────────────────────
test('sem sessão do superadmin: 401 e nada chamado', async () => {
  const { h, asaas } = montar();
  const r = await corpo(await h(pedido({ acao: 'ligar', tenant: T1 }, { 'x-sa-sessao': 'f'.repeat(64) })));
  assert.equal(r.status, 401);
  assert.equal(asaas.chamadas.length, 0);
  assert.equal((await h(new Request('https://x/cobranca', { method: 'GET' }))).status, 405);
});

test('diario só com código válido; sessão do superadmin não serve para o diário', async () => {
  const { h, banco } = montar();
  assert.equal((await h(pedido({ acao: 'diario' }))).status, 401);
  assert.equal((await h(pedido({ acao: 'diario' }, { 'x-cob-codigo': 'd'.repeat(48) }))).status, 401);
  const r = await corpo(await h(pedido({ acao: 'diario' }, { 'x-cob-codigo': CODIGO })));
  assert.equal(r.status, 200);
  assert.equal(banco.todos, 1);
});

test('ação desconhecida e herança do objeto não executam', async () => {
  const { h } = montar();
  assert.equal((await h(pedido({ acao: 'constructor', tenant: T1 }))).status, 400);
  assert.equal((await h(pedido({ acao: 'apagar_tudo' }))).status, 400);
});

// ── ligar ────────────────────────────────────────────────────────────────────
test('ligar: cria cliente, guarda antes da assinatura, cria assinatura mensal UNDEFINED', async () => {
  const { h, asaas, banco } = montar();
  const r = await corpo(await h(pedido({ acao: 'ligar', tenant: T1 })));
  assert.equal(r.status, 200, JSON.stringify(r));
  assert.equal(r.assinatura, 'sub_novo');
  assert.deepEqual(
    asaas.chamadas.map(c => c[0]),
    ['clienteCriar', 'assinaturaCriar', 'cobrancasDoCliente']
  );
  const sub = asaas.chamadas[1][1];
  assert.deepEqual(sub, {
    customer: 'cus_novo',
    billingType: 'UNDEFINED',
    value: 1350,
    nextDueDate: '2027-01-10',
    cycle: 'MONTHLY',
    description: 'SIIMOB: assinatura mensal',
    externalReference: T1
  });
  assert.deepEqual(banco.vinculos, [
    [T1, 'cus_novo', null, false],
    [T1, 'cus_novo', 'sub_novo', true]
  ]);
  assert.deepEqual(banco.sinc, [[T1, 1, true]]);
});

test('ligar com cliente Asaas já existente atualiza em vez de criar outro', async () => {
  const { h, asaas } = montar({ assin: { [T1]: { ...montar().assin[T1], asaas_customer_id: 'cus_velho' } } });
  await h(pedido({ acao: 'ligar', tenant: T1 }));
  assert.equal(asaas.chamadas[0][0], 'clienteAtualizar');
  assert.equal(asaas.chamadas[0][1], 'cus_velho');
  assert.ok(!asaas.chamadas.some(c => c[0] === 'clienteCriar'));
});

test('ligar recusa: já ligada, sem valor, isento, 1ª fatura no passado, sem documento', async () => {
  const base = montar().assin[T1];
  const casos = [
    [{ ativa: true, asaas_subscription_id: 'sub_x' }, 'ja_ligada', 409],
    [{ valor: '0' }, 'valor_obrigatorio', 400],
    [{ isento: true }, 'cliente_isento', 400],
    [{ primeira_fatura: '2026-12-14' }, 'primeira_fatura_invalida', 400],
    [{ cpf_cnpj: null }, 'cpf_cnpj_obrigatorio', 400]
  ];
  for (const [m, erro, status] of casos) {
    const { h, asaas } = montar({ assin: { [T1]: { ...base, ...m } } });
    const r = await corpo(await h(pedido({ acao: 'ligar', tenant: T1 })));
    assert.equal(r.erro, erro);
    assert.equal(r.status, status);
    assert.ok(!asaas.chamadas.some(c => c[0] === 'assinaturaCriar'), `criou assinatura no caso ${erro}`);
  }
  const { h } = montar();
  assert.equal((await corpo(await h(pedido({ acao: 'ligar', tenant: 'x' })))).erro, 'cliente_invalido');
  assert.equal((await corpo(await h(pedido({ acao: 'ligar', tenant: T2 })))).erro, 'sem_dados_de_cobranca');
});

test('ligar: banco falhou depois de criar a assinatura -> remove a assinatura no Asaas', async () => {
  const { h, asaas } = montar({ vincularFalha: true });
  const r = await h(pedido({ acao: 'ligar', tenant: T1 }));
  assert.equal(r.status, 500);
  assert.ok(asaas.chamadas.some(c => c[0] === 'assinaturaRemover' && c[1] === 'sub_novo'));
});

test('ligar: erro do Asaas volta 502 com o código', async () => {
  const { h } = montar({
    respostas: {
      clienteCriar: () => Promise.reject(new ErroAsaas('invalid_cpfCnpj', 'CPF/CNPJ inválido', 400))
    }
  });
  const r = await corpo(await h(pedido({ acao: 'ligar', tenant: T1 })));
  assert.equal(r.status, 502);
  assert.equal(r.codigo, 'invalid_cpfCnpj');
});

// ── atualizar, desligar, avulsa ─────────────────────────────────────────────
const ligada = () => ({
  ...montar().assin[T1],
  ativa: true,
  asaas_customer_id: 'cus_1',
  asaas_subscription_id: 'sub_1'
});

test('atualizar: valor com updatePendingPayments; próximo vencimento só se mandado e futuro', async () => {
  const { h, asaas } = montar({ assin: { [T1]: ligada() } });
  assert.equal((await h(pedido({ acao: 'atualizar', tenant: T1 }))).status, 200);
  const put = asaas.chamadas.find(c => c[0] === 'assinaturaAtualizar');
  assert.equal(put[1], 'sub_1');
  assert.deepEqual(put[2], {
    value: 1350,
    description: 'SIIMOB: assinatura mensal',
    updatePendingPayments: true
  });
  await h(pedido({ acao: 'atualizar', tenant: T1, proximo_vencimento: '2027-02-05' }));
  assert.equal(asaas.chamadas.filter(c => c[0] === 'assinaturaAtualizar')[1][2].nextDueDate, '2027-02-05');
  const r = await corpo(await h(pedido({ acao: 'atualizar', tenant: T1, proximo_vencimento: '2020-01-01' })));
  assert.equal(r.erro, 'vencimento_invalido');
  const { h: h2 } = montar();
  assert.equal((await corpo(await h2(pedido({ acao: 'atualizar', tenant: T1 })))).erro, 'nao_ligada');
});

test('desligar: remove no Asaas e desliga aqui; 404 no Asaas não impede', async () => {
  const { h, asaas, banco } = montar({ assin: { [T1]: ligada() } });
  assert.equal((await h(pedido({ acao: 'desligar', tenant: T1 }))).status, 200);
  assert.deepEqual(asaas.chamadas[0], ['assinaturaRemover', 'sub_1']);
  assert.deepEqual(banco.vinculos.at(-1), [T1, 'cus_1', null, false]);
  const { h: h2, banco: b2 } = montar({
    assin: { [T1]: ligada() },
    respostas: { assinaturaRemover: () => Promise.reject(new ErroAsaas('not_found', '', 404)) }
  });
  assert.equal((await h2(pedido({ acao: 'desligar', tenant: T1 }))).status, 200);
  assert.equal(b2.vinculos.length, 1);
  const { h: h3, banco: b3 } = montar({
    assin: { [T1]: ligada() },
    respostas: { assinaturaRemover: () => Promise.reject(new ErroAsaas('sem_conexao', '', 0)) }
  });
  assert.equal((await h3(pedido({ acao: 'desligar', tenant: T1 }))).status, 502);
  assert.equal(b3.vinculos.length, 0, 'não desliga aqui se o Asaas pode continuar cobrando');
});

test('avulsa: valida, cria no mesmo cliente, grava e reavalia', async () => {
  const { h, asaas, banco } = montar({ assin: { [T1]: ligada() } });
  const ok = await corpo(
    await h(
      pedido({ acao: 'avulsa', tenant: T1, valor: '500', vencimento: '2026-12-20', descricao: 'Implantação' })
    )
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.link, 'https://www.asaas.com/i/pay_av');
  const c = asaas.chamadas[0][1];
  assert.equal(c.customer, 'cus_1');
  assert.equal(c.billingType, 'UNDEFINED');
  assert.equal(c.externalReference, T1);
  assert.deepEqual(banco.sinc, [[T1, 1, false]]);
  assert.deepEqual(banco.reavaliados, [T1]);
  for (const [b, erro] of [
    [{ valor: 0, vencimento: '2026-12-20', descricao: 'x' }, 'valor_obrigatorio'],
    [{ valor: 10, vencimento: '2026-12-01', descricao: 'x' }, 'vencimento_invalido'],
    [{ valor: 10, vencimento: '2026-12-20', descricao: '' }, 'descricao_obrigatoria']
  ]) {
    assert.equal((await corpo(await h(pedido({ acao: 'avulsa', tenant: T1, ...b })))).erro, erro);
  }
  const { h: h2 } = montar();
  const r = await corpo(
    await h2(pedido({ acao: 'avulsa', tenant: T1, valor: 1, vencimento: '2026-12-20', descricao: 'x' }))
  );
  assert.equal(r.erro, 'sem_cliente_asaas');
});

// ── conferência ──────────────────────────────────────────────────────────────
test('diário: confere todos, marca conferência só sem falha, reavalia sempre', async () => {
  const assin = { [T1]: ligada(), [T2]: { ...ligada(), tenant_id: T2, asaas_customer_id: 'cus_2' } };
  const { h, banco } = montar({ assin });
  const r = await corpo(await h(pedido({ acao: 'diario' }, { 'x-cob-codigo': CODIGO })));
  assert.equal(r.clientes, 2);
  assert.equal(r.falhas, 0);
  assert.equal(banco.sincronizado, 1);
  assert.equal(banco.todos, 1);

  const { h: h2, banco: b2 } = montar({
    assin,
    respostas: {
      cobrancasDoCliente: c =>
        c === 'cus_2' ? Promise.reject(new ErroAsaas('sem_conexao', '', 0)) : { itens: [], completa: true }
    }
  });
  const r2 = await corpo(await h2(pedido({ acao: 'diario' }, { 'x-cob-codigo': CODIGO })));
  assert.equal(r2.falhas, 1);
  assert.equal(b2.sincronizado, 0, 'com falha não pode liberar bloqueio');
  assert.equal(b2.todos, 1);
  assert.deepEqual(b2.sinc, [[T1, 0, true]]);
});

// ── webhook no Asaas ─────────────────────────────────────────────────────────
test('webhook: cria uma vez, sequencial, com os eventos de cobrança e assinatura', async () => {
  const { h, asaas } = montar();
  const r = await corpo(await h(pedido({ acao: 'webhook' })));
  assert.equal(r.id, 'wh_1');
  const w = asaas.chamadas.find(c => c[0] === 'webhookCriar')[1];
  assert.equal(w.url, 'https://x.supabase.co/functions/v1/asaas-webhook');
  assert.equal(w.authToken, TOKEN);
  assert.equal(w.sendType, 'SEQUENTIALLY');
  assert.ok(w.events.includes('PAYMENT_RECEIVED') && w.events.includes('PAYMENT_OVERDUE'));
  assert.deepEqual(w.events, EVENTOS_WEBHOOK);

  const { h: h2, asaas: a2 } = montar({
    respostas: {
      webhooks: () => ({
        itens: [{ id: 'wh_0', url: 'https://x.supabase.co/functions/v1/asaas-webhook', enabled: true }],
        completa: true
      })
    }
  });
  const r2 = await corpo(await h2(pedido({ acao: 'webhook' })));
  assert.equal(r2.ja_existe, true);
  assert.ok(!a2.chamadas.some(c => c[0] === 'webhookCriar'));

  const { h: h3 } = montar({ webhookToken: 'curto' });
  assert.equal((await corpo(await h3(pedido({ acao: 'webhook' })))).erro, 'webhook_token_invalido');
});

// ── asaas-webhook ────────────────────────────────────────────────────────────
const evento = (o = {}) => ({ id: 'evt_1', event: 'PAYMENT_RECEIVED', payment: { id: 'pay_1' }, ...o });
const aviso = (corpo, token = TOKEN) =>
  new Request('https://x/asaas-webhook', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'asaas-access-token': token },
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo)
  });

test('webhook: token em tempo constante', () => {
  assert.equal(iguais('abc', 'abc'), true);
  assert.equal(iguais('abc', 'abd'), false);
  assert.equal(iguais('abc', 'abcd'), false);
  assert.equal(iguais('', ''), true);
});

test('webhook: grava o evento e responde 200 (inclusive repetido)', async () => {
  const gravados = [];
  const h = criarWebhook({
    token: TOKEN,
    registrar: async e => (gravados.push(e), { ok: true, duplicado: gravados.length > 1 })
  });
  const r1 = await corpo(await h(aviso(evento())));
  const r2 = await corpo(await h(aviso(evento())));
  assert.equal(r1.status, 200);
  assert.equal(r2.duplicado, true);
  assert.equal(gravados[0].payment.id, 'pay_1');
});

test('webhook: token errado 401, sem token configurado 503, nada gravado', async () => {
  let gravou = false;
  const reg = async () => ((gravou = true), { ok: true });
  assert.equal(
    (await criarWebhook({ token: TOKEN, registrar: reg })(aviso(evento(), 'x'.repeat(40)))).status,
    401
  );
  assert.equal((await criarWebhook({ token: '', registrar: reg })(aviso(evento(), ''))).status, 503);
  assert.equal(gravou, false);
});

test('webhook: corpo inválido 400; banco fora 500 (o Asaas reenvia)', async () => {
  const h = criarWebhook({ token: TOKEN, registrar: async () => ({ ok: true }) });
  assert.equal((await h(aviso('{x'))).status, 400);
  assert.equal((await h(aviso({ event: 'PAYMENT_RECEIVED' }))).status, 400);
  assert.equal((await h(aviso('x'.repeat(300 * 1024)))).status, 413);
  const fora = criarWebhook({
    token: TOKEN,
    registrar: async () => {
      throw new Error('db');
    }
  });
  assert.equal((await fora(aviso(evento()))).status, 500);
  assert.equal((await h(new Request('https://x', { method: 'GET' }))).status, 405);
});
