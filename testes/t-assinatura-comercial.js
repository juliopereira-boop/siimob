// Assinatura eletrônica no contrato da venda.
// O que precisa valer está no topo de apoio-assinatura.js.
const { abrir, checa, fim, mundo, OPC, terminar, texto, XSS } = require('./apoio-assinatura');

const contrato = (m = {}) => ({
  id: 'cc1',
  tenant_id: 't1',
  comercial_id: 'co1',
  versao: 1,
  status: 'GERADO',
  provedor: null,
  storage_key: 't1/comercial/co1/ct.pdf',
  criado_em: '2026-12-20T10:00:00Z',
  ...m
});
const pessoasPA = url =>
  url.includes('/rest/v1/a1_pa_pessoas') && /select=id,email/.test(decodeURIComponent(url))
    ? [{ id: 'pe1', email: 'maria@x.com' }]
    : undefined;
async function abaContrato(p) {
  await p.waitForSelector('[data-acao=abrirDossie][data-id=co1]');
  await p.click('[data-acao=abrirDossie][data-id=co1]');
  await p.click('#dos-tabs [data-aba=contrato]');
  await p.waitForSelector('#ct-lista .linha');
  await p.waitForTimeout(400);
}

async function comercial() {
  console.log('\nComercial: sem conta conectada');
  {
    const e = mundo({ contratos: [contrato()] });
    const a = await abrir('thecred/comercial', { antes: e.antes, modulos: ['COMERCIAL', 'PRE_ANALISE'] });
    await abaContrato(a.p);
    checa(
      'nada muda na tela',
      (await a.p.locator('[data-acao=assinarContrato]').count()) === 0 &&
        (await a.p.locator('[data-acao=marcarAssinado]').count()) === 1
    );
    checa('nem dica de PDF', !/assinar pelo sistema/.test(await texto(a.p, '#ct-lista')));
    await fim(a);
  }
  console.log('\nComercial: arquivo que não é PDF e quem não pode');
  {
    const e = mundo({
      opcoes: OPC,
      contratos: [
        contrato({ storage_key: 't1/comercial/co1/foto.png' }),
        contrato({ id: 'cc0', status: 'ASSINADO' })
      ]
    });
    const a = await abrir('thecred/comercial', { antes: e.antes, modulos: ['COMERCIAL'] });
    await abaContrato(a.p);
    checa(
      'foto e contrato assinado não oferecem envio',
      (await a.p.locator('[data-acao=assinarContrato]').count()) === 0
    );
    checa(
      'e a tela explica o PDF uma vez só',
      ((await texto(a.p, '#ct-lista')).match(/registre o contrato com o PDF/g) || []).length === 1
    );
    await fim(a);
  }

  console.log('\nComercial: enviar e acompanhar');
  const e = mundo({ opcoes: OPC, contratos: [contrato()], mais: pessoasPA });
  const a = await abrir('thecred/comercial', { antes: e.antes, modulos: ['COMERCIAL', 'PRE_ANALISE'] });
  const { p } = a;
  await abaContrato(p);
  await p.fill('#ct-prov', 'digitando');
  await p.click('[data-acao=assinarContrato]');
  await p.waitForSelector('#ass-janela[open]');
  checa(
    'comprador vem com o e-mail do cadastro',
    (await p.inputValue('.ass-linha [data-c=email]')) === 'maria@x.com' &&
      (await p.inputValue('.ass-linha [data-c=papel]')) === 'comprador'
  );
  checa(
    'a conta padrão vem escolhida, sem aviso de teste',
    (await p.inputValue('#ass-prov')) === 'zapsign' && (await p.isHidden('#ass-teste'))
  );
  await p.selectOption('#ass-prov', 'clicksign');
  checa('escolher a conta de teste avisa que não vale', await p.isVisible('#ass-teste'));
  await p.selectOption('#ass-prov', 'zapsign');
  await p.fill('.ass-linha [data-c=nome]', 'Maria');
  await p.click('#ass-ok');
  checa(
    'sem sobrenome não envia',
    /nome e sobrenome/.test(await texto(p, '#ass-erro')) && !e.fez('enviar').length
  );
  await p.fill('.ass-linha [data-c=nome]', 'Maria Titular');
  await p.click('[data-acao=assMais]');
  checa(
    'adicionar leva o cursor à pessoa nova e conta no botão',
    (await p.evaluate(() => document.activeElement.getAttribute('aria-label'))) === 'Nome da pessoa 2' &&
      /2 pessoas/.test(await texto(p, '#ass-ok'))
  );
  checa(
    'e não perde o que já foi escrito',
    (await p.inputValue('.ass-linha:nth-child(1) [data-c=nome]')) === 'Maria Titular'
  );
  await p.fill('.ass-linha:nth-child(2) [data-c=nome]', 'Carlos Lima');
  await p.fill('.ass-linha:nth-child(2) [data-c=email]', 'MARIA@x.com');
  await p.click('#ass-ok');
  checa(
    'mesmo e-mail para dois não envia',
    /próprio e-mail/.test(await texto(p, '#ass-erro')) && !e.fez('enviar').length
  );
  await p.fill('.ass-linha:nth-child(2) [data-c=email]', 'carlos@x.com');
  await p.selectOption('.ass-linha:nth-child(2) [data-c=papel]', 'vendedor');
  await p.fill('#ass-titulo', 'Contrato 101');
  await p.check('#ass-ordem');
  e.falha = { erro: 'recusado', detalhe: 'saldo insuficiente' };
  await p.click('#ass-ok');
  await p.waitForFunction(() => /saldo insuficiente/.test(document.querySelector('#ass-erro').textContent));
  checa(
    'recusa do provedor aparece e a janela segue preenchida',
    (await p.inputValue('.ass-linha:nth-child(2) [data-c=nome]')) === 'Carlos Lima' &&
      !(await p.isDisabled('#ass-ok'))
  );
  e.falha = null;
  await p.click('#ass-ok');
  await p.waitForSelector('.ass[data-ass=as1]');
  const env = e.fez('enviar').pop();
  checa(
    'o pedido saiu completo',
    JSON.stringify(env) ===
      JSON.stringify({
        origem: 'comercial',
        contrato_id: 'cc1',
        provedor: 'zapsign',
        titulo: 'Contrato 101',
        prazo_dias: 30,
        mensagem: '',
        em_ordem: true,
        pessoas: [
          { nome: 'Maria Titular', email: 'maria@x.com', papel: 'comprador' },
          { nome: 'Carlos Lima', email: 'carlos@x.com', papel: 'vendedor' }
        ],
        acao: 'enviar'
      }),
    JSON.stringify(env)
  );
  checa('janela fechou', (await p.locator('#ass-janela').count()) === 0);
  checa(
    'andamento: 0 de 2, com link de cada um',
    /0 de 2 assinaram/.test(await texto(p, '.ass')) &&
      (await p.locator('.ass [data-acao=assCopiar]').count()) === 2
  );
  checa(
    'em assinatura, "Marcar assinado" e novo envio somem',
    (await p.locator('[data-acao=marcarAssinado],[data-acao=assinarContrato]').count()) === 0
  );
  checa('o formulário de novo contrato não foi apagado', (await p.inputValue('#ct-prov')) === 'digitando');
  await p.click('[data-acao=assLembrar]');
  await p.waitForFunction(() => /Lembrete enviado/.test(document.querySelector('.ass-aviso').textContent));
  checa('lembrete do pedido certo', e.fez('lembrar')[0].id === 'as1');

  e.proxima = () => {
    Object.assign(e.pedidos[0], {
      situacao: 'assinada',
      concluido_em: '2026-12-27T10:00:00Z',
      arquivo_assinado: 't1/comercial/co1/assinado_as1.pdf'
    });
    e.pedidos[0].pessoas.forEach(x =>
      Object.assign(x, { situacao: 'assinou', assinou_em: '2026-12-27T10:00:00Z', link: null })
    );
    Object.assign(e.contratos[0], { status: 'ASSINADO', assinado_em: '2026-12-27T10:00:00Z' });
  };
  await p.click('[data-acao=assAtualizar]');
  await p.waitForSelector('[data-acao=assAbrir]');
  checa(
    'todos assinaram: contrato vira ASSINADO sozinho',
    /ASSINADO/.test(await texto(p, '#ct-lista .pill')) && /Assinado por todos/.test(await texto(p, '.ass'))
  );
  await p.evaluate(() => (window.open = u => (window.__abriu = u)));
  await p.click('[data-acao=assAbrir]');
  await p.waitForTimeout(300);
  checa('abre o PDF assinado', /assinado_as1\.pdf/.test(e.assinou || ''), e.assinou);
  await fim(a);

  console.log('\nComercial: recusado, incompleto e só leitura');
  const base = {
    contrato_id: 'cc1',
    documento: null,
    provedor: 'clicksign',
    titulo: 'x',
    prazo: '2027-01-25',
    criado_em: '2026-12-26T12:00:00Z',
    concluido_em: '2026-12-26T13:00:00Z',
    arquivo_assinado: null,
    pessoas: [
      { ordem: 1, nome: 'Zé ' + XSS, email: 'ze@x.com', papel: 'comprador', situacao: 'recusou', link: null }
    ]
  };
  const g = mundo({
    opcoes: OPC,
    contratos: [contrato()],
    pedidos: [
      { ...base, id: 'r1', situacao: 'recusada', motivo: 'Valor ' + XSS, pode_mexer: true },
      { ...base, id: 'i1', situacao: 'incompleta', motivo: null, pode_mexer: true }
    ]
  });
  const c = await abrir('thecred/comercial', { antes: g.antes, modulos: ['COMERCIAL'], semCsp: true });
  await abaContrato(c.p);
  checa('motivo da recusa na tela', /Motivo: Valor/.test(await texto(c.p, '[data-ass=r1]')));
  checa(
    'incompleta diz que não marcou assinado',
    /não foi marcado como assinado/.test(await texto(c.p, '[data-ass=i1]'))
  );
  checa('e dá para enviar de novo', (await c.p.locator('[data-acao=assinarContrato]').count()) === 1);
  await fim(c);
  const h = mundo({
    contratos: [contrato({ status: 'AGUARDANDO_ASSINATURA' })],
    pedidos: [{ ...base, id: 'v1', situacao: 'enviada', concluido_em: null, pode_mexer: false }]
  });
  const d = await abrir('thecred/comercial', { antes: h.antes, modulos: ['COMERCIAL'] });
  await abaContrato(d.p);
  checa(
    'quem só acompanha vê o andamento sem botão',
    (await d.p.locator('.ass').count()) === 1 && (await d.p.locator('.ass button').count()) === 0
  );
  await fim(d);
}

(async () => {
  await comercial();
  terminar();
})();
