// O laço da fila da ELIA (supabase/functions/elia/fila.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { processarFila } from '../../supabase/functions/elia/fila.mjs';

const respira = () => new Promise(r => setImmediate(r));

test('roda alguns ao mesmo tempo, nunca mais que o combinado, e cada job uma vez', async () => {
  const fila = Array.from({ length: 20 }, (_, i) => i + 1);
  const feitos = [];
  let juntos = 0;
  let pico = 0;
  const n = await processarFila({
    paralelos: 3,
    primeiro: 'primeiro',
    pegar: async () => fila.shift(),
    executar: async j => {
      pico = Math.max(pico, ++juntos);
      await respira();
      feitos.push(j);
      juntos--;
    }
  });
  assert.equal(n, 21);
  assert.equal(new Set(feitos).size, 21);
  assert.equal(pico, 3);
});

test('um job com erro não para os outros', async () => {
  const fila = [1, 2, 3];
  const feitos = [];
  await processarFila({
    paralelos: 1,
    pegar: async () => fila.shift(),
    executar: async j => {
      if (j === 1) throw new Error('banco');
      feitos.push(j);
    }
  });
  assert.deepEqual(feitos, [2, 3]);
});

test('depois do prazo não pega job novo; e um job que volta sempre não prende o laço', async () => {
  let t = 0;
  const base = { pegar: async () => 'j', agora: () => t };
  const porPrazo = await processarFila({ ...base, paralelos: 1, prazo: 40, executar: async () => (t += 10) });
  assert.equal(porPrazo, 4);
  const porTeto = await processarFila({ ...base, paralelos: 1, maximo: 7, executar: async () => {} });
  assert.equal(porTeto, 7);
});

test('banco fora do ar ao ler a fila: termina sem erro', async () => {
  const n = await processarFila({
    pegar: async () => {
      throw new Error('fora');
    },
    executar: async () => {}
  });
  assert.equal(n, 0);
});
