// O histórico e a presença são GRAVADOS.
//
// O DEFEITO
// Repasse e CRM mandavam a1_events e a1_stage_history sem o tenant_id. A coluna
// não tinha valor padrão, a política do banco recusava com 401 e a tela ignorava a
// resposta: em produção, nenhuma movimentação feita por ali ficou registrada. O
// batimento de presença tinha a mesma falta. O dublê dos testes aceitava tudo;
// agora ele recusa como o banco (testes/fake.js), e aqui se confere que nada volta
// recusado.
const { abrir, checa, resumo } = require('./comum');
const { lerFonte } = require('./fonte');

function ouvir(p) {
  const r = { ok: [], recusados: [] };
  p.on('response', x => {
    if (x.request().method() !== 'POST') return;
    const t = /\/rest\/v1\/(a1_events|a1_stage_history|a1_presence)/.exec(x.url());
    if (t) r[x.status() < 300 ? 'ok' : 'recusados'].push({ t: t[1], c: x.request().postData() });
  });
  return r;
}

(async () => {
  console.log('== O DUBLÊ RECUSA COMO O BANCO ==');
  const { responder } = require('./fake');
  const base = 'https://x.supabase.co/rest/v1/a1_events';
  checa('sem tenant_id, 401', responder(base, 'POST', '{"case_id":"c1"}', {}).__status === 401);
  checa('com tenant_id, passa', !responder(base, 'POST', '{"case_id":"c1","tenant_id":"t1"}', {}).__status);

  console.log('\n== REPASSE: MOVER UM PROCESSO ==');
  {
    const { b, p, erros } = await abrir('andamento.html');
    const r = ouvir(p);
    await p.evaluate(() => {
      const cartao = document.querySelector('.k-col-body .k-card');
      const daqui = cartao.closest('.k-col-body');
      const alvo = [...document.querySelectorAll('.k-col-body')].find(x => x !== daqui);
      const dt = new DataTransfer();
      cartao.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      alvo.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
    });
    await p.waitForTimeout(1200);
    checa(
      'a passagem de etapa entra no histórico',
      r.ok.some(x => x.t === 'a1_stage_history')
    );
    checa('nada foi recusado', r.recusados.length === 0, JSON.stringify(r.recusados));
    checa('sem erro de JS', erros.length === 0, erros[0]);
    await b.close();
  }

  console.log('\n== CRM: MUDANÇA DE ETAPA ==');
  {
    let recusar = false;
    const { b, p, erros } = await abrir('crm.html', {
      modulos: ['crm'],
      antes: (url, m) =>
        recusar && m === 'PATCH' && url.includes('/a1_cases')
          ? { __status: 403, corpo: { message: 'nao' } }
          : undefined
    });
    const r = ouvir(p);
    const id = await p.evaluate(() => (document.querySelector('.lead-card') || { dataset: {} }).dataset.id);
    checa('há lead na tela (senão a prova é vazia)', !!id);
    const outra = await p.evaluate(i => {
      const daqui = document.querySelector(`.lead-card[data-id="${i}"]`).closest('.k-col-body').dataset.stage;
      return [...document.querySelectorAll('.k-col-body')]
        .map(x => x.dataset.stage)
        .find(s => s !== daqui && !G.stages.find(e => e.id === s).selo);
    }, id);
    const arrastar = () =>
      p.evaluate(
        ([i, s]) => {
          const dt = new DataTransfer();
          document
            .querySelector(`.lead-card[data-id="${i}"]`)
            .dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
          document
            .querySelector(`.k-col-body[data-stage="${s}"]`)
            .dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: dt }));
        },
        [id, outra]
      );
    const etapa = () => p.evaluate(i => G.leads.find(l => l.id === i).stage_id, id);
    const antes = await etapa();

    recusar = true;
    await arrastar();
    await p.waitForTimeout(700);
    checa('mudança recusada: o lead volta para a etapa dele', (await etapa()) === antes);
    checa('e o histórico não conta o que não aconteceu', r.ok.length === 0 && r.recusados.length === 0);

    recusar = false;
    await arrastar();
    await p.waitForTimeout(900);
    checa('mudança aceita: o lead muda', (await etapa()) === outra);
    checa(
      'e entra no histórico',
      r.ok.some(x => x.t !== 'a1_presence')
    );
    checa('nada foi recusado', r.recusados.length === 0, JSON.stringify(r.recusados));
    checa('sem erro de JS', erros.filter(e => !/403/.test(e)).length === 0, erros[0]);
    await b.close();
  }

  console.log('\n== PRESENÇA ==');
  {
    const { b, p } = await abrir('repasse.html');
    const r = ouvir(p);
    const pedidos = [];
    // Espera a rede assentar, e não um tempo fixo: uma batida são dois pedidos em
    // sequência, e em máquina lenta o segundo chegava depois da contagem.
    let emVoo = 0,
      ultimo = Date.now();
    const anda = n => () => {
      emVoo += n;
      ultimo = Date.now();
    };
    p.on('request', anda(1));
    p.on('requestfinished', anda(-1));
    p.on('requestfailed', anda(-1));
    const assentar = async () => {
      const limite = Date.now() + 8000;
      ultimo = Date.now();
      while ((emVoo > 0 || Date.now() - ultimo < 250) && Date.now() < limite)
        await new Promise(ok => setTimeout(ok, 25));
    };
    p.on('request', x => pedidos.push(x.url()));
    // O relógio de verdade espera 50 s por ciclo; o do teste anda sozinho.
    await p.clock.install();
    await p.reload({ waitUntil: 'load' });
    await assentar();
    await p.clock.runFor(3000);
    await assentar();
    checa(
      'a primeira batida grava a presença',
      r.ok.some(x => x.t === 'a1_presence')
    );
    checa('e o banco aceita', r.recusados.length === 0, JSON.stringify(r.recusados));
    const conta = nome => pedidos.filter(u => u.includes(nome)).length;
    for (let i = 0; i < 5; i++) {
      await p.clock.runFor(50_000);
      await assentar();
    }
    checa('depois de quatro minutos ainda bate (antes parava em dois e meio)', conta('a1_presence') >= 5);

    await p.evaluate(() =>
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true })
    );
    const pr = conta('a1_presence'),
      to = conta('a1_touch_session'),
      ma = conta('a1_manutencao_estado');
    await p.clock.runFor(100_000);
    await assentar();
    checa('aba escondida continua segurando a sessão', conta('a1_touch_session') > to);
    checa(
      'e não gasta presença nem manutenção',
      conta('a1_presence') === pr && conta('a1_manutencao_estado') === ma
    );
    await b.close();
  }

  console.log('\n== NENHUM INSERT SEM TENANT ==');
  for (const f of ['repasse', 'crm', 'registro']) {
    const s = lerFonte(`src/pages/${f}/main.js`);
    const partes = s.split(/rest\('a1_(?:events|stage_history)'\)/).slice(1);
    const sem = partes.filter(x => /^,\s*\{\s*method: 'POST'/.test(x) && !/tenant_id/.test(x.slice(0, 420)));
    checa(`${f}: todos levam o tenant_id`, sem.length === 0, sem.map(x => x.slice(0, 160)).join('\n'));
  }
  process.exit(resumo([]) ? 1 : 0);
})();
