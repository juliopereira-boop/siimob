// Licença e permissão numa pergunta só (a1_acessos_tela).
//
// POR QUE ESTE ARQUIVO EXISTE
// Cada tela perguntava módulo por módulo e permissão por permissão: até 27 idas ao
// banco antes do primeiro dado, a ~130 ms cada. Uma função responde tudo. O que
// não pode mudar com a pressa:
//   - banco ainda SEM a função (404): a tela funciona pelo caminho antigo;
//   - banco fora do ar: "não consegui perguntar" não vira "não tem";
//   - a resposta vale um minuto e só para a mesma sessão.
const { abrir, checa, resumo } = require('./comum');
const { lerFonte, comoScript } = require('./fonte');

const contar = (pedidos, nome) => pedidos.filter(u => u.includes('/rpc/' + nome)).length;

async function tela(pag, resposta, opc = {}) {
  const pedidos = [];
  const r = await abrir(pag, {
    ...opc,
    antes: url => {
      pedidos.push(url);
      return url.includes('/rpc/a1_acessos_tela') ? resposta : undefined;
    }
  });
  return { ...r, pedidos };
}

// As funções de verdade, fora do navegador.
function carregarAuth(fetchFalso) {
  const guarda = new Map();
  const A1 = {
    slug: 'x',
    token: 'tok',
    rpc: n => '/rpc/' + n,
    rest: n => '/rest/' + n,
    headers: () => ({}),
    user: {}
  };
  const codigo = comoScript(lerFonte('src/shared/auth/auth.js'));
  const fn = new Function(
    'A1',
    'fetch',
    'sessionStorage',
    'document',
    'window',
    'localStorage',
    codigo + '\n;return { a1Acessos, a1HasModule };'
  );
  const ss = {
    getItem: k => (guarda.has(k) ? guarda.get(k) : null),
    setItem: (k, v) => guarda.set(k, v),
    removeItem: k => guarda.delete(k)
  };
  const doc = { addEventListener() {}, hidden: false };
  return fn(A1, fetchFalso, ss, doc, { addEventListener() {} }, ss);
}

(async () => {
  console.log('== A ABERTURA DO REPASSE ==');
  {
    const { b, p, erros, pedidos } = await tela('repasse.html', undefined);
    checa('pergunta uma vez só', contar(pedidos, 'a1_acessos_tela') === 1);
    checa(
      'e não pergunta mais nada avulso',
      contar(pedidos, 'a1_has_module') === 0,
      contar(pedidos, 'a1_has_module') + ' avulsas'
    );
    await p.goto(p.url(), { waitUntil: 'load' });
    await p.waitForTimeout(1200);
    checa('recarregar dentro do minuto não pergunta de novo', contar(pedidos, 'a1_acessos_tela') === 1);
    checa('sem erro de JS', erros.length === 0, erros[0]);
    await b.close();
  }

  console.log('\n== BANCO AINDA SEM A FUNÇÃO (404) ==');
  {
    const { b, p, erros, pedidos } = await tela('repasse.html', {
      __status: 404,
      corpo: { code: 'PGRST202' }
    });
    checa('cai no caminho de antes', contar(pedidos, 'a1_has_module') > 0);
    checa('e o quadro abre', (await p.evaluate(() => G.cases.length)) > 0);
    checa('sem erro de JS', erros.filter(e => !/404/.test(e)).length === 0, erros[0]);
    await b.close();
  }

  console.log('\n== MÓDULO QUE O CLIENTE NÃO TEM ==');
  {
    const { b, p } = await tela('repasse.html', undefined, { semModulos: ['registro'] });
    checa('o Registro não existe na tela', (await p.evaluate(() => G.hasRegistro)) === false);
    await b.close();
  }

  console.log('\n== SEM RESPOSTA NÃO É "NÃO TEM" ==');
  {
    let resposta = { ok: false, status: 503, json: async () => ({}) };
    let idas = 0;
    const A = carregarAuth(async () => (idas++, resposta));
    checa('banco fora do ar devolve null', (await A.a1HasModule('repasse')) === null);
    resposta = {
      ok: true,
      status: 200,
      json: async () => ({ modulos: { repasse: true, crm: false }, perms: {} })
    };
    checa(
      'e a falha não fica na memória: a próxima pergunta responde',
      (await A.a1HasModule('repasse')) === true
    );
    checa('quem não tem, não tem', (await A.a1HasModule('crm')) === false);
    checa(
      'módulo que o banco não respondeu continua sem resposta',
      (await A.a1HasModule('registro')) === null
    );
    const antes = idas;
    await Promise.all([A.a1Acessos(), A.a1Acessos(), A.a1Acessos()]);
    checa('três perguntas juntas são no máximo uma ida', idas - antes <= 1, String(idas - antes));
  }
  process.exit(resumo([]) ? 1 : 0);
})();
