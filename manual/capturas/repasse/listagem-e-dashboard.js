// Repasse: listagem (lote, duplicados, relatório) e dashboard.
process.env.LANGUAGE = 'pt_BR';
const { palco } = require('../../ferramentas/palco');

palco('repasse', async ({ abrir, foto, calmo }) => {
  await Promise.all([
    (async () => {
      const p = await abrir('repasse/listagem');
      await foto(p, 'usar-a-listagem-1', { altura: 860 });
      const cx = p.locator('table input[type=checkbox]');
      await cx.nth(1).check();
      await cx.nth(2).check();
      await p.locator('#bulk-bar').waitFor();
      await calmo(p);
      const t = await p.locator('table').first().boundingBox();
      await foto(p, 'usar-a-listagem-2', {
        de: ['#bulk-bar', { x: t.x, y: t.y, width: t.width, height: 160 }],
        marcas: ['#bulk-bar']
      });
      await p.click('[data-acao=clearSelection]');
      await p.getByText('CPFs duplicados').click();
      await calmo(p);
      const volta = p.getByRole('button', { name: 'Ver todos' });
      const d = await p.locator('table').first().boundingBox();
      await foto(p, 'usar-a-listagem-3', {
        de: [volta, { ...d, height: Math.min(d.height, 200) }],
        marcas: [volta]
      });
    })(),
    (async () => {
      const p = await abrir('repasse/listagem');
      await p.click('#btn-filtrar-lista');
      await calmo(p);
      await p.locator('#filter-bar select').first().selectOption({ label: 'Parque dos Mangues' });
      await calmo(p);
      await foto(p, 'gerar-relatorio-1', { altura: 640, marcas: ['#btn-exportar'] });
    })(),
    (async () => {
      const p = await abrir('repasse');
      await foto(p, 'ler-o-dashboard-1', { altura: 740 });
      await p.click('#btn-filtrar-dash');
      await calmo(p);
      await foto(p, 'ler-o-dashboard-2', { de: ['#btn-filtrar-dash', '#dash-filter-bar'] });
      await p.click('#btn-filtrar-dash');
      for (const [n, t] of [
        ['ler-o-dashboard-3', 'Funil por Etapa'],
        ['ler-o-dashboard-4', 'Onde o Funil Trava'],
        ['acompanhar-prazos-2', null]
      ]) {
        const alvo = t ? p.getByText(t, { exact: false }).last() : p.locator('#agenda-calendar');
        await alvo.evaluate(e => e.scrollIntoView({ block: 'start' }));
        await p.evaluate(() => window.scrollBy(0, -140));
        await foto(p, n, { altura: 860 });
      }
    })()
  ]);
});
