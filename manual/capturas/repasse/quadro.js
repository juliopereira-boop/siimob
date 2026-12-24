// Repasse: quadro, novo repasse, mover, filtros, arquivar e quem edita.
process.env.LANGUAGE = 'pt_BR'; // datas do navegador em português
const { palco } = require('../../ferramentas/palco');

palco('repasse', async ({ abrir, foto, calmo, sql }) => {
  // Uma coordenadora que edita: vê a carteira toda e precisa liberar o que é de outra pessoa.
  sql(
    `update a1_perfis set permissions = permissions || '{"editar_repasses":true}' where nome = 'Coordenador de vendas'`
  );
  const cartao = (p, nome) => p.locator('.k-card', { hasText: nome }).first();

  await Promise.all([
    (async () => {
      const p = await abrir('repasse/andamento');
      await foto(p, 'conhecer-o-quadro-1', { altura: 640 });
      await foto(p, 'conhecer-o-quadro-2', { de: cartao(p, 'Felipe Arruda'), folga: 14 });
      const cab = p.locator('.k-col', { hasText: 'Documentação' }).first();
      const c = await cab.boundingBox();
      await foto(p, 'conhecer-o-quadro-3', {
        de: { x: c.x, y: c.y, width: c.width * 3 + 24, height: 130 },
        folga: 8
      });
      // regionais e filtros
      await foto(p, 'filtrar-os-processos-1', {
        de: ['#regional-tabs', '#btn-filtrar-lista', '#btn-arquivados'],
        marcas: [
          { em: '#regional-tabs', n: 1 },
          { em: '#btn-filtrar-lista', n: 2 }
        ]
      });
      await p.click('#btn-filtrar-lista');
      await calmo(p);
      await p.locator('#filter-bar select').first().waitFor();
      await foto(p, 'filtrar-os-processos-2', { de: ['#filter-bar', '#regional-tabs'] });
      await p.fill('#f-search', 'melo adri');
      await calmo(p, 700);
      await foto(p, 'filtrar-os-processos-3', { altura: 640 });
    })(),
    (async () => {
      const p = await abrir('repasse/andamento');
      await foto(p, 'criar-um-repasse-1', { altura: 330, marcas: ['[data-acao=openNewCase]'] });
      await p.click('[data-acao=openNewCase]');
      await calmo(p);
      const f = '#modal-new-bg ';
      await p.fill(f + '#n-name', 'Vanessa Prates');
      await p.fill(f + '#n-cpf', '00010030115');
      await p.selectOption('#n-development', { label: 'Parque dos Mangues' });
      await calmo(p);
      await p.locator('#n-block').selectOption({ index: 1 });
      await calmo(p);
      await p.locator('#n-unit').selectOption({ index: 3 });
      await foto(p, 'criar-um-repasse-2', { de: '#modal-new-bg .modal' });
      for (const s of await p.locator(f + 'select:visible').all()) {
        const id = await s.getAttribute('id');
        const v = await s.inputValue();
        if (
          !v &&
          (await s.locator('option').count()) > 1 &&
          (await s.isEnabled()) &&
          !['n-development', 'n-block', 'n-unit'].includes(id)
        )
          await s.selectOption({ index: 1 });
      }
      await p
        .locator(f + 'textarea')
        .last()
        .scrollIntoViewIfNeeded();
      await foto(p, 'criar-um-repasse-3', { de: '#modal-new-bg .modal' });
      await p.click(f + '[data-acao=createCase]');
      await calmo(p, 700);
      await cartao(p, 'Vanessa Prates').waitFor();
      await foto(p, 'criar-um-repasse-4', { de: cartao(p, 'Vanessa Prates'), folga: 14 });
    })(),
    (async () => {
      const p = await abrir('repasse/andamento', { tela: { width: 1480, height: 1000 } });
      await cartao(p, 'Priscila Nogueira').locator('text=Mover').click();
      await p.locator('#fluxo-popup').waitFor();
      await foto(p, 'mover-de-etapa-1', {
        de: ['#fluxo-popup', cartao(p, 'Priscila Nogueira')],
        marcas: [
          { em: cartao(p, 'Priscila Nogueira').locator('[data-acao=openFluxo]'), n: 1 },
          { em: '#fluxo-popup', n: 2 }
        ]
      });
      await p.keyboard.press('Escape');
      await p.mouse.click(5, 300);
      await cartao(p, 'Felipe Arruda').locator('text=Gerenciar').click();
      await p.locator('#mc-stage-sel').waitFor();
      await calmo(p);
      const m = await p.locator('#modal-card-bg .modal').boundingBox();
      await foto(p, 'mover-de-etapa-2', {
        de: { x: m.x, y: m.y, width: m.width, height: 200 },
        marcas: ['#mc-stage-sel']
      });
      await p.locator('#modal-card-bg [data-acao=closeModal]').first().click();
      await cartao(p, 'Clarice Pontes').locator('text=Gerenciar').click();
      await p.locator('#mc-title', { hasText: 'Clarice' }).waitFor();
      await calmo(p);
      await p.selectOption('#mc-stage-sel', { label: 'Análise do banco' });
      await p.locator('#modal-card-bg .btn-primary:has-text("Salvar")').click();
      await p.getByText('Falta o documento obrigatório').waitFor();
      await foto(p, 'mover-de-etapa-3', { de: { x: 380, y: 560, width: 1100, height: 440 }, folga: 0 });
    })(),
    (async () => {
      const p = await abrir('repasse/andamento');
      await cartao(p, 'Adriana Melo').locator('text=Gerenciar').click();
      await p.locator('#mc-arquivar').waitFor();
      await calmo(p);
      await foto(p, 'arquivar-e-desarquivar-1', { de: '#modal-card-bg .modal', marcas: ['#mc-arquivar'] });
      await p.locator('#modal-card-bg [data-acao=closeModal]').first().click();
      await p.click('#btn-arquivados');
      await calmo(p, 600);
      await foto(p, 'arquivar-e-desarquivar-2', { altura: 640, marcas: ['#btn-arquivados'] });
      await cartao(p, 'Otávio Lemos').locator('text=Gerenciar').click();
      await p.locator('#mc-desarquivar').waitFor();
      await calmo(p);
      const m = await p.locator('#modal-card-bg .modal').boundingBox();
      await foto(p, 'arquivar-e-desarquivar-3', {
        de: { x: m.x, y: m.y + m.height - 170, width: m.width, height: 170 },
        marcas: ['#mc-desarquivar']
      });
    })(),
    (async () => {
      const p = await abrir('repasse/andamento', { como: 'renata' });
      await cartao(p, 'Davi Monteiro').locator('text=Gerenciar').click();
      await p.locator('#mc-lock').waitFor();
      await calmo(p);
      const m = await p.locator('#modal-card-bg .modal').boundingBox();
      await foto(p, 'quem-ve-e-quem-edita-1', {
        de: { x: m.x, y: m.y, width: m.width, height: 330 },
        marcas: ['#mc-lock [data-acao=liberarEdicao]']
      });
      const q = await abrir('repasse/andamento', { como: 'camila' });
      await foto(q, 'quem-ve-e-quem-edita-2', { altura: 640 });
      await cartao(q, 'Estela Viana').locator('text=Gerenciar').click();
      await q.locator('#mc-lock').waitFor();
      await calmo(q);
      const n = await q.locator('#modal-card-bg .modal').boundingBox();
      await foto(q, 'quem-ve-e-quem-edita-3', {
        de: { x: n.x, y: n.y, width: n.width, height: 250 },
        marcas: ['#mc-lock']
      });
    })()
  ]);
});
