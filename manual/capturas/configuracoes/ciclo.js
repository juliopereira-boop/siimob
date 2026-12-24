// Ciclo de Distribuição: quem recebe cada pré-análise nova.
const { palco } = require('../../ferramentas/palco');
const { campo, vista, tela } = require('./comum');

palco('configuracoes', async ({ abrir, foto, calmo }) => {
  const p = await abrir('configuracoes/pre-analise/ciclo-de-distribuicao', { tela });
  await calmo(p, 700);
  await p.fill('#ciclo-nome', 'Equipe principal');
  await p.locator('#ciclo-empresa').selectOption({ label: 'Ponte Crédito Imobiliário' });
  await calmo(p, 400);
  await p.locator('#ciclo-corr').selectOption({ label: 'Sabrina Couto' });
  for (const nome of ['Ingrid Lopes', 'Marcelo Pinho'])
    await p.locator('.ciclo-analista', { hasText: nome }).locator('input').check();
  await foto(p, 'distribuir-pre-analises-entre-analistas-1', {
    de: vista('ciclo-pa'),
    marcas: [
      campo(p, '#ciclo-nome', 1),
      campo(p, '#ciclo-modo', 2),
      campo(p, '#ciclo-empresa', 3),
      campo(p, '#ciclo-corr', 4),
      { em: p.locator('.ciclo-analista').first(), n: 5 },
      { em: '#ciclo-salvar', n: 6 }
    ]
  });
  await p.click('#ciclo-salvar');
  await calmo(p, 900);
  await p.click('#ciclo-ativar');
  await calmo(p, 4500);
  await foto(p, 'distribuir-pre-analises-entre-analistas-2', {
    de: vista('ciclo-pa'),
    marcas: [
      { em: p.locator('.ciclo-config .ciclo-status'), n: 1 },
      { em: p.locator('.ciclo-resumo tbody tr').first(), n: 2 }
    ]
  });

  const pa = await abrir('pre-analise');
  await pa.getByText('+ Nova Pré-análise').click();
  await calmo(pa, 700);
  await pa.locator('#w-analista').scrollIntoViewIfNeeded();
  await foto(pa, 'distribuir-pre-analises-entre-analistas-3', {
    marcas: [campo(pa, '#w-analista', 1)],
    altura: 860
  });
});
