// Editor de Workflow: etapas, setas, selos, prazos, transições e exclusão.
const { palco } = require('../ferramentas/palco');

const tela = { width: 1300, height: 640 };
const alta = { width: 1300, height: 760 };

palco('workflow', async ({ abrir, foto, calmo, sql }) => {
  const no = (p, nome) =>
    p.locator('.wf-node', { has: p.locator('.node-name', { hasText: new RegExp(`^${nome}$`) }) }).first();
  const editar = async (p, nome) => {
    await no(p, nome).locator('.node-btn').click();
    await calmo(p, 400);
  };
  // A seta entre duas etapas vizinhas, como uma caixa que dá para marcar.
  const seta = (p, de, para) => {
    const caixa = async () => {
      const a = await no(p, de).boundingBox();
      const b = await no(p, para).boundingBox();
      const y = (await no(p, de).locator('.port-r').boundingBox()).y;
      return { x: a.x + a.width + 12, y: y - 6, width: b.x - a.x - a.width - 24, height: 24 };
    };
    return { count: async () => 1, nth: () => ({ isVisible: async () => true, boundingBox: caixa }) };
  };
  const clicarSeta = async (p, de, para) => {
    const c = await seta(p, de, para).nth(0).boundingBox();
    await p.mouse.click(c.x + c.width / 2, c.y + 12);
    await calmo(p, 500);
  };
  // O painel da direita com a etapa ao lado: recorte legível.
  const painel = (height = 600) => ({ x: 520, y: 0, width: 780, height });
  const some = p => calmo(p, 4200);

  // ── O editor ──
  let p = await abrir('configuracoes/workflow', { tela });
  await foto(p, 'conhecer-o-editor-de-workflow-1', { de: '#cfg-view-wf', marcas: ['#link-wf'] });
  p = await abrir('workflow/repasse', { tela });
  await foto(p, 'conhecer-o-editor-de-workflow-2', {
    marcas: [
      { em: '#wf-modulos', n: 1 },
      { em: '[data-acao=openNewStage]', n: 2 },
      { em: '[data-acao=autoLayout]', n: 3 },
      { em: '#wf-lock-btn', n: 4 },
      { em: no(p, 'Entrevista'), n: 5 },
      { em: '#back-btn', n: 6 }
    ]
  });

  // ── Criar e editar etapa ──
  await p.setViewportSize(alta);
  await p.click('[data-acao=openNewStage]');
  await calmo(p, 400);
  await p.fill('#ep-name', 'Vistoria');
  await p.locator('#color-row > *').nth(4).click();
  await p.fill('#ep-position', '6');
  await foto(p, 'criar-e-editar-etapa-1', {
    de: painel(560),
    folga: 0,
    marcas: [
      { em: '[data-acao=openNewStage]', n: 1 },
      { em: '#ep-name', n: 2 },
      { em: '#color-row', n: 3 },
      { em: '#ep-position', n: 4 },
      { em: '#ep-propriedades', n: 5 },
      { em: '[data-acao=saveStage]', n: 6 }
    ]
  });
  await p.click('[data-acao=saveStage]');
  await some(p);
  await foto(p, 'criar-e-editar-etapa-2', { marcas: [no(p, 'Vistoria')] });
  await editar(p, 'Entrevista');
  await p.fill('#ep-name', 'Entrevista no banco');
  await foto(p, 'criar-e-editar-etapa-3', {
    de: painel(560),
    folga: 0,
    marcas: [
      { em: no(p, 'Entrevista').locator('.node-btn'), n: 1 },
      { em: '#ep-name', n: 2 },
      { em: '[data-acao=saveStage]', n: 3 }
    ]
  });
  await p.click('#edit-panel [data-acao=closeEditPanel]');

  // ── Ligar etapas ──
  await p.setViewportSize(tela);
  sql(`update a1_stages set pos_x = 330, pos_y = 280 where module_key = 'repasse' and name = 'Vistoria';
       update a1_stages set pos_x = 600, pos_y = 280 where module_key = 'repasse' and name = 'Contrato assinado'`);
  p = await abrir('workflow/repasse', { tela });
  await no(p, 'Vistoria').locator('.port-r').click();
  await calmo(p, 300);
  const alvo = no(p, 'Contrato assinado').locator('.port-l');
  await foto(p, 'ligar-etapas-1', {
    marcas: [
      { em: no(p, 'Vistoria').locator('.port-r'), n: 1 },
      { em: alvo, n: 2 },
      { em: '#conn-indicator', n: 3 }
    ]
  });
  await alvo.click();
  await some(p);
  await foto(p, 'ligar-etapas-2', { marcas: [{ em: seta(p, 'Vistoria', 'Contrato assinado') }] });

  // ── Livre ou bloqueado ──
  p = await abrir('workflow/repasse', { tela });
  await foto(p, 'travar-ou-liberar-o-fluxo-1', { de: painel(230), folga: 0, marcas: ['#wf-lock-btn'] });
  await p.click('#wf-lock-btn');
  await calmo(p, 400);
  await foto(p, 'travar-ou-liberar-o-fluxo-2', { marcas: ['#wf-lock-btn'] });

  await p.click('#wf-lock-btn');
  await some(p);

  // ── Arrumar o quadro ──
  const v = await no(p, 'Vistoria').locator('.node-header').boundingBox();
  await p.mouse.move(v.x + 60, v.y + 10);
  await p.mouse.down();
  await p.mouse.move(v.x + 740, v.y + 110, { steps: 12 });
  await p.mouse.up();
  await calmo(p, 500);
  await foto(p, 'organizar-o-quadro-1', {
    marcas: [
      { em: no(p, 'Vistoria'), n: 1 },
      { em: '[data-acao=autoLayout]', n: 2 }
    ]
  });
  await p.setViewportSize({ width: 1760, height: 480 });
  await p.click('[data-acao=autoLayout]');
  await some(p);
  await foto(p, 'organizar-o-quadro-2', {});

  // ── Selos de Leads ──
  p = await abrir('workflow/crm', { tela: { width: 1300, height: 860 } });
  await foto(p, 'usar-selos-nas-etapas-de-leads-1', {
    marcas: [
      no(p, 'Lead recebido').locator('.node-badges'),
      no(p, 'Visita agendada').locator('.node-badges'),
      no(p, 'Análise de crédito').locator('.node-badges'),
      no(p, 'Ganho').locator('.node-badges')
    ]
  });
  await editar(p, 'Visita agendada');
  await foto(p, 'usar-selos-nas-etapas-de-leads-2', {
    de: painel(560),
    folga: 0,
    marcas: [
      { em: no(p, 'Visita agendada').locator('.node-badges'), n: 1 },
      { em: '#ep-selo-crm', n: 2 }
    ]
  });

  // ── Selos e classificação da Pré-análise e da Venda ──
  p = await abrir('workflow/pre-analise', { tela: alta });
  await editar(p, 'Aprovada');
  await foto(p, 'classificar-etapas-da-pre-analise-e-da-venda-1', {
    de: painel(660),
    folga: 0,
    marcas: [
      { em: '#ep-flag', n: 1 },
      { em: '#ep-selo', n: 2 },
      { em: '[data-acao=saveStage]', n: 3 }
    ]
  });
  let q = await abrir('workflow/comercial', { tela: alta });
  await editar(q, 'Contrato assinado');
  await foto(q, 'classificar-etapas-da-pre-analise-e-da-venda-2', {
    de: painel(660),
    folga: 0,
    marcas: [
      { em: '#ep-flag', n: 1 },
      { em: '#ep-selo', n: 2 }
    ]
  });

  // ── Prazo ──
  await p.click('#edit-panel [data-acao=closeEditPanel]');
  await editar(p, 'Em análise');
  await p.fill('#ep-sla', '36');
  await foto(p, 'definir-prazo-da-etapa-1', {
    de: painel(660),
    folga: 0,
    marcas: [
      { em: '#ep-sla', n: 1 },
      { em: '[data-acao=saveStage]', n: 2 }
    ]
  });
  await p.click('[data-acao=saveStage]');
  await calmo(p, 600);
  const quadro = await abrir('pre-analise', {});
  await foto(quadro, 'definir-prazo-da-etapa-2', { altura: 700 });

  // ── Transições ──
  p = await abrir('workflow/pre-analise', { tela: alta });
  await foto(p, 'configurar-uma-transicao-1', {
    altura: 420,
    marcas: [{ em: seta(p, 'Em análise', 'Pendência') }]
  });
  // A seta de Em análise para Aprovada passa por cima de Pendência: afasta a etapa do meio.
  const m = await no(p, 'Pendência').locator('.node-header').boundingBox();
  await p.mouse.move(m.x + 60, m.y + 10);
  await p.mouse.down();
  await p.mouse.move(m.x + 60, m.y + 240, { steps: 10 });
  await p.mouse.up();
  await calmo(p, 400);
  await clicarSeta(p, 'Em análise', 'Aprovada');
  await p.locator('#tr-requisitos input[type=checkbox]').first().check();
  await p.fill('#tr-papeis', 'analista, coordenador');
  await foto(p, 'configurar-uma-transicao-2', {
    de: { x: 300, y: 0, width: 1000, height: 640 },
    folga: 0,
    marcas: [
      { em: seta(p, 'Em análise', 'Aprovada'), n: 1 },
      { em: '#tr-acao', n: 2 },
      { em: '#tr-modo', n: 3 },
      { em: '#tr-requisitos', n: 4 },
      { em: '#tr-papeis', n: 5 },
      { em: '[data-acao=salvarTransicao]', n: 6 }
    ]
  });
  await p.click('[data-acao=salvarTransicao]');
  q = await abrir('workflow/comercial', { tela: alta });
  await clicarSeta(q, 'Contrato', 'Contrato assinado');
  await foto(q, 'configurar-uma-transicao-3', {
    de: painel(620),
    folga: 0,
    marcas: [
      { em: '#tr-acao', n: 1 },
      { em: '#tr-requisitos', n: 2 }
    ]
  });

  // ── Excluir etapa ──
  p = await abrir('workflow/repasse', { tela: alta });
  await editar(p, 'Entrevista');
  await p.click('[data-acao=deleteStage]');
  await p.waitForSelector('#ep-err:visible');
  await foto(p, 'excluir-uma-etapa-1', {
    de: painel(620),
    folga: 0,
    marcas: [
      { em: '[data-acao=deleteStage]', n: 1 },
      { em: '#ep-err', n: 2 }
    ]
  });
  await p.click('#edit-panel [data-acao=closeEditPanel]');
  await editar(p, 'Vistoria');
  await p.click('[data-acao=deleteStage]');
  await p.setViewportSize({ width: 1760, height: 480 });
  await p.locator('#wf-wrap').evaluate(e => (e.scrollLeft = 0));
  await foto(p, 'excluir-uma-etapa-2', { marcas: ['#a1-toast > *'] });

  // ── Módulo sem etapas ──
  sql('truncate a1_co_situacoes cascade');
  p = await abrir('workflow/comercial', { tela });
  await foto(p, 'criar-a-esteira-padrao-1', { marcas: ['#wf-semear'] });
  await p.click('#wf-semear');
  await some(p);
  await foto(p, 'criar-a-esteira-padrao-2', {});
});
