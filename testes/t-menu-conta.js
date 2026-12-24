// O menu da conta, no canto do cabeçalho.
//
// O que este arquivo prova:
//   - "Assinatura e faturas" aparece para o gestor que tem a assinatura
//     automática, mesmo EM DIA (antes a lista só abria pela faixa de atraso), e
//     abre as faturas também em tela que não carrega a tarja de cobrança;
//   - quem não pode abri-la não vê o item: sem assinatura, isento, parceiro
//     (que nem consulta);
//   - no celular, onde os ícones somem do topo, a agenda e os avisos continuam
//     no menu, com o número do sino, e nada passa da largura de 360 px;
//   - no computador esses dois não se repetem no menu;
//   - na agenda, o título comprido não passa por cima da hora.
const { abrir, checa, resumo } = require('./comum');
const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';

const EM_DIA = {
  visivel: true,
  isento: false,
  situacao: 'em_dia',
  dias_atraso: 0,
  valor: 1350,
  dia_vencimento: 10,
  faturas: [
    { vencimento: '2026-12-10', valor: 1350, situacao: 'paga', pago_em: '2026-12-09', link: '' },
    {
      vencimento: '2027-01-10',
      valor: 1350,
      situacao: 'aberta',
      link: 'https://www.asaas.com/i/pay_9',
      avulsa: true,
      descricao: 'Mensal ' + XSS
    }
  ]
};
const cobranca = (minha, chamadas) => url => {
  if (!/rpc\/a1_cob_minha/.test(url)) return undefined;
  chamadas.push(url);
  return minha;
};
const menu = async p => {
  await p.click('#sb-avatar');
  await p.waitForTimeout(400);
};
const celular = { width: 360, height: 740 };
const dentro = (p, sel) =>
  p.evaluate(s => {
    const r = document.querySelector(s).getBoundingClientRect();
    return r.left >= 0 && r.right <= window.innerWidth && r.width > 200 && r.top > 0;
  }, sel);

(async () => {
  const todos = [];

  console.log('== Assinatura e faturas ==');
  // o Repasse carrega a tarja de cobrança; o Financeiro, não
  for (const [pag, modulos] of [
    ['repasse.html', []],
    ['thecred/financeiro', ['financeiro']]
  ]) {
    const chamadas = [];
    const { b, p, erros } = await abrir(pag, { modulos, antes: cobranca(EM_DIA, chamadas) });
    checa(`${pag}: em dia, sem faixa nenhuma`, !(await p.$('#a1-cobranca')));
    await menu(p);
    checa(`${pag}: o item aparece no menu`, await p.isVisible('#sb-menu-assinatura'));
    await p.click('#sb-menu-assinatura');
    await p.waitForTimeout(300);
    const t = await p.textContent('#a1-cob-assinatura');
    checa(
      `${pag}: abre as faturas, com o botão de pagar a que está em aberto`,
      /Assinatura SIIMOB/.test(t) &&
        /10\/01\/2027/.test(t) &&
        (await p.getAttribute('#a1-cob-assinatura a.a1-cob-pagar', 'href')) ===
          'https://www.asaas.com/i/pay_9',
      t.slice(0, 200)
    );
    checa(`${pag}: o menu fecha ao abrir`, !(await p.$('.sb-pop')));
    await p.click('#a1-cob-assinatura [data-cob-fechar]');
    const antes = chamadas.length;
    await menu(p);
    checa(
      `${pag}: abrir o menu de novo não pergunta outra vez ao banco`,
      chamadas.length === antes && (await p.isVisible('#sb-menu-assinatura'))
    );
    checa(`${pag}: nenhum XSS`, (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }
  for (const [nome, minha] of [
    ['sem assinatura automática', { visivel: false }],
    ['cliente isento', { ...EM_DIA, isento: true }]
  ]) {
    const { b, p, erros } = await abrir('geral.html', { antes: cobranca(minha, []) });
    await menu(p);
    checa(
      `${nome}: o item não aparece`,
      (await p.isVisible('.sb-pop')) && (await p.isHidden('#sb-menu-assinatura'))
    );
    todos.push(...erros);
    await b.close();
  }
  {
    const chamadas = [];
    const { b, p, erros } = await abrir('repasse.html', {
      antes: cobranca(EM_DIA, chamadas),
      usuario: { id: 'pa1', tenant_id: 't1', name: 'Ana', role: 'partner', type: 'corretor', cpf: '1' }
    });
    await menu(p);
    checa(
      'parceiro: nem o item, nem a consulta',
      (await p.isVisible('.sb-pop')) && !(await p.$('#sb-menu-assinatura')) && chamadas.length === 0
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== Celular (360 px) ==');
  {
    const { b, p, erros } = await abrir('geral.html', { viewport: celular });
    checa('os ícones não cabem no topo', !(await p.isVisible('.sb-cromo-dir .sb-icone')));
    checa(
      'a página não passa da largura',
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    );
    const n = await p.evaluate(() => (document.getElementById('sb-avisos-n').textContent = '3'));
    await menu(p);
    checa('o menu cabe na tela', await dentro(p, '.sb-pop'));
    checa(
      'o menu traz os avisos com o número do sino',
      (await p.isVisible('.sb-pop [data-acao="a1AvisosAbrir"]')) &&
        (await p.textContent('.sb-pop .sb-menu-n')) === n
    );
    await p.click('.sb-pop [data-acao="a1AvisosAbrir"]');
    await p.waitForTimeout(500);
    checa(
      'os avisos abrem, dentro da tela',
      !!(await p.$('#sb-avisos-corpo')) && (await dentro(p, '.sb-pop'))
    );
    await p.click('.sb-pop [data-acao="a1PopFechar"]');
    await menu(p);
    await p.click('.sb-pop [data-acao="a1AgendaAbrir"]');
    await p.waitForTimeout(600);
    checa(
      'a agenda abre, dentro da tela e com o calendário',
      !!(await p.$('.sb-pop .sb-cal')) && (await dentro(p, '.sb-pop'))
    );
    checa(
      'e a página continua sem passar da largura',
      await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)
    );
    checa(
      'na agenda, o título comprido não passa por cima da hora',
      await p.evaluate(() => {
        const t = document.querySelector('#sb-agenda-corpo .sb-item-t');
        const h = t.closest('.sb-item').querySelector('.sb-item-q');
        t.textContent = 'Reunião com a construtora sobre o repasse das unidades do bloco B';
        return t.getBoundingClientRect().right <= h.getBoundingClientRect().left;
      })
    );
    checa('nenhum XSS', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== Computador ==');
  {
    const { b, p, erros } = await abrir('geral.html');
    checa('os ícones estão no topo', await p.isVisible('.sb-cromo-dir [data-pop="agenda"]'));
    await menu(p);
    checa(
      'e não se repetem no menu',
      !(await p.isVisible('.sb-pop [data-acao="a1AgendaAbrir"]')) &&
        !(await p.isVisible('.sb-pop [data-acao="a1AvisosAbrir"]'))
    );

    console.log('\n== Agenda do mês, na Visão geral ==');
    await p.keyboard.press('Escape');
    const dia = await p.evaluate(() => new Date().getDate());
    await p.click(`[data-acao="selecionarDiaAgenda"][data-dia="${dia}"]`);
    await p.waitForTimeout(300);
    const subs = await p.$$eval('.cal-dia-evento-sub', l => l.map(x => x.textContent.trim()));
    checa(
      'o tipo aparece uma vez só',
      subs.some(s => /^Compromisso · Residencial das Flores/.test(s)) &&
        !subs.some(s => /(Compromisso|Tarefa|Visita) · \1/.test(s)),
      JSON.stringify(subs)
    );
    const folga = await p.evaluate(() => {
      const h = document.querySelector('.cal-dia-evento-hora');
      const t = h.parentElement.querySelector('.cal-dia-evento-titulo');
      t.textContent = 'reuniao_com_a_construtora_sobre_o_repasse_das_unidades_do_bloco_B_e_das_garagens';
      const f = document.createRange();
      f.selectNodeContents(t);
      return h.getBoundingClientRect().left - f.getBoundingClientRect().right;
    });
    checa('título comprido guarda distância da hora', folga >= 10, String(folga));
    checa('nenhum XSS', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
