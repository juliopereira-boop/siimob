// A função elia de ponta a ponta (supabase/functions/elia/index.ts), com banco,
// Google, OpenAI e WhatsApp falsos.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { carregarFuncao, ok } from './apoio-funcao.mjs';

const T1 = '11111111-1111-1111-1111-111111111111';
const T2 = '22222222-2222-2222-2222-222222222222';
const ANA = { tenant_id: T1, user_id: 'u-ana', slug: 'imob-a', gestor: true };
const SESSOES = {
  'sessao-ana': ANA,
  'sessao-bia': { ...ANA, user_id: 'u-bia' },
  'sessao-caio': { tenant_id: T2, user_id: 'u-caio', slug: 'imob-b', gestor: true }
};
const AMBIENTE = {
  SUPABASE_URL: 'https://proj.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-de-servico',
  SIIMOB_OPENAI_API_KEY: 'sk-plataforma',
  SIIMOB_ELIA_WORKER_SECRET: 's'.repeat(40),
  SIIMOB_GOOGLE_CLIENT_ID: 'cliente',
  SIIMOB_GOOGLE_CLIENT_SECRET: 'segredo',
  SIIMOB_ELIA_ENCRYPTION_KEY: 'ab'.repeat(32),
  COEXY_API_KEY: 'crt_pk_teste_000'
};

let st;
beforeEach(() => {
  st = {
    config: { [T1]: { tenant_id: T1, config: {}, flow: [] }, [T2]: { tenant_id: T2, config: {}, flow: [] } },
    ia: {},
    trocas: [],
    openai: [],
    fila: [],
    jobs: {},
    usos: 0,
    contador: true, // o banco já tem a1_ia_consumir
    coexy: []
  };
});

function rede(url, init) {
  const metodo = init.method || 'GET';
  const corpo = typeof init.body === 'string' ? JSON.parse(init.body) : init.body;
  const p = url.searchParams;
  const eq = k => (p.get(k) || '').replace(/^eq\./, '');
  if (url.host === 'oauth2.googleapis.com') {
    st.trocas.push(corpo.get('code'));
    return ok({ refresh_token: 'refresh-do-google' });
  }
  if (url.host === 'api.openai.com') {
    st.openai.push(corpo.model);
    return ok({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Olá!' }] }] });
  }
  if (url.host === 'api.coexy.com.br') {
    st.coexy.push(corpo);
    return ok({ messages: [{ id: 'wamid.' + st.coexy.length }] });
  }
  switch (url.pathname.replace('/rest/v1/', '')) {
    case 'rpc/a1_conector_contexto':
      return ok(SESSOES[corpo.p_token] ? [SESSOES[corpo.p_token]] : []);
    case 'rpc/a1_elia_admin':
      return ok(true);
    case 'rpc/a1_elia_claim':
      return ok(st.fila.length ? [st.fila.shift()] : []);
    case 'rpc/a1_ia_consumir':
      if (!st.contador) return ok({ code: 'PGRST202' }, 404);
      if (st.contador === 'fora') return ok({}, 500);
      if (st.usos >= corpo.p_teto) return ok(false);
      st.usos++;
      return ok(true);
    case 'rpc/a1_wa_envio_ok':
      return ok({ ok: true });
    case 'a1_ia_conexoes':
      return ok(st.ia[eq('tenant_id')] ? [st.ia[eq('tenant_id')]] : []);
    case 'a1_elia_job':
      if (metodo === 'PATCH') st.jobs[eq('id')] = { ...st.jobs[eq('id')], ...corpo };
      return ok([]);
    case 'a1_elia_campaign':
      return ok([{ id: 'camp', status: 'queued', message: 'Oi {{nome}}' }]);
    case 'a1_elia_consent':
      return ok([{ case_id: 'x' }]);
    case 'a1_cases':
      return ok([{ id: eq('id'), client_name: 'Lead', client_phone: '98981234567' }]);
    case 'a1_atendimentos':
      return ok([{ id: 'conv' }]);
    case 'a1_atendimento_mensagens':
      return ok([{ id: 'm' }]);
    case 'a1_whatsapp_conexoes':
      return ok([]);
    case 'a1_wa_oficial':
      return ok([
        { status: 'active', phone_number_id: '877101502158610', channel_token: 'tok_canal_123456' }
      ]);
    case 'a1_elia_config': {
      if (metodo === 'GET') return ok([st.config[eq('tenant_id')]].filter(Boolean));
      if (metodo === 'POST') {
        Object.assign(st.config[corpo.tenant_id], corpo);
        return ok(undefined, 201);
      }
      const nonce = eq('google_nonce');
      const achadas = Object.values(st.config).filter(
        c =>
          c.google_nonce === nonce &&
          c.google_nonce_until > (p.get('google_nonce_until') || '').replace(/^gt\./, '') &&
          (!p.has('tenant_id') || c.tenant_id === eq('tenant_id'))
      );
      const antes = achadas.map(c => ({ ...c }));
      achadas.forEach(c => Object.assign(c, corpo));
      return ok(antes);
    }
  }
  throw new Error('sem resposta falsa para ' + metodo + ' ' + url);
}
const elia = await carregarFuncao('elia', AMBIENTE, rede);

const acao = async (action, extra = {}, sessao = 'sessao-ana') => {
  const r = await elia(
    new Request('https://proj.supabase.co/functions/v1/elia', {
      method: 'POST',
      headers: { origin: 'https://siimob.com', 'x-session-token': sessao },
      body: JSON.stringify({ action, ...extra })
    })
  );
  return { status: r.status, ...(await r.json()) };
};
/** O Google devolve o navegador para a função; a tela lê o que veio no #. */
const voltaDoGoogle = async consulta => {
  const r = await elia(new Request('https://proj.supabase.co/functions/v1/elia?' + consulta));
  assert.equal(r.status, 303);
  const destino = new URL(r.headers.get('location'));
  const f = new URLSearchParams(destino.hash.slice(1));
  return { destino, code: f.get('google_code'), state: f.get('google_state') };
};
const comecar = async sessao => {
  const r = await acao('googleConnect', { retorno: 'tela' }, sessao);
  assert.equal(r.status, 200);
  return new URL(r.url).searchParams.get('state');
};

test('Google: a volta não conclui nada; quem começou conclui na tela', async () => {
  const state = await comecar();
  const v = await voltaDoGoogle(new URLSearchParams({ code: '4/abc', state }));
  assert.equal(v.destino.origin + v.destino.pathname, 'https://siimob.com/imob-a/configuracoes/elia');
  assert.equal(v.destino.search, '', 'o código não vai na consulta, que fica em log');
  assert.deepEqual(st.trocas, [], 'só com o link, sem sessão, nada é trocado');
  assert.equal(st.config[T1].google_refresh, undefined);

  assert.equal((await acao('googleComplete', { code: v.code, state: v.state })).status, 200);
  assert.deepEqual(st.trocas, ['4/abc']);
  assert.ok(st.config[T1].google_refresh);
  assert.ok(!st.config[T1].google_refresh.includes('refresh-do-google'), 'guardado cifrado');
});

test('Google: outra sessão não conclui, nem da mesma empresa; e o código serve uma vez', async () => {
  const state = await comecar('sessao-ana');
  for (const outra of ['sessao-bia', 'sessao-caio']) {
    const r = await acao('googleComplete', { code: 'agenda-da-vitima', state }, outra);
    assert.equal(r.status, 400);
    assert.match(r.error, /outra sessão/);
  }
  assert.deepEqual(st.trocas, []);
  assert.equal((await acao('googleComplete', { code: 'c', state })).status, 200);
  assert.equal((await acao('googleComplete', { code: 'c', state })).status, 400, 'segunda vez');
});

test('Google: autorização vencida não conclui', async () => {
  const state = await comecar();
  st.config[T1].google_nonce_until = new Date(Date.now() - 1000).toISOString();
  assert.equal((await acao('googleComplete', { code: 'c', state })).status, 400);
  assert.deepEqual(st.trocas, []);
});

test('Google: a tela antiga é avisada para atualizar, sem abrir o caminho velho', async () => {
  const r = await acao('googleConnect');
  assert.equal(r.status, 400);
  assert.match(r.error, /Atualize a página/);
  assert.equal(st.config[T1].google_nonce, undefined);
});

test('Google: cancelou ou veio lixo: volta com erro e nunca para outro site', async () => {
  const state = await comecar();
  const c = await voltaDoGoogle(new URLSearchParams({ error: 'access_denied', state }));
  assert.equal(c.destino.href, 'https://siimob.com/imob-a/configuracoes/elia?elia_google=erro');
  const nonce = state.split('.')[0];
  for (const s of ['', 'x', nonce + './/mal.com', nonce + '.a/../b', nonce + '.a.b', nonce + '.']) {
    const v = await voltaDoGoogle(new URLSearchParams({ code: 'c', state: s }));
    assert.equal(v.destino.href, 'https://siimob.com/?elia_google=erro', s);
  }
});

const FLUXO = [
  { id: 'a', type: 'trigger', text: '', next: 'b' },
  { id: 'b', type: 'ai', text: 'Responda', next: 'c' },
  { id: 'c', type: 'end', text: '' }
];
const simular = () => acao('simulate', { message: 'oi', profile: {}, flow: FLUXO });

test('simulação na chave da plataforma: modelo da lista e teto do dia', async () => {
  st.ia[T1] = { chave: null, modelo: 'gpt-5-pro', ativo: true };
  const r = await simular();
  assert.equal(r.status, 200, r.error);
  assert.deepEqual(st.openai, ['gpt-4o-mini'], 'o modelo caro salvo pela tela não vale na nossa conta');
  st.usos = 100;
  const cheio = await simular();
  assert.equal(cheio.status, 400);
  assert.match(cheio.error, /Limite de simulações/);
  assert.equal(st.openai.length, 1, 'passou do teto: nem chama a OpenAI');
});

test('simulação com a chave da empresa: modelo dela e sem teto', async () => {
  st.ia[T1] = { chave: 'sk-dela', modelo: 'gpt-5-pro', ativo: true };
  st.usos = 100;
  assert.equal((await simular()).status, 200);
  assert.deepEqual(st.openai, ['gpt-5-pro']);
});

test('simulação: banco sem o contador segue como era; banco com erro não libera', async () => {
  st.contador = false;
  assert.equal((await simular()).status, 200);
  st.contador = 'fora';
  assert.equal((await simular()).status, 400);
  assert.equal(st.openai.length, 1);
});

const tick = async (segredo = AMBIENTE.SIIMOB_ELIA_WORKER_SECRET) => {
  const r = await elia(
    new Request('https://proj.supabase.co/functions/v1/elia?worker=1', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + segredo }
    })
  );
  return { status: r.status, ...(await r.json()) };
};
const job = i => ({
  id: 'job-' + i,
  tenant_id: T1,
  case_id: 'lead-' + i,
  campaign_id: 'camp',
  payload: {},
  run_at: '2026-12-23T12:00:00Z'
});

test('fila: uma chamada do agendador atende a fila toda, e cada envio leva a sua chave', async () => {
  assert.equal((await tick('errado')).status, 401);
  assert.deepEqual(await tick(), { status: 200, processed: false });
  st.fila = [1, 2, 3, 4, 5].map(job);
  assert.deepEqual(await tick(), { status: 200, processed: true });
  assert.deepEqual(
    Object.values(st.jobs).map(j => j.status),
    Array(5).fill('sent')
  );
  const chaves = st.coexy.map(c => c.idempotency_key);
  assert.equal(new Set(chaves).size, 5);
  assert.ok(chaves.every(c => /^elia-job-\d-\d+-1$/.test(c)));
});

test('fila: responde ao agendador na hora e continua em segundo plano', async () => {
  st.fila = [1, 2, 3].map(job);
  let fundo;
  globalThis.EdgeRuntime = { waitUntil: p => (fundo = p) };
  try {
    assert.equal((await tick()).processed, true);
    assert.ok(fundo);
    assert.equal(await fundo, 3);
  } finally {
    delete globalThis.EdgeRuntime;
  }
});
