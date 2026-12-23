// planos-checkout: assinatura pelo site (pedido, 1ª mensalidade, cadastro).
//   supabase/functions/planos-checkout/handler.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, ipDe, mesSeguinte } from '../../supabase/functions/planos-checkout/handler.mjs';
import { ErroAsaas } from '../../supabase/functions/cobranca/asaas.mjs';

const TOKEN = 'f'.repeat(48);
const TENANT = '33333333-3333-3333-3333-333333333333';
const PEDIDO = {
  id: '44444444-4444-4444-4444-444444444444',
  token: TOKEN,
  valor: 697,
  descricao: 'SIIMOB Pro · Imobiliária · até 8 usuários',
  nome: 'Imob Teste',
  email: 'fin@imob.com.br',
  cpf_cnpj: '11222333000181',
  telefone: '98999990000'
};

function montar(o = {}) {
  const ch = [];
  const banco = { asaas: [], pagamentos: [], vinculos: [] };
  const asaas = {
    clienteCriar: async c => (ch.push(['clienteCriar', c]), { id: 'cus_1' }),
    clienteAtualizar: async (id, c) => (ch.push(['clienteAtualizar', id, c]), { id }),
    cobrancaCriar: async c => {
      ch.push(['cobrancaCriar', c]);
      if (o.semCallback && c.callback) throw new ErroAsaas('invalid_callback', 'Domínio não cadastrado', 400);
      return { id: 'pay_1', invoiceUrl: 'https://www.asaas.com/i/pay_1' };
    },
    cobrancaLer: async id => (ch.push(['cobrancaLer', id]), { id, status: o.statusPagamento || 'RECEIVED' }),
    assinaturaCriar: async s => {
      ch.push(['assinaturaCriar', s]);
      if (o.assinaturaFalha) throw new ErroAsaas('invalid_value', 'x', 400);
      return { id: 'sub_1' };
    }
  };
  const h = createHandler({
    asaas,
    site: 'https://siimob.com',
    hoje: () => '2026-12-16',
    origem: async () => 'ip-hash',
    tentativa: async () => o.limite !== true,
    consulta: async t => ((banco.consultas ||= []).push(t), o.consulta !== false),
    pedidoCriar: async p => {
      banco.pedido = p;
      if (o.bancoRecusa) throw new Error(o.bancoRecusa);
      return PEDIDO;
    },
    pedidoAsaas: async (...a) => banco.asaas.push(a),
    pedidoLer: async t =>
      t === TOKEN
        ? { id: PEDIDO.id, status: o.status || 'aguardando_pagamento', asaas_payment_id: 'pay_1' }
        : null,
    pagamento: async (id, pag) => (
      banco.pagamentos.push([id, pag]), pag.status === 'RECEIVED' ? 'pago' : 'aguardando_pagamento'
    ),
    cadastrar: async (t, dados) => {
      banco.cadastro = [t, dados];
      if (o.cadastroRecusa) throw new Error(o.cadastroRecusa);
      return {
        ok: true,
        tenant_id: TENANT,
        slug: 'imob-teste',
        cpf: '52998224725',
        valor: 697,
        descricao: PEDIDO.descricao,
        customer: 'cus_1',
        vencimento: '2026-01-31',
        cliente: {
          nome: 'Imob Teste LTDA',
          cpf_cnpj: '11222333000181',
          email: 'ana@imob.com.br',
          telefone: '98999990000'
        }
      };
    },
    vincular: async (...a) => banco.vinculos.push(a)
  });
  return { h, ch, banco };
}
const pedido = corpo =>
  new Request('https://x/planos-checkout', {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: 'https://siimob.com' },
    body: JSON.stringify(corpo)
  });
const corpo = async r => ({ status: r.status, ...(await r.json()) });

test('mês seguinte no mesmo dia, ou no último dia do mês curto', () => {
  assert.equal(mesSeguinte('2026-12-16'), '2027-01-16');
  assert.equal(mesSeguinte('2026-01-31'), '2026-02-28');
  assert.equal(mesSeguinte('2028-01-31'), '2028-02-29');
});

test('criar: o valor do navegador é ignorado; cliente sem lembretes; cobrança da 1ª mensalidade com retorno ao cadastro', async () => {
  const { h, ch, banco } = montar();
  const r = await corpo(
    await h(
      pedido({
        acao: 'criar',
        tipo: 'imobiliaria',
        plano: 'pro',
        valor: 1,
        nome: 'Imob Teste',
        email: 'a@b.co',
        cpf_cnpj: '11222333000181'
      })
    )
  );
  assert.equal(r.status, 200);
  assert.equal(r.link, 'https://www.asaas.com/i/pay_1');
  assert.equal(r.token, TOKEN);
  assert.equal('valor' in banco.pedido, false, 'valor do navegador não vai para o banco');
  const cli = ch.find(c => c[0] === 'clienteCriar')[1];
  assert.equal(cli.notificationDisabled, true);
  assert.equal(cli.externalReference, `pedido:${PEDIDO.id}`);
  const cob = ch.find(c => c[0] === 'cobrancaCriar')[1];
  assert.deepEqual(
    { v: cob.value, b: cob.billingType, d: cob.dueDate, r: cob.externalReference },
    { v: 697, b: 'UNDEFINED', d: '2026-12-16', r: `pedido:${PEDIDO.id}` }
  );
  assert.deepEqual(cob.callback, {
    successUrl: `https://siimob.com/cadastro?pedido=${TOKEN}`,
    autoRedirect: true
  });
  assert.deepEqual(banco.asaas[0], [PEDIDO.id, 'cus_1', 'pay_1', 'https://www.asaas.com/i/pay_1']);
});

test('criar: domínio fora da conta Asaas cobra sem o retorno automático', async () => {
  const { h, ch } = montar({ semCallback: true });
  const r = await corpo(await h(pedido({ acao: 'criar', tipo: 'imobiliaria', plano: 'pro' })));
  assert.equal(r.status, 200);
  const cobrancas = ch.filter(c => c[0] === 'cobrancaCriar');
  assert.equal(cobrancas.length, 2);
  assert.equal(cobrancas[1][1].callback, undefined);
});

test('criar: limite por origem e erro do banco viram código', async () => {
  const lim = montar({ limite: true });
  assert.equal((await corpo(await lim.h(pedido({ acao: 'criar' })))).erro, 'muitas_tentativas');
  assert.equal(lim.ch.length, 0);
  const rec = montar({ bancoRecusa: 'minimo_3_usuarios' });
  const r = await corpo(await rec.h(pedido({ acao: 'criar', plano: 'personalizado', usuarios: 2 })));
  assert.deepEqual([r.status, r.erro], [400, 'minimo_3_usuarios']);
  assert.equal(rec.ch.length, 0, 'nada no Asaas');
});

test('conferir: consulta o Asaas e marca pago; token inválido recusado', async () => {
  const { h, banco } = montar();
  const r = await corpo(await h(pedido({ acao: 'conferir', token: TOKEN })));
  assert.equal(r.status, 200);
  assert.equal(r.pago, true);
  assert.equal(banco.pagamentos[0][0], PEDIDO.id);
  assert.equal((await corpo(await h(pedido({ acao: 'conferir', token: 'x' })))).erro, 'pedido_invalido');
  const ja = montar({ status: 'cadastrado' });
  assert.equal((await corpo(await ja.h(pedido({ acao: 'conferir', token: TOKEN })))).situacao, 'cadastrado');
  assert.equal(ja.ch.length, 0);
});

test('cadastrar: cria a assinatura do mês seguinte e liga a cobrança', async () => {
  const { h, ch, banco } = montar();
  const r = await corpo(
    await h(pedido({ acao: 'cadastrar', token: TOKEN, dados: { empresa: 'Imob Teste' } }))
  );
  assert.deepEqual([r.status, r.slug, r.cpf, r.assinatura], [200, 'imob-teste', '52998224725', true]);
  const upd = ch.find(c => c[0] === 'clienteAtualizar');
  assert.equal(upd[2].notificationDisabled, false);
  assert.equal(upd[2].externalReference, TENANT);
  const sub = ch.find(c => c[0] === 'assinaturaCriar')[1];
  assert.deepEqual(
    { v: sub.value, n: sub.nextDueDate, c: sub.cycle, r: sub.externalReference },
    { v: 697, n: '2026-02-28', c: 'MONTHLY', r: TENANT }
  );
  assert.deepEqual(banco.vinculos[0], [TENANT, 'cus_1', 'sub_1', true]);
});

test('cadastrar: assinatura recusada não desfaz o cliente; erro do banco vira código', async () => {
  const f = montar({ assinaturaFalha: true });
  const r = await corpo(await f.h(pedido({ acao: 'cadastrar', token: TOKEN, dados: {} })));
  assert.deepEqual([r.status, r.assinatura, r.slug], [200, false, 'imob-teste']);
  assert.equal(f.banco.vinculos.length, 0);
  const n = montar({ cadastroRecusa: 'pedido_nao_pago' });
  assert.equal(
    (await corpo(await n.h(pedido({ acao: 'cadastrar', token: TOKEN, dados: {} })))).erro,
    'pedido_nao_pago'
  );
});

test('CORS só para o site; ação desconhecida e GET recusados', async () => {
  const { h } = montar();
  const op = await h(
    new Request('https://x', { method: 'OPTIONS', headers: { origin: 'https://siimob.com' } })
  );
  assert.equal(op.headers.get('access-control-allow-origin'), 'https://siimob.com');
  const ruim = await h(
    new Request('https://x', { method: 'OPTIONS', headers: { origin: 'https://evil.com' } })
  );
  assert.equal(ruim.headers.get('access-control-allow-origin'), null);
  assert.equal((await h(pedido({ acao: 'constructor' }))).status, 400);
  assert.equal((await h(new Request('https://x', { method: 'GET' }))).status, 405);
});

test('origem do limite: o endereço que a Cloudflare viu, não o que o cliente escreveu', () => {
  const h = o => new Headers(o);
  assert.equal(ipDe(h({ 'x-forwarded-for': '1.1.1.1, 9.9.9.9', 'cf-connecting-ip': '9.9.9.9' })), '9.9.9.9');
  assert.equal(ipDe(h({ 'x-forwarded-for': '1.1.1.1, 9.9.9.9' })), '1.1.1.1');
  assert.equal(ipDe(h({})), '');
});

test('conferir demais: responde o que o banco sabe e não consulta o Asaas', async () => {
  const { h, ch, banco } = montar({ consulta: false });
  const r = await corpo(await h(pedido({ acao: 'conferir', token: TOKEN })));
  assert.deepEqual(r, { status: 200, ok: true, situacao: 'aguardando_pagamento', pago: false });
  assert.deepEqual(banco.consultas, [TOKEN]);
  assert.equal(ch.length, 0);
});

test('corpo enorme é recusado antes de qualquer coisa', async () => {
  const { h, banco } = montar();
  const r = await h(pedido({ acao: 'criar', nome: 'x'.repeat(40000) }));
  assert.equal(r.status, 413);
  assert.equal(banco.pedido, undefined);
  assert.equal((await h(new Request('https://x', { method: 'POST', body: '{' }))).status, 400);
});
