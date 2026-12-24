// Pré-análise: as abas do dossiê (dados, pessoas, documentos, checklist, histórico).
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
  const abrirDossie = async (nome, aba, como) => {
    const p = await abrir('pre-analise', { como, tela: { width: 1480, height: 1000 } });
    await segura(p);
    await p.locator('.pa-card', { hasText: nome }).click();
    await calmo(p);
    if (aba !== 'dados') await p.click(`#dos-tabs [data-dt=${aba}]`);
    await calmo(p);
    return p;
  };
  const dados = async () => {
    const p = await abrirDossie('Gustavo Leal', 'dados');
    await foto(p, 'editar-dados-1', {
      de: m,
      folga: 22,
      marcas: [
        { em: '#dos-tabs [data-dt=dados]', n: 1 },
        { em: '#dos-body .btn-primary', n: 2 }
      ]
    });
  };
  const pessoas = async () => {
    const p = await abrirDossie('Gustavo Leal', 'pessoas', 'camila');
    await foto(p, 'compradores-e-renda-1', {
      de: m,
      folga: 22,
      marcas: ['[data-acao=abrirAdicionarPessoa]']
    });
    await p.click('[data-acao=abrirAdicionarPessoa]');
    await p.fill('#pa-pessoa-doc', sql('select demo.cpf(372)'));
    await p.fill('#pa-pessoa-nome', 'Regina Leal');
    await p.fill('#pa-pessoa-tel', '98 90000-3372');
    await p.fill('#pa-pessoa-renda', '3100,00');
    await p.fill('#pa-pessoa-fonte', 'Aposentada');
    await foto(p, 'compradores-e-renda-2', {
      de: m,
      folga: 22,
      marcas: ['[data-acao=salvarPessoaAdicional]']
    });
    await p.click('[data-acao=salvarPessoaAdicional]');
    await p.waitForSelector('.toast');
    await calmo(p);
    await p.click('#dos-tabs [data-dt=pessoas]');
    await calmo(p);
    await foto(p, 'compradores-e-renda-3', {
      de: m,
      folga: 22,
      marcas: [p.locator('#dos-body .linha', { hasText: 'Renda familiar' })]
    });
  };
  const docs = async () => {
    const p = await abrirDossie('Tainá Vasques', 'documentos', 'camila');
    await p.selectOption('#doc-tipo', 'Comprovante de renda');
    await p.setInputFiles('#doc-arq', {
      name: 'contracheque-novembro.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4 manual')
    });
    await foto(p, 'enviar-documentos-1', {
      de: m,
      folga: 22,
      marcas: [
        { em: '#doc-tipo', n: 1 },
        { em: '#doc-arq', n: 2 },
        { em: '#btn-doc', n: 3 }
      ]
    });
    await p.click('#btn-doc');
    await p.locator('#dos-body .linha', { hasText: 'contracheque' }).waitFor();
    await calmo(p);
    await foto(p, 'enviar-documentos-2', {
      de: m,
      folga: 22,
      marcas: [p.locator('#dos-body .linha', { hasText: 'contracheque' })]
    });
  };
  const conferir = async () => {
    const p = await abrirDossie('Gustavo Leal', 'documentos', 'ingrid');
    const linha = t => p.locator('#dos-body .linha', { hasText: t });
    await foto(p, 'conferir-documentos-1', {
      de: m,
      folga: 22,
      marcas: [
        { em: linha('Comprovante de renda').locator('text=Abrir'), n: 1 },
        { em: linha('Comprovante de renda').locator('text=Aprovar'), n: 2 },
        { em: linha('Comprovante de renda').locator('text=Reprovar'), n: 3 }
      ]
    });
    await linha('Comprovante de renda').locator('text=Reprovar').click();
    await p.waitForSelector('.toast');
    await calmo(p);
    await foto(p, 'conferir-documentos-2', { de: m, folga: 22, marcas: [linha('Comprovante de renda')] });
  };
  const check = async () => {
    const p = await abrirDossie('Beatriz Amorim', 'checklist', 'marcelo');
    await foto(p, 'checklist-1', { de: m, folga: 22 });
    const i = p.locator('#dos-body .linha', { hasText: 'Autorização de consulta' });
    await i.locator('input').click();
    await calmo(p, 600);
    await foto(p, 'checklist-2', { de: m, folga: 22, marcas: [i] });
  };
  const hist = async () => {
    const p = await abrirDossie('Samuel Andrade', 'historico');
    await foto(p, 'historico-1', { de: m, folga: 22 });
  };
  await Promise.all([dados(), pessoas(), docs(), check(), hist()]);
  await conferir();
});
