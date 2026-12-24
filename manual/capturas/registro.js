// Registro: quadro, etapas, dados, ITBI, cartório, matrícula, histórico, listagem e arquivar.
process.env.LANGUAGE = 'pt_BR';
const { palco } = require('../ferramentas/palco');

palco('registro', async ({ abrir, foto, calmo }) => {
  const M = '#modal-det-bg .modal';
  const ficha = async (nome, aba) => {
    const p = await abrir('registro');
    await p
      .locator('.k-card, .kcard, [class*=card]', { hasText: nome })
      .last()
      .getByText('Abrir', { exact: true })
      .click();
    await p.locator('#md-title', { hasText: nome }).waitFor();
    if (aba) await p.locator('#modal-det-bg [data-acao=switchModalTab]', { hasText: aba }).click();
    await calmo(p);
    return p;
  };
  const topo = async (p, h) => {
    const m = await p.locator(M).boundingBox();
    return { x: m.x, y: m.y, width: m.width, height: Math.min(h, m.height) };
  };
  await Promise.all([
    (async () => {
      const p = await abrir('registro');
      await foto(p, 'conhecer-o-quadro-1', { altura: 480 });
      const c = n => p.locator('.k-card', { hasText: n }).first();
      await foto(p, 'conhecer-o-quadro-2', { de: [c('Milena Castro'), c('Nelson Abrantes')], folga: 12 });
      await foto(p, 'conhecer-o-quadro-3', {
        de: ['#rg-search', '#rg-filter-itbi'],
        marcas: ['#rg-filter-itbi']
      });
      await c('Karen Dourado').dragTo(c('Leandro Fontes'));
      await calmo(p, 500);
      await foto(p, 'mover-de-etapa-1', { altura: 640 });
    })(),
    (async () => {
      const p = await ficha('Milena Castro');
      await foto(p, 'atualizar-os-dados-1', { de: M });
      await foto(p, 'mover-de-etapa-2', { de: await topo(p, 170), marcas: ['#md-stage-sel'] });
    })(),
    (async () => {
      const p = await ficha('Leandro Fontes', 'ITBI');
      await foto(p, 'controlar-o-itbi-1', { de: M, marcas: ['#itbi-radio-group'] });
      await p.click('.itbi-radio-btn[data-val=pago]');
      await p.fill('#md-itbi-pago-em', new Date().toISOString().slice(0, 10));
      await p.locator('#modal-det-bg [data-acao=saveCase]').click();
      await calmo(p, 600);
      await foto(p, 'controlar-o-itbi-2', {
        de: p.locator('.k-card', { hasText: 'Leandro Fontes' }).first(),
        folga: 12
      });
    })(),
    (async () => {
      const p = await ficha('Nelson Abrantes', 'Cartório');
      await foto(p, 'acompanhar-o-cartorio-1', { de: M, marcas: ['#md-exig-desc'] });
      const q = await ficha('Olívia Freitas', 'Cartório');
      const g = s => q.locator('.form-group', { has: q.locator(s) });
      await foto(q, 'registrar-a-matricula-1', {
        de: M,
        marcas: [g('#md-matricula'), g('#md-registro-dt'), g('#md-entrega-banco-dt')]
      });
    })(),
    (async () => {
      const p = await ficha('Nelson Abrantes', 'Histórico');
      await foto(p, 'consultar-o-historico-1', { de: M });
    })(),
    (async () => {
      const p = await ficha('Karen Dourado');
      await foto(p, 'arquivar-um-processo-1', { de: M, marcas: ['#modal-det-bg [data-acao=archiveCase]'] });
    })(),
    (async () => {
      const p = await abrir('registro/listagem');
      await foto(p, 'usar-a-listagem-1', { altura: 520 });
      await p.selectOption('#rg-list-itbi', 'pago');
      await calmo(p);
      await foto(p, 'usar-a-listagem-2', { de: ['#rg-list-search', 'table'], marcas: ['#rg-list-itbi'] });
      await foto(p, 'registrar-a-matricula-2', { de: 'table' });
    })()
  ]);
});
