// O quadro de leads (Andamento): conhecer, filtrar, cadastrar, temperatura, mover, visita, perda, locação.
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
  const JANELA = { de: '#modal-lead .modal', folga: 26 };
  const cartao = (p, nome) => p.locator('.lead-card', { hasText: nome }).first();
  const coluna = (p, nome) => p.locator('.k-col', { hasText: nome }).first();
  const lead = n => sql(`select demo.id('lead-${n}')`);
  // Arrastar com os eventos do próprio navegador, como o mouse faz.
  const arrastar = (p, nome, etapa) =>
    cartao(p, nome).dragTo(coluna(p, etapa).locator('.k-col-body'), { targetPosition: { x: 90, y: 60 } });

  sql('select demo.relogio_atendimento()');
  let p = await abrir('crm', { tela: TELA });
  await foto(p, 'conhecer-o-andamento-1', {
    marcas: [
      { em: '#pipe-sel', n: 1 },
      { em: '.k-col-header', n: 2 },
      { em: '.k-col-fin', n: 3 },
      { em: cartao(p, 'Caio Figueira'), n: 4 },
      { em: '[data-acao=openNewLead]', n: 5 }
    ]
  });
  await foto(p, 'conhecer-o-andamento-2', {
    de: [cartao(p, 'Vítor Paiva'), cartao(p, 'Fábio Quintela')],
    folga: 5
  });
  await foto(p, 'identificar-a-origem-do-lead-1', {
    de: [coluna(p, 'Lead recebido'), coluna(p, 'Contato feito')],
    folga: 8,
    marcas: [
      cartao(p, 'Murilo Antunes').locator('.canal-selo'),
      cartao(p, 'Murilo Antunes').locator('.chip.src')
    ]
  });
  await foto(p, 'entender-a-temperatura-do-lead-1', {
    de: [coluna(p, 'Contato feito'), coluna(p, 'Visita agendada')],
    folga: 8,
    marcas: [
      cartao(p, 'Caio Figueira').locator('.temp'),
      cartao(p, 'Júlia Sampaio').locator('.temp'),
      cartao(p, 'Elisa Rangel').locator('.temp')
    ]
  });
  await foto(p, 'falar-pelo-whatsapp-1', {
    de: [coluna(p, 'Contato feito'), coluna(p, 'Visita agendada')],
    folga: 8,
    marcas: [cartao(p, 'Caio Figueira').locator('.wa')]
  });
  await cartao(p, 'Caio Figueira').locator('.wa').click();
  await p.selectOption('#wa-modelo', { label: 'Primeiro contato' });
  await foto(p, 'falar-pelo-whatsapp-3', {
    de: '#modal-selo .modal',
    folga: 26,
    marcas: [
      { em: '#wa-modelo', n: 1 },
      { em: '#wa-texto', n: 2 },
      { em: '#ms-ok', n: 3 }
    ]
  });
  await p.locator('#modal-selo .modal-close').click();

  // Buscar e filtrar
  await p.fill('#lead-search', 'farol');
  await calmo(p, 600);
  await foto(p, 'buscar-e-filtrar-leads-1', {
    marcas: [
      { em: '#lead-search', n: 1 },
      { em: '.toolbar #lead-count', n: 2 }
    ]
  });
  await p.fill('#lead-search', '');
  await p.selectOption('#lead-src-filter', { label: 'Instagram' });
  await calmo(p, 500);
  await foto(p, 'buscar-e-filtrar-leads-2', { marcas: ['#lead-src-filter'] });
  await p.selectOption('#lead-src-filter', '');
  await p.selectOption('#lead-tag-filter', 'Primeiro imóvel');
  await calmo(p, 500);
  await foto(p, 'buscar-e-filtrar-leads-3', {
    marcas: ['#lead-tag-filter', cartao(p, 'Elisa Rangel').locator('.chip.tag').first()]
  });
  await p.selectOption('#lead-tag-filter', '');

  // Cadastrar
  await p.click('[data-acao=openNewLead]');
  await p.fill('#n-name', 'Teodoro Magalhães');
  await p.fill('#n-phone', '98 90000-4021');
  await p.fill('#n-email', 'teodoro@exemplo.com');
  await foto(p, 'cadastrar-um-lead-1', {
    de: '#modal-new .modal',
    folga: 26,
    marcas: [
      { em: campo('n-name'), n: 1 },
      { em: campo('n-phone'), n: 2 },
      { em: '#n-mais', n: 3 }
    ]
  });
  await p.click('#n-mais');
  await p.selectOption('#n-source', { label: 'Indicação' });
  await p.selectOption('#n-broker', { label: 'Camila Rocha' });
  await p.selectOption('#n-imob', { label: 'Horizonte Imobiliária' }).catch(() => {});
  await p.selectOption('#n-finalidade', { index: 1 });
  await p.selectOption('#n-tipo', { index: 1 });
  await p.fill('#n-bairro', 'Calhau');
  await p.evaluate(() => (document.querySelector('#modal-new .modal').scrollTop = 0));
  await foto(p, 'cadastrar-um-lead-2', {
    de: '#modal-new .modal',
    folga: 26,
    marcas: [
      { em: campo('n-source'), n: 1 },
      { em: campo('n-broker'), n: 2 }
    ]
  });
  await p.click('[data-acao=createLead]');
  await calmo(p, 900);
  await foto(p, 'cadastrar-um-lead-3', { marcas: [cartao(p, 'Teodoro Magalhães')] });

  // Mover: seletor da ficha e arrastar
  p = await abrir('crm', { tela: TELA });
  await foto(p, 'mover-um-lead-de-etapa-1', {
    marcas: [
      { em: cartao(p, 'Murilo Antunes'), n: 1 },
      { em: coluna(p, 'Contato feito').locator('.k-col-header'), n: 2 }
    ]
  });
  await arrastar(p, 'Murilo Antunes', 'Contato feito');
  await calmo(p, 700);
  await foto(p, 'mover-um-lead-de-etapa-2', { marcas: [cartao(p, 'Murilo Antunes')] });

  // Agendar visita ao arrastar para a etapa com selo Visita
  await arrastar(p, 'Caio Figueira', 'Visita agendada');
  await p.waitForSelector('#mv-data');
  const amanha = sql(`select current_date + 3`);
  await p.fill('#mv-data', amanha);
  await p.fill('#mv-ini', '10:30');
  await p.fill('#mv-fim', '11:30');
  await p.fill('#mv-obs', 'Quer ver o 3 quartos e a área de lazer.');
  await foto(p, 'agendar-uma-visita-1', {
    de: '#modal-selo .modal',
    folga: 26,
    marcas: [
      { em: campo('mv-data'), n: 1 },
      { em: campo('mv-ini'), n: 2 },
      { em: campo('mv-local'), n: 3 },
      { em: '#ms-ok', n: 4 }
    ]
  });
  await p.click('#ms-ok');
  await calmo(p, 900);
  await foto(p, 'agendar-uma-visita-2', { marcas: [cartao(p, 'Caio Figueira').locator('.chip.visita')] });
  p = await abrir('crm', { como: 'camila', tela: { width: 1480, height: 960 } });
  await p.click('[data-pop=agenda]');
  await calmo(p, 900);
  await p.click(`#sb-agenda-corpo button:text-is("${Number(amanha.slice(8))}")`);
  await calmo(p, 400);
  await foto(p, 'agendar-uma-visita-3', {
    de: ['[data-pop=agenda]', p.locator('#sb-agenda-corpo').locator('..')],
    folga: 14
  });

  // Perdido
  p = await abrir('crm', { tela: TELA });
  await cartao(p, 'Renan Aguiar').click();
  await p.waitForSelector('#ml-stage');
  await p.selectOption('#ml-stage', { label: 'Perdido' });
  await p.waitForSelector('#mp-motivo');
  await p.selectOption('#mp-motivo', { label: 'Não respondeu' });
  await p.fill('#mp-obs', 'Cinco tentativas em duas semanas, sem retorno.');
  await foto(p, 'marcar-ganho-ou-perdido-1', {
    de: '#modal-selo .modal',
    folga: 26,
    marcas: [
      { em: campo('mp-motivo'), n: 1 },
      { em: campo('mp-obs'), n: 2 },
      { em: '#ms-ok', n: 3 }
    ]
  });
  await p.click('#ms-ok');
  await calmo(p, 900);
  p = await abrir('crm?abrir=' + lead('Renan Aguiar'), { tela: TELA });
  await foto(p, 'marcar-ganho-ou-perdido-2', JANELA);
  p = await abrir('crm?abrir=' + lead('Gustavo Leal'), { tela: TELA });
  await p.selectOption('#ml-stage', { label: 'Ganho' });
  await calmo(p, 700);
  await p.locator('#modal-lead .modal-close').click();
  await p.evaluate(() => (document.querySelector('#kanban').scrollLeft = 1e4));
  await foto(p, 'marcar-ganho-ou-perdido-3', {
    marcas: [coluna(p, 'Ganho').locator('.k-col-header'), coluna(p, 'Perdido').locator('.k-col-header')]
  });

  // Locação
  p = await abrir('crm', { tela: TELA });
  await p.selectOption('#pipe-sel', { label: 'Locação' });
  await calmo(p, 600);
  await foto(p, 'usar-o-funil-de-locacao-1', { marcas: ['#pipe-sel'] });
});
