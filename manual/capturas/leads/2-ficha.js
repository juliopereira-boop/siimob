// A ficha do lead: todas as abas, transferir, pré-análise e arquivar.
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
  const lead = n => sql(`select demo.id('lead-${n}')`);
  const ficha = (n, opc = {}) => abrir('crm?abrir=' + lead(n), { tela: TELA, ...opc });
  const J = m => ({ de: '#modal-lead .modal', folga: 26, marcas: m });
  const aba = async (p, t) => {
    await p.click(`#modal-lead .modal-tab[data-mt=${t}]`);
    await calmo(p, 300);
  };
  const salvar = '#modal-lead .modal-foot .btn-primary';

  // Dados
  let p = await ficha('Caio Figueira');
  await foto(
    p,
    'atualizar-a-ficha-do-lead-1',
    J([
      { em: '#ml-sub', n: 1 },
      { em: '#ml-stage', n: 2 },
      { em: '#modal-lead .modal-tab[data-mt=dados]', n: 3 }
    ])
  );
  await p.fill('#e-interest', 'Residencial Farol');
  await p.fill('#e-value', '312000');
  await p.fill('#e-obs', 'Prefere andar alto. Mudança prevista para o meio do ano.');
  await foto(
    p,
    'atualizar-a-ficha-do-lead-2',
    J([
      { em: campo('e-interest'), n: 1 },
      { em: campo('e-value'), n: 2 },
      { em: salvar, n: 3 }
    ])
  );
  await p.click(salvar);
  await calmo(p, 600);

  // Tags
  p = await ficha('Caio Figueira');
  await p.locator('#e-tags .tag-op', { hasText: 'Urgente' }).click();
  await p.locator('#e-tags').evaluate(e => e.scrollIntoView({ block: 'center' }));
  await foto(
    p,
    'atualizar-a-ficha-do-lead-3',
    J([
      { em: '#e-tags', n: 1 },
      { em: salvar, n: 2 }
    ])
  );

  // Qualificação
  p = await ficha('Elisa Rangel');
  await aba(p, 'qual');
  await p.selectOption('#q-finalidade', { label: 'Moradia' });
  await p.selectOption('#q-tipo', { label: 'Apartamento' });
  await p.selectOption('#q-dorms', { index: 2 }).catch(() => p.fill('#q-dorms', '2'));
  await p.fill('#q-bairro', 'Araçagi');
  await p.fill('#q-preco-min', '180000');
  await p.fill('#q-preco-max', '230000');
  await p
    .locator('#q-fgts')
    .check()
    .catch(() => p.selectOption('#q-fgts', { index: 1 }));
  await foto(
    p,
    'qualificar-um-lead-1',
    J([
      { em: '#modal-lead .modal-tab[data-mt=qual]', n: 1 },
      { em: salvar, n: 2 }
    ])
  );
  await p.click(salvar);
  await calmo(p, 900);
  await foto(p, 'qualificar-um-lead-2', J(['#ml-sub']));

  // Proposta
  p = await ficha('Vítor Paiva');
  await aba(p, 'prop');
  await p.fill('#p-valor', '279000');
  await p.selectOption('#p-forma', { label: 'FGTS + Financiamento' });
  await p.fill('#p-validade', sql(`select current_date + 7`));
  await p.selectOption('#p-status', { label: 'Enviada' });
  await p.fill('#p-obs', 'Entrada em 3 parcelas.');
  await foto(
    p,
    'registrar-uma-proposta-1',
    J([
      { em: campo('p-valor'), n: 1 },
      { em: campo('p-forma'), n: 2 },
      { em: campo('p-status'), n: 3 },
      { em: '[data-acao=saveProposta]', n: 4 }
    ])
  );
  await p.click('[data-acao=saveProposta]');
  await calmo(p, 700);
  await aba(p, 'hist');
  await foto(p, 'registrar-uma-proposta-2', J([]));

  // Tarefa
  p = await ficha('Elisa Rangel');
  await aba(p, 'tarefa');
  await p.fill('#t-desc', 'Enviar a simulação do financiamento');
  await p.fill('#t-date', sql(`select current_date + 1`));
  await foto(
    p,
    'criar-uma-tarefa-1',
    J([
      { em: campo('t-desc'), n: 1 },
      { em: campo('t-date'), n: 2 },
      { em: '[data-acao=saveTask]', n: 3 }
    ])
  );
  await p.click('[data-acao=saveTask]');
  await calmo(p, 800);
  await foto(p, 'criar-uma-tarefa-2', J(['[data-acao=clearTask]']));
  await p.locator('#modal-lead .modal-close').click();
  await calmo(p, 300);
  await foto(p, 'criar-uma-tarefa-3', {
    marcas: [
      p.locator('.lead-card', { hasText: 'Elisa Rangel' }).locator('.chip.task'),
      p.locator('.lead-card', { hasText: 'Priscila Nunes' }).locator('.chip.task')
    ]
  });

  // Histórico
  p = await ficha('Fábio Quintela');
  await aba(p, 'hist');
  await p.selectOption('#i-type', { label: 'Ligação' });
  await p.fill('#i-desc', 'Aceitou a entrada em 3 vezes. Vai mandar os documentos amanhã.');
  await foto(
    p,
    'registrar-contato-e-ver-o-historico-1',
    J([
      { em: campo('i-type'), n: 1 },
      { em: campo('i-desc'), n: 2 },
      { em: '[data-acao=addInteraction]', n: 3 }
    ])
  );
  await p.click('[data-acao=addInteraction]');
  await calmo(p, 700);
  await foto(p, 'registrar-contato-e-ver-o-historico-2', J([p.getByText('Aceitou a entrada em 3 vezes')]));

  // WhatsApp da ficha
  p = await ficha('Júlia Sampaio');
  await foto(p, 'falar-pelo-whatsapp-2', J(['[data-acao=waLead]']));

  // Transferir
  p = await ficha('Júlia Sampaio');
  await p.selectOption('#e-broker', { label: 'Larissa Mendes' });
  await p.selectOption('#e-imob', { label: 'Casa Forte Negócios' });
  await foto(
    p,
    'transferir-um-lead-1',
    J([
      { em: campo('e-broker'), n: 1 },
      { em: campo('e-imob'), n: 2 },
      { em: salvar, n: 3 }
    ])
  );
  await p.click(salvar);
  await calmo(p, 900);
  if (!(await p.locator('#modal-lead').evaluate(e => e.classList.contains('hidden'))))
    await p.locator('#modal-lead .modal-close').click();
  await foto(p, 'transferir-um-lead-2', { marcas: [p.locator('.lead-card', { hasText: 'Júlia Sampaio' })] });

  // Pré-análise
  p = await ficha('Gustavo Leal');
  await foto(
    p,
    'enviar-para-a-pre-analise-1',
    J([
      { em: '#ml-stage', n: 1 },
      { em: '#ml-pre', n: 2 }
    ])
  );
  await p.click('#ml-pre');
  await p.waitForURL('**/pre-analise**');
  await calmo(p, 1500);
  await p.locator('.modal:visible select').first().selectOption({ label: 'Parque dos Mangues' });
  await calmo(p, 700);
  await foto(p, 'enviar-para-a-pre-analise-2', { de: '.modal:visible', folga: 26 });
  await p.locator('.modal:visible button:has-text("Avançar")').click();
  await calmo(p, 700);
  await foto(p, 'enviar-para-a-pre-analise-3', { de: '.modal:visible', folga: 26 });

  // Arquivar
  p = await ficha('Aline Moreno');
  await foto(p, 'arquivar-um-lead-1', J(['[data-acao=archiveLead]']));
  await p.click('[data-acao=archiveLead]');
  await calmo(p, 800);
  await foto(p, 'arquivar-um-lead-2');
});
