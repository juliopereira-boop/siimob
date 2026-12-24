// assinaturas/index.ts: a sessão chega ao banco, o erro do banco vira código
// e o arquivo sai da pasta certa. A lógica está em assinaturas.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { carregarFuncao, ok } from './apoio-funcao.mjs';

const chamadas = [];
let resposta = () => ok([]);
const tratar = await carregarFuncao(
  'assinaturas',
  { SUPABASE_URL: 'https://p.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'srv' },
  async (url, init) => {
    chamadas.push({ url, init });
    return resposta(url, init);
  }
);
const pedir = corpo =>
  tratar(
    new Request('https://p.supabase.co/functions/v1/assinaturas', {
      method: 'POST',
      headers: { origin: 'https://siimob.com', 'x-session-token': 'tk' },
      body: JSON.stringify(corpo)
    })
  );

test('a sessão de quem está na tela vai junto com a chave de serviço', async () => {
  const r = await pedir({ acao: 'estado' });
  assert.deepEqual(await r.json(), { contas: [], docusign: false });
  const h = new Headers(chamadas[0].init.headers);
  assert.equal(chamadas[0].url.pathname, '/rest/v1/rpc/a1_assinatura_contas');
  assert.deepEqual([h.get('x-session-token'), h.get('authorization')], ['tk', 'Bearer srv']);
});
test('raise do banco chega à tela; outro erro do banco não', async () => {
  resposta = () => ok({ code: 'P0001', message: 'ja_em_assinatura' }, 400);
  assert.deepEqual(await (await pedir({ acao: 'enviar', provedor: 'zapsign' })).json(), {
    erro: 'ja_em_assinatura',
    detalhe: ''
  });
  resposta = () => ok({ code: '42P01', message: 'relation secreta does not exist' }, 404);
  const r = await pedir({ acao: 'enviar', provedor: 'zapsign' });
  assert.equal(r.status, 500);
  assert.deepEqual(await r.json(), { erro: 'falha_interna' });
});
test('o arquivo é lido do bucket dos processos, com o caminho escapado', async () => {
  chamadas.length = 0;
  const id = '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d';
  resposta = url => {
    if (url.pathname.endsWith('a1_assinatura_criar')) return ok({ id });
    if (url.pathname.endsWith('a1_assinatura_ler'))
      return ok({ id, arquivo: 't/comercial/x/1 ç.pdf', pessoas: [] });
    if (url.pathname.startsWith('/storage/')) return new Response('nada', { status: 404 });
    return ok({});
  };
  assert.equal(
    (await (await pedir({ acao: 'enviar', provedor: 'zapsign' })).json()).erro,
    'arquivo_indisponivel'
  );
  assert.ok(
    chamadas.some(c => c.url.pathname === '/storage/v1/object/case-documents/t/comercial/x/1%20%C3%A7.pdf')
  );
});
