// Pré-análise: assistente de novo processo, à mão e pela ficha do lead.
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
  const cpf = n => sql(`select demo.cpf(${n})`);
  const pega = sel => ({ de: sel, folga: 22 });
  const manual = async () => {
    const p = await abrir('pre-analise', { como: 'camila', tela: { width: 1480, height: 960 } });
    await segura(p);
    await foto(p, 'criar-pre-analise-1', { altura: 560, marcas: ['#btn-nova'] });
    await p.click('#btn-nova');
    await calmo(p);
    await p.selectOption('#w-empr', { label: 'Parque dos Mangues' });
    await calmo(p);
    await p.selectOption('#w-bloco', { label: 'B2' }).catch(() => p.selectOption('#w-bloco', { index: 2 }));
    await calmo(p);
    const op = await p.locator('#w-unidade-id option', { hasText: 'B2-303' }).first().getAttribute('value');
    await p.selectOption('#w-unidade-id', op);
    await calmo(p);
    const m = '#modal-nova .modal';
    await foto(p, 'criar-pre-analise-2', {
      ...pega(m),
      marcas: [
        { em: '#w-empr', n: 1 },
        { em: '#w-unidade-id', n: 2 },
        { em: '#w-aval', n: 3 },
        { em: '#nova-avancar', n: 4 }
      ]
    });
    await p.click('#nova-avancar');
    await p.fill('#w-doc', cpf(370));
    await p.click('[data-acao=buscarPessoa]');
    await calmo(p);
    await p.fill('#w-nome', 'Vanessa Guimarães');
    await p.fill('#w-nasc', '1992-04-18');
    await p.selectOption('#w-ec', 'Casado(a)');
    await p.fill('#w-tel', '98 90000-3370');
    await p.fill('#w-mail', 'vanessa@exemplo.com');
    await p.fill('#w-cj-doc', cpf(371));
    await p.fill('#w-cj-nome', 'Leandro Guimarães');
    await p.fill('#w-cj-renda', '3200,00');
    await foto(p, 'criar-pre-analise-3', {
      ...pega(m),
      marcas: [
        { em: '#w-doc', n: 1 },
        { em: '[data-acao=buscarPessoa]', n: 2 },
        { em: '#w-cj-nome', n: 3 }
      ]
    });
    await p.selectOption('#w-ec', 'Solteiro(a)');
    await p.click('#nova-avancar');
    await p.fill('#w-renda', '4800,00');
    await p.selectOption('#w-fonte', 'CLT');
    await foto(p, 'criar-pre-analise-4', {
      ...pega(m),
      marcas: [
        { em: '#w-renda', n: 1 },
        { em: '#nova-avancar', n: 2 }
      ]
    });
    await p.click('#nova-avancar');
    await p.waitForSelector('#modal-dossie:not(.hidden)');
    await foto(p, 'criar-pre-analise-5', pega('#modal-dossie .modal'));
  };
  const lead = async () => {
    const p = await abrir('crm/andamento', { tela: { width: 1480, height: 960 } });
    await p.locator('text=Gustavo Leal').first().click();
    await p.waitForSelector('#ml-pre');
    await calmo(p);
    await foto(p, 'criar-pelo-lead-1', { ...pega('#modal-lead .modal'), marcas: ['#ml-pre'] });
    await p.click('#ml-pre');
    await p.waitForSelector('#w-empr');
    await calmo(p);
    await foto(p, 'criar-pelo-lead-2', pega('#modal-nova .modal'));
    await p.selectOption('#w-empr', { label: 'Parque dos Mangues' });
    await calmo(p);
    await p.click('#nova-avancar');
    await calmo(p);
    await foto(p, 'criar-pelo-lead-3', { ...pega('#modal-nova .modal'), marcas: ['#w-nome'] });
  };
  await Promise.all([manual(), lead()]);
});
