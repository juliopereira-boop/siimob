// Documentos, checklist, comissão, flags, regras da pré-análise, Disposição,
// registro de integrações, exclusão definitiva, importação e sugestão.
const { palco } = require('../../ferramentas/palco');
const { campo, vista, tela } = require('./comum');

palco('configuracoes', async ({ abrir, foto, calmo, sql }) => {
  // ── Tipos de documento ──
  let p = await abrir('configuracoes/workflow/tipos-de-documento', { tela });
  await p.click('#dt-mod-PRE_ANALISE');
  await calmo(p, 400);
  await p.fill('#dt-name', 'Holerite dos últimos 3 meses');
  await foto(p, 'definir-tipos-de-documento-1', {
    de: vista('doctypes'),
    marcas: [
      { em: '#dt-mod-PRE_ANALISE', n: 1 },
      { em: '#dt-name', n: 2 },
      { em: 'button[data-acao=saveDocType]', n: 3 }
    ]
  });
  await p.click('button[data-acao=saveDocType]');
  await calmo(p, 700);
  const holerite = p.locator('#dt-tbody tr', { hasText: 'Holerite' });
  await holerite.locator('input[type=checkbox]').check();
  await calmo(p, 4500);
  await foto(p, 'definir-tipos-de-documento-2', {
    de: vista('doctypes'),
    marcas: [
      { em: holerite.locator('td').nth(1), n: 1 },
      { em: holerite.locator('button').first(), n: 2 },
      { em: holerite.locator('button').last(), n: 3 }
    ]
  });

  // ── Checklist operacional ──
  p = await abrir('configuracoes/workflow/checklist', { tela: { width: 1240, height: 860 } });
  await p.selectOption('#cl-module', { label: 'Venda' });
  await p.selectOption('#cl-auto', { label: 'Contrato assinado' });
  await p.fill('#cl-name', 'Arquivar o contrato assinado');
  await p.locator('#cl-obrigatorio').check();
  await foto(p, 'montar-checklist-operacional-1', {
    de: vista('checklist'),
    marcas: [
      { em: '#cl-module', n: 1 },
      { em: '#cl-auto', n: 2 },
      { em: '#cl-name', n: 3 },
      { em: 'button[data-acao=saveChecklistItem]', n: 4 }
    ]
  });
  await p.click('button[data-acao=saveChecklistItem]');
  await calmo(p, 4500);
  await foto(p, 'montar-checklist-operacional-2', {
    de: vista('checklist'),
    marcas: [p.locator('#cl-tbody tr', { hasText: 'Arquivar' })]
  });

  // ── Comissão ──
  p = await abrir('configuracoes/workflow/comissao', { tela });
  await foto(p, 'configurar-comissao-1', {
    de: '#cfg-view-comissao .panel, #cfg-view-comissao .card',
    marcas: [
      campo(p, '#cm-type', 1, 'div'),
      campo(p, '#cm-pct', 2, 'div'),
      { em: '[data-acao=saveCommission]', n: 3 }
    ]
  });
  await p.selectOption('#cm-type', { label: 'Valor Fixo' });
  await p.fill('#cm-fixed', '2500');
  await foto(p, 'configurar-comissao-2', {
    de: '#cfg-view-comissao .panel, #cfg-view-comissao .card',
    marcas: ['#cm-fixed']
  });

  // ── Flags ──
  p = await abrir('configuracoes/workflow/flags', { tela });
  await p.fill('#new-flag-input', 'Documento vencido');
  await p.fill('#new-flag-color', '#7c3aed');
  await foto(p, 'criar-flags-de-etapa-1', {
    de: '#cfg-view-flags .panel, #cfg-view-flags .card',
    marcas: [
      { em: '#new-flag-input', n: 1 },
      { em: '#new-flag-color', n: 2 },
      { em: '[data-acao=addFlag]', n: 3 }
    ]
  });
  await p.click('[data-acao=addFlag]');
  await calmo(p, 600);
  await foto(p, 'criar-flags-de-etapa-2', {
    de: '#cfg-view-flags .panel, #cfg-view-flags .card',
    marcas: [p.locator('#flags-list > *', { hasText: 'Documento vencido' })]
  });

  // ── Regras da pré-análise ──
  p = await abrir('configuracoes/pre-analise/regras', { tela: { width: 1240, height: 1000 } });
  for (const k of [0, 5]) await p.locator('#regras-pa-corpo input[type=checkbox]').nth(k).check();
  await foto(p, 'definir-regras-da-pre-analise-1', {
    de: vista('regras-pa'),
    marcas: [
      { em: p.locator('#regras-pa-corpo label').first(), n: 1 },
      { em: '[data-acao=regrasPaSalvar]', n: 2 }
    ]
  });
  await p.click('[data-acao=regrasPaSalvar]');
  await calmo(p, 800);
  const pa = await abrir('pre-analise', { como: 'camila' });
  await pa.getByText('+ Nova Pré-análise').click();
  await calmo(pa, 600);
  const passo = pa
    .locator('div', { has: pa.getByText('Passo 1 de 3') })
    .filter({ has: pa.getByRole('button', { name: 'Avançar' }) })
    .last();
  await passo.locator('select').first().selectOption({ label: 'Residencial Farol' });
  await calmo(pa, 600);
  await pa.getByRole('button', { name: 'Avançar' }).click();
  await foto(pa, 'definir-regras-da-pre-analise-2', { altura: 860 });

  // ── Fichas das unidades ──
  const dc = '#dc-modal .dc-modal';
  p = await abrir('configuracoes/disposicao/unidades', { tela });
  await p.locator('#dc-unidades select').first().selectOption({ label: 'Residencial Farol' });
  await calmo(p, 600);
  await foto(p, 'editar-fichas-das-unidades-1', {
    de: vista('disp-unidades'),
    marcas: [
      { em: '#dc-unidades select', n: 1 },
      { em: '[data-acao=dcNovaUnidade]', n: 2 },
      { em: '[data-acao=dcEditarUnidade]', n: 3 }
    ]
  });
  await p.locator('[data-acao=dcEditarUnidade]').first().click();
  await calmo(p, 400);
  await p.setViewportSize({ width: 1240, height: 1160 });
  await foto(p, 'editar-fichas-das-unidades-2', { de: dc, marcas: ['[data-acao=dcSalvarUnidade]'] });
  await p.locator('[data-acao=dcFecharModal]').first().click();
  await p.setViewportSize(tela);
  for (const i of [1, 2, 3]) await p.locator('#dc-unidades [data-acao-change=dcSelecionar]').nth(i).check();
  await p.locator('[data-acao=dcEditarVarias]').click();
  await calmo(p, 400);
  await p.setViewportSize({ width: 1240, height: 1000 });
  await foto(p, 'editar-varias-unidades-1', { de: dc, marcas: ['[data-acao=dcSalvarVarias]'] });
  await p.locator('[data-acao=dcFecharModal]').first().click();
  await p.setViewportSize(tela);
  await p.locator('[data-acao=dcLote]').click();
  await calmo(p, 400);
  await p.fill('#dcl-tip', '2 quartos');
  await p.fill('#dcl-area', '49,8');
  await foto(p, 'editar-varias-unidades-2', {
    de: dc,
    marcas: [
      { em: '#dcl-previa', n: 1 },
      { em: '[data-acao=dcSalvarLote]', n: 2 }
    ]
  });

  // ── Mapa de preço ──
  p = await abrir('configuracoes/disposicao/precos', { tela });
  await p.locator('#dc-precos select').first().selectOption({ label: 'Residencial Farol' });
  await calmo(p, 600);
  await p.locator('[data-acao=dcNovoMapa]').click();
  await p.fill('#dcm-nome', 'Tabela de verão');
  await foto(p, 'montar-mapa-de-preco-1', {
    de: dc,
    marcas: [campo(p, '#dcm-nome', 1, 'label, div'), { em: '[data-acao=dcSalvarNovoMapa]', n: 2 }]
  });
  await p.click('[data-acao=dcSalvarNovoMapa]');
  await calmo(p, 900);
  await p.fill('#dcp-m2', '6100');
  await p.click('[data-acao=dcPrecoM2]');
  await p.click('[data-acao=dcAvalIgual]');
  await calmo(p, 4200);
  await foto(p, 'montar-mapa-de-preco-2', {
    de: vista('disp-precos'),
    marcas: [
      { em: '#dcp-m2', n: 1 },
      { em: '[data-acao=dcAvalIgual]', n: 2 },
      { em: '#dcp-resumo', n: 3 },
      { em: '[data-acao=dcSalvarPrecos]', n: 4 }
    ]
  });
  await p.click('[data-acao=dcSalvarPrecos]');
  await calmo(p, 1200);
  await foto(p, 'montar-mapa-de-preco-3', { de: vista('disp-precos'), marcas: ['[data-acao=dcAtivarMapa]'] });
  await p.locator('[data-acao=dcReajustar]').first().click();
  await p.fill('#dcr-pct', '0,85');
  await foto(p, 'reajustar-mapa-de-preco-1', {
    de: dc,
    marcas: [campo(p, '#dcr-pct', 1, 'label, div'), { em: '[data-acao=dcSalvarReajuste]', n: 2 }]
  });
  await p.click('[data-acao=dcSalvarReajuste]');
  await calmo(p, 4200);
  await foto(p, 'reajustar-mapa-de-preco-2', {
    de: vista('disp-precos'),
    marcas: ['[data-acao=dcAtivarMapa]']
  });

  // ── Parâmetros de pagamento ──
  sql(`delete from a1_parametros_pagamento where tenant_id = demo.t()`);
  p = await abrir('configuracoes/disposicao/parametros', { tela });
  await foto(p, 'definir-parametros-de-pagamento-1', {
    de: vista('disp-parametros'),
    marcas: ['[data-acao=dcParametrosPadrao]']
  });
  await p.click('[data-acao=dcParametrosPadrao]');
  await calmo(p, 4200);
  await foto(p, 'definir-parametros-de-pagamento-2', {
    de: vista('disp-parametros'),
    marcas: [
      { em: '[data-acao=dcNovoParametro]', n: 1 },
      { em: '[data-acao=dcEditarParametro]', n: 2 }
    ]
  });
  await p
    .locator('#dc-parametros tr', { hasText: 'Mensais' })
    .locator('[data-acao=dcEditarParametro]')
    .click();
  await foto(p, 'definir-parametros-de-pagamento-3', {
    de: dc,
    marcas: [
      campo(p, '#dcpp-max', 1, 'label, div'),
      campo(p, '#dcpp-vmin', 2, 'label, div'),
      { em: '[data-acao=dcSalvarParametro]', n: 3 }
    ]
  });

  // ── Regras da reserva ──
  p = await abrir('configuracoes/disposicao/regras', { tela });
  await foto(p, 'definir-regras-da-reserva-1', {
    de: vista('disp-regras'),
    marcas: [
      { em: p.locator('#dc-regras label', { hasText: 'Somente a partir' }), n: 1 },
      campo(p, '#dcg-horas', 2, 'label, div'),
      { em: '[data-acao=dcSalvarRegras]', n: 3 }
    ]
  });
  await p.locator('#dc-regras label', { hasText: 'Somente a partir' }).click();
  await p.fill('#dcg-horas', '72');
  await p.click('[data-acao=dcSalvarRegras]');
  await calmo(p, 700);
  const u = await abrir('disposicao', { como: 'camila' });
  await u.locator('[data-acao]', { hasText: 'R$ 206 mil' }).first().click();
  await foto(u, 'definir-regras-da-reserva-2', {});

  // ── Registro de integrações ──
  p = await abrir('configuracoes', { tela: { width: 1240, height: 2600 } });
  await foto(p, 'consultar-registro-de-integracoes-1', {
    de: [
      p.locator('.cfg-hub-card', { hasText: 'Importar base' }),
      p.locator('.cfg-hub-card', { hasText: 'Registro de integrações' })
    ],
    folga: 14,
    marcas: [p.locator('.cfg-hub-card', { hasText: 'Registro de integrações' })]
  });
  p = await abrir('configuracoes/integracoes/registro', { tela });
  await foto(p, 'consultar-registro-de-integracoes-2', {
    de: vista('integra'),
    marcas: [p.locator('#cfg-view-integra tbody tr', { hasText: 'BLOQUEADO' }).first()]
  });

  // ── Sugerir melhoria ──
  p = await abrir('configuracoes', { tela });
  await p.click('.cfg-hub-card[data-acao=openFeedbackModal]');
  await p.fill('#fb-title', 'Exportar a lista de corretores');
  await p.fill('#fb-desc', 'Baixar em planilha a lista de corretores com a imobiliária e o coordenador.');
  await foto(p, 'sugerir-melhoria-1', {
    de: ['#modal-feedback-bg .modal-hdr', '#fb-desc'],
    folga: 10,
    marcas: [campo(p, '#fb-title', 1), campo(p, '#fb-desc', 2)]
  });
  await p.click('#fb-save-btn');
  await p.waitForSelector('#feedback-success-wrap:visible');
  await foto(p, 'sugerir-melhoria-2', { de: '#feedback-success-wrap', folga: 0 });

  // ── Exclusão definitiva ──
  const cod = sql(
    `select upper(left(id::text, 8)) from a1_cases where tenant_id = demo.t() and client_name = 'Bruno S. Cardim'`
  );
  p = await abrir('configuracoes/exclusao-definitiva', { tela: { width: 1240, height: 1000 } });
  await p.fill('#exc-codigo', cod);
  await foto(p, 'excluir-definitivamente-1', {
    de: ['#cfg-view-excdef .cfg-view-title', '#exc-codigo', '#exc-cobertura', '#exc-btn-procurar'],
    folga: 34,
    marcas: [
      { em: '#exc-codigo', n: 1 },
      { em: '#exc-btn-procurar', n: 2 }
    ]
  });
  await p.click('#exc-btn-procurar');
  await calmo(p, 700);
  await p.fill('#exc-justificativa', 'Processo aberto duas vezes para o mesmo comprador');
  await p.locator('#exc-ciente').check();
  await foto(p, 'excluir-definitivamente-2', {
    de: '#exc-resultado',
    marcas: [
      { em: '#exc-justificativa', n: 1 },
      { em: '#exc-ciente', n: 2 },
      { em: '[data-acao=excDefPedirConfirmacao]', n: 3 }
    ]
  });
  await p.click('[data-acao=excDefPedirConfirmacao]');
  await calmo(p, 300);
  await foto(p, 'excluir-definitivamente-3', {
    de: '#exc-resultado .exc-confirma, #exc-resultado',
    marcas: ['#exc-btn-apagar']
  });
  await p.click('#exc-btn-apagar');
  await calmo(p, 1200);
  await foto(p, 'excluir-definitivamente-4', { de: '#exc-historico' });

  // ── Importar base ──
  const csv = [
    'Data da venda;Cliente;CPF;Cidade;Construtora;Modalidade;Corretor;Coordenador;Analista;Agência;Situação',
    `05/11/2026;Aline Ferraz;${sql('select demo.cpf(201)')};São Luís;Capital;Imóvel novo;Camila Rocha;Renata Moura;Ingrid Lopes;0001 - Centro;Documentação`,
    `12/11/2026;Caio Bezerra;${sql('select demo.cpf(202)')};São Luís;Capital;Imóvel na planta;Diego Farias;Renata Moura;Marcelo Pinho;0002 - Renascença;Análise do banco`,
    `18/11/2026;Denise Lobo;${sql('select demo.cpf(203)')};São José de Ribamar;Interior;Imóvel novo;Igor Matos;Paulo Siqueira;Ingrid Lopes;0004 - Turu;Entrevista`,
    `22/11/2026;Fábio Leite;${sql('select demo.cpf(204)')};São Luís;Capital;Imóvel usado;Larissa Mendes;Paulo Siqueira;Carla Dias;0001 - Centro;Aguardando vistoria`
  ].join('\r\n');
  p = await abrir('importar', { tela: { width: 1240, height: 900 } });
  await p.setInputFiles('#arq', {
    name: 'carteira.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('﻿' + csv)
  });
  await p.waitForSelector('#p-colunas:visible');
  await p.evaluate(() => scrollTo(0, 0));
  await foto(p, 'importar-base-1', {
    de: ['.topo', '#p-colunas'],
    folga: 0,
    marcas: [
      { em: '#zona', n: 1 },
      { em: '#mapa', n: 2 },
      { em: '[data-acao=conferir]', n: 3 }
    ]
  });
  await p.click('[data-acao=conferir]');
  await calmo(p, 1200);
  await p.setViewportSize({ width: 1240, height: 3200 });
  await calmo(p, 300);
  await foto(p, 'importar-base-2', { de: '#p-conf', folga: 8 });
  await foto(p, 'importar-base-3', {
    de: ['#p-etapas', '#p-importar'],
    folga: 8,
    marcas: [
      { em: '#tb-etapas', n: 1 },
      { em: '#btn-importar', n: 2 }
    ]
  });
  await p.click('#btn-importar');
  await p.waitForSelector('#imp-antes .aviso.a-ok, #imp-antes .aviso.a-alerta', { timeout: 15000 });
  await calmo(p, 600);
  await foto(p, 'importar-base-4', { de: '#p-importar', folga: 8 });
});
