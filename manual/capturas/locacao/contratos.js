// Locação: criar, garantir, ativar, documento, assinatura, reajuste, renovação e saída.
const { TELA, M, linha, acao, topo, rolar, campo } = require('./comum');
const { palco } = require('../../ferramentas/palco');

palco('locacao', async ({ abrir, foto, calmo, sql }) => {
  // Uma conta de assinatura conectada e um contrato já enviado.
  sql(`insert into a1_assinatura_conexoes (tenant_id, provedor, ambiente, conta, codigo, segredo_id, padrao)
       values (demo.t(), 'clicksign', 'producao', 'Vila Nova Imóveis', repeat('a1', 24), gen_random_uuid(), true)
       on conflict (tenant_id, provedor) do update set problema = null;
       insert into a1_assinaturas (id, tenant_id, lc_contrato_id, lc_documento, provedor, titulo, situacao, arquivo, prazo, enviado_em)
       select demo.id('las-1'), demo.t(), id, 'contrato_residencial', 'clicksign', 'Contrato de locação residencial CT-0004', 'enviada', 'x/y.pdf', current_date + 26, now() - interval '4 days'
         from a1_lc_contratos where id = demo.id('lk-4');
       insert into a1_assinatura_pessoas (assinatura_id, tenant_id, ordem, nome, email, papel, situacao, assinou_em, link) values
         (demo.id('las-1'), demo.t(), 1, 'Marta Figueira', 'marta.figueira@exemplo.com', 'locador', 'assinou', now() - interval '3 days', null),
         (demo.id('las-1'), demo.t(), 2, 'Lívia Tavares', 'livia.tavares@exemplo.com', 'locatario', 'pendente', null, 'https://exemplo.com/assinar');`);
  const abrirContrato = async nome => {
    const p = await abrir('locacao/contratos', TELA);
    await linha(p, nome).locator('[data-acao=lcAbrirContrato]').click();
    await p.locator(M).waitFor();
    await calmo(p, 500);
    return p;
  };
  await Promise.all([
    (async () => {
      const p = await abrir('locacao/contratos', TELA);
      await foto(p, 'criar-contrato-1', { altura: 640, marcas: ['[data-acao=lcNovoContrato]'] });
      await p.click('[data-acao=lcNovoContrato]');
      await p.selectOption('#lk-imovel', { index: 1 });
      await p.selectOption('#lk-inquilino', { label: 'Paula Rezende' });
      await p.fill('#lk-aluguel', '3000');
      await p.selectOption('#lk-indice', 'IPCA');
      await foto(p, 'criar-contrato-2', { de: M });
      await p.selectOption('#lk-gtipo', 'caucao');
      await p.fill('#lk-gvalor', '6000');
      const g = p.locator('fieldset', { has: p.locator('#lk-gtipo') });
      await rolar(p, '#lk-gtipo');
      await foto(p, 'definir-garantia-e-encargos-1', { de: g });
      await rolar(p, '#lk-taxa');
      await foto(p, 'definir-garantia-e-encargos-2', {
        de: [campo(p, '#lk-multa'), campo(p, '#lk-mresc'), campo(p, '#lk-rdias')]
      });
      await p.click('[data-acao=lcEncargoMais]');
      await p.click('[data-acao=lcEncargoMais]');
      const e = p.locator('.lc-encargo');
      await e.nth(0).locator('.le-desc').fill('Condomínio');
      await e.nth(0).locator('.le-valor').fill('650');
      await e.nth(1).locator('.le-desc').fill('IPTU');
      await e.nth(1).locator('.le-valor').fill('160');
      await e.nth(1).locator('select').selectOption('proprietario');
      await rolar(p, '#lk-encargos');
      await foto(p, 'definir-garantia-e-encargos-3', {
        de: p.locator('fieldset', { has: p.locator('#lk-encargos') })
      });
    })(),
    (async () => {
      const p = await abrir('locacao/contratos', TELA);
      const l = linha(p, 'Paula Rezende');
      await foto(p, 'ativar-contrato-1', { de: ['thead', l], marcas: [l.locator('[data-acao=lcAtivar]')] });
      await l.locator('[data-acao=lcDocumento]').click();
      await calmo(p, 600);
      await foto(p, 'gerar-o-documento-1', { de: M });
      await p.locator('[data-acao=lcFechar]').first().click();
      await l.locator('[data-acao=lcAtivar]').click();
      await calmo(p, 700);
      await foto(p, 'ativar-contrato-2', { de: ['thead', linha(p, 'Paula Rezende')] });
      await linha(p, 'Rafael Quintino').locator('[data-acao=lcDocumento]').click();
      await calmo(p, 600);
      const env = p.locator('[data-acao=lcAssinar]');
      await foto(p, 'enviar-para-assinatura-1', { de: await topo(p, 420), marcas: [env] });
      await env.click();
      await p.locator('#ass-janela').waitFor();
      await foto(p, 'enviar-para-assinatura-2', { de: '#ass-janela' });
    })(),
    (async () => {
      const p = await abrir('locacao/contratos', TELA);
      await linha(p, 'Lívia Tavares').locator('[data-acao=lcDocumento]').click();
      await calmo(p, 700);
      await foto(p, 'enviar-para-assinatura-3', { de: '#lc-doc-assinatura', folga: 24 });
    })(),
    (async () => {
      const p = await abrir('locacao/contratos', TELA);
      await p.click('[data-acao=lcModelos]');
      await calmo(p, 500);
      await foto(p, 'editar-os-modelos-1', { de: M });
      await p.locator('.lc-campos summary').click();
      await rolar(p, '.lc-campos');
      await foto(p, 'editar-os-modelos-2', { de: '.lc-campos' });
    })(),
    (async () => {
      const p = await abrirContrato('Rafael Quintino');
      await foto(p, 'abrir-a-ficha-do-contrato-1', { de: M });
      await foto(p, 'reajustar-o-aluguel-1', { de: await topo(p, 460), marcas: ['#lc-reaj-box'] });
      await acao(p, 'lcReajustar').click();
      await calmo(p, 500);
      await foto(p, 'reajustar-o-aluguel-2', { de: M });
      await p.click('#lc-modal-ok');
      await calmo(p, 800);
      await linha(p, 'Rafael Quintino').locator('[data-acao=lcAbrirContrato]').click();
      await calmo(p, 600);
      const h = p.locator('.lc-ficha-h', { hasText: 'Histórico' });
      await foto(p, 'reajustar-o-aluguel-3', { de: [h, h.locator('xpath=following-sibling::*[1]')] });
    })(),
    (async () => {
      const p = await abrirContrato('Igor Valadão');
      await foto(p, 'lancar-despesa-ou-credito-1', { de: M, marcas: [acao(p, 'lcLancar')] });
      await acao(p, 'lcLancar').click();
      await p.fill('#ll-desc', 'Conserto do chuveiro');
      await p.fill('#ll-valor', '220');
      await foto(p, 'lancar-despesa-ou-credito-2', { de: M });
    })(),
    (async () => {
      const p = await abrirContrato('Lívia Tavares');
      await foto(p, 'renovar-contrato-1', { de: M, marcas: [acao(p, 'lcRenovar')] });
      await acao(p, 'lcRenovar').click();
      await p.fill('#lw-meses', '30');
      await p.fill('#lw-valor', '3250');
      await p.fill('#lw-obs', 'Aditivo assinado pelas duas partes');
      await foto(p, 'renovar-contrato-2', { de: M });
      await p.click('#lc-modal-ok');
      await calmo(p, 800);
      await linha(p, 'Lívia Tavares').locator('[data-acao=lcAbrirContrato]').click();
      await calmo(p, 600);
      await foto(p, 'renovar-contrato-3', { de: M });
    })(),
    (async () => {
      const p = await abrirContrato('Joana Saldanha');
      await foto(p, 'encerrar-ou-rescindir-1', { de: M, marcas: [acao(p, 'lcEncerrar')] });
      await acao(p, 'lcEncerrar').click();
      await calmo(p, 700);
      await foto(p, 'encerrar-ou-rescindir-2', { de: M });
      const q = await abrirContrato('Sérgio Campelo');
      await foto(q, 'encerrar-ou-rescindir-3', {
        de: M,
        marcas: [q.locator('.lc-modal [data-tipo=entrega_chaves]')]
      });
      await q.locator('.lc-modal [data-tipo=entrega_chaves]').click();
      await calmo(q, 500);
      await foto(q, 'gerar-o-documento-2', { de: await topo(q, 620) });
    })()
  ]);
});
