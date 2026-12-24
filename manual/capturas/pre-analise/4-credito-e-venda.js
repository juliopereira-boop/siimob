// Pré-análise: decisão de crédito, ficha em PDF e a passagem para a reserva ou venda.
const { palco } = require('../../ferramentas/palco');
// O aviso de baixo some em segundos: aqui ele fica até a foto.
const segura = p =>
  p.evaluate(() => {
    const tira = Element.prototype.remove;
    Element.prototype.remove = function () {
      if (!this.classList || !this.classList.contains('toast')) tira.call(this);
    };
  });
palco('pre-analise', async ({ abrir, foto, calmo, sql }) => {
  const m = '#modal-dossie .modal';
  const abrirDossie = async (nome, aba, como, h = 1080) => {
    const p = await abrir('pre-analise', { como, tela: { width: 1480, height: h } });
    await segura(p);
    await p.locator('.pa-card', { hasText: nome }).click();
    await calmo(p);
    await p.click(`#dos-tabs [data-dt=${aba}]`);
    await calmo(p);
    return p;
  };
  const credito = async () => {
    const p = await abrirDossie('Gustavo Leal', 'credito', 'ingrid');
    const v = {
      'c-fin': '213000,00',
      'c-sub': '0,00',
      'c-fgts': '18500,00',
      'c-prest': '1890,00',
      'c-prazo': '360',
      'c-motivo': 'Dentro da política de crédito'
    };
    for (const [k, x] of Object.entries(v)) await p.fill('#' + k, x);
    await foto(p, 'registrar-decisao-de-credito-1', {
      de: m,
      folga: 22,
      marcas: [
        { em: '#c-status', n: 1 },
        { em: '#c-fin', n: 2 },
        { em: '#c-total', n: 3 },
        { em: '[data-acao=salvarCredito]', n: 4 }
      ]
    });
    await p.click('[data-acao=salvarCredito]');
    await p.waitForSelector('.toast');
    await calmo(p);
    await p.click('#dos-tabs [data-dt=credito]');
    await foto(p, 'registrar-decisao-de-credito-2', {
      marcas: ['#dos-situacao', '#dos-body .linha', '.toast']
    });
  };
  const ficha = async () => {
    const p = await abrirDossie('Samuel Andrade', 'credito', 'ingrid');
    await foto(p, 'ficha-de-aprovacao-1', { de: m, folga: 22, marcas: ['[data-acao=gerarFichaAprovacao]'] });
    const [j] = await Promise.all([
      p.context().waitForEvent('page'),
      p.click('[data-acao=gerarFichaAprovacao]')
    ]);
    await j.setViewportSize({ width: 860, height: 1140 });
    await calmo(j);
    await foto(j, 'ficha-de-aprovacao-2');
  };
  const reservar = async () => {
    const p = await abrirDossie('Yasmin Portela', 'comercial');
    await foto(p, 'levar-para-a-venda-1', { de: m, folga: 22, marcas: ['#btn-reservar-unidade'] });
    await p.click('#btn-reservar-unidade');
    await p.waitForSelector('#dp-reserva');
    await calmo(p, 800);
    await foto(p, 'levar-para-a-venda-2');
    const q = await abrirDossie('Otto Bandeira', 'comercial');
    await foto(q, 'levar-para-a-venda-4', { de: m, folga: 22, marcas: [q.locator('text=Abrir na Venda')] });
  };
  await Promise.all([credito(), ficha(), reservar()]);
  // Sem o módulo Disposição o botão verde é outro.
  sql(`delete from a1_tenant_modules where module_key = 'DISPOSICAO'`);
  const p = await abrirDossie('Samuel Andrade', 'comercial');
  await p.click('#btn-iniciar-venda');
  await calmo(p);
  await p.fill('#v-venda', '289000,00');
  await p.click('[data-acao=adicionarCondicaoVenda]');
  await p.fill('#v-condicoes [data-campo=valor]', '33500,00');
  await calmo(p);
  await foto(p, 'levar-para-a-venda-3', {
    de: '#modal-venda .modal',
    folga: 22,
    marcas: [
      { em: '#v-venda', n: 1 },
      { em: '[data-acao=adicionarCondicaoVenda]', n: 2 },
      { em: '#venda-confirmar', n: 3 }
    ]
  });
  await p.click('#venda-confirmar');
  await p.waitForSelector('.toast');
});
