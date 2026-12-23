// O que vale para todas as Edge Functions: o index.ts carrega e liga o
// handler, e nenhuma chamada de rede fica sem prazo (uma resposta que não vem
// prendia a função até o limite da plataforma).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { carregarFuncao, ok } from './apoio-funcao.mjs';
import { criarTratador } from '../../supabase/functions/sa-proxy/nucleo.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../supabase/functions');
const funcoes = fs.readdirSync(raiz).filter(d => fs.existsSync(path.join(raiz, d, 'index.ts')));

test('toda função carrega e registra o atendimento', async () => {
  assert.ok(funcoes.length >= 11);
  for (const f of funcoes) {
    const h = await carregarFuncao(
      f,
      { SUPABASE_URL: 'https://proj.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'chave' },
      () => ok([])
    );
    assert.equal(typeof h, 'function', f);
  }
});

test('todo fetch tem prazo', () => {
  const sem = [];
  for (const f of funcoes)
    for (const arq of fs.readdirSync(path.join(raiz, f))) {
      const txt = fs.readFileSync(path.join(raiz, f, arq), 'utf8');
      for (const m of txt.matchAll(/\b(?:fetch|fetcher|buscar|request|await f(?=\((?:url|`)))\(/g)) {
        // do parêntese até ele fechar
        let i = m.index + m[0].length;
        for (let n = 1; n && i < txt.length; i++) n += txt[i] === '(' ? 1 : txt[i] === ')' ? -1 : 0;
        const chamada = txt.slice(m.index, i);
        const declaracao = /(function|async)\s+$/.test(txt.slice(0, m.index));
        // google.ts e forms.mjs põem o prazo dentro da função "request"/"metaGet"
        const interna = f === 'elia' && arq === 'google.ts' && m[0] === 'request(';
        if (!declaracao && !interna && !/signal/.test(chamada))
          sem.push(`${f}/${arq}: ${chamada.slice(0, 60)}`);
      }
    }
  assert.deepEqual(sem, []);
});

test('sa-proxy: prazo em toda chamada, maior para arquivo', async () => {
  const prazos = [];
  const original = AbortSignal.timeout;
  AbortSignal.timeout = ms => (prazos.push(ms), original.call(AbortSignal, 1000));
  try {
    const h = criarTratador({
      url: 'https://proj.supabase.co',
      chave: 'k',
      fetch: async (u, init) => {
        assert.ok(init.signal, String(u));
        return ok(String(u).includes('/rpc/a1_sa_sessao_valida') ? true : []);
      }
    });
    for (const rota of ['/rest/v1/a1_tenants', '/storage/v1/object/x/y'])
      await h(
        new Request('https://x/functions/v1/sa-proxy' + rota, { headers: { 'x-sa-sessao': 'a'.repeat(64) } })
      );
  } finally {
    AbortSignal.timeout = original;
  }
  assert.deepEqual(prazos, [15000, 60000, 140000]);
});
