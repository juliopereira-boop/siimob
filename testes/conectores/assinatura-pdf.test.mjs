// O PDF da Locação feito no navegador: o que não pode acontecer é página
// perdida, tabela de objetos errada ou letra que quebra o arquivo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gerarPdf } from '../../src/modules/assinatura/pdf.js';

const cru = b => Buffer.from(b).toString('latin1');

test('toda posição da tabela aponta para o objeto certo', () => {
  const pdf = cru(
    gerarPdf({ titulo: 'T (1) \\ ção', rodape: 'R', blocos: [{ tipo: 'p', linhas: ['oi'] }], ancoras: [] })
  );
  assert.match(pdf, /^%PDF-1\./);
  const xref = Number(/startxref\s+(\d+)/.exec(pdf)[1]);
  assert.equal(pdf.slice(xref, xref + 4), 'xref');
  const pos = [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n/gm)].map(m => Number(m[1]));
  assert.ok(pos.length > 4);
  pos.forEach((p, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, p), `objeto ${i + 1}`));
});

test('texto comprido vira várias páginas, todas contadas', () => {
  const blocos = Array.from({ length: 120 }, (_, i) => ({
    tipo: 'p',
    linhas: [`Cláusula ${i}. ${'palavra '.repeat(40)}`]
  }));
  const pdf = cru(gerarPdf({ titulo: 'x', rodape: 'x', blocos, ancoras: [] }));
  const n = (pdf.match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
  assert.ok(n > 5);
  assert.equal(Number(/\/Count (\d+)/.exec(pdf)[1]), n);
});

test('letra fora da fonte, palavra gigante e documento vazio não quebram', () => {
  for (const l of ['Őry 😀 “aspas” — ç', 'x'.repeat(2000), ''])
    assert.match(
      cru(gerarPdf({ titulo: l, rodape: l, blocos: [{ tipo: 'h1', linhas: [l] }], ancoras: [] })),
      /%%EOF\s*$/
    );
});
