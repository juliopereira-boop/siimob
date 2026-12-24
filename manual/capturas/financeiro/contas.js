// Financeiro › painel, contas a pagar e a receber, fluxo, DRE e orçamento.
const roteiro = require('./comum');

roteiro(async ({ abrir, foto, calmo, campo, bloco, linha, ok, semAviso, buscar }) => {
  let p = await abrir('financeiro', { tela: { width: 1480, height: 1300 } });
  await foto(p, 'conhecer-o-painel-1', { altura: 760, marcas: ['.sb-sub'] });
  await foto(p, 'conhecer-o-painel-2', { de: '.lc-kpis' });
  await foto(p, 'conhecer-o-painel-3', {
    de: [bloco(p, 'Vencido a pagar'), bloco(p, 'Últimos negócios')],
    folga: 6
  });
  await p.context().close();

  // ── Lançar ──
  p = await abrir('financeiro/pagar', { tela: { width: 1480, height: 900 } });
  await foto(p, 'acompanhar-contas-1', {
    altura: 760,
    marcas: [
      { em: campo(p, '#fn-f-mes'), n: 1 },
      { em: campo(p, '#fn-f-status'), n: 2 },
      { em: '#fn-f-busca', n: 3 }
    ]
  });
  await p.selectOption('#fn-f-status', 'vencido');
  await foto(p, 'acompanhar-contas-2', { folga: 8, de: ['.lc-filtros', '.lc-tbl'] });
  await p.selectOption('#fn-f-status', 'todas');
  await foto(p, 'lancar-conta-1', { altura: 480, marcas: ['[data-acao="fnNovoLanc"]'] });
  await p.locator('[data-acao="fnNovoLanc"]').click();
  await p.fill('#fl-desc', 'Placas dos empreendimentos');
  await p.selectOption('#fl-cat', { label: 'Marketing' });
  await p.fill('#fl-valor', '1000');
  await p.fill('#fl-pessoa', 'Gráfica Maré');
  await p.selectOption('#fl-centro', { label: 'Plantão de vendas' });
  await p.selectOption('#fl-modo', 'parcelado');
  await p.fill('#fl-qtd', '3');
  await foto(p, 'lancar-conta-2', {
    de: '.lc-modal',
    marcas: [
      { em: campo(p, '#fl-modo'), n: 1 },
      { em: campo(p, '#fl-qtd'), n: 2 },
      { em: ok(p), n: 3 }
    ]
  });
  await ok(p).click();
  await linha(p, 'Placas dos empreendimentos').waitFor();
  await semAviso(p);
  await buscar(p, 'placas');
  await foto(p, 'lancar-conta-3', {
    folga: 8,
    de: ['.lc-filtros', '.lc-tbl'],
    marcas: [p.getByText('parcela 1/3')]
  });
  await linha(p, 'Placas').getByText('Editar').click();
  await foto(p, 'corrigir-lancamento-1', { de: '.lc-modal' });
  await p.fill('#fl-obs', 'Entrega na semana que vem');
  await ok(p).click();
  await p.getByText('Lançamento salvo.').waitFor();
  await linha(p, 'Placas').getByText('Cancelar').click();
  await linha(p, 'Placas', 'Cancelado').waitFor();
  await semAviso(p);

  // ── Baixar em parte, estornar ──
  await buscar(p, 'ar-condicionado');
  await foto(p, 'baixar-conta-1', {
    de: ['.lc-filtros', '.lc-tbl'],
    marcas: [linha(p, 'ar-condicionado').getByText('Pagar', { exact: true })]
  });
  await linha(p, 'ar-condicionado').getByText('Pagar', { exact: true }).click();
  await foto(p, 'baixar-conta-2', { de: '.lc-modal', marcas: [ok(p)] });
  await p.fill('#fb-valor', '400');
  await ok(p).click();
  await linha(p, 'ar-condicionado', 'Pago').waitFor();
  await semAviso(p);
  await foto(p, 'baixar-conta-3', { folga: 8, de: ['.lc-filtros', '.lc-tbl'] });
  await foto(p, 'corrigir-lancamento-2', {
    folga: 6,
    de: ['.lc-tbl'],
    marcas: [linha(p, 'ar-condicionado', 'Pago').getByText('Estornar')]
  });
  await linha(p, 'ar-condicionado', 'Pago').getByText('Estornar').click();
  await p.getByText('Baixa estornada.').waitFor();
  await p.context().close();

  // ── Fluxo de caixa ──
  p = await abrir('financeiro/fluxo', { tela: { width: 1480, height: 1300 } });
  await foto(p, 'ler-o-fluxo-de-caixa-1', { altura: 830, marcas: [campo(p, '#fn-f-mes')] });
  await foto(p, 'ler-o-fluxo-de-caixa-2', {
    de: [p.getByText('Saldo das contas'), p.locator('.lc-tbl').nth(1)]
  });
  await p.context().close();

  // ── DRE e orçamento ──
  p = await abrir('financeiro/dre', { tela: { width: 1480, height: 1300 } });
  await p.fill(
    '#fn-f-dre-de',
    await p.evaluate(() => {
      const d = new Date();
      const m = new Date(d.getFullYear(), d.getMonth() - 2, 1);
      return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`;
    })
  );
  await p.locator('.fn-dre').waitFor();
  await foto(p, 'ler-o-dre-1', {
    altura: 900,
    marcas: [
      { em: campo(p, '#fn-f-dre-de'), n: 1 },
      { em: campo(p, '#fn-f-regime'), n: 2 },
      { em: campo(p, '#fn-f-centro'), n: 3 }
    ]
  });
  await p.selectOption('#fn-f-centro', { label: 'Jardim das Dunas' });
  await calmo(p);
  await p.locator('.fn-dre').waitFor();
  await foto(p, 'ler-o-dre-2', { folga: 8, de: ['.lc-filtros', '.fn-dre'] });
  await p.selectOption('#fn-f-centro', '');
  await p.locator('.fn-dre').waitFor();
  await foto(p, 'planejar-o-orcamento-1', { altura: 420, marcas: ['[data-acao="fnDreOrcamento"]'] });
  await p.locator('[data-acao="fnDreOrcamento"]').click();
  await p.locator('.fn-orc').waitFor();
  const cel = p.locator('[aria-label="Tarifas bancárias jan"]');
  await cel.fill('100');
  await p.locator('.fn-orc').evaluate(e => (e.scrollLeft = 0));
  await p.locator('.lc-modal').evaluate(e => (e.scrollTop = 0));
  await foto(p, 'planejar-o-orcamento-2', {
    de: '.lc-modal',
    marcas: [
      { em: campo(p, '#fo-ano'), n: 1 },
      { em: campo(p, '#fo-centro'), n: 2 }
    ]
  });
  await ok(p).click();
  await p.getByText('Orçamento salvo').waitFor();
  await calmo(p);
  await semAviso(p);
  await foto(p, 'planejar-o-orcamento-3', {
    de: ['.lc-kpis', p.locator('.fn-dre-total').first()],
    folga: 5,
    marcas: [
      p.locator('.fn-dre th').filter({ hasText: 'Orçado' }),
      p.locator('.fn-dre th').filter({ hasText: '% orç.' })
    ]
  });
});
