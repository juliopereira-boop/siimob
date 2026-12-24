// Financeiro › negócios, regras e comissões.
const roteiro = require('./comum');

roteiro(async ({ abrir, foto, calmo, sql, campo, linha, ok, semAviso }) => {
  // ── Comissões ──
  let p = await abrir('financeiro/comissoes', { tela: { width: 1480, height: 820 } });
  await foto(p, 'acompanhar-comissoes-1', {
    altura: 740,
    marcas: [
      { em: campo(p, '#fn-f-direcao'), n: 1 },
      { em: campo(p, '#fn-f-status'), n: 2 },
      { em: '#fn-f-busca', n: 3 }
    ]
  });
  await p.selectOption('#fn-f-status', 'prevista');
  await p.fill('#fn-f-busca', 'camila');
  await p.waitForTimeout(500);
  await foto(p, 'acompanhar-comissoes-2', {
    de: ['.lc-filtros', '.lc-tbl'],
    marcas: [linha(p, 'Valéria Assunção').getByText('Liberar agora')]
  });
  await linha(p, 'Valéria Assunção').getByText('Liberar agora').click();
  await p.getByText('Comissão liberada:').waitFor();
  await p.selectOption('#fn-f-status', 'liberada');
  await semAviso(p);
  await foto(p, 'acompanhar-comissoes-3', { folga: 8, de: ['.lc-filtros', '.lc-tbl'] });
  await p.context().close();

  // ── Negócios ──
  p = await abrir('financeiro/negocios', { tela: { width: 1480, height: 820 } });
  await foto(p, 'acompanhar-negocios-1', {
    altura: 690,
    marcas: [
      { em: '#fn-f-busca', n: 1 },
      { em: linha(p, 'Tainá Moreira').getByText('Abrir'), n: 2 }
    ]
  });
  await linha(p, 'Tainá Moreira').getByText('Abrir').click();
  await foto(p, 'acompanhar-negocios-2', { de: '.lc-modal' });
  await p.locator('.lc-x').click();

  // Negócio à mão: a venda feita fora do sistema.
  await p.locator('[data-acao="fnNovoNegocio"]').click();
  await p.fill('#fn-desc', 'Venda de casa · Condomínio Maré Alta');
  await p.fill('#fn-cli', 'Rubens Tavares');
  await p.fill('#fn-valor', '420000');
  await p.fill('#fn-fin', '300000');
  const quem = p.locator('#fn-parts .fn-part');
  await quem.nth(0).locator('.fp-parceiro').selectOption({ label: 'Diego Farias' });
  await p.locator('[data-acao="fnPartMais"]').click();
  await quem.nth(1).locator('.fp-papel').selectOption('indicador');
  await quem.nth(1).locator('.fp-nome').fill('Marta Leite');
  await foto(p, 'lancar-negocio-1', {
    de: '.lc-modal',
    marcas: [
      { em: '[data-acao="fnPartMais"]', n: 1 },
      { em: ok(p), n: 2 }
    ]
  });
  await ok(p).click();
  await linha(p, 'Condomínio Maré Alta').waitFor();
  await foto(p, 'lancar-negocio-2', { de: ['.lc-cab', linha(p, 'Hugo Salviano')], folga: 14 });
  await linha(p, 'Condomínio Maré Alta').getByText('Abrir').click();
  await semAviso(p);
  await foto(p, 'lancar-negocio-3', { de: '.lc-modal' });

  // Corrigir: editar, recalcular, cancelar.
  await foto(p, 'corrigir-ou-cancelar-negocio-1', {
    de: ['.lc-ficha-acoes', '.lc-modal-pe'],
    marcas: [
      { em: '[data-acao="fnEditarNegocio"]', n: 1 },
      { em: '[data-acao="fnRecalcular"]', n: 2 },
      { em: '[data-acao="fnCancelarNegocio"]', n: 3 }
    ]
  });
  await p.locator('[data-acao="fnEditarNegocio"]').click();
  await p.fill('#fn-valor', '430000');
  await ok(p).click();
  await linha(p, 'R$ 430.000,00').waitFor();
  await linha(p, 'Condomínio Maré Alta').getByText('Abrir').click();
  await p.locator('[data-acao="fnRecalcular"]').click();
  await p.getByText('comissão(ões) calculada(s).').last().waitFor();
  await calmo(p);
  await linha(p, 'Condomínio Maré Alta').getByText('Abrir').click();
  await p.locator('[data-acao="fnCancelarNegocio"]').click();
  await p.fill('#fn-motivo', 'Comprador desistiu da compra');
  await foto(p, 'corrigir-ou-cancelar-negocio-2', { de: '.lc-modal', marcas: [ok(p)] });
  await ok(p).click();
  await linha(p, 'Condomínio Maré Alta', 'Cancelado').waitFor();
  await semAviso(p);
  await foto(p, 'corrigir-ou-cancelar-negocio-3', {
    de: ['.lc-tbl thead', linha(p, 'Hugo Salviano')],
    folga: 10,
    marcas: [linha(p, 'Condomínio Maré Alta').getByText('Cancelado')]
  });
  await p.context().close();

  // ── Regras ──
  p = await abrir('financeiro/regras', { tela: { width: 1480, height: 960 } });
  await foto(p, 'criar-regra-de-comissao-1', { altura: 820, marcas: ['[data-acao="fnNovaRegra"]'] });
  await p.locator('[data-acao="fnNovaRegra"]').click();
  await p.fill('#fr-nome', 'Corretor no Parque dos Mangues: 42%');
  await p.fill('#fr-pct', '42');
  await p.fill('#fr-emp', 'Parque dos Mangues');
  await foto(p, 'criar-regra-de-comissao-2', { de: '.lc-modal' });
  await ok(p).click();
  await linha(p, 'Corretor no Parque dos Mangues').waitFor();
  await semAviso(p);
  await foto(p, 'criar-regra-de-comissao-3', {
    de: [linha(p, 'Honorários do registro'), linha(p, 'Corretor no Parque dos Mangues')],
    folga: 6,
    marcas: [
      { em: linha(p, 'Corretor no Parque dos Mangues').getByText('Editar'), n: 1 },
      { em: linha(p, 'Corretor no Parque dos Mangues').getByText('Excluir'), n: 2 }
    ]
  });
  await linha(p, 'Corretor no Parque dos Mangues').getByText('Editar').click();
  await p.uncheck('#fr-ativo');
  await ok(p).click();
  await linha(p, 'Corretor no Parque dos Mangues', 'Inativa').waitFor();
  await linha(p, 'Corretor no Parque dos Mangues').getByText('Excluir').click();
  await linha(p, 'Corretor no Parque dos Mangues').waitFor({ state: 'detached' });
  await p.context().close();

  // ── Como a comissão é calculada: a mesma venda com as três regras à vista ──
  p = await abrir('financeiro/negocios', { tela: { width: 1480, height: 820 } });
  await linha(p, 'Nádia Cordeiro').getByText('Abrir').click();
  const fichaTabelas = p.locator('.lc-modal .lc-tbl');
  await foto(p, 'entender-o-calculo-1', { de: fichaTabelas.first(), folga: 6 });
  await p.locator('.lc-x').click();
  await linha(p, 'Valéria Assunção').getByText('Abrir').click();
  await foto(p, 'entender-o-calculo-2', { de: fichaTabelas.first(), folga: 6 });
  await p.context().close();

  // ── Receber da incorporadora, pagar o corretor ──
  p = await abrir('financeiro/receber', { tela: { width: 1480, height: 900 } });
  await p.fill('#fn-f-busca', 'saulo');
  await p.waitForTimeout(500);
  await foto(p, 'pagar-comissoes-1', {
    de: ['.lc-cab', '.lc-tbl'],
    marcas: [linha(p, 'Saulo Nogueira').getByText('Receber', { exact: true })]
  });
  await linha(p, 'Saulo Nogueira').getByText('Receber', { exact: true }).click();
  await foto(p, 'pagar-comissoes-2', { de: '.lc-modal', marcas: [ok(p)] });
  await ok(p).click();
  await linha(p, 'Saulo Nogueira', 'Pago').waitFor();
  await p.locator('.sb-sub-item[data-vista="pagar"]').click();
  await p.fill('#fn-f-busca', 'larissa');
  await p.waitForTimeout(500);
  await semAviso(p);
  await foto(p, 'pagar-comissoes-3', {
    de: ['.lc-cab', '.lc-tbl'],
    marcas: [linha(p, 'Larissa Mendes').getByText('Pagar', { exact: true })]
  });
  await linha(p, 'Larissa Mendes').getByText('Pagar', { exact: true }).click();
  await ok(p).click();
  await linha(p, 'Larissa Mendes', 'Pago').waitFor();
  await p.locator('.sb-sub-item[data-vista="comissoes"]').click();
  await p.selectOption('#fn-f-status', 'todas');
  await semAviso(p);
  await foto(p, 'pagar-comissoes-4', {
    de: ['.lc-filtros', linha(p, 'Tainá').or(linha(p, 'Patrícia Lemos')).first()],
    folga: 14,
    marcas: [linha(p, 'Saulo Nogueira').getByText('Paga', { exact: true })]
  });
  await p.context().close();

  // ── Minhas comissões (corretora) ──
  p = await abrir('financeiro', { como: 'camila', tela: { width: 1480, height: 830 } });
  await foto(p, 'ver-minhas-comissoes-1');
  await foto(p, 'ver-minhas-comissoes-2', {
    de: ['.lc-tbl thead', linha(p, 'Neide Carvalhal')],
    folga: 12,
    marcas: [linha(p, 'Rosana Pires').getByText('Liberada')]
  });
  await p.context().close();

  // ── Sem regra nenhuma: as regras-modelo ──
  sql(`delete from a1_fin_regras; update a1_tenants set tipo_cliente = 'imobiliaria'`);
  p = await abrir('financeiro/regras', { tela: { width: 1480, height: 620 } });
  await foto(p, 'usar-regras-modelo-1', { marcas: ['[data-acao="fnRegrasModelo"]'], altura: 460 });
  await p.locator('[data-acao="fnRegrasModelo"]').click();
  await linha(p, 'Captador: 10%').waitFor();
  await semAviso(p);
  await foto(p, 'usar-regras-modelo-2', { de: ['.lc-cab', '.lc-tbl'], folga: 8 });
});
