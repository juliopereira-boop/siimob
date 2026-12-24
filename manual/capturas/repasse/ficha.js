// Repasse: as abas do processo (dados, documentos, valores, histórico, eventos) e a entrevista.
process.env.LANGUAGE = 'pt_BR';
const { palco } = require('../../ferramentas/palco');

palco('repasse', async ({ abrir, foto, calmo }) => {
  const cartao = (p, nome) => p.locator('.k-card', { hasText: nome }).first();
  const M = '#modal-card-bg .modal';
  const ficha = async (nome, aba) => {
    const p = await abrir('repasse/andamento');
    await cartao(p, nome).locator('text=Gerenciar').click();
    await p.locator('#e-name').waitFor();
    if (aba) await p.click(`#modal-card-bg [data-mtab=${aba}]`);
    await calmo(p);
    return p;
  };
  const topo = async (p, altura) => {
    const m = await p.locator(M).boundingBox();
    return { x: m.x, y: m.y, width: m.width, height: Math.min(altura, m.height) };
  };
  await Promise.all([
    (async () => {
      const p = await ficha('Felipe Arruda');
      await foto(p, 'editar-os-dados-1', { de: M });
      const venc = p.locator('#mc-body .form-group', { hasText: 'Venc. Avaliacao' }).first();
      await foto(p, 'acompanhar-prazos-1', { de: await topo(p, 460), marcas: [venc] });
      await p.locator('#mc-body textarea').last().scrollIntoViewIfNeeded();
      await foto(p, 'editar-os-dados-2', { de: M });
    })(),
    (async () => {
      const p = await ficha('Clarice Pontes', 'docs');
      await foto(p, 'anexar-documentos-1', {
        de: await topo(p, 420),
        marcas: [
          { em: '#doc-type-sel', n: 1 },
          { em: '[data-alvo=doc-attach]', n: 2 }
        ]
      });
      await p.selectOption('#doc-type-sel', 'Comprovante de renda');
      await p.setInputFiles('#doc-attach', {
        name: 'holerites-clarice.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4')
      });
      await p.locator('#doc-list', { hasText: 'holerites-clarice.pdf' }).waitFor();
      await calmo(p);
      await foto(p, 'anexar-documentos-2', { de: '#doc-list', folga: 24 });
    })(),
    (async () => {
      const p = await ficha('Felipe Arruda', 'valores');
      await foto(p, 'preencher-os-valores-1', { de: M });
      await p.locator('#vr-previsto').fill('298.000,00');
      await p.locator('#vr-previsto').press('Tab');
      const alvo = ['#vr-financiado', '#vr-saldo'].map(s => p.locator('.form-group', { has: p.locator(s) }));
      await foto(p, 'preencher-os-valores-2', { de: await topo(p, 430), marcas: alvo });
    })(),
    (async () => {
      const p = await ficha('Felipe Arruda', 'hist');
      await foto(p, 'consultar-o-historico-1', { de: M });
      await p.click('#modal-card-bg [data-mtab=evts]');
      await calmo(p);
      await p.fill('#new-comment', 'Cliente confirmou presença na entrevista.');
      await p.locator('#new-comment').scrollIntoViewIfNeeded();
      await foto(p, 'consultar-o-historico-2', { de: M, marcas: ['#new-comment'] });
      await p.click('[data-acao=addComment]');
      await calmo(p, 700);
      await p.locator('#mc-body').evaluate(e => (e.scrollTop = 0));
      await foto(p, 'consultar-o-historico-3', { de: await topo(p, 330) });
    })(),
    (async () => {
      const p = await abrir('repasse/andamento');
      const c = cartao(p, 'Adriana Melo');
      const g = c.locator('.ent-btn');
      await foto(p, 'agendar-entrevista-1', { de: c, folga: 12, marcas: [g.nth(1)] });
      await g.nth(1).click();
      await p.locator('#modal-agendamento-bg').waitFor();
      const d = new Date(Date.now() + 864e5 * 3).toISOString().slice(0, 10);
      await p.locator('#modal-agendamento-bg input[type=date]').fill(d);
      await p.locator('#modal-agendamento-bg input[type=time]').fill('10:30');
      await p.fill('#agd-obs', 'Levar RG original e comprovante de renda.');
      await foto(p, 'agendar-entrevista-2', { de: '#modal-agendamento-bg .modal' });
      await p.click('[data-acao=confirmAgendamento]');
      await calmo(p, 700);
      await foto(p, 'agendar-entrevista-3', { de: cartao(p, 'Adriana Melo'), folga: 12 });
    })()
  ]);
});
