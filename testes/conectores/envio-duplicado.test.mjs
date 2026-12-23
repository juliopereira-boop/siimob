// A mesma mensagem não pode chegar duas vezes. Quando a Coexy demora, ninguém
// sabe se ela mandou: antes isso ia para a reserva (Evolution) e o cliente
// recebia duas. Aqui o fio inteiro, com a rota e o cliente de verdade.
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarCoexy } from '../../supabase/functions/atendimento-conectores/coexy.mjs';
import { enviarWhatsapp, ErroEnvio } from '../../supabase/functions/atendimento-conectores/rota.mjs';

const OFICIAL = {
  status: 'active',
  phone_number_id: '877101502158610',
  channel_token: 'tok_canal_segredo_123456',
  reserva_auto: true
};
const demora = () => {
  throw Object.assign(new Error('The operation timed out.'), { name: 'TimeoutError' });
};
const resposta = (status, corpo) => () => new Response(JSON.stringify(corpo), { status });
const saiu = resposta(200, { messages: [{ id: 'wamid.UNICA' }] });

/** respostas: o que a Coexy devolve em cada chamada, em ordem. */
function cenario(respostas) {
  const st = { coexy: [], evo: [] };
  const fila = [...respostas];
  const coexy = criarCoexy({
    chave: 'crt_pk_teste_000',
    fetch: async (url, init) => {
      st.coexy.push({
        url: String(url),
        corpo: typeof init.body === 'string' ? JSON.parse(init.body) : null
      });
      return fila.shift()();
    }
  });
  const evolution = {
    configurado: true,
    enviarTexto: async (...a) => (st.evo.push(a), { id: 'EVO' }),
    enviarMidia: async (...a) => (st.evo.push(a), { id: 'EVO' })
  };
  const mandar = (extra = {}) =>
    enviarWhatsapp(
      {
        coexy,
        evolution,
        oficial: OFICIAL,
        conexao: { estado: 'conectado', instancia: 'siimob-x' },
        uso: async () => ({ primeira_conexao_em: '2026-01-01T00:00:00Z' }),
        pausar: async () => {},
        falha: async () => {}
      },
      { numero: '5598981234567', tipo: 'resposta', janela: true, texto: 'oi', ...extra }
    );
  return { st, mandar };
}
const semConfirmacao = e =>
  e instanceof ErroEnvio && e.codigo === 'falha_oficial' && e.extra.motivo === 'sem_confirmacao';

test('a Coexy demorou, sem chave de envio: não vai para a reserva', async () => {
  const { st, mandar } = cenario([demora]);
  await assert.rejects(mandar(), semConfirmacao);
  assert.equal(st.evo.length, 0, 'a reserva mandaria a segunda mensagem');
  assert.equal(st.coexy.length, 1, 'sem chave, repetir também duplicaria');
});

test('com chave: pergunta de novo com a mesma chave e o mesmo corpo, e recebe o id da primeira', async () => {
  const { st, mandar } = cenario([demora, saiu]);
  const r = await mandar({ chave: 'central-1' });
  assert.deepEqual([r.canal, r.id], ['oficial', 'wamid.UNICA']);
  assert.equal(st.coexy[0].corpo.idempotency_key, 'central-1');
  assert.deepEqual(st.coexy[1].corpo, st.coexy[0].corpo, 'corpo diferente seria recusado pela Coexy');
  assert.equal(st.evo.length, 0);
});

test('com chave: a segunda resposta não prova que a primeira não saiu, então nada de reserva', async () => {
  for (const segunda of [
    demora,
    resposta(504, {}),
    resposta(409, { error: 'idempotency_in_progress' }),
    resposta(503, { code: 'CHANNEL_DISCONNECTED' }),
    () => {
      throw new Error('rede');
    }
  ]) {
    const { st, mandar } = cenario([demora, segunda]);
    await assert.rejects(mandar({ chave: 'k' }), semConfirmacao);
    assert.equal(st.evo.length, 0);
    assert.equal(st.coexy.length, 2);
  }
});

test('recusa clara e falta de conexão continuam indo para a reserva', async () => {
  for (const falha of [
    resposta(503, { code: 'CHANNEL_DISCONNECTED' }),
    () => {
      throw new Error('getaddrinfo ENOTFOUND');
    }
  ]) {
    const { st, mandar } = cenario([falha]);
    const r = await mandar({ chave: 'k' });
    assert.deepEqual([r.canal, r.reserva], ['evolution', true]);
    assert.equal(st.evo.length, 1);
  }
});

test('demora ao subir o anexo: nada foi mandado ainda, a reserva pode', async () => {
  const { st, mandar } = cenario([demora]);
  const r = await mandar({ chave: 'k', anexo: { dados: btoa('x'), mime: 'application/pdf', nome: 'a.pdf' } });
  assert.equal(r.canal, 'evolution');
  assert.match(st.coexy[0].url, /\/media$/);
});
