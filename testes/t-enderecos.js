// Cada tela tem o seu endereço.
//
// O PEDIDO DO DONO
//   "tudo esta em siimob.com/cliente/configurações, até se eu vou em integrações
//    (...) quando eu recarrego a pagina volta la para o inicio das configurações,
//    nao quero isso, quero tudo separadinho"
//
// O QUE ESTE ARQUIVO PROVA
// 1. Em Configurações, todo cartão do hub leva a um endereço só dele, e
//    recarregar nesse endereço abre a mesma tela.
// 2. Voltar e avançar do navegador andam entre as telas.
// 3. O endereço não abre o que o hub não oferece: sem licença, volta ao começo.
// 4. Leads, Locação, Financeiro, Disposição e Workflow fazem o mesmo.
// 5. Os endereços antigos (?vista=, ?module=, #integracoes) continuam valendo.
// 6. vercel.json e public/_redirects têm as mesmas rotas de pasta.
// (Superadmin, ELIA e Central: em t-cobranca-asaas, t-elia e t-atendimento.)
const { abrir, checa, resumo } = require('./comum');
const { lerFonte } = require('./fonte');

const TODOS = [
  'PRE_ANALISE',
  'COMERCIAL',
  'crm',
  'registro',
  'DISPOSICAO',
  'ATENDIMENTO',
  'LOCACAO',
  'financeiro'
];
const caminho = p => new URL(p.url()).pathname;
const telaAberta = p =>
  p.evaluate(() =>
    [...document.querySelectorAll('[id^="cfg-view-"]')]
      .filter(e => e.getClientRects().length)
      .map(e => e.id.slice(9))
      .join(',')
  );
const hubAberto = p => p.evaluate(() => document.getElementById('cfg-hub').getClientRects().length > 0);
const espera = (p, tela) =>
  p.waitForFunction(
    t => (document.getElementById('cfg-view-' + t) || { getClientRects: () => [] }).getClientRects().length,
    tela,
    { timeout: 8000 }
  );

(async () => {
  const todos = [];
  const fechar = async ({ b, p, erros }) => {
    checa('nenhum XSS disparou', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  };

  console.log('== CONFIGURAÇÕES: cada cartão, um endereço que sobrevive ao recarregar ==');
  {
    const s = await abrir('thecred/configuracoes', { modulos: TODOS, extras: true });
    const { p } = s;
    const telas = await p.$$eval('#cfg-hub [data-view]', els =>
      els.filter(e => e.getClientRects().length).map(e => e.dataset.view)
    );
    checa('o hub oferece as telas de todos os módulos', telas.length >= 40, String(telas.length));
    const enderecos = {};
    const ruins = [];
    for (const t of telas) {
      await p.click(`#cfg-hub [data-view="${t}"]`);
      enderecos[t] = caminho(p);
      if ((await telaAberta(p)) !== t) ruins.push(t);
      await p.click(`#cfg-view-${t} [data-acao="closeCfgView"]`);
      if (caminho(p) !== '/thecred/configuracoes') ruins.push(t + ' (voltar)');
    }
    checa('todo cartão abre a tela dele, e o Voltar devolve ao começo', !ruins.length, ruins.join(', '));
    const lista = Object.values(enderecos);
    checa('nenhum endereço repetido', new Set(lista).size === lista.length);
    checa(
      'todos dentro de /thecred/configuracoes/, em minúsculas e sem sublinhado',
      lista.every(e => /^\/thecred\/configuracoes\/[a-z0-9/-]+$/.test(e)),
      lista.filter(e => !/^\/thecred\/configuracoes\/[a-z0-9/-]+$/.test(e)).join(', ')
    );
    checa(
      'as pastas seguem os grupos do hub',
      enderecos.integracoes === '/thecred/configuracoes/integracoes' &&
        enderecos.corretores === '/thecred/configuracoes/usuarios/corretores' &&
        enderecos.bancos === '/thecred/configuracoes/repasse/bancos' &&
        enderecos['lead-motivos_perda'] === '/thecred/configuracoes/leads/motivos-perda' &&
        enderecos['disp-unidades'] === '/thecred/configuracoes/disposicao/unidades',
      JSON.stringify(enderecos)
    );
    const perdidas = [];
    for (const t of telas) {
      await p.goto(new URL(enderecos[t], p.url()).href, { waitUntil: 'load' });
      await espera(p, t).catch(() => {});
      if ((await telaAberta(p)) !== t || (await hubAberto(p)) || caminho(p) !== enderecos[t])
        perdidas.push(t);
    }
    checa('recarregar em qualquer uma abre a mesma tela', !perdidas.length, perdidas.join(', '));

    console.log('\n== Voltar e avançar ==');
    await p.goto(new URL('/thecred/configuracoes', p.url()).href, { waitUntil: 'load' });
    await p.waitForTimeout(700);
    await p.click('#cfg-hub [data-view="bancos"]');
    checa('o título da aba diz a tela', /^Bancos — SIIMOB$/.test(await p.title()), await p.title());
    await p.click('#cfg-view-bancos [data-acao="closeCfgView"]');
    await p.click('#cfg-hub [data-view="integracoes"]');
    await p.goBack();
    checa('voltar sai de Integrações para o começo', await hubAberto(p));
    await p.goBack();
    checa('voltar de novo reabre Bancos', (await telaAberta(p)) === 'bancos');
    await p.goForward();
    await p.goForward();
    checa('avançar volta a Integrações', (await telaAberta(p)) === 'integracoes');

    await p.goto(new URL('/thecred/configuracoes#integracoes', p.url()).href, { waitUntil: 'load' });
    await p.reload({ waitUntil: 'load' });
    await espera(p, 'integracoes').catch(() => {});
    checa(
      'o link antigo #integracoes abre a tela e corrige o endereço',
      (await telaAberta(p)) === 'integracoes' && /\/configuracoes\/integracoes$/.test(p.url()),
      p.url()
    );
    await fechar(s);
  }

  console.log('\n== CONFIGURAÇÕES: endereço não fura licença ==');
  for (const rota of ['leads/origens', 'disposicao/unidades', 'leads/roleta', 'nao-existe']) {
    const s = await abrir('thecred/configuracoes/' + rota, {});
    checa(
      `/${rota} sem licença volta ao começo`,
      (await hubAberto(s.p)) && (await telaAberta(s.p)) === '' && caminho(s.p) === '/thecred/configuracoes',
      caminho(s.p)
    );
    checa('e diz por quê', /não está disponível/.test(await s.p.textContent('body')));
    await fechar(s);
  }
  {
    const s = await abrir('thecred/configuracoes/usuarios/gestores', {
      usuario: { id: 'p9', tenant_id: 't1', name: 'Cora', role: 'partner', type: 'cca', permissions: {} }
    });
    const escondido = await s.p.evaluate(
      () => document.getElementById('cfg-card-gestores').style.display === 'none'
    );
    checa(
      'cartão escondido para o correspondente também não abre pelo endereço',
      escondido && (await telaAberta(s.p)) === '',
      await telaAberta(s.p)
    );
    await fechar(s);
  }

  const ativa = p =>
    p.evaluate(() => (document.querySelector('.sb-sub-item.ativo') || {}).textContent?.trim());
  for (const [modulo, passos, antigo] of [
    [
      'financeiro',
      [
        ['A receber', 'receber'],
        ['DRE', 'dre']
      ],
      ['?vista=pagar', 'pagar', 'A pagar']
    ],
    [
      'locacao',
      [
        ['Contratos', 'contratos'],
        ['Vistorias', 'vistorias']
      ],
      ['?vista=imoveis', 'imoveis', 'Imóveis']
    ],
    [
      'crm',
      [
        ['Listagem', 'listagem'],
        ['Dashboard', 'dashboard']
      ],
      ['?vista=listagem', 'listagem', 'Listagem']
    ]
  ]) {
    console.log(`\n== ${modulo.toUpperCase()} ==`);
    const s = await abrir('thecred/' + modulo, { modulos: TODOS, extras: true });
    const { p } = s;
    const inicio = await ativa(p);
    for (const [rot, sub] of passos) {
      await p.click(`.sb-sub-item:has-text("${rot}")`);
      checa(`${rot} em /${modulo}/${sub}`, caminho(p) === `/thecred/${modulo}/${sub}`, caminho(p));
    }
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(900);
    checa('recarregar fica na mesma tela', (await ativa(p)) === passos[1][0], await ativa(p));
    await p.goBack();
    await p.waitForTimeout(900);
    checa('voltar vai para a anterior', (await ativa(p)) === passos[0][0], await ativa(p));
    await p.goBack();
    await p.waitForTimeout(900);
    checa('e depois para a entrada', (await ativa(p)) === inicio, await ativa(p));
    await p.goto(new URL(`/thecred/${modulo}${antigo[0]}`, p.url()).href, { waitUntil: 'load' });
    await p.waitForTimeout(900);
    checa(
      `o endereço antigo ${antigo[0]} abre e vira /${antigo[1]}`,
      (await ativa(p)) === antigo[2] && p.url().endsWith(`/thecred/${modulo}/${antigo[1]}`),
      p.url()
    );
    await fechar(s);
  }

  console.log('\n== DISPOSIÇÃO, PRÉ-ANÁLISE, VENDA E WORKFLOW ==');
  for (const [rota, rot] of [
    ['disposicao/reservas', 'Reservas'],
    ['pre-analise/listagem', 'Listagem'],
    ['pre-analise/dashboard', 'Dashboard'],
    ['comercial/listagem', 'Listagem'],
    ['comercial/dashboard', 'Dashboard']
  ]) {
    const s = await abrir('thecred/' + rota, { modulos: TODOS });
    checa(`/${rota} abre ${rot}`, (await ativa(s.p)) === rot, await ativa(s.p));
    await fechar(s);
  }
  {
    const s = await abrir('thecred/workflow?module=PRE_ANALISE', { modulos: TODOS });
    const { p } = s;
    const modulo = () => p.evaluate(() => document.querySelector('.wf-mod-btn.on')?.dataset.mod);
    checa(
      'o editor abre pelo link antigo e corrige o endereço',
      (await modulo()) === 'PRE_ANALISE' && p.url().endsWith('/thecred/workflow/pre-analise'),
      p.url()
    );
    await p.click('.wf-mod-btn[data-mod="registro"]');
    await p.waitForTimeout(500);
    checa('trocar de módulo troca o endereço', caminho(p) === '/thecred/workflow/registro', caminho(p));
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(900);
    checa('recarregar fica no módulo', (await modulo()) === 'registro', String(await modulo()));
    await fechar(s);
  }

  console.log('\n== As rotas nos dois formatos ==');
  {
    const vercel = JSON.parse(lerFonte('vercel.json'))
      .rewrites.filter(r => /\/:pasta\*$|\/:aba$/.test(r.source))
      .map(r => r.source.replace(/\/:(pasta\*|aba)$/, '/*') + ' ' + r.destination);
    const outras = lerFonte('public/_redirects')
      .split('\n')
      .map(l => l.trim().split(/\s+/))
      .filter(l => /^\/.+\/\*$/.test(l[0]) && l[0] !== '/:slug/*')
      .map(l => l[0] + ' ' + l[1]);
    checa('são pelo menos 13 pastas', vercel.length >= 13, String(vercel.length));
    checa(
      'vercel.json e _redirects concordam',
      vercel.slice().sort().join('|') === outras.slice().sort().join('|'),
      JSON.stringify({ vercel, outras })
    );
  }

  process.exit(resumo(todos) ? 1 : 0);
})();
