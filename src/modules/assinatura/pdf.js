// @ts-check
// ─── PDF do contrato, feito no navegador ─────────────────────────────────────
//
// Para assinar, o documento precisa ser um arquivo, e "imprimir em PDF" depende
// da mão de alguém. Isto escreve um PDF de texto simples: A4, Helvetica (fonte
// que todo leitor de PDF já tem), quebra de linha, negrito e página numerada.
// É pequeno de propósito: contrato é texto, e uma biblioteca de PDF pesaria mais
// que a tela inteira.
//
// Âncora: antes da linha de assinatura de cada pessoa vai um "[[ass1]]" branco,
// que ninguém vê. É por ele que a DocuSign sabe onde pôr a assinatura.

/** @typedef {{tipo:'h1'|'h2'|'p', linhas:string[]}} Bloco */
/** @typedef {{ordem:number, linha:string}} Ancora  linha: o nome impresso sob o traço */

// Largura de cada letra (milésimos do corpo), do código 32 ao 255 em WinAnsi:
// as métricas oficiais da Adobe para Helvetica e Helvetica-Bold.
const LARGURAS = {
  normal:
    '278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584 350 556 350 222 556 333 1000 556 556 333 1000 667 333 1000 350 611 350 350 222 222 333 333 350 556 1000 333 1000 500 333 944 350 500 667 278 333 556 556 556 556 260 556 333 737 370 556 584 333 737 333 400 584 333 333 333 556 537 278 333 333 365 556 834 834 834 611 667 667 667 667 667 667 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 500 556 556 556 556 278 278 278 278 556 556 556 556 556 556 556 584 611 556 556 556 556 500 556 500',
  negrito:
    '278 333 474 556 556 889 722 238 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 333 333 584 584 584 611 975 722 722 722 722 667 611 778 722 278 556 722 611 833 722 778 667 778 722 667 611 722 667 944 667 667 611 333 278 333 584 556 333 556 611 556 611 556 333 611 611 278 278 556 278 889 611 611 611 611 389 556 333 611 556 778 556 556 500 389 280 389 584 350 556 350 278 556 500 1000 556 556 333 1000 667 333 1000 350 611 350 350 278 278 500 500 350 556 1000 333 1000 556 333 944 350 500 667 278 333 556 556 556 556 280 556 333 737 370 556 584 333 737 333 400 584 333 333 333 611 556 278 333 333 365 556 834 834 834 611 722 722 722 722 722 722 1000 722 667 667 667 667 278 278 278 278 722 722 778 778 778 778 778 584 778 722 722 722 722 667 667 611 556 556 556 556 556 556 889 556 556 556 556 556 278 278 278 278 611 611 611 611 611 611 611 584 611 611 611 611 611 556 611 556'
};
const TAB = {
  normal: LARGURAS.normal.split(' ').map(Number),
  negrito: LARGURAS.negrito.split(' ').map(Number)
};

// Os 27 símbolos que o WinAnsi guarda entre 128 e 159 (travessão, aspas, €...).
const ESPECIAIS = /** @type {Record<string,number>} */ ({
  '€': 128,
  '‚': 130,
  ƒ: 131,
  '„': 132,
  '…': 133,
  '†': 134,
  '‡': 135,
  ˆ: 136,
  '‰': 137,
  Š: 138,
  '‹': 139,
  Œ: 140,
  Ž: 142,
  '‘': 145,
  '’': 146,
  '“': 147,
  '”': 148,
  '•': 149,
  '–': 150,
  '—': 151,
  '˜': 152,
  '™': 153,
  š: 154,
  '›': 155,
  œ: 156,
  ž: 158,
  Ÿ: 159
});
/** @param {string} c @returns {number} código em WinAnsi, ou 0 */
const codigo = c => {
  const n = c.charCodeAt(0);
  if (c.length === 1 && ((n >= 32 && n < 127) || (n >= 160 && n < 256))) return n;
  return ESPECIAIS[c] || 0;
};
/** Letra fora da fonte perde o acento ("ő" vira "o"); sem saída, vira "?". @param {string} t */
export function paraWinAnsi(t) {
  const out = [];
  for (const c of String(t).normalize('NFC').replace(/\t/g, ' ')) {
    const n = codigo(c);
    if (n) out.push(n);
    else {
      const base = [...c.normalize('NFKD')].map(codigo).filter(Boolean);
      out.push(...(base.length ? base : /\p{Cf}|\p{M}/u.test(c) ? [] : [63]));
    }
  }
  return out;
}
/** @param {number[]} cods @param {'normal'|'negrito'} f @param {number} corpo */
const largura = (cods, f, corpo) => (cods.reduce((s, c) => s + TAB[f][c - 32], 0) * corpo) / 1000;

const A4 = { l: 595.28, a: 841.89 };
const MARGEM = 62;
const UTIL = A4.l - 2 * MARGEM;
const ESTILO = {
  h1: { corpo: 14, entre: 19, antes: 0, depois: 10, fonte: 'negrito', centro: true },
  h2: { corpo: 11, entre: 15, antes: 8, depois: 4, fonte: 'negrito', centro: false },
  p: { corpo: 10.5, entre: 15, antes: 0, depois: 8, fonte: 'normal', centro: false }
};

/** "a **b** c" em palavras com a fonte de cada pedaço. @param {string} linha @param {any} e */
function palavras(linha, e) {
  /** @type {{cods:number[], f:'normal'|'negrito', cola:boolean}[]} */
  const out = [];
  let cola = false;
  linha.split(/\*\*(.+?)\*\*/).forEach((t, i) => {
    const f = i % 2 ? 'negrito' : e.fonte;
    t.split(/( +)/).forEach(p => {
      if (!p) return;
      if (/^ +$/.test(p)) cola = false;
      else {
        out.push({ cods: paraWinAnsi(p), f, cola: cola && out.length > 0 });
        cola = true;
      }
    });
  });
  return out;
}
/** Quebra em linhas que cabem. Palavra maior que a linha é partida. @param {string} linha @param {any} e */
function quebrar(linha, e) {
  const esp = (TAB.normal[0] * e.corpo) / 1000;
  /** @type {{x:number, cods:number[], f:'normal'|'negrito'}[][]} */
  const linhas = [[]];
  let x = 0;
  for (const p of palavras(linha, e)) {
    let resto = p.cods;
    let dx = p.cola || !linhas[linhas.length - 1].length ? 0 : esp;
    while (resto.length) {
      let l = largura(resto, p.f, e.corpo);
      if (x + dx + l <= UTIL) {
        // O espaço vai escrito de verdade: quem copia o texto do PDF não emenda
        // as palavras.
        linhas[linhas.length - 1].push({ x, cods: dx ? [32, ...resto] : resto, f: p.f });
        x += dx + l;
        break;
      }
      if (x > 0) {
        linhas.push([]);
        x = 0;
        dx = 0;
        continue;
      }
      let n = resto.length;
      while (n > 1 && (l = largura(resto.slice(0, n), p.f, e.corpo)) > UTIL) n--;
      linhas[linhas.length - 1].push({ x: 0, cods: resto.slice(0, n), f: p.f });
      resto = resto.slice(n);
      if (resto.length) linhas.push([]);
    }
  }
  return linhas;
}

const hexa = (/** @type {number[]} */ cods) => `<${cods.map(c => c.toString(16).padStart(2, '0')).join('')}>`;
const n2 = (/** @type {number} */ v) => String(Math.round(v * 100) / 100);
const simples = (/** @type {string} */ t) => t.replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * @param {{titulo:string, rodape:string, blocos:Bloco[], ancoras?:Ancora[]}} doc
 * @returns {Uint8Array}
 */
export function gerarPdf({ titulo, rodape, blocos, ancoras = [] }) {
  /** @type {string[][]} */
  const paginas = [[]];
  let y = A4.a - MARGEM;
  const chao = MARGEM + 14;
  const nova = () => {
    paginas.push([]);
    y = A4.a - MARGEM;
  };
  const escrever = (
    /** @type {number} */ x,
    /** @type {number[]} */ cods,
    /** @type {string} */ f,
    /** @type {number} */ corpo,
    cor = '0 g'
  ) =>
    paginas[paginas.length - 1].push(
      `BT ${cor} /${f === 'negrito' ? 'F2' : 'F1'} ${n2(corpo)} Tf ${n2(x)} ${n2(y)} Td ${hexa(cods)} Tj ET`
    );
  const faltam = [...ancoras];

  blocos.forEach((b, i) => {
    const e = ESTILO[b.tipo];
    const assinatura = b.tipo === 'p' && /^_{10,}$/.test((b.linhas[0] || '').trim());
    const linhas = b.linhas.flatMap(l => quebrar(l, e));
    const alto = linhas.length * e.entre;
    y -= paginas[paginas.length - 1].length ? e.antes + (assinatura ? 20 : 0) : 0;
    // Título não fica sozinho no pé da página, e a assinatura não se separa do nome.
    const junto = b.tipo === 'p' ? 0 : ESTILO.p.entre * 2;
    if ((assinatura || b.tipo !== 'p' ? y - alto - junto : y - e.entre) < chao && i > 0) nova();
    if (assinatura) {
      const k = faltam.findIndex(a => simples(a.linha) === simples(b.linhas[1] || ''));
      if (k >= 0) {
        y -= 2;
        escrever(MARGEM + 2, paraWinAnsi(`[[ass${faltam[k].ordem}]]`), 'normal', 6, '1 g');
        y += 2;
        faltam.splice(k, 1);
      }
    }
    for (const l of linhas) {
      if (y - e.entre < chao) nova();
      y -= e.entre;
      const ult = l[l.length - 1];
      const larg = ult ? ult.x + largura(ult.cods, ult.f, e.corpo) : 0;
      const x0 = e.centro ? MARGEM + (UTIL - larg) / 2 : MARGEM;
      for (const p of l) escrever(x0 + p.x, p.cods, p.f, e.corpo);
    }
    y -= e.depois;
  });

  const pe = MARGEM - 22;
  paginas.forEach((p, i) => {
    const num = paraWinAnsi(`Página ${i + 1} de ${paginas.length}`);
    const cinza = (/** @type {number} */ x, /** @type {number[]} */ c) =>
      p.push(`BT 0.35 g /F1 8 Tf ${n2(x)} ${n2(pe)} Td ${hexa(c)} Tj ET`);
    cinza(MARGEM, paraWinAnsi(rodape).slice(0, 90));
    cinza(A4.l - MARGEM - largura(num, 'normal', 8), num);
  });

  return montar(titulo, paginas);
}

/** Junta os objetos e a tabela de posições. Só ASCII: um caractere, um byte. @param {string} titulo @param {string[][]} paginas */
function montar(titulo, paginas) {
  const n = paginas.length;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R /Lang (pt-BR) >>',
    `<< /Type /Pages /Count ${n} /Kids [${paginas.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Title ${hexa(paraWinAnsi(titulo))} /Producer (SIIMOB) >>`
  ];
  paginas.forEach((p, i) => {
    const s = p.join('\n');
    objs.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4.l} ${A4.a}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`,
      `<< /Length ${s.length} >>\nstream\n${s}\nendstream`
    );
  });
  let pdf = '%PDF-1.4\n';
  const pos = objs.map((o, i) => {
    const p = pdf.length;
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return p;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${pos.map(p => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
