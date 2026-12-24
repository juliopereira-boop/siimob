// Financeiro › Conciliação: importar o extrato, conciliar, criar, ignorar, desfazer.
const fs = require('fs');
const os = require('os');
const path = require('path');
const roteiro = require('./comum');

// Extrato de mentira, com datas perto de hoje.
const dia = n => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};
const linhas = [
  [3, '1450.00', 'PIX RECEBIDO MARIO BASTOS'],
  [2, '-89.70', 'PAPELARIA MODERNA'],
  [2, '-132.40', 'POSTO AVENIDA'],
  [1, '620.00', 'DEPOSITO EM DINHEIRO'],
  [1, '-58.00', 'ESTACIONAMENTO CENTRO'],
  [0, '-14.90', 'TARIFA PIX']
];
const OFX = `OFXHEADER:100
DATA:OFXSGML

<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>999<ACCTID>40210-7</BANKACCTFROM>
<BANKTRANLIST><DTSTART>${dia(3)}<DTEND>${dia(0)}
${linhas.map(([d, v, t], i) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${dia(d)}<TRNAMT>${v}<FITID>M${i}<MEMO>${t}</STMTTRN>`).join('\n')}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

roteiro(async ({ abrir, foto, calmo, campo, linha, ok, semAviso }) => {
  const janela = '.lc-modal';
  const p = await abrir('financeiro/conciliacao', { tela: { width: 1480, height: 960 } });

  // ── Uma a uma ──
  await foto(p, 'conciliar-extrato-1', {
    marcas: [
      { em: campo(p, '#fn-f-conta'), n: 1 },
      { em: campo(p, '#fn-f-ext'), n: 2 },
      { em: '[data-acao="fnExtAuto"]', n: 3 },
      { em: linha(p, 'CLIMA BOM').getByText('Conciliar', { exact: true }), n: 4 }
    ]
  });
  await linha(p, 'CLIMA BOM').getByText('Conciliar', { exact: true }).click();
  await foto(p, 'conciliar-extrato-2', {
    de: janela,
    marcas: [p.locator('[data-acao="fnExtUsar"]').first()]
  });
  await p.locator('[data-acao="fnExtUsar"]').first().click();
  await p.getByText('Linha conciliada.').waitFor();
  await semAviso(p);

  // ── Automático ──
  await p.locator('[data-acao="fnExtAuto"]').click();
  await p.locator('.lc-toast').waitFor();
  await calmo(p);
  await p.selectOption('#fn-f-ext', 'conciliado');
  await semAviso(p);
  await foto(p, 'conciliar-extrato-3', {
    de: ['.lc-cab', linha(p, 'CLIMA BOM')],
    folga: 14,
    marcas: [linha(p, 'CLIMA BOM').getByText('Desfazer')]
  });
  await p.selectOption('#fn-f-ext', 'pendente');

  // ── Sem par: criar, ignorar, desfazer ──
  await foto(p, 'lancar-direto-do-extrato-1', {
    de: ['.lc-filtros', '.lc-tbl'],
    folga: 8,
    marcas: [
      { em: linha(p, 'TARIFA COBRANCA').getByText('Conciliar', { exact: true }), n: 1 },
      { em: linha(p, 'TRANSF ENTRE CONTAS').getByText('Ignorar'), n: 2 }
    ]
  });
  await linha(p, 'TARIFA COBRANCA').getByText('Conciliar', { exact: true }).click();
  await foto(p, 'lancar-direto-do-extrato-2', { de: janela, marcas: ['[data-acao="fnExtCriar"]'] });
  await p.locator('[data-acao="fnExtCriar"]').click();
  await p.fill('#fx-desc', 'Tarifa de cobrança dos boletos');
  await p.selectOption('#fx-cat', { label: 'Tarifas bancárias' });
  await foto(p, 'lancar-direto-do-extrato-3', { de: janela, marcas: [ok(p)] });
  await ok(p).click();
  await p.getByText('Lançamento criado e conciliado.').waitFor();
  await linha(p, 'TRANSF ENTRE CONTAS').getByText('Ignorar').click();
  await p.getByText('Linha ignorada.').waitFor();
  await p.selectOption('#fn-f-ext', 'ignorado');
  await semAviso(p);
  await foto(p, 'lancar-direto-do-extrato-4', {
    de: ['.lc-filtros', '.lc-tbl'],
    folga: 8,
    marcas: [linha(p, 'TRANSF').getByText('Desfazer')]
  });
  await linha(p, 'TRANSF').getByText('Desfazer').click();
  await p.getByText('Conciliação desfeita.').waitFor();

  // ── Importar ──
  const arquivo = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'extrato-')), 'extrato-da-semana.ofx');
  fs.writeFileSync(arquivo, OFX);
  await p.selectOption('#fn-f-ext', 'pendente');
  await semAviso(p);
  await foto(p, 'importar-extrato-1', { altura: 480, marcas: ['[data-acao="fnExtImportar"]'] });
  await p.locator('[data-acao="fnExtImportar"]').click();
  await p.setInputFiles('#fx-arquivo', arquivo);
  await p.getByText('PAPELARIA MODERNA').waitFor();
  await foto(p, 'importar-extrato-2', {
    de: janela,
    marcas: [
      { em: campo(p, '#fx-conta'), n: 1 },
      { em: campo(p, '#fx-arquivo'), n: 2 },
      { em: '#fx-previa', n: 3 },
      { em: ok(p), n: 4 }
    ]
  });
  await ok(p).click();
  await linha(p, 'PAPELARIA MODERNA').waitFor();
  fs.rmSync(path.dirname(arquivo), { recursive: true });
  await semAviso(p);
  await foto(p, 'importar-extrato-3', { de: ['.lc-cab', linha(p, 'PAPELARIA MODERNA')], folga: 14 });
});
