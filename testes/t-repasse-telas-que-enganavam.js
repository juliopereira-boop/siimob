// Repasse: a tela não pode dizer uma coisa e fazer outra.
//
//   · "Maior Gargalo" e o selo GARGALO do funil apontavam etapas diferentes: um
//     por dias de espera, o outro por quantidade.
//   · O filtro Entrevista "Pendente" deixava de fora quem não tem status, e o
//     cartão desses mostra Pendente.
//   · "Liberar edição" aparecia para quem não tem a permissão de editar, e em
//     etapa só de leitura: clicar não mudava nada.
//   · Novo Repasse marcava com asterisco campo que não é exigido.
//   · Tipo de documento e flag diziam "cadastrado"/"removida" sem o banco aceitar.
//   · O menu Mover e os campos Estado/Cidade: correções antigas que ninguém segurava.
const { abrir, checa, resumo } = require('./comum');

const XSS = '<img src=x onerror="window.__XSS=1">';
const DIA = 86400000;
const atras = n => new Date(Date.now() - n * DIA).toISOString();
const ETAPAS = [
  {
    id: 's1',
    name: 'Entrada ' + XSS,
    color: '#3D5CC8',
    position: 1,
    is_initial: true,
    module_key: 'repasse'
  },
  { id: 's2', name: 'Laudo', color: '#3D5CC8', position: 2, module_key: 'repasse' },
  { id: 's3', name: 'Pago', color: '#3D5CC8', position: 3, is_final: true, module_key: 'repasse' }
];
const caso = (id, etapa, dias, extra) => ({
  id,
  tenant_id: 't1',
  module_key: 'repasse',
  stage_id: etapa,
  stage_name: ETAPAS.find(e => e.id === etapa).name,
  client_name: 'Cliente ' + id,
  client_cpf: '52998224725',
  development: 'Residencial das Flores',
  broker_name: 'Outra Pessoa',
  payload: {},
  archived: false,
  created_at: atras(dias + 1),
  stage_entered_at: atras(dias),
  ...extra
});
// Três novos na Entrada (3 dias somados) contra um parado 60 dias no Laudo.
const CASOS = [
  caso('n1', 's1', 1),
  caso('n2', 's1', 1, { payload: { entrevista_status: 'agendado' } }),
  caso('n3', 's1', 1, { payload: { entrevista_status: 'pendente' } }),
  caso('v1', 's2', 60, { payload: { entrevista_status: 'aprovado' } }),
  ...['f1', 'f2', 'f3', 'f4', 'f5'].map(i =>
    caso(i, 's3', 90, { payload: { entrevista_status: 'aprovado' } })
  )
];
function banco(op = {}) {
  const est = { escritas: [], recusa: false };
  const antes = (url, metodo, corpo) => {
    const t = (url.match(/rest\/v1\/([a-z0-9_]+)/) || [])[1];
    if (metodo !== 'GET' && t) {
      est.escritas.push({ t, metodo, corpo });
      if (est.recusa) return { __status: 403, corpo: { message: 'row-level security' } };
    }
    if (metodo !== 'GET') return undefined;
    if (t === 'a1_stages') return ETAPAS;
    if (t === 'a1_cases') {
      const id = (url.match(/[?&]id=eq\.([^&]+)/) || [])[1];
      return (op.casos || CASOS).filter(c => !id || c.id === id);
    }
    if (op.permissoes && t === 'a1_partners' && /id=eq\.pa1/.test(url))
      return [{ id: 'pa1', type: 'cca', is_active: true, approved: true, permissions: op.permissoes }];
    return undefined;
  };
  return { est, antes };
}

(async () => {
  const todos = [];

  console.log('\nDashboard: um gargalo só');
  {
    const { antes } = banco();
    const { b, p, erros } = await abrir('thecred/repasse', { antes, semCsp: true });
    const kpi = await p.textContent('#kpi2-gargalo-sub');
    const selo = await p.evaluate(() =>
      [...document.querySelectorAll('.funil-row2')]
        .filter(l => l.querySelector('.badge-gargalo'))
        .map(l => l.querySelector('.funil-stage-name2').textContent)
    );
    checa('Maior Gargalo é a etapa que mais soma espera', /Laudo/.test(kpi), kpi);
    checa('o selo GARGALO marca a mesma etapa, e só ela', selo.join() === 'Laudo', selo.join());
    const dash = await p.textContent('body');
    checa(
      'textos do painel com acento',
      /Distribuição dos Processos/.test(dash) &&
        /Tempo Médio Total/.test(dash) &&
        /Concluídos/.test(dash) &&
        !/Imobiliaria<|Conclusao|Distribuicao/.test(dash)
    );
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\nQuadro: filtro, menu Mover e Novo Repasse');
  {
    const muitos = CASOS.concat(Array.from({ length: 6 }, (_, i) => caso('m' + i, 's2', 2)));
    const { antes } = banco({ casos: muitos });
    const { b, p, erros } = await abrir('thecred/repasse/andamento', {
      antes,
      viewport: { width: 1200, height: 620 }
    });
    const cartoes = () => p.locator('.k-card').evaluateAll(l => l.map(e => e.textContent));
    await p.evaluate(() => {
      const s = document.getElementById('f-entrevista');
      s.value = 'pendente';
      s.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await p.evaluate(() => document.querySelector('[data-acao="applyFilter"]')?.click());
    await p.waitForTimeout(400);
    const c = (await cartoes()).join(' ');
    checa('Pendente traz quem não tem status gravado', /Cliente n1/.test(c), c.slice(0, 200));
    checa('e quem está gravado como pendente', /Cliente n3/.test(c));
    checa('mas não o agendado nem o aprovado', !/Cliente n2/.test(c) && !/Cliente v1/.test(c));
    await p.evaluate(() => {
      const s = document.getElementById('f-entrevista');
      s.value = '';
      s.dispatchEvent(new Event('change', { bubbles: true }));
      document.querySelector('[data-acao="applyFilter"]')?.click();
    });
    await p.waitForTimeout(400);

    // O último botão Mover visível, encostado no rodapé da janela.
    const caixa = await p.evaluate(() => {
      const botoes = [...document.querySelectorAll('[data-acao="openFluxo"]')];
      const b = botoes.at(-1);
      b.scrollIntoView({ block: 'end' });
      const baixo = botoes
        .filter(x => x.getBoundingClientRect().bottom <= innerHeight)
        .sort((x, y) => y.getBoundingClientRect().bottom - x.getBoundingClientRect().bottom)[0];
      baixo.click();
      const r = document.querySelector('.fluxo-popup').getBoundingClientRect();
      return {
        bot: baixo.getBoundingClientRect().bottom,
        t: r.top,
        b: r.bottom,
        r: r.right,
        H: innerHeight,
        W: innerWidth
      };
    });
    checa(
      'Mover perto do rodapé abre inteiro dentro da janela',
      caixa.bot > caixa.H - 160 && caixa.t >= 0 && caixa.b <= caixa.H && caixa.r <= caixa.W,
      JSON.stringify(caixa)
    );

    await p.evaluate(() => document.getElementById('modal-new-bg').classList.remove('hidden'));
    const rotulos = await p.locator('#modal-new-bg label').allTextContents();
    const comAst = rotulos.filter(t => /\*/.test(t)).map(t => t.trim());
    checa(
      'só Cliente tem asterisco, porque só ele é exigido',
      comAst.join() === 'Cliente *',
      comAst.join('|')
    );
    const claro = await p.evaluate(() =>
      [...document.querySelectorAll('.campo-auto')].map(e => getComputedStyle(e).backgroundColor)
    );
    checa(
      'Estado e Cidade têm fundo claro',
      claro.length >= 2 && claro.every(c => (c.match(/\d+/g) || []).slice(0, 3).every(n => Number(n) > 220)),
      claro.join('|')
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\nLiberar edição: só aparece quando resolve');
  const PERM = { ver_repasses: true, editar_repasses: true, ver_todos_analistas: true };
  for (const [nome, permissoes, temBotao, motivo] of [
    ['processo de outra pessoa', PERM, true, /Processo de Outra Pessoa/],
    ['sem a permissão de editar', { ...PERM, editar_repasses: false }, false, /não inclui Editar processos/],
    [
      'etapa só de leitura',
      { ...PERM, etapas: { s1: 'ver' } },
      false,
      /Nesta etapa o seu acesso é só de leitura/
    ]
  ]) {
    const { antes } = banco({ permissoes });
    const usuario = {
      id: 'pa1',
      tenant_id: 't1',
      name: 'Bia',
      role: 'partner',
      type: 'cca',
      cpf: '1',
      permissions: permissoes
    };
    const { b, p, erros } = await abrir('thecred/repasse/andamento', { antes, usuario });
    await p.evaluate(() => window.openCard('n1'));
    await p.waitForTimeout(600);
    const t = await p.textContent('#mc-lock');
    checa(`${nome}: a tarja diz o motivo certo`, motivo.test(t), t);
    checa(
      `${nome}: ${temBotao ? 'oferece' : 'não oferece'} Liberar edição`,
      (await p.locator('#mc-lock [data-acao="liberarEdicao"]').count()) > 0 === temBotao,
      t
    );
    await p.evaluate(() => window.saveCase());
    await p.waitForTimeout(400);
    const av = await p.evaluate(() =>
      [...document.querySelectorAll('[class*="toast"]')].map(e => e.textContent).join(' ')
    );
    checa(
      `${nome}: o aviso ao salvar ${temBotao ? 'manda' : 'não manda'} usar Liberar edição`,
      /Liberar edição/.test(av) === temBotao && av.trim() !== '',
      av
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\nRecusa do banco não vira "cadastrado"');
  {
    const { est, antes } = banco();
    const { b, p, erros } = await abrir('thecred/repasse', { antes, semCsp: true });
    const avisos = () =>
      p.evaluate(() => [...document.querySelectorAll('[class*="toast"]')].map(e => e.textContent).join(' '));
    est.recusa = true;
    // As telas de cadastro vivem nesta página; o teste aciona a ação de cada uma.
    const acionar = attrs =>
      p.evaluate(a => {
        const x = document.createElement('button');
        for (const [k, v] of Object.entries(a)) x.dataset[k] = v;
        document.body.appendChild(x);
        x.click();
        x.remove();
      }, attrs);
    await p.evaluate(() => (document.getElementById('dt-name').value = 'Laudo novo'));
    await acionar({ acao: 'saveDocType' });
    await p.waitForTimeout(400);
    let t = await avisos();
    checa(
      'tipo de documento recusado: a tela diz',
      !/Tipo cadastrado/.test(t) && /não tem permissão/.test(t),
      t
    );
    checa(
      'e o tipo não entra na lista da tela',
      !(await p.evaluate(() => (window.G.docTypes || []).some(x => x.name === 'Laudo novo')))
    );
    await p.evaluate(() => (window.G.flags = [{ id: 'fl1', name: 'Urgente', color: '#fff' }]));
    await acionar({ acao: 'removeFlag', id: 'fl1' });
    await p.waitForTimeout(400);
    t = await avisos();
    checa('flag recusada: não diz "removida"', !/Flag removida/.test(t), t);
    checa('e a flag continua na lista', await p.evaluate(() => window.G.flags.length === 1));
    est.recusa = false;
    await acionar({ acao: 'saveDocType' });
    await p.waitForTimeout(400);
    checa('aceito, aí sim', /Tipo cadastrado/.test(await avisos()), await avisos());
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros.filter(e => !/403/.test(e)));
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})().catch(e => {
  console.error(e);
  process.exit(1);
});
