// esc(): o que ele protege, e por que um escape só basta.
//
// POR QUE ESTE ARQUIVO EXISTE
// Duas coisas foram corrigidas nas telas do Repasse e nenhuma tinha prova:
//
// 1. `String(s||'')` APAGAVA O ZERO. esc(0) devolvia string vazia, e a tela
//    mostrava campo em branco onde o dado era 0 — unidade "0", contagem zero,
//    marca false. O teste do valor tem de ser por ausência, não por falsy.
//
// 2. `onclick="f('${esc(x)}')"` NUNCA ESTEVE PROTEGIDO: o parser de HTML
//    decodifica a entidade de volta para `'` ANTES de o JavaScript ler o
//    atributo. Isto não era hipótese: `selectGroup('${...}')` interpolava um
//    nome de regional que o gestor DIGITA em Configurações. Primeiro veio um
//    segundo escape (escJs, JS por baixo e HTML por cima); desde a fase 3b não
//    há mais onclick: o argumento vai num data-* (data-acao, ver
//    src/shared/ui/acoes.js), que o navegador só decodifica, e esc() basta.
//
// Aqui não há navegador: a função é lida do arquivo de verdade, e a
// decodificação do atributo é refeita à mão, como o navegador a faz. Copiar a
// função para o teste provaria a cópia.
const { abrir, checa, resumo } = require('./comum');
const fs = require('fs');
const path = require('path');

const { lerFonte, lerPagina, arquivosDaTela } = require('./fonte');
const lerArq = f => (/^[\w-]+\.html$/.test(f) ? lerPagina(f) : lerFonte(f));

// Extrai as declarações de esc do arquivo e as avalia. Um arquivo pode
// ter mais de uma declaração de esc (superadmin.html tem duas, no mesmo escopo
// global): todas são avaliadas na ordem em que aparecem, como o navegador faz,
// e vale a última — se uma delas ficar para trás numa correção, é aqui que se
// descobre.
function funcoesDe(arquivo) {
  const s = lerArq(arquivo);
  const decls = [];
  const re = /function (esc)\s*\([^)]*\)\s*\{/g;
  let m;
  while ((m = re.exec(s))) {
    // fecha a chave contando profundidade — as funções contêm `{` em regex? não,
    // mas contêm `}` dentro de nada; a contagem simples basta e é verificável.
    let i = re.lastIndex - 1,
      prof = 0;
    do {
      if (s[i] === '{') prof++;
      else if (s[i] === '}') prof--;
      i++;
    } while (prof > 0 && i < s.length);
    decls.push(s.slice(m.index, i));
  }
  if (!decls.length) return null;
  return new Function(decls.join('\n') + '\n;return { esc };')();
}

// ── O navegador ─────────────────────────────────────────────────────────────
// O parser de HTML lê o valor do atributo e decodifica as entidades.
function decodificaAtributo(v) {
  return v
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}
const ATAQUES = [
  'Zona Norte', // o caso normal: nome de regional
  "a'); alert(1);//", // fecha a string e o argumento
  "a\\'); alert(1);//", // já vem com barra: a barra também escapa
  "O'Brien & Cia", // aspa legítima em nome próprio
  'x"); alert(2);//', // aspa dupla, que fecha o ATRIBUTO
  '</script><script>alert(3)</script>',
  'linha1\nlinha2',
  '&#39;); alert(4);//' // a entidade escrita à mão pelo atacante
];

// Desde a fase 2 da reestruturação o escape é UM só: src/shared/utils/texto.js.
// Antes cada tela tinha o seu, em quatro versões (só duas escapavam a aspa
// simples). O que se confere agora: a função única faz o certo, e TODA tela que
// desenha dado do banco a carrega e não redefine a própria.
const ESCAPE = 'src/shared/utils/texto.js';
const TELAS_COM_ESC = [
  'comercial',
  'configuracoes',
  'crm',
  'geral',
  'importar',
  'indica',
  'pre-analise',
  'registro',
  'repasse',
  'superadmin',
  'tenant-admin',
  'workflow'
];

(async () => {
  console.log('== esc() NÃO PODE ENGOLIR O ZERO ==');
  const F = funcoesDe(ESCAPE);
  checa('o arquivo de escape declara esc()', !!F && typeof F.esc === 'function');
  checa('esc(0) devolve "0"', F.esc(0) === '0', JSON.stringify(F.esc(0)));
  checa('esc(false) devolve "false"', F.esc(false) === 'false', JSON.stringify(F.esc(false)));
  checa(
    'esc(null) e esc(undefined) continuam vazios',
    F.esc(null) === '' && F.esc(undefined) === '',
    JSON.stringify([F.esc(null), F.esc(undefined)])
  );
  checa(
    'e a marcação continua escapada',
    F.esc('<b>"x"&</b>') === '&lt;b&gt;&quot;x&quot;&amp;&lt;/b&gt;',
    F.esc('<b>"x"&</b>')
  );
  checa('e a aspa simples também (atributo entre aspas simples)', F.esc("a'b") === 'a&#39;b', F.esc("a'b"));

  console.log('\n== O ARGUMENTO EM data-* CHEGA INTEIRO À AÇÃO ==');
  let todosOk = true,
    primeiroErro = '';
  for (const dado of ATAQUES) {
    // Exatamente o formato que as telas geram: data-id="${esc(x)}".
    const atributo = F.esc(dado);
    const recebido = decodificaAtributo(atributo);
    if (recebido !== dado) {
      todosOk = false;
      if (!primeiroErro) primeiroErro = JSON.stringify(dado) + ' virou ' + JSON.stringify(recebido);
    }
  }
  checa('o dado chega inteiro, em todos os ataques', todosOk, primeiroErro);
  checa(
    'e nenhum deles fecha o atributo',
    ATAQUES.every(d => !F.esc(d).includes('"')),
    F.esc('x"); alert(2);//')
  );

  console.log('\n== TODA TELA USA O ESCAPE ÚNICO ==');
  const IMPORTA_ESC = /^import \{[^}]*\besc\b[^}]*\} from '(?:\.\.\/)+shared\/utils\/texto\.js';$/m;
  for (const tela of TELAS_COM_ESC) {
    const html = lerFonte(`src/pages/${tela}/index.html`);
    const partes = arquivosDaTela(tela).map(f => ({ f, js: lerFonte(f) }));
    // Módulo ES: a tela carrega só o main.js, e o escape chega por import.
    checa(
      `${tela}: importa o escape único`,
      html.includes(`<script type="module" src="/src/pages/${tela}/main.js">`) &&
        partes.some(p => IMPORTA_ESC.test(p.js)) &&
        partes.every(p => !/\besc\(/.test(p.js.replace(/^\s*\/\/.*$/gm, '')) || IMPORTA_ESC.test(p.js)),
      partes
        .filter(p => /\besc\(/.test(p.js) && !IMPORTA_ESC.test(p.js))
        .map(p => p.f)
        .join(', ')
    );
    checa(
      `${tela}: e não redefine esc()`,
      partes.every(p => !/^(export\s+)?(function\s+esc\b|(const|let|var)\s+esc\s*=)/m.test(p.js))
    );
  }

  // ── Cor e endereço: o esc() não resolve ───────────────────────────────────
  console.log('\n== COR DO BANCO DENTRO DE style ==');
  const { comoScript, RAIZ } = require('./fonte');
  const { COR_HOSTIL, HREF_HOSTIL } = require('./fake');
  const T = new Function(comoScript(lerFonte(ESCAPE)) + '\n;return { cor, arquivoEmbutido };')();
  checa(
    'cor de verdade passa',
    ['#fff', '#12B981', '#12b98122', 'red'].every(c => T.cor(c) === c)
  );
  checa(
    'o resto vira a cor padrão',
    [COR_HOSTIL, 'red;background:url(//x)', 'url(//x)', '#12B981"', '', null, 7].every(
      c => T.cor(c, '#6B827D') === '#6B827D'
    )
  );
  // Toda cor que entra num style sai de cor(). Um ${s.color} solto é o defeito.
  const telas = ['pages', 'modules', 'shared'].flatMap(function ler(d) {
    return fs.readdirSync(path.join(RAIZ, 'src', d), { withFileTypes: true }).flatMap(e => {
      const r = d + '/' + e.name;
      return e.isDirectory() ? ler(r) : r.endsWith('.js') ? ['src/' + r] : [];
    });
  });
  const solta =
    /(?:style="[^"`]*|(?:background|color|border[\w-]*):[^"`;$]*)\$\{\s*(?!cor\()[\w?.\s&|()]*\.color\b/;
  checa('o conferidor enxerga a cor solta', solta.test('`<i style="background:${s.color}">`'));
  const comCorSolta = telas.flatMap(f =>
    lerFonte(f)
      .split('\n')
      .filter(l => solta.test(l))
      .map(l => f + ': ' + l.trim().slice(0, 120))
  );
  checa(
    'nenhuma cor do banco entra solta num style',
    comCorSolta.length === 0,
    '\n    ' + comCorSolta.join('\n    ')
  );

  console.log('\n== ANEXO ANTIGO NO href ==');
  const pdf = 'data:application/pdf;base64,JVBERi0=';
  checa(
    'PDF e imagem abrem',
    T.arquivoEmbutido(pdf) === pdf && !!T.arquivoEmbutido('data:image/png;base64,iVBO')
  );
  checa(
    'página, svg, javascript: e aspa não',
    [
      HREF_HOSTIL,
      'data:text/html;base64,PHNj',
      'data:image/svg+xml;base64,PHN2',
      pdf + '" onclick="x',
      '',
      null
    ].every(u => T.arquivoEmbutido(u) === '')
  );

  // ── Na tela, com a carga plantada no banco e SEM a CSP por trás ───────────
  // A política de segurança também seguraria; aqui se prova que o escape basta.
  console.log('\n== AS TELAS COM O DADO HOSTIL, SEM A CSP ==');
  const erros = [];
  for (const pag of [
    'repasse.html',
    'andamento.html',
    'listagem.html',
    'crm.html',
    'registro.html',
    'workflow.html',
    'configuracoes.html'
  ]) {
    const t = await abrir(pag, { semCsp: true, modulos: ['crm'] });
    if (pag === 'andamento.html') {
      const c = await t.p.evaluate(() => {
        const el = document.querySelector(
          '.k-card[data-id="c4"] [data-acao="openCard"], .k-card[data-id="c4"]'
        );
        if (el) el.click();
        return !!el;
      });
      checa('o processo com a carga está no quadro', c);
      await t.p.waitForTimeout(1200);
      const perigosos = await t.p.$$eval('a[href]', l =>
        l
          .map(a => a.getAttribute('href'))
          .filter(h => /^\s*(javascript|data:(?!application\/pdf|image\/(png|jpe?g|webp|gif)))/i.test(h))
      );
      checa('nenhum link javascript: nem página embutida', perigosos.length === 0, perigosos.join());
    }
    await t.p.waitForTimeout(400);
    checa(`${pag}: nada executou`, (await t.p.evaluate(() => window.__XSS)) === 0);
    erros.push(...t.erros.map(e => pag + ': ' + e));
    await t.b.close();
  }

  process.exit(resumo(erros) ? 1 : 0);
})();
