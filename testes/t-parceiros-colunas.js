// A senha do parceiro não sai do banco para a tela de ninguém.
//
// POR QUE ESTE ARQUIVO EXISTE
// Repasse e Configurações liam a1_partners sem `select=`: o PostgREST devolve a
// linha inteira, e a linha tem o hash da senha. Qualquer corretor abria a aba Rede
// do navegador e levava o de todos os colegas. O banco fecha a coluna, e a partir
// daí uma leitura sem `select=` devolve ERRO: a lista de parceiros some da tela.
// Por isso a regra é conferida em todo lugar que toca as duas tabelas, no texto.
const fs = require('fs');
const path = require('path');
const { checa, resumo, abrir } = require('./comum');
const { RAIZ, lerFonte } = require('./fonte');

function arquivos(dir) {
  return fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap(e => {
    const rel = path.join(dir, e.name);
    return e.isDirectory() ? arquivos(rel) : rel.endsWith('.js') ? [rel] : [];
  });
}

/** Os pedidos a a1_partners e a1_users que leem a linha sem dizer as colunas. */
function semColunas(codigo) {
  const ruins = [];
  const re = /rest\('a1_(partners|users)'\)|buscar\(\s*[`']a1_partners/g;
  let m;
  while ((m = re.exec(codigo))) {
    // Do endereço até o fim da chamada: o `;` ou o pedido seguinte.
    let trecho = codigo.slice(m.index, m.index + 900);
    const fim = trecho.slice(20).search(/;\s*\n|\brest\('a1_/);
    if (fim > 0) trecho = trecho.slice(0, fim + 20);
    const sel = /[?&]select=([^`'"&]*)/.exec(trecho);
    const amplo = !sel || /(^|,)(\*|password_hash)(,|$)/.test(sel[1]);
    const grava = /method:\s*'(POST|PATCH|DELETE)'/.test(trecho);
    const devolve = /returnHeaders\(/.test(trecho);
    if ((!grava || devolve) && amplo) ruins.push(trecho.split('\n')[0].slice(0, 110));
  }
  return ruins;
}

(async () => {
  console.log('== O CONFERIDOR ENXERGA O DEFEITO ==');
  checa(
    'leitura sem select é apontada',
    semColunas("fetch(`${A1.rest('a1_partners')}?type=eq.cca`, { headers: A1.headers() });\n").length === 1
  );
  checa(
    'gravação que pede a linha de volta sem select também',
    semColunas("fetch(A1.rest('a1_partners'), { method: 'POST', headers: A1.returnHeaders() });\n").length ===
      1
  );
  checa(
    'e gravação que não pede nada de volta passa',
    semColunas("fetch(A1.rest('a1_partners'), { method: 'POST', headers: A1.headers() });\n").length === 0
  );

  console.log('\n== NO SISTEMA INTEIRO ==');
  // O superadmin usa a chave de serviço por um caminho próprio (sa-proxy).
  const lista = [...arquivos('src/pages'), ...arquivos('src/modules'), ...arquivos('src/shared')].filter(
    // parceiros.js é a função única: monta o select= com variável.
    f => !/pages[\\/]superadmin|modules[\\/]sa[\\/]|api[\\/]parceiros\.js$/.test(f)
  );
  const achados = lista.flatMap(f => semColunas(lerFonte(f)).map(t => f + ': ' + t));
  checa(
    'ninguém lê parceiro ou usuário sem dizer as colunas',
    achados.length === 0,
    '\n    ' + achados.join('\n    ')
  );
  const pedeSenha = lista.filter(f => /select=[^`'"]*password_hash/.test(lerFonte(f)));
  checa('e ninguém pede a coluna da senha', pedeSenha.length === 0, pedeSenha.join(', '));
  checa(
    'as colunas da função única não têm a senha',
    !/COLUNAS_\w+ =[^;]*password/.test(lerFonte('src/shared/api/parceiros.js'))
  );
  checa(
    'e o criar() do importador diz o que quer de volta',
    /async function criar\([\s\S]{0,400}\?select=\$\{colunas\}/.test(lerFonte('src/pages/importar/main.js'))
  );

  console.log('\n== NA TELA, COM O BANCO RECUSANDO A LINHA INTEIRA ==');
  for (const pag of ['repasse.html', 'configuracoes.html', 'crm.html']) {
    let respostas = 0;
    const vazou = [];
    const { b, p, erros } = await abrir(pag, { modulos: ['crm'] });
    p.on('response', async r => {
      if (!/\/rest\/v1\/a1_(partners|users)/.test(r.url())) return;
      respostas++;
      if (r.status() === 401 || /password_hash/.test(await r.text().catch(() => ''))) vazou.push(r.url());
    });
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(2200);
    checa(`${pag}: leu parceiros (senão a prova é vazia)`, respostas > 0);
    checa(`${pag}: nenhuma leitura recusada, nenhuma com a senha`, vazou.length === 0, vazou.join('\n    '));
    checa(`${pag}: sem erro de JS`, erros.length === 0, erros[0]);
    await b.close();
  }
  process.exit(resumo([]) ? 1 : 0);
})();
