// portais-leads: os exemplos são os da documentação oficial do Grupo OLX.
import test from 'node:test';
import assert from 'node:assert/strict';
import { arrumar, telefone, texto } from '../../supabase/functions/portais-leads/arruma.mjs';
import { chaveConfere, createHandler } from '../../supabase/functions/portais-leads/handler.mjs';

const COD = 'ab12'.repeat(12);
const URL_OK = `https://x.supabase.co/functions/v1/portais-leads/${COD}`;
const ANUNCIO = {
  leadOrigin: 'Grupo OLX',
  timestamp: '2017-10-23T15:50:30.619Z',
  originLeadId: '59ee0fc6e4b043e1b2a6d863',
  originListingId: '87027856',
  clientListingId: 'a40171',
  name: 'Nome Consumidor',
  email: 'nome.consumidor@email.com',
  ddd: '11',
  phone: '999999999',
  phoneNumber: '11999999999',
  message:
    'Olá, tenho interesse neste imóvel. Aguardo o contato. Sua opinião é muito importante para nós. Avalie a temperatura do lead: https://feedback-lead.grupozap.com/integration/7e9d',
  temperature: 'Alta',
  transactionType: 'SELL',
  campoNovo: { qualquer: 1 },
  extraData: {
    leadCerto: true,
    izi: 'Visualize o histórico de mensagem do cliente com IZI: https://lead-conversation.grupozap.com/lead/59ee',
    feedback:
      'Sua opinião é muito importante para nós. Avalie: https://feedback-lead.grupozap.com/integration/7e9d',
    leadType: 'CONTACT_CHAT'
  }
};
const MCMV = {
  leadOrigin: 'MCMV_OLX',
  originLeadId: 'mcmv-1234567890',
  name: 'João da Silva',
  ddd: '11',
  phone: '987654321',
  message: 'Simulação de financiamento MCMV realizada no portal.',
  transactionType: 'SELL',
  extraData: {
    mcmv: {
      sellerDocument: '12345678000190',
      unitType: 'APARTMENT',
      propertyLocation: { state: 'SP', city: 'São Paulo' },
      propertyValue: 250000,
      subsidyRange: 'FAIXA_1',
      hasMinimumFgtsContribution: true,
      downPayment: 20000,
      estimatedFinancingAmount: 230000
    }
  }
};
const FINANCIAMENTO = {
  leadOrigin: 'Grupo OLX',
  originLeadId: 'b81a2f32',
  name: 'João da Silva',
  extraData: {
    leadType: 'LEAD_FINANCING',
    lead_financing: {
      property_value: 500000,
      value_fgts_contribution: 1000,
      financing_time: '15 anos (180 meses)',
      urgency_to_buy: '3 a 6 meses',
      property_location: { state: 'SP', city: 'São Paulo' },
      seller_document: '12345678000190'
    }
  }
};
const resp = l => Object.fromEntries(l.respostas.map(r => [r.pergunta, r.resposta]));

function servidor(opcoes = {}) {
  const recebidos = [];
  const logs = [];
  const h = createHandler({
    receber: async (codigo, lead) => {
      recebidos.push({ codigo, lead });
      if (opcoes.erro) throw new Error('banco 503');
      return opcoes.volta || { ok: true, situacao: 'criado', case_id: 'x' };
    },
    chave: opcoes.chave,
    log: m => logs.push(m)
  });
  return { h, recebidos, logs };
}
const post = (corpo, url = URL_OK, headers = {}) =>
  new Request(url, {
    method: 'POST',
    body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo),
    headers
  });

test('lead de anúncio: contato, código do anúncio e canal', () => {
  const l = arrumar(ANUNCIO);
  assert.equal(l.externo, '59ee0fc6e4b043e1b2a6d863');
  assert.equal(l.telefone, '+5511999999999');
  assert.equal(l.negocio, 'venda');
  assert.equal(l.sem_anuncio, false);
  const r = resp(l);
  assert.equal(r['Código do anúncio'], 'a40171');
  assert.equal(r['Contato por'], 'chat');
  assert.equal(r['Temperatura'], 'Alta');
  assert.equal(r['Interesse'], 'Veio de um anúncio semelhante');
  assert.match(l.observacoes, /^Mensagem: Olá, tenho interesse neste imóvel\. Aguardo o contato\.\n/);
  assert.doesNotMatch(l.observacoes, /Sua opinião/);
  assert.match(l.observacoes, /lead-conversation\.grupozap\.com/);
  assert.match(l.observacoes, /Avaliar este lead no portal: https:\/\/feedback-lead/);
});

test('simulação MCMV: sem anúncio é normal, valores em reais, sem o documento do anunciante', () => {
  const l = arrumar(MCMV);
  assert.equal(l.sem_anuncio, false);
  assert.equal(l.tipo, 'MCMV');
  const r = resp(l);
  assert.equal(r['Valor do imóvel'].replace(/\s/g, ' '), 'R$ 250.000,00');
  assert.equal(r['Faixa de subsídio'], 'Faixa 1');
  assert.equal(r['Tem o mínimo de FGTS'], 'Sim');
  assert.equal(r['Tipo de imóvel'], 'Apartamento');
  assert.equal(r['Onde procura'], 'São Paulo / SP');
  assert.doesNotMatch(JSON.stringify(l), /12345678000190/);
});

test('financiamento em snake_case ou camelCase dá no mesmo', () => {
  const a = arrumar(FINANCIAMENTO);
  const b = arrumar({
    ...FINANCIAMENTO,
    extraData: {
      leadType: 'LEAD_FINANCING',
      financing: {
        propertyValue: 500000,
        valueFgtsContribution: 1000,
        financingTime: '15 anos (180 meses)',
        urgencyToBuy: '3 a 6 meses',
        propertyLocation: { state: 'SP', city: 'São Paulo' }
      }
    }
  });
  assert.deepEqual(a.respostas, b.respostas);
  assert.equal(a.sem_anuncio, false);
  assert.equal(resp(a)['Tempo de financiamento'], '15 anos (180 meses)');
  assert.doesNotMatch(JSON.stringify(a), /12345678000190/);
});

test('telefone: ddd + phone na frente do phoneNumber, e formatos tortos', () => {
  assert.equal(telefone({ ddd: '98', phone: '98811-0001', phoneNumber: '11000000000' }), '+5598988110001');
  assert.equal(telefone({ ddd: 98, phone: 988110001 }), '+5598988110001');
  assert.equal(telefone({ ddd: '098', phone: '988110001' }), '+5598988110001');
  assert.equal(telefone({ phoneNumber: '(98) 98811-0001' }), '+5598988110001');
  assert.equal(telefone({ ddd: '98', phone: '98988110001' }), '+5598988110001');
  assert.equal(telefone({ phoneNumber: '+55 98 98811-0001' }), '+5598988110001');
  assert.equal(telefone({}), null);
});

test('texto que o Postgres recusaria não passa', () => {
  assert.equal(texto('a\u0000b\u0007'), 'ab');
  assert.equal(texto('😀😀😀', 2), '😀😀');
  assert.equal(texto('x\ud83d'), 'x');
  assert.equal(texto({ a: 1 }), null);
  assert.equal(arrumar({ originLeadId: 'x'.repeat(121) }), null);
});

test('payload estranho não derruba: tipos trocados e nomes de protótipo', () => {
  for (const extraData of [null, 'x', [], { leadType: '__proto__' }, { leadType: 'constructor', mcmv: 7 }]) {
    const l = arrumar({ originLeadId: 'a', name: ['x'], message: {}, extraData });
    assert.equal(l.nome, null);
    assert.equal(l.canal, null);
    assert.equal(l.sem_anuncio, true);
  }
});

test('entrega com o código do endereço e responde 200', async () => {
  const s = servidor();
  const r = await s.h(post(ANUNCIO));
  assert.equal(r.status, 200);
  assert.equal(s.recebidos[0].codigo, COD);
  assert.equal(s.recebidos[0].lead.nome, 'Nome Consumidor');
  assert.doesNotMatch(s.logs.join(' '), new RegExp(`Consumidor|9999|${COD}`));
  assert.equal((await s.h(post(ANUNCIO, `${URL_OK}/`))).status, 200);
});

test('o código HTTP diz ao portal se vale tentar de novo', async () => {
  const casos = [
    [{ ok: true, situacao: 'duplicado' }, 200],
    [{ ok: true, situacao: 'guardado' }, 200],
    [{ ok: true, situacao: 'erro', erro: 'sem_modulo_leads' }, 200],
    [{ ok: false, erro: 'sem_anuncio' }, 422],
    [{ ok: false, erro: 'endereco_invalido' }, 404],
    [{ ok: false, erro: 'dados_invalidos' }, 400],
    [{ ok: false, erro: 'limite' }, 429],
    [{ ok: false, erro: 'falha_interna' }, 500]
  ];
  for (const [volta, status] of casos)
    assert.equal((await servidor({ volta }).h(post(ANUNCIO))).status, status);
  assert.equal((await servidor({ erro: true }).h(post(ANUNCIO))).status, 500);
});

test('o que não é lead nem chega ao banco', async () => {
  const s = servidor();
  assert.equal((await s.h(new Request(URL_OK))).status, 405);
  assert.equal((await s.h(post('{quebrado'))).status, 400);
  assert.equal((await s.h(post('null'))).status, 400);
  assert.equal((await s.h(post({ name: 'sem id' }))).status, 400);
  assert.equal((await s.h(post(ANUNCIO, 'https://x.supabase.co/functions/v1/portais-leads'))).status, 404);
  assert.equal((await s.h(post(ANUNCIO, `${URL_OK}0`))).status, 404);
  assert.equal((await s.h(post({ ...ANUNCIO, message: 'a'.repeat(70000) }))).status, 413);
  assert.equal(s.recebidos.length, 0);
});

test('com a chave do Grupo OLX configurada, só passa quem a manda', async () => {
  // O exemplo da documentação: vivareal:SUA_SECRET_KEY
  const doc = 'Basic dml2YXJlYWw6U1VBX1NFQ1JFVF9LRVk=';
  assert.equal(await chaveConfere(doc, 'SUA_SECRET_KEY'), true);
  assert.equal(await chaveConfere(doc, 'outra'), false);
  assert.equal(await chaveConfere('Basic %%%', 'x'), false);
  const s = servidor({ chave: 'SUA_SECRET_KEY' });
  assert.equal((await s.h(post(ANUNCIO, URL_OK, { Authorization: doc }))).status, 200);
  assert.equal((await s.h(post(ANUNCIO))).status, 401);
  assert.equal((await s.h(post(ANUNCIO, URL_OK, { Authorization: 'Basic eDp5' }))).status, 401);
  assert.equal(s.recebidos.length, 1);
});
