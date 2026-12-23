// Importar um PDF, recusar o que não é documento, exportar sem fórmula e o texto
// do blog: as portas por onde entra conteúdo escrito por outra pessoa.
const { pathToFileURL } = require('url');
const path = require('path');
const { abrir, checa, resumo } = require('./comum');
const { RAIZ } = require('./fonte');
const modulo = f => import(pathToFileURL(path.join(RAIZ, f)).href);

// Um PDF mínimo, com uma linha de texto.
function pdfCom(texto) {
  const fluxo = `BT /F1 12 Tf 40 700 Td (${texto}) Tj ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${fluxo.length} >>\nstream\n${fluxo}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let s = '%PDF-1.4\n';
  const pos = objs.map((o, i) => {
    const p = s.length;
    s += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const x = s.length;
  s += `xref\n0 6\n0000000000 65535 f \n${pos.map(p => String(p).padStart(10, '0') + ' 00000 n \n').join('')}`;
  return s + `trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${x}\n%%EOF`;
}

(async () => {
  const todos = [];
  console.log('== IMPORTAR PDF NO REPASSE ==');
  {
    const { b, p, erros } = await abrir('repasse.html');
    const pedidos = [];
    p.on('request', r => pedidos.push(r.url()));
    checa(
      'a biblioteca não desce na abertura',
      !(await p.evaluate(() => performance.getEntriesByType('resource').some(r => /pdf/i.test(r.name))))
    );
    await p.evaluate(texto => {
      const i = document.createElement('input');
      i.type = 'file';
      i.dataset.acaoChange = 'handlePdfFile';
      document.body.append(i);
      const dt = new DataTransfer();
      dt.items.add(new File([texto], 'proposta.pdf', { type: 'application/pdf' }));
      i.files = dt.files;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    }, pdfCom('Nome: JOANA DA SILVA CPF: 123.456.789-09'));
    await p.waitForTimeout(3500);
    checa(
      'o CPF do PDF chega ao formulário',
      /123\.?456\.?789-?09/.test(await p.inputValue('#pdf-cpf')),
      await p.inputValue('#pdf-cpf')
    );
    checa(
      'leu com o arquivo do próprio sistema',
      pedidos.some(u => /pdf\.worker/.test(u))
    );
    checa(
      'e nada veio de fora',
      pedidos.every(u => /localhost|supabase\.co|fonts\.|^blob:|^data:/.test(u)),
      pedidos.filter(u => !/localhost|supabase\.co|fonts\./.test(u)).join()
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\n== O QUE PODE SER ENVIADO COMO DOCUMENTO ==');
  const { recusaDoDocumento } = await modulo('src/shared/utils/documento.js');
  const arq = (name, type, size = 1000) => recusaDoDocumento({ name, type, size });
  checa(
    'PDF, PNG e JPG passam',
    !arq('rg.pdf', 'application/pdf') && !arq('a.PNG', 'image/png') && !arq('a.jpg', 'image/jpeg')
  );
  checa('sem tipo declarado, vale a extensão', !arq('rg.pdf', ''));
  checa('página não é documento', !!arq('rg.html', 'text/html') && !!arq('rg.svg', 'image/svg+xml'));
  checa('nem disfarçada de PDF', !!arq('rg.pdf', 'text/html'));
  checa('acima de 15 MB é recusado', /15 MB/.test(arq('rg.pdf', 'application/pdf', 16 * 1048576)));

  console.log('\n== PLANILHA SEM FÓRMULA ==');
  const { campoCsv } = await modulo('src/shared/utils/csv.js');
  checa(
    'fórmula vira texto',
    campoCsv('=HYPERLINK("http://x")') === '"\'=HYPERLINK(""http://x"")"',
    campoCsv('=HYPERLINK("http://x")')
  );
  checa(
    'com + - e @ também',
    ['+cmd|x', '-cmd|x', '@SUM(A1)'].every(v => campoCsv(v).startsWith('"\''))
  );
  checa(
    'telefone e valor negativo ficam como estão',
    campoCsv('+55 (98) 99999-0000') === '"+55 (98) 99999-0000"' && campoCsv(-12.5) === '"-12.5"'
  );
  checa('ausente fica vazio, zero fica zero', campoCsv(null) === '""' && campoCsv(0) === '"0"');

  console.log('\n== TEXTO DO BLOG ==');
  const { markdown } = await modulo('src/modules/site/markdown.js');
  const alvo = markdown('![x [a](https://e.com/"onerror="alert(1)) y](https://e.com/i.png)');
  checa(
    'imagem com link no texto alternativo não ganha atributo',
    !/onerror=(?!&quot;)/.test(alvo.replace(/&quot;/g, '')) || !/<img[^>]*<a/.test(alvo),
    alvo
  );
  checa('nenhuma marcação dentro de atributo', !/="[^"]*<[a-z]/i.test(alvo), alvo);
  checa('javascript: não vira link', !/href="javascript:/i.test(markdown('[a](javascript:alert(1))')));
  const bom = markdown('Um **negrito**, um [link **forte**](https://e.com) e `codigo`.');
  checa(
    'e o texto comum continua saindo',
    /<strong>negrito<\/strong>/.test(bom) &&
      /<a href="https:\/\/e\.com"[^>]*>link <strong>forte<\/strong><\/a>/.test(bom) &&
      /<code>codigo<\/code>/.test(bom),
    bom
  );
  process.exit(resumo(todos) ? 1 : 0);
})();
