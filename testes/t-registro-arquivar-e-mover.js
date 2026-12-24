// Registro: arquivar tem volta, a trava do workflow vale, recusa não vira "ok".
//
// O QUE ACONTECIA
//   · Arquivar tirava o processo da tela e não havia onde encontrá-lo de novo.
//   · O cadeado do Workflow do Registro gravava, e esta tela não lia: o processo
//     ia para qualquer etapa. Quem NUNCA ligou o cadeado tem de continuar
//     movendo livre, e isso é provado aqui também.
//   · Mudar de etapa dizia "Etapa atualizada." mesmo com o banco recusando.
//   · Pendente e Vencido do ITBI não acendiam; CPF sem pontos ficava sem embaçar.
const { abrir, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const ETAPAS = [
  { id: 'r1', name: 'Recebido', color: '#3D5CC8', position: 1, is_initial: true, module_key: 'registro' },
  { id: 'r2', name: 'ITBI ' + XSS, color: '#3D5CC8', position: 2, module_key: 'registro' },
  { id: 'r3', name: 'Cartório', color: '#3D5CC8', position: 3, module_key: 'registro' }
];

function banco({ trava, recusa = false } = {}) {
  const caso = (id, extra) => ({
    id,
    tenant_id: 't1',
    module_key: 'registro',
    stage_id: 'r1',
    stage_name: 'Recebido',
    client_name: 'Cliente ' + id,
    client_cpf: '52998224725',
    development: 'Ipê',
    payload: {},
    archived: false,
    created_at: '2026-12-01T10:00:00Z',
    ...extra
  });
  const est = {
    escritas: [],
    recusa,
    casos: [
      caso('c1'),
      caso('c2', { development: 'Só dos ativos' }),
      caso('c9', { client_name: 'Guardado ' + XSS, archived: true, development: 'Só do arquivo' })
    ]
  };
  const antes = (url, metodo, corpo) => {
    const t = (url.match(/rest\/v1\/([a-z0-9_]+)/) || [])[1];
    if (metodo !== 'GET' && t) est.escritas.push({ t, metodo, url, corpo: corpo ? JSON.parse(corpo) : null });
    if (t === 'a1_stages') return ETAPAS;
    if (t === 'a1_stage_edges')
      return [
        { from_id: 'r1', to_id: 'r2' },
        { from_id: 'r2', to_id: 'r3' }
      ];
    if (t === 'a1_config' && /wf_lock_registro/.test(url))
      return trava === undefined ? [] : [{ key: 'wf_lock_registro', value: trava }];
    if (t !== 'a1_cases') return undefined;
    if (metodo === 'GET') {
      const arq = (url.match(/archived=eq\.(true|false)/) || [])[1];
      return est.casos.filter(c => arq === undefined || String(c.archived) === arq).map(c => ({ ...c }));
    }
    if (est.recusa) return { __status: 403, corpo: { message: 'row-level security' } };
    const id = (url.match(/[?&]id=eq\.([^&]+)/) || [])[1];
    Object.assign(
      est.casos.find(c => c.id === id),
      JSON.parse(corpo)
    );
    return [];
  };
  return { est, antes };
}
const moveu = est => est.escritas.filter(e => e.t === 'a1_cases' && e.corpo && e.corpo.stage_id);
const avisos = p => p.evaluate(() => document.getElementById('rg-toast').textContent);
const mover = async (p, id, etapa) => {
  await p.evaluate(i => window.openCase(i), id);
  await p.selectOption('#md-stage-sel', etapa);
  await p.waitForTimeout(300);
};
const arrastar = async (p, id, etapa) => {
  await p.evaluate(
    ([i, e]) => {
      const dt = new DataTransfer();
      const manda = (el, tipo) =>
        el.dispatchEvent(new DragEvent(tipo, { bubbles: true, cancelable: true, dataTransfer: dt }));
      manda(document.querySelector(`.k-card[data-id="${i}"]`), 'dragstart');
      manda(document.getElementById('col-' + e), 'drop');
    },
    [id, etapa]
  );
  await p.waitForTimeout(300);
};
const coluna = (p, id) =>
  p.evaluate(i => document.querySelector(`.k-card[data-id="${i}"]`)?.closest('.k-col-body')?.id, id);

(async () => {
  const todos = [];

  console.log('\nTrava: quem nunca ligou o cadeado move livre');
  for (const trava of [undefined, 'false']) {
    const { est, antes } = banco({ trava });
    const { b, p, erros } = await abrir('thecred/registro', { antes });
    await mover(p, 'c1', 'r3');
    checa(`trava ${trava}: pela ficha vai para etapa sem seta`, moveu(est).at(-1)?.corpo.stage_id === 'r3');
    await arrastar(p, 'c2', 'r3');
    checa(
      `trava ${trava}: arrastando também`,
      moveu(est).length === 2 && (await coluna(p, 'c2')) === 'col-r3',
      JSON.stringify(moveu(est).map(x => x.url))
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\nTrava ligada: só pelas setas');
  {
    const { est, antes } = banco({ trava: 'true' });
    const { b, p, erros } = await abrir('thecred/registro', { antes, semCsp: true });
    await mover(p, 'c1', 'r3');
    checa('pela ficha, sem seta não grava', moveu(est).length === 0, JSON.stringify(moveu(est)));
    checa('o seletor volta para a etapa real', (await p.inputValue('#md-stage-sel')) === 'r1');
    checa('o aviso diz para onde dá para ir', /bloqueado.*só é possível ir para: ITBI/.test(await avisos(p)));
    await arrastar(p, 'c2', 'r3');
    checa('arrastando, também não', moveu(est).length === 0 && (await coluna(p, 'c2')) === 'col-r1');
    await arrastar(p, 'c2', 'r2');
    checa('pela seta desenhada, vai', moveu(est).length === 1 && (await coluna(p, 'c2')) === 'col-r2');
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\nO banco recusa a mudança de etapa');
  {
    const { est, antes } = banco({ recusa: true });
    const { b, p, erros } = await abrir('thecred/registro', { antes });
    await mover(p, 'c1', 'r2');
    const t = await avisos(p);
    checa('não diz "Etapa atualizada."', !/atualizada/.test(t) && /não permite mudar a etapa/.test(t), t);
    checa('o cartão continua onde estava', (await coluna(p, 'c1')) === 'col-r1');
    checa('e nada entra no histórico', !est.escritas.some(e => e.t === 'a1_events'));
    todos.push(...erros.filter(e => !/403/.test(e)));
    await b.close();
  }

  console.log('\nArquivar tem volta');
  for (const [pagina, lista] of [
    ['thecred/registro', '#rg-kanban'],
    ['thecred/registro/listagem', '#rg-list-tbody']
  ]) {
    const { est, antes } = banco();
    const { b, p, erros } = await abrir(pagina, { antes, semCsp: true });
    const ver = () => p.locator(lista).textContent();
    checa(
      `${pagina}: começa sem o arquivado`,
      /Cliente c1/.test(await ver()) && !/Guardado/.test(await ver())
    );
    if (/listagem/.test(pagina) === false) {
      await p.selectOption('#rg-filter-empr', 'Só dos ativos');
      await p.waitForTimeout(100);
    }
    await p.locator('.rg-arquivados:visible').click();
    await p.waitForTimeout(400);
    checa(
      `${pagina}: Arquivados mostra só o guardado`,
      /Guardado/.test(await ver()) && !/Cliente c1/.test(await ver()),
      (await ver()).slice(0, 200)
    );
    checa(
      `${pagina}: o botão passa a voltar aos ativos`,
      /Ver ativos/.test(await p.locator('.rg-arquivados:visible').textContent())
    );
    await p.evaluate(() => window.openCase('c9'));
    checa(
      `${pagina}: a ficha oferece Desarquivar, não Arquivar`,
      (await p.isVisible('#md-desarquivar')) && !(await p.isVisible('#md-arquivar'))
    );
    est.recusa = true;
    await p.click('#md-desarquivar');
    await p.waitForTimeout(300);
    checa(`${pagina}: recusado, não diz que voltou`, !/Desarquivado/.test(await avisos(p)), await avisos(p));
    est.recusa = false;
    await p.click('#md-desarquivar');
    await p.waitForTimeout(300);
    checa(
      `${pagina}: desarquivar grava e tira da lista de arquivados`,
      est.casos.find(c => c.id === 'c9').archived === false && !/Guardado/.test(await ver())
    );
    await p.locator('.rg-arquivados:visible').click();
    await p.waitForTimeout(400);
    checa(
      `${pagina}: e ele volta para os ativos`,
      /Guardado/.test(await ver()) && /Cliente c1/.test(await ver())
    );
    await p.evaluate(() => window.openCase('c1'));
    await p.click('#md-arquivar');
    await p.waitForTimeout(300);
    checa(
      `${pagina}: o aviso de arquivar diz como trazer de volta`,
      /pelo botão Arquivados/.test(await avisos(p)),
      await avisos(p)
    );
    checa(`${pagina}: nenhuma carga de XSS executou`, (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros.filter(e => !/403/.test(e)));
    await b.close();
  }

  console.log('\nITBI destacado e CPF embaçado');
  {
    const { antes } = banco();
    const { b, p, erros } = await abrir('thecred/registro', { antes });
    checa(
      'quadro: CPF gravado só com números sai embaçado',
      (await p.locator('.kc-cpf .lgpd').count()) === 2
    );
    await p.evaluate(() => window.openCase('c1'));
    await p.click('.modal-tab[data-mtab="itbi"]');
    const cor = v =>
      p.locator(`.itbi-radio-btn[data-val="${v}"]`).evaluate(e => getComputedStyle(e).backgroundColor);
    const apagado = await cor('pendente');
    for (const v of ['pendente', 'pago', 'vencido']) {
      await p.click(`.itbi-radio-btn[data-val="${v}"]`);
      await p.waitForTimeout(350); // a cor muda com transição
      checa(`ITBI ${v}: o botão escolhido fica destacado`, (await cor(v)) !== apagado, await cor(v));
    }
    todos.push(...erros);
    await b.close();
    const l = await abrir('thecred/registro/listagem', { antes });
    checa('listagem: CPF também', (await l.p.locator('.tbl-cpf .lgpd').count()) === 2);
    checa('nada virou HTML (XSS)', (await l.p.evaluate(() => window.__XSS)) === 0);
    todos.push(...l.erros);
    await l.b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
