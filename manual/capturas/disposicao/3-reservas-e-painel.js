// Disposição: lista de reservas e painel do gestor.
const { palco } = require('../../ferramentas/palco');
palco('disposicao', async ({ abrir, foto, calmo }) => {
  const lista = async () => {
    const p = await abrir('disposicao/reservas');
    await foto(p, 'acompanhar-reservas-1', {
      altura: 640,
      marcas: [
        { em: '#dp-rs-filtro', n: 1 },
        { em: p.locator('#dp-reservas .dp-urgente'), n: 2 },
        { em: p.locator('#dp-reservas .dp-link').first(), n: 3 }
      ]
    });
    await p.locator('#dp-rs-filtro button', { hasText: 'Canceladas e vencidas' }).click();
    await calmo(p);
    await foto(p, 'acompanhar-reservas-2', { altura: 560 });
  };
  const painel = async () => {
    const p = await abrir('disposicao/dashboard', { tela: { width: 1480, height: 1000 } });
    await foto(p, 'painel-da-disposicao-1', { marcas: ['#dp-dash-emp'] });
    const card = async (t, n) => {
      const c = p.locator('.pn-card', { hasText: t }).first();
      await c.scrollIntoViewIfNeeded();
      await foto(p, n, { de: c, folga: 14 });
    };
    await card('Por tipologia', 'painel-da-disposicao-2');
    await card('Estoque parado', 'painel-da-disposicao-3');
  };
  await Promise.all([lista(), painel()]);
});
