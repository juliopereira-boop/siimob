// acesso-conta: esqueci a senha e e-mail de recuperação, com o Apps Script de
// verdade (docs/apps-script/correio.gs) rodando contra serviços do Google falsos.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import vm from 'node:vm';
import { createHandler, ipDe } from '../../supabase/functions/acesso-conta/handler.mjs';
import {
  assinar,
  cartaAviso,
  cartaCodigo,
  cartaSenha,
  criarCorreio
} from '../../supabase/functions/acesso-conta/correio.mjs';

const SEGREDO = 'a1b2'.repeat(16);
const URL_OK = 'https://script.google.com/macros/s/AKfy_teste-1/exec';
const TOKEN = 'c'.repeat(64);

/** O script do Google, com MailApp, cache e propriedades de mentira. */
function google({ cota = 100, segredo = SEGREDO } = {}) {
  const enviados = [];
  const cache = new Map();
  const ctx = vm.createContext({
    Date,
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => segredo }) },
    CacheService: {
      getScriptCache: () => ({ get: k => cache.get(k) || null, put: (k, v) => cache.set(k, v) })
    },
    MailApp: {
      getRemainingDailyQuota: () => cota - enviados.length,
      sendEmail: m => enviados.push(m)
    },
    Utilities: {
      Charset: { UTF_8: 'utf8' },
      // O Google devolve bytes com sinal (-128 a 127).
      computeHmacSha256Signature: (t, s) => [
        ...new Int8Array(crypto.createHmac('sha256', s).update(t, 'utf8').digest())
      ]
    },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ setMimeType: () => t }) },
    Logger: { log() {} }
  });
  vm.runInContext(
    fs.readFileSync(new URL('../../docs/apps-script/correio.gs', import.meta.url), 'utf8'),
    ctx
  );
  const chamar = corpo => ctx.doPost({ postData: { contents: corpo } });
  return { enviados, chamar, fetch: async (_u, i) => new Response(chamar(i.body)) };
}

function montar(respostas = {}, o = {}) {
  const g = google(o.google);
  const chamadas = [];
  const pendentes = [];
  const logs = [];
  const h = createHandler({
    rpc: async (fn, args, sessao) => {
      chamadas.push({ fn, args, sessao });
      const r = respostas[fn];
      if (r instanceof Error) throw r;
      return r ?? null;
    },
    enviar: criarCorreio({ url: URL_OK, segredo: SEGREDO, fetch: o.fetch || g.fetch }),
    origem: async () => 'origem-1',
    depois: p => pendentes.push(p),
    site: 'https://siimob.com',
    log: m => logs.push(m)
  });
  const pedir = async (corpo, cab = {}) => {
    const r = await h(
      new Request('http://x', {
        method: 'POST',
        headers: { origin: 'https://siimob.com', ...cab },
        body: typeof corpo === 'string' ? corpo : JSON.stringify(corpo)
      })
    );
    return { status: r.status, h: r.headers, d: await r.json() };
  };
  return { pedir, h, g, chamadas, logs, fim: () => Promise.all(pendentes) };
}

const ACHOU = {
  enviar: true,
  token: TOKEN,
  email: 'ana@x.com',
  nome: 'Ana Souza',
  empresa: 'Imob',
  slug: 'imob'
};

test('esqueci a senha: resposta idêntica exista ou não a pessoa, e só quem existe recebe', async () => {
  const sim = montar({ a1_senha_pedir: ACHOU });
  const nao = montar({ a1_senha_pedir: { enviar: false, motivo: 'sem_email' } });
  const cai = montar({ a1_senha_pedir: new Error('banco fora') });
  const p = { acao: 'senha_pedir', empresa: 'imob', cpf: '111.111.111-11' };
  const [a, b, c] = [await sim.pedir(p), await nao.pedir(p), await cai.pedir(p)];
  assert.deepEqual([a.status, a.d], [200, { ok: true }]);
  assert.deepEqual([b.status, b.d], [a.status, a.d]);
  assert.deepEqual([c.status, c.d], [a.status, a.d]);
  await Promise.all([sim.fim(), nao.fim(), cai.fim()]);
  assert.equal(sim.g.enviados.length, 1);
  assert.equal(nao.g.enviados.length + cai.g.enviados.length, 0);
  assert.equal(sim.g.enviados[0].to, 'ana@x.com');
  assert.match(sim.g.enviados[0].body, new RegExp(`https://siimob\\.com/redefinir-senha#${TOKEN}`));
  assert.equal(sim.chamadas[0].args.p_origem, 'origem-1');
});

test('esqueci a senha: responde antes de o e-mail sair (a demora não conta quem é cliente)', async () => {
  let soltar;
  const m = montar(
    { a1_senha_pedir: ACHOU },
    { fetch: () => new Promise(ok => (soltar = () => ok(new Response('{"ok":true}')))) }
  );
  assert.deepEqual((await m.pedir({ acao: 'senha_pedir', empresa: 'imob', cpf: '1' })).d, { ok: true });
  while (!soltar) await new Promise(ok => setImmediate(ok));
  soltar();
  await m.fim();
});

test('o link e o código nunca voltam na resposta nem vão para o log', async () => {
  const m = montar(
    {
      a1_senha_pedir: ACHOU,
      a1_email_pedir: { ok: true, codigo: '123456', email: 'ana@x.com', nome: 'Ana', empresa: 'Imob' }
    },
    { fetch: async () => new Response('<html>erro</html>', { status: 200 }) }
  );
  const a = await m.pedir({ acao: 'senha_pedir', empresa: 'imob', cpf: '1' });
  const b = await m.pedir(
    { acao: 'email_pedir', email: 'ana@x.com', senha: 'x' },
    { 'x-session-token': 'tk' }
  );
  await m.fim();
  assert.deepEqual(b.d, { error: 'envio_falhou' });
  const tudo = JSON.stringify([a.d, b.d, m.logs]);
  assert.ok(!tudo.includes(TOKEN) && !tudo.includes('123456') && !tudo.includes('ana@x.com'));
  assert.equal(m.chamadas.find(c => c.fn === 'a1_email_registrar').args.p_erro, 'resposta_inesperada_200');
});

test('trocar a senha: repassa a recusa do banco e avisa a pessoa quando troca', async () => {
  const nao = montar({ a1_senha_trocar: { error: '2fa_codigo' } });
  assert.deepEqual((await nao.pedir({ acao: 'senha_trocar', token: TOKEN, senha: 'nova-senha' })).d, {
    error: '2fa_codigo'
  });
  const sim = montar({
    a1_senha_trocar: { ok: true, email: 'ana@x.com', nome: 'Ana', empresa: 'Imob', slug: 'imob' }
  });
  assert.deepEqual(
    (await sim.pedir({ acao: 'senha_trocar', token: TOKEN, senha: 'nova-senha', codigo: '1' })).d,
    {
      ok: true,
      empresa: 'imob'
    }
  );
  await sim.fim();
  assert.match(sim.g.enviados[0].subject, /senha foi trocada/);
  assert.deepEqual(sim.chamadas[0].args, { p_token: TOKEN, p_senha: 'nova-senha', p_codigo: '1' });
});

test('e-mail: a sessão vai para o banco, e o endereço antigo é avisado da troca', async () => {
  const m = montar({
    a1_email_pedir: { ok: true, codigo: '012345', email: 'novo@x.com', nome: 'Ana', empresa: 'Imob' },
    a1_email_confirmar: { ok: true, email: 'novo@x.com', antigo: 'velho@x.com', nome: 'Ana', empresa: 'Imob' }
  });
  const s = { 'x-session-token': 'tk-ana' };
  assert.deepEqual((await m.pedir({ acao: 'email_pedir', email: 'novo@x.com', senha: 'x' }, s)).d, {
    ok: true
  });
  assert.deepEqual((await m.pedir({ acao: 'email_confirmar', codigo: '012345' }, s)).d, {
    ok: true,
    email: 'novo@x.com'
  });
  await m.fim();
  assert.equal(m.chamadas[0].sessao, 'tk-ana');
  assert.deepEqual(
    m.g.enviados.map(e => e.to),
    ['novo@x.com', 'velho@x.com']
  );
  assert.match(m.g.enviados[0].body, /012345/);
});

test('pedido estranho é recusado', async () => {
  const m = montar();
  assert.equal((await m.pedir('isto não é json')).status, 400);
  assert.equal((await m.pedir({ acao: 'constructor' })).status, 400);
  assert.equal((await m.pedir('null')).status, 400);
  assert.equal((await m.pedir({ acao: 'senha_pedir', cpf: 'x'.repeat(5000) })).status, 413);
  assert.equal(
    (await m.pedir({ acao: 'email_pedir' }, { origin: 'https://golpe.com' })).h.get(
      'access-control-allow-origin'
    ),
    null
  );
  assert.equal(m.chamadas.length, 1);
  assert.equal((await m.h(new Request('http://x'))).status, 405);
  assert.equal(ipDe(new Headers({ 'cf-connecting-ip': '9.9.9.9', 'x-forwarded-for': '1.1.1.1' })), '9.9.9.9');
});

test('Apps Script: só envia o que vier assinado, na hora e uma vez', async () => {
  const g = google();
  const pedido = async (m, seg = SEGREDO) => {
    const corpo = JSON.stringify({
      em: Date.now(),
      id: 'n1',
      para: 'a@b.co',
      assunto: 'Olá ç',
      texto: 't',
      html: 'h',
      ...m
    });
    return JSON.stringify({ corpo, assinatura: await assinar(corpo, seg) });
  };
  const chama = async (...a) => JSON.parse(g.chamar(await pedido(...a)));
  assert.equal((await chama({}, 'x'.repeat(64))).erro, 'assinatura');
  assert.equal((await chama({ em: Date.now() - 6 * 60000 })).erro, 'vencido');
  assert.equal((await chama({ para: 'a@b.co,c@d.co' })).erro, 'destinatario');
  assert.equal(g.enviados.length, 0);
  const certo = await pedido({ id: 'n2' });
  assert.deepEqual(JSON.parse(g.chamar(certo)), { ok: true, restante: 99 });
  assert.equal(JSON.parse(g.chamar(certo)).erro, 'repetido');
  const mexido = JSON.parse(await pedido({ id: 'n3' }));
  mexido.corpo = mexido.corpo.replace('a@b.co', 'z@b.co');
  assert.equal(JSON.parse(g.chamar(JSON.stringify(mexido))).erro, 'assinatura');
  assert.match(JSON.parse(g.chamar('lixo')).erro, /^falha/);
  assert.equal(g.enviados.length, 1);
  const c = google({ cota: 0 });
  assert.equal(JSON.parse(c.chamar(await pedido({}))).erro, 'cota_do_dia');
  assert.equal(JSON.parse(google({ segredo: null }).chamar(certo)).erro, 'sem_segredo');
});

test('correio: sem configuração ou com endereço de fora do Google, não chama ninguém', async () => {
  let n = 0;
  const f = async () => (n++, new Response('{"ok":true}'));
  const m = { para: 'a@b.co', assunto: 'x', html: 'x', texto: 'x' };
  assert.equal((await criarCorreio({ url: '', segredo: SEGREDO, fetch: f })(m)).erro, 'nao_configurado');
  assert.equal(
    (await criarCorreio({ url: 'https://golpe.com/macros/s/x/exec', segredo: SEGREDO, fetch: f })(m)).erro,
    'nao_configurado'
  );
  assert.equal((await criarCorreio({ url: URL_OK, segredo: 'curto', fetch: f })(m)).erro, 'nao_configurado');
  assert.equal(n, 0);
  const cai = async () => {
    throw new TypeError('x');
  };
  assert.equal((await criarCorreio({ url: URL_OK, segredo: SEGREDO, fetch: cai })(m)).erro, 'rede');
});

test('cartas: nome e empresa não viram HTML', () => {
  const x = '<img/src=x>';
  for (const c of [
    cartaSenha({ nome: x, empresa: x, link: 'https://siimob.com/redefinir-senha#1' }),
    cartaCodigo({ nome: x, empresa: x, codigo: '1' }),
    cartaAviso({ nome: x, empresa: x, oQue: 'A senha foi trocada' })
  ])
    assert.ok(!c.html.includes('<img') && c.html.includes('&lt;img'));
});
