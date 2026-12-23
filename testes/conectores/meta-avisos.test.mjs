// A função meta-leads-webhook ligada (index.ts), com banco e Graph falsos: a
// busca agendada consulta em lote, não se sobrepõe e só escreve log quando há
// o que contar. As partes puras (avisos.mjs) no fim.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { carregarFuncao, ok } from './apoio-funcao.mjs';
import {
  criarFilaAvisos,
  criarRegistro,
  sincronizarTodas
} from '../../supabase/functions/meta-leads-webhook/avisos.mjs';
import { createHandler as conectar } from '../../supabase/functions/meta-connect/handler.mjs';

const CHAVE = 'chave-de-servico';
const T1 = '11111111-1111-1111-1111-111111111111';
let st;
beforeEach(() => {
  st = { eventos: new Map(), chamadas: [], leads: [], trava: 'livre', criados: [], solta: [] };
});

function rede(url, init) {
  const metodo = init.method || 'GET';
  const corpo = init.body ? JSON.parse(init.body) : null;
  if (url.host === 'graph.facebook.com') {
    if (url.pathname.endsWith('/leads'))
      return ok({ data: st.leads.map(id => ({ id, created_time: new Date().toISOString() })) });
    if (url.searchParams.get('fields') === 'access_token') return ok({ access_token: 'token-da-pagina' });
    return ok({ field_data: [{ name: 'full_name', values: ['Joana'] }] });
  }
  const alvo = url.pathname.replace('/rest/v1/', '');
  st.chamadas.push(`${metodo} ${alvo}`);
  switch (alvo) {
    case 'rpc/siimob_meta_sync_travar':
      if (st.trava === 'nao_existe') return ok({ code: 'PGRST202' }, 404);
      return ok(st.trava === 'livre' ? 'dono-1' : null);
    case 'rpc/siimob_meta_sync_soltar':
      st.solta.push(corpo.p_dono);
      return ok(true);
    case 'rpc/a1_integracao_criar_lead':
      st.criados.push(corpo.p_externo);
      return ok({ ok: true, case_id: null });
    case 'siimob_meta_connections':
      return ok([{ tenant_id: T1, access_token: 'token', ativo: true }]);
    case 'siimob_meta_pages':
      return ok([{ page_id: '111', tenant_id: T1 }]);
    case 'siimob_meta_forms':
      return ok([{ page_id: '111', form_id: '222', selected: true, form_name: 'Form' }]);
    case 'siimob_meta_webhook_events': {
      if (metodo === 'POST') {
        for (const e of corpo) st.eventos.set(e.leadgen_id, { ...e, status: 'recebido', tentativas: 0 });
        return ok(undefined, 201);
      }
      if (metodo === 'PATCH') {
        Object.assign(st.eventos.get(url.searchParams.get('leadgen_id').slice(3)), corpo);
        return ok(undefined, 204);
      }
      const f = url.searchParams.get('leadgen_id');
      const ids = f.startsWith('in.(') ? f.slice(4, -1).split(',') : [f.slice(3)];
      return ok(ids.map(i => st.eventos.get(i)).filter(Boolean));
    }
  }
  throw new Error('sem resposta falsa para ' + metodo + ' ' + url);
}
const webhook = await carregarFuncao(
  'meta-leads-webhook',
  { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: CHAVE },
  rede
);
const rodada = async () => {
  const linhas = [];
  const antes = console.warn;
  console.warn = m => linhas.push(m);
  try {
    const r = await webhook(
      new Request('https://proj.supabase.co/functions/v1/meta-leads-webhook/sincronizar', {
        method: 'POST',
        headers: { 'x-siimob-interno': CHAVE },
        body: JSON.stringify({ todos: true })
      })
    );
    return { r: await r.json(), linhas };
  } finally {
    console.warn = antes;
  }
};
const quantas = c => st.chamadas.filter(x => x === c).length;

test('25 leads já conhecidos: uma consulta, nada gravado, nada no log', async () => {
  st.leads = Array.from({ length: 25 }, (_, i) => String(1000 + i));
  for (const id of st.leads)
    st.eventos.set(id, { page_id: '111', leadgen_id: id, form_id: '222', status: 'criado', tentativas: 1 });
  const { r, linhas } = await rodada();
  assert.equal(r[T1].encontrados, 25);
  assert.equal(quantas('GET siimob_meta_webhook_events'), 1, 'era uma por lead');
  assert.equal(quantas('POST siimob_meta_webhook_events'), 0);
  assert.deepEqual(linhas, []);
  assert.deepEqual(st.solta, ['dono-1']);
});

test('lead novo entra, o que falhou é tentado de novo, o que desistiu não', async () => {
  const linha = (id, status, tentativas) =>
    st.eventos.set(id, { page_id: '111', leadgen_id: id, form_id: '222', status, tentativas });
  linha('1', 'criado', 1);
  linha('2', 'erro', 2);
  linha('3', 'erro', 5);
  linha('4', 'ignorado', 1);
  st.leads = ['1', '2', '3', '4', '5', '5'];
  const { linhas } = await rodada();
  assert.deepEqual(st.criados.sort(), ['2', '5']);
  assert.equal(st.eventos.get('5').status, 'criado');
  assert.equal(st.eventos.get('2').tentativas, 3);
  assert.ok(linhas.some(l => /meta sincronizar .*"criado":2/.test(l)));
});

test('outra rodada andando: não faz nada; banco sem a trava: segue como era', async () => {
  st.trava = 'ocupada';
  assert.deepEqual((await rodada()).r, { ocupado: true });
  assert.equal(quantas('GET siimob_meta_connections'), 0);
  st.trava = 'nao_existe';
  assert.equal((await rodada()).r[T1].encontrados, 0);
  assert.deepEqual(st.solta, []);
});

test('fila: consulta por página e em lotes de 100', async () => {
  const pedidos = [];
  const fila = criarFilaAvisos({
    consultar: async (p, ids) => (pedidos.push([p, ids.length]), []),
    gravar: async () => {},
    processar: async l => ({ criado: l.length })
  });
  const avisos = Array.from({ length: 250 }, (_, i) => ({
    page_id: '1',
    leadgen_id: String(i),
    form_id: '2'
  }));
  const r = await fila.receberDaBusca([...avisos, { page_id: '9', leadgen_id: '1', form_id: '2' }]);
  assert.deepEqual(pedidos, [
    ['1', 100],
    ['1', 100],
    ['1', 50],
    ['9', 1]
  ]);
  assert.equal(r.criado, 251);
});

test('log: a mesma falha aparece uma vez, e a volta ao normal também', () => {
  const linhas = [];
  const reg = criarRegistro(m => linhas.push(m));
  const nada = { encontrados: 3, resumo: {}, falhas: [], detalhe: null };
  const caiu = { ...nada, falhas: ['page=1:reconectar'] };
  for (const x of [nada, nada, caiu, caiu, caiu, nada, nada]) reg('t', x);
  assert.equal(linhas.length, 2);
  assert.match(linhas[0], /reconectar/);
});

test('todas as empresas: algumas juntas, erro de uma não para, prazo adia o resto e solta a trava', async () => {
  let juntas = 0;
  let pico = 0;
  let t = 0;
  let soltou = null;
  const r = await sincronizarTodas({
    listar: async () => ['a', 'b', 'c', 'd', 'e', 'f'],
    sincronizar: async e => {
      pico = Math.max(pico, ++juntas);
      await new Promise(x => setImmediate(x));
      juntas--;
      t += 10;
      if (e === 'b') throw new Error('x');
      return { ok: e };
    },
    travar: async () => 'dono',
    soltar: async d => (soltou = d),
    paralelos: 2,
    prazo: 35,
    agora: () => t
  });
  assert.equal(pico, 2);
  assert.deepEqual(r.b, { erro: true });
  assert.deepEqual(r.f, { adiada: true });
  assert.equal(Object.keys(r).length, 6);
  assert.equal(soltou, 'dono');
});

test('aba de leads: responde sem esperar a busca na Meta', async () => {
  let buscou = null;
  const h = conectar({
    context: async () => ({ tenant_id: T1, user_id: 'u', slug: 'imob-a' }),
    recentLeads: async () => [{ status: 'criado' }],
    refreshLeads: t => {
      buscou = t;
      return new Promise(() => {}); // a Meta nunca responde
    }
  });
  const r = await h(
    new Request('https://x.test/', {
      method: 'POST',
      headers: { origin: 'https://siimob.com', 'x-session-token': 's' },
      body: JSON.stringify({ action: 'leads' })
    })
  );
  assert.deepEqual(await r.json(), { leads: [{ status: 'criado' }] });
  assert.equal(buscou, T1);
});
