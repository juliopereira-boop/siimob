// @ts-check
// ─── Markdown do blog, sem abrir porta para HTML ────────────────────────────
//
// O texto do post é escrito no superadmin e aparece para qualquer visitante.
// Por isso o renderizador escapa TUDO primeiro e só então reconhece a marcação
// que conhece: títulos (## e ###), parágrafos, listas, citação, linha, negrito,
// itálico, código, link e imagem. HTML digitado no texto aparece como texto.
// Link e imagem só com endereço seguro (http/https, ou caminho do próprio site);
// "javascript:" vira texto puro.
import { esc } from '../../shared/utils/texto.js';

const SEGURO = /^(https?:\/\/|\/(?!\/)|mailto:)/i;

/** Marcação dentro de uma linha. Recebe texto JÁ escapado. */
function emLinha(/** @type {string} */ t) {
  // O que já virou marcação sai do texto e volta no fim: senão o passo seguinte
  // reinterpreta o que o anterior escreveu. Uma imagem cujo texto alternativo
  // tinha [x](https://...) recebia um <a> DENTRO do atributo alt, e as aspas do
  // link fechavam o atributo: dava para plantar um onerror no blog.
  const prontos = /** @type {string[]} */ ([]);
  const guardar = (/** @type {string} */ h) => {
    prontos.push(h);
    return `\uE000${prontos.length - 1}\uE000`;
  };
  // Quem escreve o post não pode forjar o marcador.
  t = t.replace(/\uE000/g, '');
  // Código primeiro: o que está entre crases não é interpretado.
  t = t.replace(/`([^`]+)`/g, (_, c) => guardar(`<code>${c}</code>`));
  t = t.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) => {
    const u = url.replace(/&amp;/g, '&');
    return SEGURO.test(u) && !/^mailto:/i.test(u)
      ? guardar(`<img src="${esc(u)}" alt="${semMarcador(alt)}" loading="lazy" decoding="async">`)
      : m;
  });
  t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, txt, url) => {
    const u = url.replace(/&amp;/g, '&');
    if (!SEGURO.test(u)) return txt;
    const fora = /^https?:\/\//i.test(u);
    // Só a abertura sai do caminho: o texto do link ainda pode ter negrito.
    return `${guardar(`<a href="${esc(u)}"${fora ? ' target="_blank" rel="noopener noreferrer"' : ''}>`)}${txt}</a>`;
  });
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
  t = t.replace(/(^|\W)_([^_\s][^_]*)_(?=\W|$)/g, '$1<em>$2</em>');
  // De trás para frente: um pedaço guardado pode conter outro guardado antes.
  let sai = t;
  for (let i = prontos.length - 1; i >= 0; i--) sai = sai.split(`\uE000${i}\uE000`).join(prontos[i]);
  return sai;
}

// Dentro de atributo não cabe marcação: o código entre crases do texto
// alternativo some do alt em vez de virar <code> ali dentro.
const semMarcador = (/** @type {string} */ s) => s.replace(/\uE000\d+\uE000/g, '');

// No manual, a citação que começa por um destes nomes é um aviso com cor própria.
const AVISO = /^\*\*(Dica|Atenção|Quem pode):\*\*/;
/** @type {Record<string, string>} */
const CLASSE_AVISO = { Dica: 'dica', Atenção: 'atencao', 'Quem pode': 'quem' };

/**
 * Converte o texto do post em HTML seguro.
 * `manual` liga o que só o manual usa: endereço em cada título (para o índice do
 * artigo), legenda embaixo da imagem e avisos com cor.
 * @param {string} fonte @param {{manual?: boolean}=} opc
 */
export function markdown(fonte, opc) {
  const manual = !!(opc && opc.manual);
  /** @type {Set<string>} */ const ids = new Set();
  const idDe = (/** @type {string} */ t) => {
    const base = slugDe(t) || 'secao';
    let id = base;
    for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
    ids.add(id);
    return id;
  };
  const linhas = String(fonte || '')
    .replace(/\r\n?/g, '\n')
    .split('\n');
  const out = /** @type {string[]} */ ([]);
  /** @type {string[]} */ let para = [];
  /** @type {{tipo:'ul'|'ol', itens:string[], de?:number}|null} */ let lista = null;
  /** @type {string[]} */ let citacao = [];

  const fecharPara = () => {
    if (para.length) out.push(`<p>${emLinha(esc(para.join(' ')))}</p>`);
    para = [];
  };
  const fecharLista = () => {
    if (lista)
      out.push(
        // Imagem entre o passo 2 e o 3 fecha a lista; a próxima continua do 3.
        `<${lista.tipo}${(lista.de || 1) > 1 ? ` start="${lista.de}"` : ''}>${lista.itens.map(i => `<li>${emLinha(esc(i))}</li>`).join('')}</${lista.tipo}>`
      );
    lista = null;
  };
  const fecharCitacao = () => {
    const aviso = manual && AVISO.exec(citacao[0] || '');
    if (citacao.length)
      out.push(
        `<blockquote${aviso ? ` class="aviso-${CLASSE_AVISO[aviso[1]]}"` : ''}><p>${emLinha(esc(citacao.join(' ')))}</p></blockquote>`
      );
    citacao = [];
  };
  const fecharTudo = () => {
    fecharPara();
    fecharLista();
    fecharCitacao();
  };

  for (const bruta of linhas) {
    const l = bruta.trimEnd();
    if (!l.trim()) {
      // Linha em branco fecha parágrafo e citação; a lista continua se o
      // próximo item vier depois dela (lista "solta", como no Markdown comum).
      fecharPara();
      fecharCitacao();
      continue;
    }
    let m;
    if ((m = /^(#{1,4})\s+(.+)$/.exec(l))) {
      fecharTudo();
      // # e ## viram h2 (o h1 da página é o título do post), ### h3, #### h4.
      const n = Math.max(2, m[1].length);
      out.push(`<h${n}${manual ? ` id="${idDe(m[2])}"` : ''}>${emLinha(esc(m[2]))}</h${n}>`);
    } else if (/^(\*{3,}|-{3,}|_{3,})$/.test(l.trim())) {
      fecharTudo();
      out.push('<hr>');
    } else if ((m = /^\s*>\s?(.*)$/.exec(l))) {
      fecharPara();
      fecharLista();
      citacao.push(m[1]);
    } else if ((m = /^\s*[-*+]\s+(.+)$/.exec(l))) {
      fecharPara();
      fecharCitacao();
      if (!lista || lista.tipo !== 'ul') {
        fecharLista();
        lista = { tipo: 'ul', itens: [] };
      }
      lista.itens.push(m[1]);
    } else if ((m = /^\s*(\d{1,3})[.)]\s+(.+)$/.exec(l))) {
      fecharPara();
      fecharCitacao();
      if (!lista || lista.tipo !== 'ol') {
        fecharLista();
        lista = { tipo: 'ol', itens: [], de: Number(m[1]) };
      }
      lista.itens.push(m[2]);
    } else if ((m = /^!\[([^\]]*)\]\([^)\s]+\)$/.exec(l.trim()))) {
      // Imagem sozinha na linha vira figura, sem parágrafo em volta.
      fecharTudo();
      out.push(
        `<figure>${emLinha(esc(l.trim()))}${manual && m[1] ? `<figcaption>${emLinha(esc(m[1]))}</figcaption>` : ''}</figure>`
      );
    } else {
      fecharLista();
      fecharCitacao();
      para.push(l.trim());
    }
  }
  fecharTudo();
  return out.join('\n');
}

/** Minutos de leitura (220 palavras por minuto, mínimo 1). */
export function minutosDeLeitura(/** @type {string} */ fonte) {
  const palavras = String(fonte || '')
    .replace(/[#>*_`[\]()!-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;
  return Math.max(1, Math.round(palavras / 220));
}

/** "Como montar um funil" → "como-montar-um-funil" */
export function slugDe(/** @type {string} */ t) {
  return String(t || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
