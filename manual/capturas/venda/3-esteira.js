// Venda: mover de etapa, concluir com o envio ao Repasse, cancelar.
const { palco } = require('../../ferramentas/palco');
const segura = p =>
  p.evaluate(() => {
    const tira = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (!this.classList || !this.classList.contains('toast')) tira.call(this);
    };
  });
palco('venda', async ({ abrir, foto, calmo, sql }) => {
  const quadro = async (opc = {}) => {
    const p = await abrir('comercial', { tela: { width: 1480, height: 860 }, ...opc });
    await segura(p);
    return p;
  };
  const mover = async (p, nome, col) => {
    await p.evaluate(() => (document.getElementById('toast-wrap').innerHTML = ''));
    await p
      .locator('.co-card', { hasText: nome })
      .dragTo(p.locator('.k-col').nth(col), { targetPosition: { x: 80, y: 60 } });
    await p.locator('.toast').last().waitFor();
    await calmo(p, 700);
    console.log(nome, '→', col, ':', await p.locator('.toast').last().innerText());
  };
  const etapas = async () => {
    const p = await quadro();
    await foto(p, 'mover-de-etapa-1', {
      altura: 860,
      marcas: [
        { em: p.locator('.co-card', { hasText: 'Marcos Vilhena' }), n: 1 },
        { em: p.locator('.k-col').nth(1), n: 2 }
      ]
    });
    await mover(p, 'Marcos Vilhena', 1);
    await foto(p, 'mover-de-etapa-2', {
      altura: 860,
      marcas: [p.locator('.co-card', { hasText: 'Marcos Vilhena' }), p.locator('.toast').last()]
    });
    await mover(p, 'Marcos Vilhena', 3);
    await foto(p, 'mover-de-etapa-3', { de: p.locator('.toast').last(), folga: 20 });
    // Cancelar
    await mover(p, 'Lorena Pires', 4);
    await p.locator('.co-card', { hasText: 'Lorena Pires' }).scrollIntoViewIfNeeded();
    await foto(p, 'cancelar-a-venda-1', {
      altura: 860,
      marcas: [p.locator('.co-card', { hasText: 'Lorena Pires' }), p.locator('.toast').last()]
    });
    const d = await abrir('disposicao', { tela: { width: 1480, height: 900 } });
    const un = sql(
      `select u.id from a1_unidades u join a1_developments e on e.id=u.empreendimento_id where e.name='Jardim das Dunas' and u.codigo='B3-204'`
    );
    await d.locator(`.un[data-id="${un}"]`).click();
    await calmo(d, 700);
    await foto(d, 'cancelar-a-venda-2', { de: '#dp-hist', folga: 24 });
    console.log(sql(`select status from a1_unidades where id='${un}'`));
  };
  const concluir = async () => {
    const idN = sql(
      `select id from a1_comerciais where origem_snapshot->'participantes'->0->>'nome' = 'Nádia Cordeiro'`
    );
    const p = await abrir('comercial?id=' + idN, { tela: { width: 1480, height: 860 } });
    await p.waitForSelector('#modal-dossie:not(.hidden)');
    await segura(p);
    await p.click('#dos-tabs [data-dt=repasse]');
    await calmo(p);
    await foto(p, 'concluir-e-enviar-ao-repasse-1', {
      de: '#modal-dossie .modal',
      folga: 22,
      marcas: ['#dos-tabs [data-dt=repasse]']
    });
    await p.click('#dos-tabs [data-dt=contrato]');
    await calmo(p);
    await p.click('[data-acao=marcarAssinado]');
    await calmo(p, 600);
    await p.click('#modal-dossie .modal-close');
    await mover(p, 'Nádia Cordeiro', 3);
    await foto(p, 'concluir-e-enviar-ao-repasse-2', {
      altura: 860,
      marcas: [p.locator('.co-card', { hasText: 'Nádia Cordeiro' }), p.locator('.toast').last()]
    });
    await p.locator('.co-card', { hasText: 'Nádia Cordeiro' }).click();
    await p.waitForSelector('#modal-dossie:not(.hidden)');
    await calmo(p);
    await p.click('#dos-tabs [data-dt=repasse]');
    await calmo(p);
    await foto(p, 'concluir-e-enviar-ao-repasse-3', {
      de: '#modal-dossie .modal',
      folga: 22,
      marcas: [p.locator('text=Abrir o Repasse')]
    });
    await p.click('#modal-dossie .modal-close');
  };
  await Promise.all([etapas(), concluir()]);
});
