// assinaturas: os três provedores falsos respondem no formato da documentação
// oficial de cada um; o banco falso guarda o que a função mandou gravar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clicksign } from '../../supabase/functions/assinaturas/clicksign.mjs';
import { zapsign } from '../../supabase/functions/assinaturas/zapsign.mjs';
import { criarDocusign } from '../../supabase/functions/assinaturas/docusign.mjs';
import { createHandler } from '../../supabase/functions/assinaturas/handler.mjs';
import { Falha, hmac } from '../../supabase/functions/assinaturas/comum.mjs';

const ID = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
const T = '11111111-1111-1111-1111-111111111111';
const COD = 'ab'.repeat(24);
const AGORA = Date.parse('2026-12-26T12:00:00Z');
const PDF = new TextEncoder().encode('%PDF-1.4 contrato');
const CONTA = '7f09961a-1111-4222-8333-444455556666';

const CRED = {
  clicksign: { token: 'token-cs-1234567890', aviso_id: 'wh1', aviso_segredo: 'seg-cs' },
  zapsign: { token: 'token-zs-1234567890', aviso_id: 77, aviso_segredo: 'seg-zs' },
  docusign: {
    acesso: 'ac1',
    acesso_ate: AGORA + 3600e3,
    renovar: 'rf1',
    conta_id: CONTA,
    base: 'https://na4.docusign.net'
  }
};
const pedidoDe = (provedor, mais = {}) => ({
  id: ID,
  tenant_id: T,
  provedor,
  titulo: 'Contrato 101/A',
  situacao: 'enviada',
  externo: provedor === 'clicksign' ? { envelope: 'env1', documento: 'doc1' } : { documento: 'doc1' },
  arquivo: `${T}/comercial/x/1_c.pdf`,
  arquivo_assinado: null,
  pasta: `${T}/comercial/x/`,
  mensagem: null,
  em_ordem: false,
  prazo: '2027-01-25',
  pessoas: [
    {
      id: 'p1',
      ordem: 1,
      nome: 'Maria Souza',
      email: 'maria@x.com',
      papel: 'comprador',
      externo_id: provedor === 'docusign' ? '1' : 's1'
    },
    {
      id: 'p2',
      ordem: 2,
      nome: 'João Lima',
      email: 'joao@x.com',
      papel: 'vendedor',
      externo_id: provedor === 'docusign' ? '2' : 's2'
    }
  ],
  ...mais
});

/** Monta a função com rede e banco falsos. rotas: 'MÉTODO caminho' → corpo ou função. */
function montar(provedor, rotas = {}, opc = {}) {
  const rede = [];
  const db = [];
  const guardados = [];
  const logs = [];
  const fundo = [];
  let pedido = pedidoDe(provedor, opc.pedido);
  globalThis.fetch = async (u, init = {}) => {
    const url = new URL(u);
    if (!init.signal) throw new Error('fetch sem prazo');
    const chamada = {
      metodo: init.method || 'GET',
      url,
      cab: new Headers(init.headers),
      corpo: init.body && /^[{[]/.test(init.body) ? JSON.parse(init.body) : init.body
    };
    rede.push(chamada);
    const k = `${chamada.metodo} ${url.pathname}`;
    const achou = Object.keys(rotas).find(r => k === r || (r.endsWith('*') && k.startsWith(r.slice(0, -1))));
    if (!achou) throw new Error(`rota não prevista: ${k}`);
    const r = typeof rotas[achou] === 'function' ? rotas[achou](chamada) : rotas[achou];
    if (r instanceof Response) return r;
    return new Response(JSON.stringify(r), { status: 200 });
  };
  const respostas = {
    a1_assinatura_conexao: () => ({
      tenant_id: T,
      provedor,
      ambiente: 'producao',
      codigo: COD,
      credencial: structuredClone({ ...CRED[provedor], ...opc.cred })
    }),
    a1_assinatura_minha_conexao: () => opc.antiga || null,
    a1_assinatura_ler: () => structuredClone(pedido),
    a1_assinatura_criar: () => {
      pedido = { ...pedido, situacao: 'preparando', externo: {} };
      return { id: ID };
    },
    a1_assinatura_autorizar: () => ({
      id: ID,
      situacao: pedido.situacao,
      provedor,
      conferido_em: opc.conferido || null
    }),
    a1_assinatura_aplicar: a => {
      if (a.p.situacao !== 'enviada') pedido = { ...pedido, situacao: a.p.situacao };
      return {
        ok: true,
        situacao: pedido.situacao,
        falta_arquivo: pedido.situacao === 'assinada' && !a.p.arquivo
      };
    },
    a1_assinatura_receptor: a =>
      a.p_codigo === COD ? { tenant_id: T, provedor, segredo: CRED[provedor].aviso_segredo } : null,
    a1_assinatura_aviso: () => ({ achou: true, id: ID, agora: true }),
    a1_assinatura_oauth_fechar: () => true,
    a1_assinatura_codigo_valido: () => true,
    a1_assinatura_pendentes: () => ({ conferir: [ID], renovar: [] }),
    ...opc.banco
  };
  const tratar = createHandler({
    provedores: {
      clicksign,
      zapsign,
      docusign: criarDocusign(opc.app || { chave: 'ik', segredo: 'sk', ambiente: 'producao' })
    },
    enderecoAviso: c => `https://p.supabase.co/functions/v1/assinaturas/webhook/${c}`,
    banco: async (fn, args, sessao) => {
      db.push({ fn, args: args && structuredClone(args), sessao });
      return (respostas[fn] || (() => ({ ok: true })))(args);
    },
    ler: async () => opc.pdf || PDF,
    guardar: async (c, b) => guardados.push([c, b.length]),
    depois: p => fundo.push(p),
    agora: () => AGORA,
    log: m => logs.push(m)
  });
  const chamar = async (corpo, cab = {}, caminho = '') => {
    const r = await tratar(
      new Request(`https://p.supabase.co/functions/v1/assinaturas${caminho}`, {
        method: 'POST',
        headers: caminho ? cab : { origin: 'https://siimob.com', 'x-session-token': 'sess', ...cab },
        body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo)
      })
    );
    const dados = await r.json();
    await Promise.all(fundo);
    return { status: r.status, ...dados };
  };
  return {
    tratar,
    chamar,
    rede,
    db,
    guardados,
    logs,
    fez: fn => db.filter(x => x.fn === fn),
    foi: k => rede.filter(x => `${x.metodo} ${x.url.pathname}`.startsWith(k))
  };
}
const res = (status, corpo) => new Response(JSON.stringify(corpo ?? {}), { status });
const csEvento = (name, data = null, occurred_at = '2026-12-26T09:00:00-03:00') => ({
  id: 'e',
  type: 'events',
  attributes: { name, data, occurred_at }
});
const csDoc = (status, signed) => ({
  data: { id: 'doc1', attributes: { status }, links: { files: { signed } } }
});
const pdfOk = () => new Response('%PDF-1.7 assinado', { status: 200 });

// ─── Entrada ────────────────────────────────────────────────────────────────
test('só o site e só com sessão', async () => {
  const m = montar('zapsign');
  assert.equal((await m.chamar({ acao: 'estado' }, { origin: 'https://outro.com' })).status, 403);
  assert.equal((await m.chamar({ acao: 'estado' }, { 'x-session-token': '' })).status, 401);
  assert.equal((await m.chamar({ acao: 'constructor' })).status, 400);
  assert.equal((await m.chamar('{quebrado')).status, 400);
  assert.equal(m.db.length, 0);
});
test('o recado do banco chega à tela; erro interno não vaza', async () => {
  const m = montar(
    'zapsign',
    {},
    {
      banco: {
        a1_assinatura_criar: () => {
          throw new Falha('email_invalido:2');
        }
      }
    }
  );
  assert.deepEqual(await m.chamar({ acao: 'enviar', provedor: 'zapsign' }), {
    status: 422,
    erro: 'email_invalido:2',
    detalhe: ''
  });
  const n = montar(
    'zapsign',
    {},
    {
      banco: {
        a1_assinatura_contas: () => {
          throw new Error('senha=123');
        }
      }
    }
  );
  const r = await n.chamar({ acao: 'estado' });
  assert.equal(r.status, 500);
  assert.ok(!JSON.stringify([r, n.logs]).includes('123'));
});

// ─── Conectar ───────────────────────────────────────────────────────────────
test('Clicksign: conectar cria o aviso, guarda o segredo e não devolve a chave', async () => {
  const m = montar(
    'clicksign',
    {
      'POST /api/v3/webhooks': { data: { id: 'wh9', attributes: { secret: 'S3' } } },
      'DELETE /api/v3/webhooks/wh1': {}
    },
    { antiga: { provedor: 'clicksign', ambiente: 'producao', credencial: CRED.clicksign } }
  );
  const r = await m.chamar({ acao: 'conectar', provedor: 'clicksign', token: ' chave-nova-clicksign-9876 ' });
  assert.deepEqual(r, { status: 200, ok: true });
  const w = m.rede[0];
  assert.equal(w.url.host, 'app.clicksign.com');
  assert.equal(w.cab.get('authorization'), 'chave-nova-clicksign-9876', 'sem Bearer');
  assert.equal(w.cab.get('content-type'), 'application/vnd.api+json');
  const a = w.corpo.data.attributes;
  const c = m.fez('a1_assinatura_conectar')[0];
  assert.equal(a.endpoint, `https://p.supabase.co/functions/v1/assinaturas/webhook/${c.args.p_codigo}`);
  assert.match(c.args.p_codigo, /^[0-9a-f]{48}$/);
  assert.equal(c.sessao, 'sess');
  assert.equal(c.args.p_conta, 'chave final 9876');
  assert.deepEqual([c.args.p_credencial.aviso_id, c.args.p_credencial.aviso_segredo], ['wh9', 'S3']);
  assert.equal(m.foi('DELETE /api/v3/webhooks/wh1').length, 1, 'o aviso da conexão antiga sai');
});
test('chave recusada não conecta; conta sem a API de envelopes é dita pelo nome', async () => {
  const m = montar('clicksign', {
    'POST /api/v3/webhooks': () => res(401, { errors: [{ detail: 'Token inválido' }] })
  });
  assert.equal(
    (await m.chamar({ acao: 'conectar', provedor: 'clicksign', token: 'x'.repeat(20) })).erro,
    'credencial_recusada'
  );
  assert.equal(m.fez('a1_assinatura_conectar').length, 0);
  const n = montar('clicksign', { 'POST /api/v3/webhooks': () => res(503) });
  assert.equal(
    (await n.chamar({ acao: 'conectar', provedor: 'clicksign', token: 'x'.repeat(20) })).erro,
    'api_nao_liberada'
  );
  assert.equal(
    (await n.chamar({ acao: 'conectar', provedor: 'clicksign', token: 'curta' })).erro,
    'chave_invalida'
  );
  assert.equal(
    (await n.chamar({ acao: 'conectar', provedor: 'docusign', token: 'x'.repeat(20) })).erro,
    'chave_invalida'
  );
});
test('se o banco recusar a conexão, o aviso criado no provedor é desfeito', async () => {
  const m = montar(
    'zapsign',
    {
      'POST /api/v1/user/company/webhook/': { id: 55 },
      'DELETE /api/v1/user/company/webhook/delete/': {}
    },
    {
      banco: {
        a1_assinatura_conectar: () => {
          throw new Falha('sem_permissao');
        }
      }
    }
  );
  assert.equal(
    (await m.chamar({ acao: 'conectar', provedor: 'zapsign', token: 'x'.repeat(20) })).status,
    403
  );
  assert.equal(m.foi('DELETE')[0].corpo.id, 55);
  assert.match(m.rede[0].corpo.headers[0].value, /^Bearer [0-9a-f]{64}$/);
});
test('sessão que não é de gestor nem chega ao provedor', async () => {
  const m = montar(
    'zapsign',
    {},
    {
      banco: {
        a1_assinatura_minha_conexao: () => {
          throw new Falha('sem_permissao');
        }
      }
    }
  );
  assert.equal(
    (await m.chamar({ acao: 'conectar', provedor: 'zapsign', token: 'x'.repeat(20) })).status,
    403
  );
  assert.equal(m.rede.length, 0);
});

// ─── Enviar ─────────────────────────────────────────────────────────────────
const csRotas = mais => {
  let n = 0;
  return {
    'POST /api/v3/envelopes': { data: { id: 'env1' } },
    'POST /api/v3/envelopes/env1/documents': { data: { id: 'doc1' } },
    'POST /api/v3/envelopes/env1/signers': () => ({ data: { id: `s${++n}` } }),
    'POST /api/v3/envelopes/env1/requirements': { data: { id: 'r' } },
    'PATCH /api/v3/envelopes/env1': { data: { id: 'env1' } },
    'POST /api/v3/envelopes/env1/notifications': {},
    ...mais
  };
};
test('Clicksign: envio completo, na ordem certa', async () => {
  const m = montar('clicksign', csRotas(), { pedido: { em_ordem: true } });
  const r = await m.chamar({ acao: 'enviar', provedor: 'clicksign', origem: 'comercial' });
  assert.deepEqual(r, { status: 200, ok: true, id: ID, avisado: true });
  assert.ok(!('acao' in m.fez('a1_assinatura_criar')[0].args.p));
  assert.equal(m.fez('a1_assinatura_criar')[0].sessao, 'sess', 'quem autoriza é o banco, com a sessão');
  const env = m.rede[0].corpo.data.attributes;
  assert.equal(env.deadline_at, '2027-01-25T23:59:59-03:00');
  assert.equal(env.auto_close, true);
  const doc = m.foi('POST /api/v3/envelopes/env1/documents')[0].corpo.data.attributes;
  assert.equal(doc.filename, 'Contrato 101 A.pdf');
  assert.equal(doc.content_base64, `data:application/pdf;base64,${btoa('%PDF-1.4 contrato')}`);
  assert.equal(doc.metadata.siimob, ID);
  const ass = m.foi('POST /api/v3/envelopes/env1/signers').map(x => x.corpo.data.attributes);
  assert.deepEqual(
    ass.map(a => [a.name, a.email, a.group]),
    [
      ['Maria Souza', 'maria@x.com', 1],
      ['João Lima', 'joao@x.com', 2]
    ]
  );
  const req = m.foi('POST /api/v3/envelopes/env1/requirements').map(x => x.corpo.data);
  assert.deepEqual(
    req.map(x => [
      x.attributes.action,
      x.attributes.role || x.attributes.auth,
      x.relationships.signer.data.id
    ]),
    [
      ['agree', 'buyer', 's1'],
      ['provide_evidence', 'email', 's1'],
      ['agree', 'seller', 's2'],
      ['provide_evidence', 'email', 's2']
    ]
  );
  const ativa = m.rede.findIndex(x => x.metodo === 'PATCH');
  assert.equal(m.rede[ativa].corpo.data.attributes.status, 'running');
  assert.equal(ativa, m.rede.length - 2, 'ativa depois de tudo pronto, e só então avisa');
  assert.deepEqual(m.fez('a1_assinatura_enviada')[0].args.p_pessoas, [
    { id: 'p1', externo_id: 's1' },
    { id: 'p2', externo_id: 's2' }
  ]);
});
test('Clicksign: falhou no meio, o rascunho é excluído e o motivo fica', async () => {
  const m = montar(
    'clicksign',
    csRotas({
      'POST /api/v3/envelopes/env1/signers': () =>
        res(422, { errors: [{ detail: 'name deve ter sobrenome' }] }),
      'DELETE /api/v3/envelopes/env1': {}
    })
  );
  const r = await m.chamar({ acao: 'enviar', provedor: 'clicksign' });
  assert.deepEqual([r.erro, r.detalhe], ['recusado', 'name deve ter sobrenome']);
  assert.equal(m.foi('DELETE /api/v3/envelopes/env1').length, 1);
  assert.equal(m.fez('a1_assinatura_falhou')[0].args.p_motivo, 'recusado: name deve ter sobrenome');
  assert.equal(m.fez('a1_assinatura_enviada').length, 0);
});
test('Clicksign: sem resposta na ativação só vira "não foi" se conseguiu desfazer', async () => {
  const cai = {
    'PATCH /api/v3/envelopes/env1': () => {
      throw new Error('caiu');
    }
  };
  const m = montar('clicksign', csRotas({ ...cai, 'DELETE /api/v3/envelopes/env1': {} }));
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'clicksign' })).erro, 'provedor_fora');
  const n = montar(
    'clicksign',
    csRotas({
      ...cai,
      'DELETE /api/v3/envelopes/env1': () => res(422),
      'PATCH /api/v3/envelopes/env1/documents/doc1': () => res(500)
    })
  );
  assert.equal((await n.chamar({ acao: 'enviar', provedor: 'clicksign' })).erro, 'sem_resposta');
});
test('Clicksign: passou do limite de chamadas, espera e continua', async () => {
  const relogio = globalThis.setTimeout;
  globalThis.setTimeout = f => relogio(f, 0);
  try {
    let n = 0;
    const m = montar(
      'clicksign',
      csRotas({
        'POST /api/v3/envelopes/env1/documents': () => (++n === 1 ? res(429) : { data: { id: 'doc1' } })
      })
    );
    assert.equal((await m.chamar({ acao: 'enviar', provedor: 'clicksign' })).ok, true);
  } finally {
    globalThis.setTimeout = relogio;
  }
});
test('Clicksign: o e-mail não saiu, mas o documento está valendo', async () => {
  const m = montar('clicksign', csRotas({ 'POST /api/v3/envelopes/env1/notifications': () => res(429) }));
  assert.deepEqual(await m.chamar({ acao: 'enviar', provedor: 'clicksign' }), {
    status: 200,
    ok: true,
    id: ID,
    avisado: false
  });
  assert.equal(m.fez('a1_assinatura_enviada').length, 1);
});
test('ZapSign: uma chamada, com link de cada pessoa', async () => {
  const m = montar(
    'zapsign',
    {
      'POST /api/v1/docs/': c => ({
        token: 'tk',
        status: 'pending',
        signers: c.corpo.signers
          .map((s, i) => ({
            external_id: s.external_id,
            token: `sg${i}`,
            sign_url: `https://app.zapsign.co/verificar/sg${i}`
          }))
          .reverse()
      })
    },
    { pedido: { mensagem: 'Oi' } }
  );
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'zapsign' })).ok, true);
  const c = m.rede[0];
  assert.equal(c.cab.get('authorization'), 'Bearer token-zs-1234567890');
  assert.ok(c.cab.get('user-agent'));
  assert.equal(c.corpo.base64_pdf, btoa('%PDF-1.4 contrato'), 'base64 puro, sem data:');
  assert.equal(c.corpo.external_id, ID);
  assert.equal(c.corpo.date_limit_to_sign, '2027-01-25');
  assert.deepEqual(
    c.corpo.signers.map(s => [s.qualification, s.auth_mode, s.order_group, s.custom_message]),
    [
      ['Comprador', 'assinaturaTela-tokenEmail', 1, 'Oi'],
      ['Vendedor', 'assinaturaTela-tokenEmail', 1, 'Oi']
    ]
  );
  assert.deepEqual(m.fez('a1_assinatura_enviada')[0].args.p_pessoas[0], {
    id: 'p1',
    externo_id: 'sg0',
    link: 'https://app.zapsign.co/verificar/sg0'
  });
});
test('ZapSign: plano sem API vira aviso no cartão do gestor', async () => {
  const m = montar('zapsign', { 'POST /api/v1/docs/': () => res(402, { detail: 'plano' }) });
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'zapsign' })).erro, 'plano_sem_api');
  assert.equal(m.fez('a1_assinatura_problema')[0].args.p_problema, 'plano_sem_api');
});
test('chegou ao provedor e o banco falhou: cancela lá', async () => {
  const m = montar(
    'zapsign',
    { 'POST /api/v1/docs/': { token: 'tk', signers: [] }, 'POST /api/v1/refuse/': {} },
    {
      banco: {
        a1_assinatura_enviada: () => {
          throw new Error('banco');
        }
      }
    }
  );
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'zapsign' })).status, 500);
  assert.equal(m.foi('POST /api/v1/refuse/')[0].corpo.doc_token, 'tk');
  assert.equal(m.fez('a1_assinatura_falhou').length, 1);
});
test('arquivo que não é PDF ou passa de 10 MB não sai daqui', async () => {
  const m = montar('zapsign', {}, { pdf: new Uint8Array([1, 2, 3, 4, 5]) });
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'zapsign' })).erro, 'arquivo_nao_pdf');
  const g = new Uint8Array(10 * 1024 * 1024 + 1);
  g.set(PDF);
  const n = montar('zapsign', {}, { pdf: g });
  assert.equal((await n.chamar({ acao: 'enviar', provedor: 'zapsign' })).erro, 'arquivo_grande');
  assert.equal(m.rede.length + n.rede.length, 0);
});
test('DocuSign: envelope com aviso próprio; âncora só no contrato gerado aqui', async () => {
  const cam = `POST /restapi/v2.1/accounts/${CONTA}/envelopes`;
  const m = montar(
    'docusign',
    { [cam]: { envelopeId: 'e1', status: 'sent' } },
    { pedido: { em_ordem: true } }
  );
  assert.equal((await m.chamar({ acao: 'enviar', provedor: 'docusign', origem: 'locacao' })).ok, true);
  const c = m.rede[0];
  assert.equal(c.url.host, 'na4.docusign.net');
  assert.equal(c.cab.get('authorization'), 'Bearer ac1');
  assert.equal(
    c.corpo.eventNotification.url,
    `https://p.supabase.co/functions/v1/assinaturas/webhook/${COD}?id=${ID}`
  );
  assert.equal(c.corpo.notification.expirations.expireAfter, '30');
  assert.deepEqual(
    c.corpo.recipients.signers.map(s => [s.recipientId, s.routingOrder, s.tabs.signHereTabs[0].anchorString]),
    [
      ['1', '1', '[[ass1]]'],
      ['2', '2', '[[ass2]]']
    ]
  );
  const n = montar('docusign', { [cam]: { envelopeId: 'e1' } });
  await n.chamar({ acao: 'enviar', provedor: 'docusign', origem: 'comercial' });
  assert.ok(!('tabs' in n.rede[0].corpo.recipients.signers[0]), 'sem campo: a pessoa escolhe onde assinar');
});

// ─── DocuSign: autorização ──────────────────────────────────────────────────
test('DocuSign sem a chave do SIIMOB fica indisponível, sem quebrar o resto', async () => {
  const m = montar(
    'zapsign',
    {},
    { app: { chave: '', segredo: '', ambiente: 'teste' }, banco: { a1_assinatura_contas: () => [] } }
  );
  assert.deepEqual(await m.chamar({ acao: 'estado' }), { status: 200, contas: [], docusign: false });
  assert.equal((await m.chamar({ acao: 'docusign_iniciar' })).erro, 'docusign_indisponivel');
});
const contaDs = base_uri => ({
  accounts: [
    { account_id: 'x', is_default: false, base_uri: 'https://na1.docusign.net' },
    { account_id: CONTA, is_default: true, account_name: 'Construtora', base_uri }
  ]
});
test('DocuSign: ida e volta da autorização', async () => {
  const rotas = {
    'POST /oauth/token': { access_token: 'ac', refresh_token: 'rf', expires_in: 28800 },
    'GET /oauth/userinfo': contaDs('https://na4.docusign.net')
  };
  const m = montar('docusign', rotas);
  const u = new URL((await m.chamar({ acao: 'docusign_iniciar' })).url);
  assert.equal(u.host, 'account.docusign.com');
  assert.equal(u.searchParams.get('scope'), 'signature extended');
  assert.equal(u.searchParams.get('redirect_uri'), 'https://siimob.com/docusign-callback.html');
  const state = u.searchParams.get('state');
  const guardado = m.fez('a1_assinatura_oauth_abrir')[0].args.p_estado;
  assert.notEqual(guardado, state, 'o banco guarda só o resumo');
  assert.equal((await m.chamar({ acao: 'docusign_concluir', code: 'c0', state })).ok, true);
  assert.equal(m.fez('a1_assinatura_oauth_fechar')[0].args.p_estado, guardado);
  assert.equal(m.rede[0].cab.get('authorization'), `Basic ${btoa('ik:sk')}`);
  const c = m.fez('a1_assinatura_conectar')[0].args;
  assert.deepEqual(
    [c.p_conta, c.p_credencial.conta_id, c.p_credencial.base, c.p_renovar_em],
    ['Construtora', CONTA, 'https://na4.docusign.net', '2027-01-05T12:00:00.000Z']
  );
});
test('DocuSign: volta de outra pessoa ou endereço estranho não conecta', async () => {
  const m = montar('docusign', {}, { banco: { a1_assinatura_oauth_fechar: () => false } });
  assert.equal(
    (await m.chamar({ acao: 'docusign_concluir', code: 'c', state: 'a'.repeat(64) })).erro,
    'autorizacao_invalida'
  );
  assert.equal(m.rede.length, 0);
  for (const base of [
    'https://evil.com',
    'https://evil.com/.docusign.net',
    'http://na4.docusign.net',
    'https://na4.docusign.net.evil.com'
  ]) {
    const n = montar('docusign', {
      'POST /oauth/token': { access_token: 'a', refresh_token: 'r' },
      'GET /oauth/userinfo': contaDs(base)
    });
    assert.equal(
      (await n.chamar({ acao: 'docusign_concluir', code: 'c', state: 'a'.repeat(64) })).erro,
      'conta_nao_encontrada',
      base
    );
  }
});
test('DocuSign: acesso vencido se renova; autorização retirada vira aviso', async () => {
  const cam = `GET /restapi/v2.1/accounts/${CONTA}/envelopes/doc1`;
  const m = montar(
    'docusign',
    {
      'POST /oauth/token': { access_token: 'ac2', refresh_token: 'rf2', expires_in: 3600 },
      [cam]: { status: 'sent' }
    },
    { cred: { acesso_ate: AGORA } }
  );
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'enviada');
  assert.equal(m.rede[1].cab.get('authorization'), 'Bearer ac2');
  assert.equal(m.fez('a1_assinatura_credencial')[0].args.p_credencial.renovar, 'rf2');
  const n = montar(
    'docusign',
    { 'POST /oauth/token': () => res(400, { error: 'invalid_grant' }) },
    { cred: { acesso_ate: AGORA } }
  );
  assert.equal((await n.chamar({ acao: 'conferir', id: ID })).erro, 'credencial_recusada');
  assert.equal(n.fez('a1_assinatura_problema').length, 1);
});

// ─── Conferir ───────────────────────────────────────────────────────────────
const csConfere = (doc, eventos, mais) =>
  montar('clicksign', {
    'GET /api/v3/envelopes/env1/documents/doc1/events': { data: eventos },
    'GET /api/v3/envelopes/env1/documents/doc1': doc,
    'PATCH /api/v3/envelopes/env1/documents/doc1': {},
    'GET /assinado.pdf': pdfOk,
    ...mais
  });
const assinou = (key, email) => csEvento('sign', { signer: { key, email } });
test('Clicksign: todos assinaram, o PDF vai para a pasta do processo', async () => {
  const m = csConfere(csDoc('closed', 'https://s3.exemplo.com/assinado.pdf?x=1'), [
    assinou('s1', 'maria@x.com'),
    assinou('outro', 'JOAO@x.com'),
    csEvento('auto_close', null, '2026-12-26T10:00:00-03:00')
  ]);
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'assinada');
  const [a, b] = m.fez('a1_assinatura_aplicar').map(x => x.args.p);
  assert.equal(a.quando, '2026-12-26T10:00:00-03:00');
  assert.deepEqual(
    a.pessoas.map(p => [p.externo_id, p.situacao]),
    [
      ['s1', 'assinou'],
      ['s2', 'assinou']
    ]
  );
  assert.ok(!('pdf' in a) && !a.arquivo);
  assert.equal(b.arquivo, `${T}/comercial/x/assinado_${ID}.pdf`);
  assert.deepEqual(m.guardados, [[b.arquivo, 17]]);
  assert.equal(
    m.foi('GET /assinado.pdf')[0].cab.get('authorization'),
    null,
    'a chave não vai para outro host'
  );
});
test('Clicksign: encerrado no prazo com gente faltando NÃO é assinado', async () => {
  const m = csConfere(csDoc('closed', 'https://s3.exemplo.com/assinado.pdf'), [
    assinou('s1'),
    csEvento('deadline'),
    csEvento('close')
  ]);
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'incompleta');
  assert.equal(m.guardados.length, 0);
});
test('Clicksign: a mesma pessoa assinando duas vezes não vale por duas', async () => {
  const m = csConfere(csDoc('closed'), [assinou('s1'), assinou('s1'), csEvento('close')]);
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'incompleta');
});
test('Clicksign: recusa encerra o documento também lá', async () => {
  const m = csConfere(csDoc('running'), [
    csEvento('refusal', {
      signer: { key: 's2' },
      refusal: { reasons: ['Conteúdo do documento'], comment: 'valor errado' }
    })
  ]);
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'recusada');
  assert.equal(m.fez('a1_assinatura_aplicar')[0].args.p.motivo, 'valor errado. Conteúdo do documento');
  assert.equal(m.foi('PATCH')[0].corpo.data.attributes.status, 'canceled');
});
test('Clicksign: vencido, cancelado e em andamento', async () => {
  assert.equal(
    (
      await csConfere(csDoc('canceled'), [csEvento('deadline'), csEvento('cancel')]).chamar({
        acao: 'conferir',
        id: ID
      })
    ).situacao,
    'expirada'
  );
  assert.equal(
    (await csConfere(csDoc('canceled'), [csEvento('cancel')]).chamar({ acao: 'conferir', id: ID })).situacao,
    'cancelada'
  );
  assert.equal(
    (await csConfere(csDoc('running'), [assinou('s1')]).chamar({ acao: 'conferir', id: ID })).situacao,
    'enviada'
  );
});
const zsDoc = mais => ({
  token: 'doc1',
  status: 'pending',
  signed_file: null,
  signers: [
    { token: 's1', status: 'new' },
    { token: 's2', status: 'new' }
  ],
  ...mais
});
const zsConfere = d => montar('zapsign', { 'GET /api/v1/docs/doc1/': d, 'GET /z.pdf': pdfOk });
test('ZapSign: cada situação', async () => {
  const sit = async d => (await zsConfere(zsDoc(d)).chamar({ acao: 'conferir', id: ID })).situacao;
  assert.equal(await sit({}), 'enviada');
  assert.equal(await sit({ status: 'refused', rejected_reason: 'não quero' }), 'recusada');
  assert.equal(await sit({ status: 'recusado', rejected_reason: 'Cancelado pela empresa' }), 'cancelada');
  assert.equal(await sit({ date_limit_to_sign: '2026-12-25' }), 'expirada');
  assert.equal(await sit({ date_limit_to_sign: '2026-12-26' }), 'enviada', 'o último dia ainda vale');
  const m = zsConfere(
    zsDoc({
      status: 'signed',
      signed_file: 'https://zapsign.s3.amazonaws.com/z.pdf',
      signers: [
        { token: 's1', status: 'signed', signed_at: '2026-12-26T10:00:00Z' },
        { token: 's2', status: 'signed', signed_at: '2026-12-26T11:00:00Z' }
      ]
    })
  );
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'assinada');
  assert.equal(m.fez('a1_assinatura_aplicar')[0].args.p.quando, '2026-12-26T11:00:00Z');
  assert.equal(m.guardados.length, 1);
});
test('PDF que não baixou, não é PDF ou veio sem https: assinada, e a agenda busca depois', async () => {
  for (const signed_file of [null, 'http://x.com/z.pdf', 'https://x.com/z.pdf']) {
    const m = montar('zapsign', {
      'GET /api/v1/docs/doc1/': zsDoc({ status: 'signed', signed_file }),
      'GET /z.pdf': () => new Response('<html>', { status: 200 })
    });
    assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'assinada');
    assert.equal(m.guardados.length, 0);
    assert.equal(m.fez('a1_assinatura_aplicar').length, 1);
  }
});
test('DocuSign: cada situação, e o PDF com o certificado', async () => {
  const env = `/restapi/v2.1/accounts/${CONTA}/envelopes/doc1`;
  const caso = d => montar('docusign', { [`GET ${env}/documents/combined`]: pdfOk, [`GET ${env}`]: d });
  const sit = async d => (await caso(d).chamar({ acao: 'conferir', id: ID })).situacao;
  assert.equal(await sit({ status: 'delivered' }), 'enviada');
  assert.equal(
    await sit({
      status: 'declined',
      recipients: { signers: [{ recipientId: '1', status: 'declined', declinedReason: 'x' }] }
    }),
    'recusada'
  );
  assert.equal(await sit({ status: 'voided', voidedReason: 'Envelope has expired.' }), 'expirada');
  assert.equal(await sit({ status: 'voided', voidedReason: 'Cancelado pela empresa' }), 'cancelada');
  const m = caso({
    status: 'completed',
    completedDateTime: '2026-12-26T11:00:00Z',
    recipients: {
      signers: [
        { recipientId: '1', status: 'completed' },
        { recipientId: '2', status: 'completed' }
      ]
    }
  });
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).situacao, 'assinada');
  assert.equal(m.rede[1].url.searchParams.get('certificate'), 'true');
  assert.equal(m.guardados.length, 1);
});
test('Atualizar respeita o limite de consulta de cada provedor', async () => {
  const ha = min => new Date(AGORA - min * 60000).toISOString();
  const m = montar('docusign', {}, { conferido: ha(10) });
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).recente, true);
  assert.equal(m.rede.length, 0);
  const n = zsConfere(zsDoc());
  assert.equal((await n.chamar({ acao: 'conferir', id: ID })).recente, undefined);
});
test('provedor fora do ar: nada muda e a agenda tenta depois', async () => {
  const m = montar('zapsign', { 'GET /api/v1/docs/doc1/': () => res(500) });
  assert.equal((await m.chamar({ acao: 'conferir', id: ID })).erro, 'provedor_fora');
  assert.equal(m.fez('a1_assinatura_adiar').length, 1);
  assert.equal(m.fez('a1_assinatura_aplicar').length, 0);
});

// ─── Cancelar e lembrar ─────────────────────────────────────────────────────
test('cancelar cancela lá primeiro', async () => {
  const m = montar('zapsign', { 'POST /api/v1/refuse/': {} });
  assert.deepEqual(await m.chamar({ acao: 'cancelar', id: ID }), {
    status: 200,
    ok: true,
    situacao: 'cancelada',
    so_aqui: false
  });
  const n = montar('zapsign', { 'POST /api/v1/refuse/': () => res(500) });
  assert.equal((await n.chamar({ acao: 'cancelar', id: ID })).erro, 'provedor_fora');
  assert.equal(n.fez('a1_assinatura_aplicar').length, 0, 'se lá não cancelou, aqui também não');
});
test('cancelar o que acabou de ser assinado mostra assinado', async () => {
  const m = montar('zapsign', {
    'POST /api/v1/refuse/': () => res(400, { detail: 'signed' }),
    'GET /api/v1/docs/doc1/': zsDoc({ status: 'signed' })
  });
  assert.equal((await m.chamar({ acao: 'cancelar', id: ID })).situacao, 'assinada');
});
test('conta desconectada: cancela só aqui e diz isso', async () => {
  const m = montar('zapsign', {}, { banco: { a1_assinatura_conexao: () => null } });
  assert.equal((await m.chamar({ acao: 'cancelar', id: ID })).so_aqui, true);
  assert.equal(m.fez('a1_assinatura_aplicar')[0].args.p.motivo, 'cancelada_so_aqui');
});
test('lembrar usa a rota de cada provedor', async () => {
  const a = montar('clicksign', csRotas());
  assert.equal((await a.chamar({ acao: 'lembrar', id: ID })).ok, true);
  const b = montar('zapsign', { 'POST /api/v1/docs/doc1/resend-notifications-bulk/': {} });
  assert.equal((await b.chamar({ acao: 'lembrar', id: ID })).ok, true);
  const c = montar('docusign', { [`PUT /restapi/v2.1/accounts/${CONTA}/envelopes/doc1`]: {} });
  assert.equal((await c.chamar({ acao: 'lembrar', id: ID })).ok, true);
  assert.equal(c.rede[0].url.searchParams.get('resend_envelope'), 'true');
  const d = montar('zapsign', {}, { pedido: { situacao: 'assinada' } });
  assert.equal((await d.chamar({ acao: 'lembrar', id: ID })).erro, 'assinatura_encerrada');
});

// ─── Avisos e agenda ────────────────────────────────────────────────────────
test('Clicksign: aviso só com o HMAC certo, e o corpo nunca decide a situação', async () => {
  const corpo = JSON.stringify({
    event: { name: 'auto_close' },
    document: { key: 'doc1', metadata: { siimob: ID }, status: 'closed' }
  });
  const m = csConfere(csDoc('running'), []);
  const falso = await m.chamar(
    corpo,
    { 'content-hmac': `sha256=${await hmac(corpo, 'errado')}` },
    `/webhook/${COD}`
  );
  assert.equal(falso.status, 401);
  assert.equal((await m.chamar(corpo, {}, `/webhook/${COD}`)).status, 401);
  assert.equal(m.rede.length, 0);
  const r = await m.chamar(
    corpo,
    { 'content-hmac': `sha256=${await hmac(corpo, 'seg-cs')}` },
    `/webhook/${COD}`
  );
  assert.equal(r.status, 200);
  assert.deepEqual(m.fez('a1_assinatura_aviso')[0].args, {
    p_codigo: COD,
    p_id: ID,
    p_externo: 'doc1',
    p_final: true
  });
  assert.equal(m.fez('a1_assinatura_aplicar')[0].args.p.situacao, 'enviada', 'vale o que a API respondeu');
});
test('ZapSign: aviso só com o cabeçalho combinado', async () => {
  const corpo = { event_type: 'doc_signed', external_id: ID, token: 'doc1' };
  const m = zsConfere(zsDoc());
  assert.equal((await m.chamar(corpo, { authorization: 'Bearer outro' }, `/webhook/${COD}`)).status, 401);
  assert.equal((await m.chamar(corpo, { authorization: 'Bearer seg-zs' }, `/webhook/${COD}`)).status, 200);
  assert.equal(m.foi('GET /api/v1/docs/doc1/').length, 1);
});
test('DocuSign: aviso acha o pedido pelo endereço', async () => {
  const m = montar(
    'docusign',
    {},
    { banco: { a1_assinatura_aviso: () => ({ achou: true, id: ID, agora: false }) } }
  );
  assert.equal(
    (
      await m.chamar(
        { event: 'recipient-completed', data: { envelopeId: 'doc1' } },
        {},
        `/webhook/${COD}?id=${ID}`
      )
    ).status,
    200
  );
  assert.deepEqual(m.fez('a1_assinatura_aviso')[0].args, {
    p_codigo: COD,
    p_id: ID,
    p_externo: 'doc1',
    p_final: false
  });
  assert.equal(m.rede.length, 0, 'andamento espera a agenda');
});
test('endereço desconhecido é 404 e corpo quebrado é 400', async () => {
  const m = montar('docusign');
  assert.equal((await m.chamar('{}', {}, '/webhook/xyz')).status, 404);
  assert.equal((await m.chamar('{}', {}, `/webhook/${'0'.repeat(48)}`)).status, 404);
  assert.equal((await m.chamar('{quebrado', {}, `/webhook/${COD}`)).status, 400);
});
test('agenda: só com o código, e a falha de um não para os outros', async () => {
  const ids = [ID, ID.replace('9b1', '9b2'), ID.replace('9b1', '9b3')];
  let n = 0;
  const m = montar(
    'zapsign',
    { 'GET /api/v1/docs/doc1/': () => (++n === 1 ? res(500) : zsDoc()) },
    { banco: { a1_assinatura_pendentes: () => ({ conferir: ids, renovar: [] }) } }
  );
  assert.equal((await m.chamar({}, {}, '/agenda')).status, 401);
  assert.equal((await m.chamar({}, { 'x-assinatura-codigo': COD }, '/agenda')).status, 202);
  assert.equal(n, 3);
  assert.equal(m.fez('a1_assinatura_aplicar').length, 2);
});
test('o log não leva chave, nome, e-mail nem código do endereço', async () => {
  const m = montar('zapsign', { 'POST /api/v1/docs/': () => res(400, { detail: 'maria@x.com inválido' }) });
  await m.chamar({ acao: 'enviar', provedor: 'zapsign' });
  assert.ok(m.logs.length);
  assert.doesNotMatch(m.logs.join(' '), /maria|token-zs|seg-zs|abab/i);
});
