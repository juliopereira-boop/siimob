// Listagem, exportação, Dashboard e a visão de quem é corretor.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
const { palco } = require('../../ferramentas/palco');

// O campo com o rótulo junto.
const campo = id => `.fg:has(> #${id})`;

palco('leads', async ({ abrir, foto: tirar, calmo, sql }) => {
  // O mouse sai de cima do que foi clicado antes da foto.
  const foto = async (p, ...resto) => {
    await p.mouse.move(700, 3);
    const opc = resto[1] || {};
    // Tela inteira sai mais baixa: mostra o começo do quadro e o arquivo fica leve.
    const antes = p.viewportSize();
    const inteira = !opc.de && !opc.altura;
    if (inteira) await p.setViewportSize({ width: antes.width, height: 650 });
    await tirar(p, ...resto);
    if (inteira) await p.setViewportSize(antes);
  };
  const TELA = { width: 1480, height: 800 };
  sql('select demo.relogio_atendimento()');
  let p = await abrir('crm/listagem', { tela: TELA });
  await foto(p, 'usar-a-listagem-de-leads-1', {
    marcas: [
      { em: '#ll-busca', n: 1 },
      { em: '#ll-etapa', n: 2 },
      { em: '#ll-origem', n: 3 },
      { em: '#ll-corretor', n: 4 },
      { em: '#ll-temp', n: 5 },
      { em: '#ll-tag', n: 6 }
    ]
  });
  await p.click('#tab-lista th:has-text("Valor")');
  await calmo(p, 300);
  await foto(p, 'usar-a-listagem-de-leads-2', { marcas: ['#tab-lista th:has-text("Valor")'] });
  await p.selectOption('#ll-corretor', { label: 'Camila Rocha' });
  await calmo(p, 400);
  await foto(p, 'exportar-leads-1', {
    marcas: [
      { em: '#ll-corretor', n: 1 },
      { em: '[data-acao=exportarLeads]', n: 2 }
    ]
  });

  p = await abrir('crm/dashboard', { tela: { width: 1480, height: 860 } });
  await foto(p, 'ler-o-dashboard-de-leads-1', {
    altura: 850,
    marcas: ['[data-acao=dashPeriodo]:has-text("30 dias")']
  });
  const cartao = t => p.locator('.sb-card', { has: p.locator('.sb-card-tit', { hasText: t }) }).first();
  await cartao('Primeiro contato').scrollIntoViewIfNeeded();
  await calmo(p, 300);
  await cartao(/^Corretores/).evaluate(e => e.scrollIntoView({ block: 'center' }));
  await calmo(p, 300);
  await foto(p, 'ler-o-dashboard-de-leads-2', { de: [cartao(/^Corretores/), cartao(/^Origens/)], folga: 12 });
  await p.locator('#dash-motivos').evaluate(e => e.scrollIntoView({ block: 'center' }));
  await calmo(p, 300);
  await foto(p, 'ler-o-dashboard-de-leads-4', { de: '#dash-motivos', folga: 12 });
  await cartao('Primeiro contato').evaluate(e => e.scrollIntoView({ block: 'center' }));
  await calmo(p, 300);
  await foto(p, 'ler-o-dashboard-de-leads-3', { de: cartao('Primeiro contato'), folga: 12 });

  // O corretor
  p = await abrir('crm', { como: 'camila', tela: TELA });
  await foto(p, 'saber-quem-ve-cada-lead-1');
  await foto(p, 'atender-no-prazo-1', {
    de: [p.locator('.k-col').nth(0), p.locator('.k-col').nth(1)],
    folga: 10,
    marcas: [p.locator('.lead-card', { hasText: 'Samuel Coutinho' }).getByText('para atender').locator('..')]
  });
  await p.locator('.lead-card', { hasText: 'Samuel Coutinho' }).click();
  await calmo(p, 400);
  await p.click('#modal-lead .modal-tab[data-mt=hist]');
  await p.selectOption('#i-type', { label: 'Ligação' });
  await p.fill('#i-desc', 'Atendeu. Procura 2 quartos e quer visitar no sábado.');
  await foto(p, 'atender-no-prazo-2', {
    de: '#modal-lead .modal',
    folga: 26,
    marcas: [
      { em: campo('i-type'), n: 1 },
      { em: campo('i-desc'), n: 2 },
      { em: '[data-acao=addInteraction]', n: 3 }
    ]
  });
  await p.click('[data-acao=addInteraction]');
  await calmo(p, 900);
  await p.locator('#modal-lead .modal-close').click();
  p = await abrir('crm', { como: 'camila', tela: TELA });
  await foto(p, 'atender-no-prazo-3', {
    de: [p.locator('.k-col').nth(0), p.locator('.k-col').nth(1)],
    folga: 10
  });
  p = await abrir('crm?abrir=' + sql(`select demo.id('lead-Caio Figueira')`), { como: 'camila', tela: TELA });
  await foto(p, 'saber-quem-ve-cada-lead-2', {
    de: '#modal-lead .modal',
    folga: 26,
    marcas: [campo('e-broker'), campo('e-imob')]
  });
});
