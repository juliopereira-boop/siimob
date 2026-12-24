// Pré-análise: quadro, listagem, prazos, mover de etapa e dashboard.
const { palco } = require('../../ferramentas/palco');
// O aviso de baixo some em segundos: aqui ele fica até a foto.
const segura = p =>
  p.evaluate(() => {
    const tira = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (!this.classList || !this.classList.contains('toast')) tira.call(this);
    };
  });
palco('pre-analise', async ({ abrir, foto, calmo }) => {
  const quadro = async () => {
    const p = await abrir('pre-analise', { tela: { width: 1480, height: 1100 } });
    await foto(p, 'acompanhar-no-quadro-1', {
      altura: 740,
      marcas: [
        { em: p.locator('text=Andamento').first(), n: 1 },
        { em: '#kpis', n: 2 },
        { em: p.locator('.k-col').nth(1), n: 3 }
      ]
    });
    const c = p.locator('.pa-card', { hasText: 'Beatriz Amorim' });
    await foto(p, 'acompanhar-no-quadro-2', {
      de: c,
      folga: 26,
      marcas: [c.locator('.chips'), c.locator('.card-doc')]
    });

    // Filtros
    await foto(p, 'filtrar-pre-analises-1', {
      de: ['#filtros'],
      folga: 12,
      marcas: [
        { em: '#f-busca', n: 1 },
        { em: '#f-situacao', n: 2 },
        { em: '#f-corretor', n: 3 },
        { em: '#f-empr', n: 4 },
        { em: '#f-inicio', n: 5 },
        { em: '#sla-todos', n: 6 }
      ]
    });
    await p.click('#sla-ex');
    await calmo(p);
    await foto(p, 'prazos-da-esteira-1', { marcas: ['#sla-ex'], altura: 720 });
  };
  const lista = async () => {
    const p = await abrir('pre-analise/listagem');
    await foto(p, 'prazos-da-esteira-2', {
      de: 'table.fila',
      folga: 14,
      marcas: [p.locator('table.fila th', { hasText: /prazo/i })]
    });
    await p.selectOption('#f-corretor', { label: 'Camila Rocha' });
    await calmo(p);
    await foto(p, 'filtrar-pre-analises-2', { altura: 640, marcas: ['#f-corretor', '#fila-contagem'] });
  };
  const mover = async () => {
    const p = await abrir('pre-analise', { como: 'marcelo' });
    await segura(p);
    const card = p.locator('.pa-card', { hasText: 'Rodrigo Estrela' });
    const col = n => p.locator('.k-col').nth(n);
    const de = await card.boundingBox();
    const para = await col(1).boundingBox();
    await p.mouse.move(de.x + 60, de.y + 12);
    await p.mouse.down();
    await p.mouse.move(para.x + 60, para.y + 90, { steps: 8 });
    await foto(p, 'mover-de-etapa-1', {
      altura: 760,
      marcas: [
        { em: card, n: 1 },
        { em: col(1), n: 2 }
      ]
    });
    await p.mouse.up();
    await p.waitForSelector('.toast');
    await col(1).locator('.pa-card', { hasText: 'Rodrigo Estrela' }).waitFor();
    await foto(p, 'mover-de-etapa-2', {
      marcas: ['.toast', p.locator('.pa-card', { hasText: 'Rodrigo Estrela' })]
    });
    // Um caminho que a esteira não tem.
    const q = await abrir('pre-analise');
    await segura(q);
    await q
      .locator('.pa-card', { hasText: 'Samuel Andrade' })
      .dragTo(q.locator('.k-col').nth(0), { targetPosition: { x: 80, y: 60 } });
    const t = q.locator('.toast').first();
    await t.waitFor();
    await foto(q, 'mover-de-etapa-3', { de: t, folga: 20 });
    // Falta documento obrigatório.
    const r = await abrir('pre-analise');
    await segura(r);
    await r
      .locator('.pa-card', { hasText: 'Tainá Vasques' })
      .dragTo(r.locator('.k-col').nth(1), { targetPosition: { x: 80, y: 60 } });
    await r.locator('.toast').first().waitFor();
    await foto(r, 'mover-de-etapa-4', { de: r.locator('.toast').first(), folga: 20 });
  };
  const painel = async () => {
    const p = await abrir('pre-analise/dashboard', { tela: { width: 1480, height: 1000 } });
    await foto(p, 'dashboard-1', {
      altura: 700,
      marcas: [
        { em: p.locator('.pn-topo select').first(), n: 1 },
        { em: p.locator('.pn-topo select').nth(1), n: 2 },
        { em: '#pn-kpis-pa', n: 3 }
      ]
    });
    const bloco = async (texto, nome) => {
      const b = p.locator('.pn-secao').filter({ hasText: texto }).first();
      await b.scrollIntoViewIfNeeded();
      await calmo(p);
      await foto(p, nome, { de: b, folga: 10 });
    };
    await bloco('Funil', 'dashboard-2');
    await bloco('Rankings', 'dashboard-3');
    await bloco('Fila por tempo na situação', 'dashboard-4');
  };
  await Promise.all([quadro(), lista(), mover(), painel()]);
});
