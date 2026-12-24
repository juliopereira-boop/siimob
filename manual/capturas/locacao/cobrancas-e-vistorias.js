// Locação: cobranças, repasses ao proprietário e vistorias.
const { TELA, M, linha, topo } = require('./comum');
const { palco } = require('../../ferramentas/palco');

palco('locacao', async ({ abrir, foto, calmo }) => {
  await Promise.all([
    (async () => {
      const p = await abrir('locacao/cobrancas', TELA);
      const h = new Date();
      const prox = new Date(h.getFullYear(), h.getMonth() + 1, 1);
      await foto(p, 'registrar-pagamento-1', {
        altura: 720,
        marcas: [linha(p, 'Joana Saldanha').locator('[data-acao=lcBaixar]')]
      });
      await linha(p, 'Joana Saldanha').locator('[data-acao=lcBaixar]').click();
      await calmo(p);
      await foto(p, 'registrar-pagamento-2', { de: M, marcas: ['#lb-previa'] });
      await p.click('#lc-modal-ok');
      await calmo(p, 800);
      await foto(p, 'registrar-pagamento-3', { de: ['thead', linha(p, 'Joana Saldanha')] });
      await foto(p, 'estornar-ou-cancelar-1', {
        de: ['thead', linha(p, 'Joana Saldanha')],
        marcas: [
          linha(p, 'Joana Saldanha').locator('[data-acao=lcEstornar]'),
          linha(p, 'Igor Valadão').locator('[data-acao=lcCancelar]')
        ]
      });
      await linha(p, 'Igor Valadão').locator('[data-acao=lcCancelar]').click();
      await p.fill('#lx-motivo', 'Carência negociada com o proprietário');
      await foto(p, 'estornar-ou-cancelar-2', { de: M });
      await p.locator('[data-acao=lcFechar]').first().click();
      await p.fill('#lc-f-comp', `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, '0')}`);
      await calmo(p, 500);
      await foto(p, 'gerar-cobrancas-1', {
        altura: 420,
        marcas: [
          { em: '#lc-f-comp', n: 1 },
          { em: '[data-acao=lcGerarMes]', n: 2 }
        ]
      });
      await p.click('[data-acao=lcGerarMes]');
      await calmo(p, 800);
      await foto(p, 'gerar-cobrancas-2', { altura: 640 });
    })(),
    (async () => {
      const p = await abrir('locacao/repasses', TELA);
      await p.selectOption('#lc-f-status', 'pendente');
      await calmo(p);
      await foto(p, 'pagar-repasses-1', {
        altura: 420,
        marcas: [p.locator('[data-acao=lcPagarRepasse]').first()]
      });
      await p.locator('[data-acao=lcPagarRepasse]').first().click();
      await foto(p, 'pagar-repasses-2', { de: M });
      await p.locator('[data-acao=lcFechar]').first().click();
      await p.selectOption('#lc-f-status', 'pago');
      await calmo(p);
      await foto(p, 'pagar-repasses-3', { altura: 520 });
    })(),
    (async () => {
      const p = await abrir('locacao/vistorias', TELA);
      await foto(p, 'fazer-vistoria-1', { altura: 520, marcas: ['[data-acao=lcVistNova]'] });
      await p.click('[data-acao=lcVistNova]');
      await p.selectOption('#lv-imovel', { index: 6 });
      await calmo(p);
      await foto(p, 'fazer-vistoria-2', { de: M });
      await p.locator('[data-acao=lcFechar]').first().click();
      await linha(p, 'Rascunho').locator('[data-acao=lcVistAbrir]').click();
      await calmo(p, 600);
      await foto(p, 'fazer-vistoria-3', { de: M });
      const q = await abrir('locacao/vistorias', TELA);
      await q.locator('[data-acao=lcVistComparar]').first().click();
      await calmo(q, 600);
      await foto(q, 'comparar-entrada-e-saida-2', { de: M });
      await q.locator('[data-acao=lcFechar]').first().click();
      await foto(q, 'comparar-entrada-e-saida-1', { altura: 520, marcas: ['[data-acao=lcVistComparar]'] });
      await linha(q, 'Rafael').count();
      await q.locator('[data-acao=lcVistAbrir]', { hasText: 'Ver laudo' }).last().click();
      await calmo(q, 600);
      await foto(q, 'fazer-vistoria-4', { de: await topo(q, 640) });
    })()
  ]);
});
