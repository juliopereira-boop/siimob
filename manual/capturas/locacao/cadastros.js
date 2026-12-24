// Locação: painel, pessoas e imóveis.
const { TELA, M } = require('./comum');
const { palco } = require('../../ferramentas/palco');

palco('locacao', async ({ abrir, foto, calmo }) => {
  await Promise.all([
    (async () => {
      const p = await abrir('locacao');
      await foto(p, 'acompanhar-o-painel-1', { altura: 620 });
      const v = p.getByText('Contratos vencendo (60 dias)').locator('xpath=..');
      const a = p.getByText('Cobranças em atraso').locator('xpath=..');
      await foto(p, 'acompanhar-o-painel-2', { de: [a, v] });
    })(),
    (async () => {
      const p = await abrir('locacao/pessoas', TELA);
      await foto(p, 'cadastrar-pessoas-1', { altura: 520, marcas: ['[data-acao=lcNovaPessoa]'] });
      await p.click('[data-acao=lcNovaPessoa]');
      await p.fill('#lp-nome', 'Beatriz Salgado');
      await p.fill('#lp-doc', '00010055533');
      await p.fill('#lp-fone', '98 90000-3099');
      await p.fill('#lp-email', 'beatriz.salgado@exemplo.com');
      await p.fill('#lp-endereco', 'Rua das Amendoeiras, 50');
      await p.fill('#lp-pix', 'beatriz.salgado@exemplo.com');
      await p.locator('.lp-papel').first().check();
      const papeis = p.locator('fieldset, .lc-largo', { has: p.locator('.lp-papel') }).last();
      await foto(p, 'cadastrar-pessoas-2', { de: M, marcas: [papeis] });
    })(),
    (async () => {
      const p = await abrir('locacao/imoveis', TELA);
      await foto(p, 'cadastrar-imoveis-1', { altura: 640, marcas: ['[data-acao=lcNovoImovel]'] });
      await p.click('[data-acao=lcNovoImovel]');
      await p.fill('#li-logr', 'Rua das Marés');
      await p.fill('#li-num', '77');
      await p.fill('#li-compl', 'Apto 804');
      await p.fill('#li-bairro', 'Calhau');
      await p.fill('#li-cidade', 'São Luís');
      await p.fill('#li-uf', 'MA');
      await p.fill('#li-area', '84');
      await p.fill('#li-quartos', '3');
      await p.fill('#li-vagas', '2');
      await p.fill('#li-aluguel', '3000');
      await p.fill('#li-cond', '650');
      await p.fill('#li-iptu', '160');
      await foto(p, 'cadastrar-imoveis-2', { de: M });
      await p.click('[data-acao=lcDonoMais]');
      const d = p.locator('#li-donos .lc-dono');
      const n = await d.count();
      await d.nth(0).locator('select').selectOption({ label: 'Otávio Bragança' });
      await d.nth(0).locator('input').fill('60');
      if (n > 1) {
        await d.nth(1).locator('select').selectOption({ label: 'Célia Bragança' });
        await d.nth(1).locator('input').fill('40');
      }
      await p.locator('#li-donos').scrollIntoViewIfNeeded();
      await foto(p, 'cadastrar-imoveis-3', {
        de: p.locator('fieldset', { has: p.locator('#li-donos') }),
        folga: 14
      });
      await calmo(p);
    })()
  ]);
});
