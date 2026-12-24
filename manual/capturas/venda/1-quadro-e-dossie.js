// Venda: quadro, filtros, listagem, dashboard e as abas do dossiê.
const { palco } = require('../../ferramentas/palco');
const segura = p =>
  p.evaluate(() => {
    const tira = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (!this.classList || !this.classList.contains('toast')) tira.call(this);
    };
  });
palco('venda', async ({ abrir, foto, calmo, sql }) => {
  const M = '#modal-dossie .modal';
  const id = nome =>
    sql(`select id from a1_comerciais where origem_snapshot->'participantes'->0->>'nome' = '${nome}'`);
  const dossie = async (nome, aba, opc = {}) => {
    const p = await abrir('comercial?id=' + id(nome), { tela: { width: 1480, height: 1000 }, ...opc });
    await p.waitForSelector('#modal-dossie:not(.hidden)');
    await calmo(p);
    if (aba) await p.click(`#dos-tabs [data-dt=${aba}]`);
    await calmo(p);
    await segura(p);
    return p;
  };
  const quadro = async () => {
    const p = await abrir('comercial', { tela: { width: 1480, height: 1000 } });
    await foto(p, 'acompanhar-no-quadro-1', {
      altura: 760,
      marcas: [
        { em: '#kpis', n: 1 },
        { em: '#filtros', n: 2 },
        { em: p.locator('.k-col').nth(1), n: 3 }
      ]
    });
    const c = p.locator('.co-card', { hasText: 'Otto Bandeira' });
    await foto(p, 'acompanhar-no-quadro-2', { de: c, folga: 26 });
    await p.selectOption('#f-corretor', { label: 'Camila Rocha' });
    await calmo(p);
    await foto(p, 'filtrar-e-listar-vendas-1', {
      altura: 640,
      marcas: [
        { em: '#f-busca', n: 1 },
        { em: '#f-situacao', n: 2 },
        { em: '#f-corretor', n: 3 },
        { em: '#f-inicio', n: 4 },
        { em: p.locator('#filtros .seg'), n: 5 },
        { em: '#fila-contagem', n: 6 }
      ]
    });
    const l = await abrir('comercial/listagem', { tela: { width: 1480, height: 900 } });
    await foto(l, 'filtrar-e-listar-vendas-2', { altura: 820 });
  };
  const painel = async () => {
    const p = await abrir('comercial/dashboard', { tela: { width: 1480, height: 1500 } });
    await calmo(p, 900);
    await foto(p, 'dashboard-1', { altura: 900 });
    console.log((await p.locator('#vista-painel').innerText()).slice(0, 2500));
    await foto(p, 'dashboard-2', { de: { x: 0, y: 730, width: 1480, height: 690 }, folga: 0 });
  };
  const abas = async () => {
    const p = await dossie('Nádia Cordeiro', 'origem');
    await foto(p, 'consultar-a-origem-1', { de: M, folga: 22, marcas: ['#dos-tabs [data-dt=origem]'] });
    await p.click('#dos-tabs [data-dt=documentos]');
    await calmo(p);
    await foto(p, 'consultar-a-origem-2', {
      de: M,
      folga: 22,
      marcas: [p.locator('[data-acao=baixarDocumentoOrigem]').first()]
    });
    await p.click('#dos-tabs [data-dt=checklist]');
    await calmo(p);
    await p.locator('#dos-body input[type=checkbox]:not([disabled]):not(:checked)').first().click();
    await calmo(p, 600);
    await foto(p, 'checklist-e-historico-1', { de: M, folga: 22 });
    await p.click('#dos-tabs [data-dt=historico]');
    await calmo(p);
    await foto(p, 'checklist-e-historico-2', {
      de: ['#modal-dossie .modal-hdr', p.locator('.tl-item').nth(5)],
      folga: 10
    });
  };
  const proposta = async () => {
    const p = await dossie('Eduarda Lacerda');
    await foto(p, 'montar-a-proposta-1', {
      de: M,
      folga: 22,
      marcas: [
        { em: '#p-venda', n: 1 },
        { em: '#p-entrada', n: 2 },
        { em: '#p-desc', n: 3 },
        { em: '#p-com', n: 4 }
      ]
    });
    await p.fill('#p-desc', '');
    await p.locator('#p-desc').pressSequentially('250000');
    await p.fill('#p-com', '4');
    await p.fill('#p-obs', 'Cliente pede vencimento das parcelas no dia 10.');
    await p.locator('[data-acao=salvarProposta]').scrollIntoViewIfNeeded();
    await foto(p, 'montar-a-proposta-2', { de: M, folga: 22, marcas: ['[data-acao=salvarProposta]'] });
    await p.locator('#p-empresa').scrollIntoViewIfNeeded();
    await foto(p, 'definir-responsaveis-1', {
      de: M,
      folga: 22,
      marcas: [
        { em: '#p-empresa', n: 1 },
        { em: '#p-correspondente', n: 2 },
        { em: '#p-analista', n: 3 }
      ]
    });
    await p.locator('.condicao-proposta').first().scrollIntoViewIfNeeded();
    const n = await p.locator('.condicao-proposta').count();
    await p
      .locator('.condicao-proposta')
      .nth(n - 1)
      .locator('[data-acao=removerCondicaoProposta]')
      .click();
    await calmo(p);
    await p.locator('#p-conferencia').scrollIntoViewIfNeeded();
    await foto(p, 'condicoes-de-pagamento-1', {
      de: M,
      folga: 22,
      marcas: [
        { em: '[data-acao=adicionarCondicaoProposta]', n: 1 },
        { em: '#p-conferencia', n: 2 }
      ]
    });
    console.log(n, await p.locator('#p-conferencia').innerText());
  };
  await Promise.all([quadro(), painel()]);
  await Promise.all([abas(), proposta()]);
});
