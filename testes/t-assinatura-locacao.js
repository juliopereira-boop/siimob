// Assinatura eletrônica na Locação, com o PDF feito no navegador.
// O que precisa valer está no topo de apoio-assinatura.js.
const { abrir, checa, fim, mundo, OPC, terminar, texto } = require('./apoio-assinatura');

async function locacao() {
  console.log('\nLocação: PDF e envio');
  const tab = {
    a1_lc_pessoas: [
      {
        id: 'pe1',
        nome: 'Ana Dona Ltda 2',
        email: 'ana@x.com',
        papeis: ['proprietario'],
        documento: '12345678000199',
        ativo: true
      },
      { id: 'pe3', nome: 'Inês Conceição', email: 'ines@x.com', papeis: ['inquilino'], ativo: true },
      { id: 'pe4', nome: 'Fábio Fiador', email: 'fabio@x.com', papeis: ['fiador'], ativo: true }
    ],
    a1_lc_imoveis: [
      {
        id: 'im1',
        tenant_id: 't1',
        seq: 1,
        tipo: 'casa',
        finalidade: 'residencial',
        logradouro: 'Rua A',
        numero: '1',
        cidade: 'São Luís',
        uf: 'MA',
        situacao: 'alugado'
      }
    ],
    a1_lc_imovel_donos: [{ imovel_id: 'im1', pessoa_id: 'pe1', percentual: 100 }],
    a1_lc_contratos: [
      {
        id: 'ct1',
        tenant_id: 't1',
        seq: 1,
        imovel_id: 'im1',
        inquilino_id: 'pe3',
        status: 'ativo',
        data_inicio: '2026-12-01',
        prazo_meses: 30,
        dia_vencimento: 10,
        valor_aluguel: 2500,
        indice_reajuste: 'IGPM',
        mes_reajuste: 12,
        garantia_tipo: 'fiador',
        fiador_id: 'pe4',
        multa_atraso_pct: 10,
        juros_mes_pct: 1,
        multa_rescisao_alugueis: 3,
        taxa_adm_pct: 10,
        repasse_dias: 5,
        encargos: []
      }
    ]
  };
  const mais = url => {
    const m = /rest\/v1\/(a1_lc_[a-z_]+)/.exec(url);
    if (m) return tab[m[1]] || [];
    return /rpc\/a1_lc_/.test(url) ? [] : undefined;
  };
  const abreDoc = async (e, nome) => {
    const a = await abrir('thecred/locacao', {
      antes: e.antes,
      modulos: ['LOCACAO'],
      usuario: { id: 'u1', tenant_id: 't1', name: 'Julio', role: 'owner', tenant_name: nome }
    });
    await a.p.evaluate(() => {
      const b = document.createElement('button');
      b.id = 'abre-doc';
      b.dataset.acao = 'lcDocumento';
      b.dataset.id = 'ct1';
      document.body.appendChild(b);
      b.click();
    });
    await a.p.waitForSelector('#lc-doc-previa article');
    await a.p.waitForTimeout(400);
    return a;
  };
  const semConta = await abreDoc(mundo({ mais }), 'Imob');
  checa(
    'sem conta conectada o documento abre como sempre',
    (await texto(semConta.p, '#lc-doc-assinatura')).trim() === '' &&
      (await semConta.p.locator('#lc-modal-ok').count()) === 1
  );
  await fim(semConta);

  const e = mundo({ opcoes: [OPC[0]], mais });
  const a = await abreDoc(e, 'Imobiliária “São Luís”');
  const { p } = a;
  await p.click('[data-acao=lcAssinar]');
  await p.waitForSelector('#ass-janela[open]');
  const quem = await p.$$eval('.ass-linha', ls =>
    ls.map(l => [...l.querySelectorAll('input,select')].map(i => i.value).join('|'))
  );
  checa(
    'locador, locatário e fiador já vêm',
    JSON.stringify(quem) ===
      JSON.stringify([
        'Ana Dona Ltda 2|ana@x.com|locador',
        'Inês Conceição|ines@x.com|locatario',
        'Fábio Fiador|fabio@x.com|fiador'
      ]),
    JSON.stringify(quem)
  );
  // Sem a regra de box-sizing o nome do documento e a mensagem vazavam da margem.
  const fora = await p.evaluate(() => {
    const j = document.getElementById('ass-janela').getBoundingClientRect();
    const campos = [
      ...document.querySelectorAll('#ass-janela input:not([type=checkbox]), #ass-janela textarea')
    ];
    const vaza = campos.filter(c => {
      const r = c.getBoundingClientRect();
      const pai = c.parentElement.getBoundingClientRect();
      return r.width && (r.right > j.right - 8 || r.left < j.left + 8 || r.right > pai.right + 1);
    });
    return { n: campos.length, vaza: vaza.map(c => c.id || c.dataset.c || c.tagName) };
  });
  checa('os campos da janela cabem na margem', fora.n > 3 && !fora.vaza.length, JSON.stringify(fora));
  await p.click('#ass-ok');
  checa(
    'empresa assina pelo representante, e nenhum PDF subiu',
    /pelo representante/.test(await texto(p, '#ass-erro')) && !e.uploads.length
  );
  await p.fill('.ass-linha:nth-child(1) [data-c=nome]', 'Rita Representante');
  await p.click('[data-acao=assMais]');
  await p.fill('.ass-linha:nth-child(4) [data-c=nome]', 'Tadeu Testemunha');
  await p.fill('.ass-linha:nth-child(4) [data-c=email]', 'tadeu@x.com');
  await p.selectOption('.ass-linha:nth-child(4) [data-c=papel]', 'testemunha');
  await p.click('#ass-ok');
  await p.waitForSelector('#lc-doc-assinatura .ass');
  const up = e.uploads[0];
  checa(
    'PDF na pasta do contrato',
    /^t1\/locacao\/assinaturas\/ct1\/\d+_contrato_residencial\.pdf$/.test(up.caminho),
    up.caminho
  );
  const env = e.fez('enviar')[0];
  checa(
    'o envio aponta para ele e diz qual documento',
    env.arquivo === up.caminho &&
      env.documento === 'contrato_residencial' &&
      env.origem === 'locacao' &&
      !('linha' in env.pessoas[0])
  );
  // Lê o PDF que subiu com o leitor do próprio sistema, não com o gerador.
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(up.corpo, 'latin1')), verbosity: 0 })
    .promise;
  let t = '';
  for (let i = 1; i <= doc.numPages; i++)
    t +=
      (await (await doc.getPage(i)).getTextContent()).items
        .map(x => x.str + (x.hasEOL ? '\n' : ''))
        .join('') + '\n';
  const liso = t.replace(/\s+/g, ' ');
  checa(
    'o PDF tem o texto com acento e aspas',
    liso.includes('Contrato de locação residencial') &&
      liso.includes('ADMINISTRADORA: Imobiliária “São Luís”') &&
      liso.includes('LOCATÁRIO: Inês Conceição'),
    liso.slice(0, 300)
  );
  checa(
    'a cláusula não perde palavra',
    liso.includes('sujeita o LOCATÁRIO à multa de 10% sobre o valor devido e a juros de 1% ao mês')
  );
  checa(
    'cada pessoa tem o lugar de assinar, na ordem',
    ['1', 'Ana Dona Ltda 2', '2', 'Inês Conceição', '3', 'Fábio Fiador', '4', 'Tadeu Testemunha'].every(
      (x, i, l) => i % 2 || new RegExp(`\\[\\[ass${x}\\]\\] ?_+ ${l[i + 1]}`).test(liso)
    ),
    liso.slice(-600)
  );
  checa(
    'a segunda testemunha segue em branco',
    liso.includes('Testemunha 2 (nome e CPF)') && !liso.includes('Testemunha 1 (')
  );
  checa(
    'com o pedido aberto não dá para enviar outro',
    (await p.locator('[data-acao=lcAssinar]').count()) === 0
  );
  await p.click('[data-acao=assCancelar]');
  await p.waitForSelector('[data-acao=lcAssinar]');
  checa(
    'cancelou: volta a oferecer o envio e guarda o histórico',
    /Cancelado/.test(await texto(p, '#lc-doc-assinatura'))
  );
  await fim(a);

  const f = mundo({ opcoes: [OPC[0]], mais });
  const c = await abreDoc(f, '');
  await c.p.click('[data-acao=lcAssinar]');
  await c.p.fill('.ass-linha:nth-child(1) [data-c=nome]', 'Rita Representante');
  await c.p.click('#ass-ok');
  await c.p.waitForFunction(() => /sem preencher/.test(document.querySelector('#ass-erro').textContent));
  checa(
    'campo faltando no contrato barra o envio e diz qual',
    /administradora\.nome/.test(await texto(c.p, '#ass-erro')) && !f.uploads.length && !f.fez('enviar').length
  );
  await fim(c);
}

(async () => {
  await locacao();
  terminar();
})();
