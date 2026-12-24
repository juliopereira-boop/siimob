// Disposição: reserva pelo mapa e pela pré-análise, com o fluxo de pagamento.
const { palco } = require('../../ferramentas/palco');
palco('disposicao', async ({ abrir, foto, calmo, sql }) => {
  const M = '#dp-reserva .dp-modal';
  const idUn = (e, c) =>
    sql(
      `select u.id from a1_unidades u join a1_developments d on d.id = u.empreendimento_id where d.name = '${e}' and u.codigo = '${c}'`
    );
  const direta = async () => {
    const p = await abrir('disposicao', { como: 'camila', tela: { width: 1480, height: 1000 } });
    await p.selectOption('#dp-emp', { label: 'Parque dos Mangues' });
    await calmo(p, 700);
    await p.locator(`.un[data-id="${idUn('Parque dos Mangues', 'B2-302')}"]`).click();
    await calmo(p, 500);
    await foto(p, 'reservar-pelo-mapa-1', {
      altura: 860,
      marcas: [
        { em: `.un[data-id="${idUn('Parque dos Mangues', 'B2-302')}"]`, n: 1 },
        { em: '[data-acao=iniciarReserva]', n: 2 }
      ]
    });
    await p.click('[data-acao=iniciarReserva]');
    await calmo(p);
    const f = {
      't-nome': 'Aurora Menezes',
      't-cpf': sql('select demo.cpf(380)'),
      't-nasc': '1991-07-08',
      't-tel': '98 90000-3380',
      't-email': 'aurora@exemplo.com',
      't-prof': 'Enfermeira',
      't-renda': '8200'
    };
    for (const [k, v] of Object.entries(f)) await p.fill('#' + k, v);
    await foto(p, 'reservar-pelo-mapa-2', {
      de: M,
      folga: 22,
      marcas: [
        { em: '#t-nome', n: 1 },
        { em: '#t-ec', n: 2 },
        { em: p.locator('#dp-rs-pe .dp-btn-p'), n: 3 }
      ]
    });
    await p.locator('#dp-rs-pe .dp-btn-p').click();
    await calmo(p);
    await foto(p, 'montar-o-fluxo-1', { de: M, folga: 22 });
    const n = await p.locator('table.dp-fluxo tbody tr').count();
    console.log(
      'linhas do fluxo:',
      n,
      await p.locator('table.dp-fluxo select').evaluateAll(l => l.map(x => x.selectedOptions[0].textContent))
    );
    const linha = async (i, par, qtd, val, venc) => {
      await p.selectOption(`#fx-${i}-par`, { label: par });
      await calmo(p, 80);
      if (qtd) {
        await p.fill(`#fx-${i}-qtd`, String(qtd));
        await p.locator(`#fx-${i}-qtd`).blur();
        await calmo(p, 80);
      }
      if (val) {
        await p.fill(`#fx-${i}-val`, val);
        await p.locator(`#fx-${i}-val`).blur();
        await calmo(p, 80);
      }
      if (venc) {
        await p.fill(`#fx-${i}-venc`, venc);
        await p.locator(`#fx-${i}-venc`).blur();
        await calmo(p, 80);
      }
    };
    const dia = d => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);
    while ((await p.locator('table.dp-fluxo tbody tr').count()) < 5) {
      await p.click('[data-acao=rsAddLinha]');
      await calmo(p, 80);
    }
    await linha(0, 'Ato', 0, '12000,00', dia(5));
    await linha(1, 'Mensais', 24, '1200,00', dia(35));
    await linha(2, 'Semestrais', 4, '4000,00', dia(180));
    await linha(3, 'Financiamento', 0, '235000,00');
    await linha(4, 'FGTS', 0, '9000,00');
    await calmo(p);
    await foto(p, 'montar-o-fluxo-2', {
      de: M,
      folga: 22,
      marcas: [
        { em: '.dp-fluxo-topo', n: 1 },
        { em: '[data-acao=rsAddLinha]', n: 2 },
        { em: p.locator('[data-acao=rsCompletar]').first(), n: 3 }
      ]
    });
    await p.locator('[data-acao=rsCompletar]').nth(0).click();
    await calmo(p);
    await p.click('[data-acao=rsCronograma]');
    await calmo(p);
    await foto(p, 'montar-o-fluxo-3', { de: M, folga: 22, marcas: ['.dp-fluxo-topo .ok'] });
    await p.click('[data-acao=rsCronograma]');
    await p.locator('#dp-rs-pe .dp-btn-p').click();
    await calmo(p);
    await foto(p, 'reservar-pelo-mapa-3', { de: M, folga: 22, marcas: ['#rs-ok'] });
    await p.click('#rs-ok');
    await p.locator('.dp-sucesso').waitFor();
    await foto(p, 'reservar-pelo-mapa-4', {
      de: M,
      folga: 22,
      marcas: [p.locator('#dp-rs-pe button', { hasText: 'Abrir a venda' })]
    });
  };
  const daPA = async () => {
    const pa = sql(`select demo.id('pa-Samuel Andrade')`);
    const p = await abrir('disposicao?pa=' + pa, { tela: { width: 1480, height: 1040 } });
    await calmo(p, 900);
    await foto(p, 'reservar-pela-pre-analise-1', { de: M, folga: 22, marcas: ['#rs-pa'] });
    await p.locator('#dp-rs-pe .dp-btn-p').click();
    await calmo(p);
    await foto(p, 'reservar-pela-pre-analise-2', { de: M, folga: 22, marcas: ['.dp-fluxo-topo'] });
    await p
      .locator(M + ' [data-acao=fecharReserva]')
      .first()
      .click();
    await p
      .locator('#dp-gaveta .dp-x')
      .click()
      .catch(() => {});
    await calmo(p);
    await foto(p, 'reservar-pela-pre-analise-3', { altura: 860, marcas: ['#dp-pa-faixa'] });
  };
  await Promise.all([direta(), daPA()]);
});
