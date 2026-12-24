// Financeiro › Carteira de recebíveis.
const roteiro = require('./comum');

roteiro(async ({ abrir, foto, calmo, sql, EMPRESA, afastar, campo, linha, ok, semAviso }) => {
  const tela = { width: 1480, height: 860 };
  const ficha = p => p.locator('.lc-modal');
  const parcela = (p, ...t) =>
    t.reduce((l, x) => l.filter({ hasText: x }), p.locator('.lc-modal tbody tr')).first();
  const abrirFicha = async (p, nome) => {
    await linha(p, nome).getByText('Abrir').click();
    await parcela(p, 'Ato').waitFor();
    await calmo(p);
  };
  // Quem rola é o fundo da janela: a linha sobe para perto do alto da tela.
  const rolar = (p, l) =>
    l.evaluate(e => {
      let caixa = e.parentElement;
      while (
        caixa &&
        !(
          caixa.scrollHeight > caixa.clientHeight + 40 &&
          /auto|scroll/.test(getComputedStyle(caixa).overflowY)
        )
      )
        caixa = caixa.parentElement;
      if (caixa) caixa.scrollTop += e.getBoundingClientRect().top - 130;
    });

  // ── Lista e ficha ──
  let p = await abrir('financeiro/carteira', { tela });
  await foto(p, 'acompanhar-a-carteira-1', {
    marcas: [
      { em: campo(p, '#fn-f-cart'), n: 1 },
      { em: '#fn-f-busca', n: 2 },
      { em: linha(p, 'Ximena Prado').getByText('Abrir'), n: 3 }
    ]
  });
  await abrirFicha(p, 'Ximena Prado');
  // A janela abre na primeira parcela em aberto; o resumo fica no alto.
  await p.locator('.lc-x').evaluate(e => e.scrollIntoView({ block: 'end' }));
  await rolar(p, p.locator('#lc-modal-titulo'));
  await foto(p, 'acompanhar-a-carteira-2', { de: ficha(p) });
  await rolar(p, parcela(p, 'dia(s) de atraso'));
  await foto(p, 'acompanhar-a-carteira-3', { de: ficha(p) });

  // ── Receber ──
  await foto(p, 'receber-parcela-1', {
    de: ficha(p),
    marcas: [parcela(p, 'dia(s) de atraso').getByText('Receber', { exact: true })]
  });
  await parcela(p, 'dia(s) de atraso').getByText('Receber', { exact: true }).click();
  await foto(p, 'receber-parcela-2', {
    de: ficha(p),
    marcas: [
      { em: campo(p, '#fp-data'), n: 1 },
      { em: afastar(p.locator('#fp-calc')), n: 2 },
      { em: ok(p), n: 3 }
    ]
  });
  await p.fill('#fp-desc', '10');
  await p.locator('#fp-desc').dispatchEvent('change');
  await calmo(p, 500);
  await ok(p).click();
  await parcela(p, 'dia(s) de atraso').waitFor();
  await semAviso(p);
  await rolar(p, parcela(p, 'dia(s) de atraso'));
  await foto(p, 'receber-parcela-3', {
    de: ficha(p),
    marcas: [p.locator('.lc-modal tbody tr', { hasText: 'Estornar' }).last().getByText('Estornar')]
  });
  await p.locator('.lc-modal tbody tr', { hasText: 'Estornar' }).last().getByText('Estornar').click();
  await p.locator('.lc-toast').waitFor();
  await p.context().close();

  // ── Renegociar ──
  p = await abrir('financeiro/carteira', { tela });
  await abrirFicha(p, 'Ximena Prado');
  await rolar(p, parcela(p, 'dia(s) de atraso'));
  const caixas = p.locator('.lc-modal .fn-reneg');
  await caixas.nth(0).check();
  await caixas.nth(1).check();
  await foto(p, 'renegociar-parcelas-1', {
    de: ficha(p),
    marcas: [{ em: caixas.nth(0), n: 1 }, caixas.nth(1)]
  });
  await p.locator('[data-acao="fnCartRenegociar"]').scrollIntoViewIfNeeded();
  await foto(p, 'renegociar-parcelas-2', { de: ficha(p), marcas: ['[data-acao="fnCartRenegociar"]'] });
  await p.locator('[data-acao="fnCartRenegociar"]').click();
  await p.fill('#fr-qtd', '4');
  await p.fill('#fr-valor', '580');
  await p.fill('#fr-motivo', 'Acordo por telefone: atraso dividido em 4 vezes');
  await foto(p, 'renegociar-parcelas-3', { de: ficha(p), marcas: [ok(p)] });
  await ok(p).click();
  await parcela(p, 'Renegociada').waitFor();
  await semAviso(p);
  await rolar(p, parcela(p, 'Renegociada'));
  await foto(p, 'renegociar-parcelas-4', { de: ficha(p) });
  await p.context().close();

  // ── Editar e distratar ──
  p = await abrir('financeiro/carteira', { tela: { width: 1480, height: 960 } });
  await abrirFicha(p, 'Aldo Ferraz');
  await p.locator('[data-acao="fnCartEditar"]').scrollIntoViewIfNeeded();
  await foto(p, 'editar-ou-distratar-carteira-1', {
    de: ['.fn-ficha-acoes', '.lc-modal-pe'],
    folga: 14,
    marcas: [
      { em: '[data-acao="fnCartEditar"]', n: 1 },
      { em: '[data-acao="fnCartEncerrar"]', n: 2 }
    ]
  });
  await p.locator('[data-acao="fnCartEditar"]').click();
  await p.fill('#fc-tel', '(98) 90000-3005');
  await foto(p, 'editar-ou-distratar-carteira-2', { de: ficha(p) });
  await ok(p).click();
  await p.locator('.lc-toast').waitFor();
  await p.context().close();
  p = await abrir('financeiro/carteira', { tela });
  await abrirFicha(p, 'Zuleide Campos');
  await p.locator('[data-acao="fnCartEncerrar"]').click();
  await p.fill('#fe-motivo', 'Cliente desistiu e assinou o distrato');
  await foto(p, 'editar-ou-distratar-carteira-3', { de: ficha(p), marcas: [ok(p)] });
  await ok(p).click();
  await p.locator('.lc-toast').waitFor();
  await p.selectOption('#fn-f-cart', 'distratada');
  await linha(p, 'Zuleide Campos').waitFor();
  await p.context().close();

  // ── Lembrete na ficha ──
  p = await abrir('financeiro/carteira', { tela });
  await abrirFicha(p, 'Wanda Figueiredo');
  const comLembrete = p.locator('.lc-modal tbody tr', { hasText: 'lembrete' });
  await rolar(p, comLembrete.first());
  await foto(p, 'mandar-lembrete-de-parcela-2', {
    de: ficha(p),
    marcas: [comLembrete.first().getByText('lembrete')]
  });
  await p.locator('.lc-x').click();

  // ── À mão ──
  await p.setViewportSize({ width: 1480, height: 1180 });
  await p.locator('[data-acao="fnCartNova"]').click();
  await p.fill('#fc-cliente', 'Davi Monteiro');
  await p.fill('#fc-doc', sql('select demo.cpf(520)'));
  await p.fill('#fc-tel', '(98) 90000-3020');
  await p.selectOption('#fc-emp', { label: 'Jardim das Dunas' });
  await p.fill('#fc-unid', 'B1-404');
  const serie = p.locator('.fn-serie');
  const daqui = m => {
    const d = new Date();
    d.setMonth(d.getMonth() + m, 10);
    return d.toISOString().slice(0, 10);
  };
  const preencher = async (n, tipo, qtd, valor, venc) => {
    await serie.nth(n).locator('.fs-serie').selectOption(tipo);
    await serie.nth(n).locator('.fs-qtd').fill(qtd);
    await serie.nth(n).locator('.fs-valor').fill(valor);
    await serie.nth(n).locator('.fs-venc').fill(venc);
  };
  await preencher(0, 'ATO', '1', '8000', new Date().toISOString().slice(0, 10));
  await p.locator('[data-acao="fnCartLinhaMais"]').click();
  await preencher(1, 'MENSAL', '36', '950', daqui(1));
  await foto(p, 'criar-carteira-1', {
    de: ficha(p),
    marcas: [
      { em: afastar(serie.nth(1)), n: 1 },
      { em: '[data-acao="fnCartLinhaMais"]', n: 2 },
      { em: ok(p), n: 3 }
    ]
  });
  await ok(p).click();
  await linha(p, 'Davi Monteiro').waitFor();
  await semAviso(p);
  await p.context().close();

  // ── Vendas antigas: a que já estava em Vendido quando a carteira foi ligada ──
  sql(`update a1_fin_config set carteira_ativa = false;
    insert into a1_co_situacoes (tenant_id, nome, selo) select t.id, 'Vendido', 'VENDIDO' from a1_tenants t
     where t.slug = '${EMPRESA}' and not exists (select 1 from a1_co_situacoes s where s.tenant_id = t.id and s.selo = 'VENDIDO');
    insert into a1_comerciais (tenant_id, codigo, empreendimento_id, unidade, situacao_id, proposta, origem_snapshot)
    select t.id, 'CO-0090', (select id from a1_developments d where d.tenant_id = t.id and d.name = 'Residencial Farol'), 'B1-902',
      (select id from a1_co_situacoes s where s.tenant_id = t.id and s.selo = 'VENDIDO' limit 1),
      jsonb_build_object('valor_total', 33500000, 'condicoes_pagamento', jsonb_build_array(
        jsonb_build_object('tipo', 'ATO', 'quantidade', 1, 'valor', 900000, 'vencimento_inicial', current_date),
        jsonb_build_object('tipo', 'MENSAL', 'quantidade', 24, 'valor', 125000, 'vencimento_inicial', current_date + 30))),
      '{"cliente_nome":"Estela Marques","credito":{"valor_aprovado":25100000}}'::jsonb
    from a1_tenants t where t.slug = '${EMPRESA}';
    update a1_fin_config set carteira_ativa = true`);
  p = await abrir('financeiro/carteira', { tela });
  await foto(p, 'criar-carteira-2', {
    altura: 480,
    marcas: ['[data-acao="fnCartImportar"]', '[data-acao="fnCartNova"]']
  });
  await p.locator('[data-acao="fnCartImportar"]').click();
  await linha(p, 'Estela Marques').waitFor();
  await semAviso(p);
  await foto(p, 'criar-carteira-3', {
    de: ['.lc-cab', '.lc-tbl'],
    folga: 8,
    marcas: [linha(p, 'Estela Marques')]
  });
});
