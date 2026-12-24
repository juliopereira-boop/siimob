// O manual de uso: a lâmpada do cabeçalho, /manual e Superadmin › Manual.
//
// O PEDIDO DO DONO
//   "um simbolo de uma lampada, que ao aproximar, ele acende, e ao clicar ela
//    aparece um menuzinho deixando o fundo desfocado (...) 'Manual de uso' (...)
//    esse manual, coloque no superadmin, para ser gerenciado somente por la"
//
// O texto do manual é público e escrito à mão: título, resumo e conteúdo passam
// aqui carregados de XSS. O que decide o que o visitante lê (publicado ou não) e
// quem escreve é o banco, provado em testes/sql/prova-manual.sql.
const { abrir, checa, resumo } = require('./comum');

const MAL = '<img src=x onerror="window.__XSS=1">';
const texto = (p, sel) => p.evaluate(s => (document.querySelector(s) || {}).textContent || '', sel);
const textos = (p, sel) => p.$$eval(sel, l => l.map(e => e.textContent.replace(/\s+/g, ' ').trim()));

// Um banco pequeno que guarda o que a tela grava.
function banco() {
  const cat = (id, slug, nome, ordem, x) => ({
    id,
    slug,
    nome,
    ordem,
    descricao: 'Descrição de ' + nome,
    icone: 'lead',
    publicado: true,
    origem: 'sistema',
    ...x
  });
  const art = (id, categoria_id, slug, titulo, ordem, x) => ({
    id,
    categoria_id,
    slug,
    titulo,
    ordem,
    resumo: 'Resumo de ' + titulo,
    grupo: 'Dia a dia',
    termos: '',
    conteudo: 'Texto.',
    publicado: true,
    autor: 'Equipe SIIMOB',
    origem: 'sistema',
    editado: false,
    atualizado_em: '2026-12-20T12:00:00Z',
    ...x
  });
  return {
    pedidos: [],
    cats: [
      cat('c1', 'primeiros-passos', 'Primeiros passos', 10),
      cat('c2', 'leads', 'Leads' + MAL, 20),
      cat('c3', 'vazio', 'Assunto vazio', 30)
    ],
    arts: [
      art('a1', 'c1', 'entrar', 'Entrar no sistema', 10),
      art('a2', 'c2', 'cadastrar-lead', 'Cadastrar um lead', 10, {
        conteudo: [
          'Abertura com **negrito** e ' + MAL,
          '> **Quem pode:** gestor',
          '## Abrir o cadastro',
          '1. Clique em **Leads**\n2. Clique em **+ Novo**',
          '![Botão + Novo na tela de Leads](/logo.svg)',
          '3. Escolha a origem',
          '## Abrir o cadastro',
          '[outro](/manual/leads/mover-lead) e [golpe](javascript:alert(1))',
          '> **Atenção:** não tem volta'
        ].join('\n\n')
      }),
      art('a3', 'c2', 'mover-lead', 'Mover o lead ' + MAL, 20, { grupo: 'Etapas' }),
      art('a4', 'c2', 'minha-dica', 'Dica do dono', 30, { origem: 'manual', grupo: 'Etapas', editado: true })
    ]
  };
}
const responde = db => (url, metodo, corpo) => {
  const u = decodeURIComponent(url);
  if (!/a1_manual/.test(u)) return undefined;
  if (metodo !== 'GET') db.pedidos.push({ url: u, m: metodo, b: corpo ? JSON.parse(corpo) : null });
  if (/rpc\/a1_manual_buscar/.test(u)) {
    const t = JSON.parse(corpo).p_termo.toLowerCase();
    if (t === 'nada') return { total: 0, palavras: ['nada'], itens: [] };
    const itens = db.arts.map(a => ({
      categoria: db.cats.find(c => c.id === a.categoria_id).slug,
      categoria_nome: db.cats.find(c => c.id === a.categoria_id).nome,
      slug: a.slug,
      titulo: a.titulo,
      resumo: a.resumo,
      trecho: 'Trecho com Negociação do lead ' + MAL
    }));
    return { total: 9, palavras: ['lead', 'negociacao'], itens };
  }
  if (/rpc\/a1_manual_importar/.test(u))
    return { novos: 1, atualizados: 0, iguais: 0, mantidos: [{ titulo: 'Cadastrar um lead' }] };
  const lista = /a1_manual_categorias/.test(u) ? db.cats : db.arts;
  const id = (/[?&]id=eq\.([^&]+)/.exec(u) || [])[1];
  if (metodo === 'PATCH') {
    Object.assign(
      lista.find(x => x.id === id),
      JSON.parse(corpo)
    );
    return [];
  }
  if (metodo === 'DELETE') {
    lista.splice(
      lista.findIndex(x => x.id === id),
      1
    );
    return [];
  }
  if (metodo === 'POST') {
    const novo = {
      id: 'n' + lista.length,
      origem: 'manual',
      publicado: true,
      editado: false,
      ...JSON.parse(corpo)
    };
    lista.push(novo);
    return [novo];
  }
  return id ? lista.filter(x => x.id === id) : lista.slice().sort((a, b) => a.ordem - b.ordem);
};

(async () => {
  let todos = [];

  console.log('\nA lâmpada do cabeçalho');
  {
    const { b, p, erros } = await abrir('thecred/repasse');
    const caixa = await p.evaluate(() => {
      const l = document.getElementById('sb-lampada').getBoundingClientRect();
      const f = document.querySelector('.sb-busca-faixa').getBoundingClientRect();
      return { esquerda: l.left - f.left, dentro: l.top >= f.top && l.bottom <= f.bottom };
    });
    checa(
      'fica no canto esquerdo da faixa de busca',
      caixa.dentro && caixa.esquerda < 30,
      JSON.stringify(caixa)
    );
    const cor = () => p.$eval('#sb-lampada .sb-lampada-cupula', e => getComputedStyle(e).fill);
    const apagada = await cor();
    await p.hover('#sb-lampada');
    await p.waitForTimeout(400);
    checa('acende quando o mouse chega', apagada !== (await cor()) && /255, 213, 102/.test(await cor()));
    checa('o menu nasce fechado', !(await p.$eval('#sb-lampada-tela', d => d.open)));
    await p.click('#sb-lampada');
    const fundo = await p.$eval('#sb-lampada-tela', d => {
      const e = getComputedStyle(d);
      return {
        aberto: d.open,
        desfoque: e.backdropFilter,
        cor: e.backgroundColor,
        l: d.offsetWidth === innerWidth
      };
    });
    checa(
      'o clique abre o menu, com a tela toda desfocada e escurecida',
      fundo.aberto && /blur/.test(fundo.desfoque) && /rgba\(4, 32, 29, 0\.\d+\)/.test(fundo.cor) && fundo.l,
      JSON.stringify(fundo)
    );
    const item = await p.$eval('.sb-lampada-item', a => [
      a.textContent.trim(),
      a.getAttribute('href'),
      a.target
    ]);
    checa(
      'com a opção Manual de uso, em outra aba',
      /^Manual de uso/.test(item[0]) && item[1] === '/manual' && item[2] === '_blank'
    );
    await p.keyboard.press('Escape');
    checa(
      'Esc fecha e devolve o foco à lâmpada',
      await p.evaluate(
        () => !document.getElementById('sb-lampada-tela').open && document.activeElement.id === 'sb-lampada'
      )
    );
    await p.click('#sb-lampada');
    await p.mouse.click(900, 600);
    checa('clicar fora fecha', !(await p.$eval('#sb-lampada-tela', d => d.open)));
    await p.setViewportSize({ width: 360, height: 740 });
    checa(
      'no celular a lâmpada não cobre a busca',
      await p.evaluate(
        () =>
          document.getElementById('sb-lampada').getBoundingClientRect().right <=
          document.querySelector('.sb-busca').getBoundingClientRect().left
      )
    );
    await b.close();
    todos = todos.concat(erros);
  }

  console.log('\n/manual: início e busca');
  {
    const db = banco();
    const { b, p, erros } = await abrir('manual', { antes: responde(db) });
    const nomes = await textos(p, '.mn-assunto h2');
    checa(
      'mostra os assuntos com artigo, na ordem',
      nomes.length === 2 && nomes[0] === 'Primeiros passos',
      nomes.join('|')
    );
    checa('assunto sem artigo não aparece', !nomes.includes('Assunto vazio'));
    await p.fill('#mn-busca-inicio', 'lead');
    await p.waitForSelector('.mn-achado');
    const ach = await textos(p, '.mn-achado');
    checa(
      'a busca mostra os achados enquanto se digita, com o assunto',
      /Entrar no sistema.*Primeiros passos/.test(ach[0])
    );
    checa('e o caminho para todos', ach[ach.length - 1] === 'Ver os 9 resultados');
    checa('a palavra procurada vem marcada', (await textos(p, '.mn-achado mark')).includes('lead'));
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    checa(
      'as setas andam pelos achados e o campo diz qual está escolhido',
      await p.evaluate(() => {
        const c = document.getElementById('mn-busca-inicio');
        return document
          .getElementById(c.getAttribute('aria-activedescendant'))
          ?.textContent.includes('Cadastrar um lead');
      })
    );
    await p.keyboard.press('Enter');
    await p.waitForSelector('.mn-texto h2');
    checa('Enter abre o artigo escolhido', new URL(p.url()).pathname === '/manual/leads/cadastrar-lead');
    await p.fill('#mn-busca-topo', 'negociacao');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.mn-resultados');
    checa('Enter sem escolher leva à página com todos', /\/manual\/busca\?q=negociacao$/.test(p.url()));
    checa(
      'achar sem acento marca a palavra com acento',
      (await textos(p, '.mn-resultados mark')).includes('Negociação')
    );
    await p.fill('#mn-busca-topo', 'nada');
    await p.keyboard.press('Enter');
    await p.waitForSelector('.mn-vazio');
    checa('sem resultado, diz o que tentar', /Tente menos palavras/.test(await texto(p, '.mn-vazio')));
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    await b.close();
    todos = todos.concat(erros);
  }

  console.log('\n/manual/:categoria/:artigo');
  {
    const db = banco();
    const { b, p, erros } = await abrir('manual/leads/cadastrar-lead', { antes: responde(db) });
    checa('o endereço abre direto no artigo', (await texto(p, 'h1')) === 'Cadastrar um lead');
    checa('o título da aba é o do artigo', /^Cadastrar um lead \| Manual/.test(await p.title()));
    checa(
      'à esquerda, os artigos do assunto por grupo, com este marcado',
      (await textos(p, '.mn-irmaos h2')).join() === 'Dia a dia,Etapas' &&
        (await texto(p, '.mn-irmaos [aria-current=page]')) === 'Cadastrar um lead'
    );
    const alvos = await p.$$eval('.mn-indice a', l => l.map(a => a.getAttribute('href')));
    checa(
      'o índice aponta para cada parte, mesmo com título repetido',
      alvos.join() === '#abrir-o-cadastro,#abrir-o-cadastro-2' &&
        (await p.evaluate(l => l.every(h => document.querySelector('.mn-texto ' + h)), alvos))
    );
    checa('a imagem no meio não reinicia os passos', !!(await p.$('.mn-texto ol[start="3"]')));
    checa(
      'a legenda aparece embaixo da imagem',
      (await texto(p, 'figcaption')) === 'Botão + Novo na tela de Leads'
    );
    checa('os avisos têm cor própria', !!(await p.$('.aviso-quem')) && !!(await p.$('.aviso-atencao')));
    checa('link perigoso vira texto', !(await p.$('.mn-texto a[href^="javascript"]')));
    await p.click('.mn-texto figure button');
    checa('clicar na imagem amplia', await p.$eval('#mn-zoom', d => d.open && !!d.querySelector('img')));
    await p.click('#mn-zoom');
    checa('e clicar de novo fecha', !(await p.$eval('#mn-zoom', d => d.open)));
    await p.click('.mn-vizinhos a:last-child');
    await p.waitForFunction(() => /Mover/.test(document.querySelector('h1').textContent));
    checa(
      'Próximo segue a ordem do assunto, sem recarregar',
      new URL(p.url()).pathname === '/manual/leads/mover-lead'
    );
    await p.goBack();
    await p.waitForFunction(() => /Cadastrar/.test(document.querySelector('h1').textContent));
    checa('voltar do navegador volta o artigo', true);
    await p.click('.mn-trilha li:nth-child(2) a');
    await p.waitForSelector('.mn-grupo');
    checa(
      'o assunto lista os artigos nos grupos',
      (await textos(p, '.mn-grupo h2')).join() === 'Dia a dia,Etapas'
    );
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    await b.close();
    todos = todos.concat(erros);
  }
  {
    const { b, p, erros } = await abrir('manual/leads/nao-existe', { antes: responde(banco()) });
    checa(
      'artigo que saiu do ar explica e leva ao início',
      /não encontrado/.test(await texto(p, 'h1')) && !!(await p.$('.mn-recado a[href="/manual"]'))
    );
    await b.close();
    todos = todos.concat(erros);
  }
  {
    const { b, p } = await abrir('manual', {
      antes: url =>
        /a1_manual/.test(url) ? { __status: 404, corpo: { message: 'does not exist' } } : undefined
    });
    checa('sem resposta do banco, avisa em vez de quebrar', /não respondeu/.test(await texto(p, 'h1')));
    await b.close();
  }

  console.log('\nSuperadmin › Manual');
  {
    const db = banco();
    const { b, p, erros } = await abrir('superadmin/manual', { antes: responde(db) });
    await p.route('**/manual-conteudo.json', r =>
      r.fulfill({
        json: {
          categorias: [
            {
              slug: 'leads',
              nome: 'Leads',
              artigos: [{ slug: 'cadastrar-lead', titulo: 'x', conteudo: 'do sistema' }]
            },
            { slug: 'outra', nome: 'Outra', artigos: [] }
          ]
        }
      })
    );
    await p.fill('#sa-key-input', 'chave');
    await p.click('[data-acao="saAuth"]');
    await p.waitForSelector('#mna-tabela tbody tr');
    const ult = () => db.pedidos[db.pedidos.length - 1] || {};
    const linhas = () => textos(p, '#mna-tabela tbody tr');
    checa('o endereço abre na aba, com todos os artigos', (await linhas()).length === 4);
    checa(
      'diz o que veio do sistema e o que foi criado aqui',
      /Do sistema/.test((await linhas())[0]) && /Criado aqui/.test((await linhas())[3])
    );
    checa(
      'só o que foi criado aqui pode ser excluído (o do sistema voltaria na importação)',
      (await p.$$('[data-acao=mnaExcluir]')).length === 1 &&
        !!(await p.$('[data-acao=mnaExcluir][data-id=a4]'))
    );
    await p.click('[data-acao=mnaPublicar][data-id=a1]');
    await p.waitForFunction(() =>
      /Fora do ar/.test(document.querySelector('#mna-tabela tbody tr').textContent)
    );
    checa(
      'tirar do ar grava só isso',
      JSON.stringify(ult().b) === '{"publicado":false}' && /a1$/.test(ult().url)
    );

    await p.selectOption('[data-f=assunto]', 'c2');
    db.pedidos.length = 0;
    await p.click('[data-acao=mnaMover][data-id=a2][data-d="1"]');
    await p.waitForTimeout(500);
    checa(
      'com o assunto escolhido, as setas trocam a ordem',
      db.pedidos
        .map(x => x.url.split('eq.')[1] + ':' + x.b.ordem)
        .sort()
        .join() === 'a2:20,a3:10',
      JSON.stringify(db.pedidos)
    );

    await p.click('[data-acao=mnaEditar][data-id=a2]');
    await p.waitForSelector('#mna-conteudo');
    checa('o editor tem endereço próprio', new URL(p.url()).pathname === '/superadmin/manual/artigo/a2');
    checa(
      'endereço e assunto do artigo do sistema ficam travados',
      (await p.isDisabled('#mna-slug')) && (await p.isDisabled('#mna-assunto'))
    );
    checa(
      'a prévia mostra o artigo como o visitante vê',
      !!(await p.$('#mna-previa .aviso-quem')) && !!(await p.$('#mna-previa figcaption'))
    );
    await p.fill('#mna-conteudo', 'Novo texto');
    checa('e acompanha a digitação', (await texto(p, '#mna-previa')) === 'Novo texto');
    await p.click('[data-acao=mnaSalvar][data-publicar=true]');
    await p.waitForSelector('#mna-tabela');
    checa(
      'salvar grava o texto e volta à lista',
      ult().m === 'PATCH' && ult().b.conteudo === 'Novo texto' && ult().b.slug === 'cadastrar-lead'
    );

    db.arts.find(a => a.id === 'a2').editado = true;
    db.pedidos.length = 0;
    await p.goBack();
    await p.waitForSelector('[data-acao=mnaRestaurar]', { timeout: 4000 });
    await p.click('[data-acao=mnaRestaurar]');
    await p.waitForTimeout(500);
    checa(
      'voltar ao texto do sistema libera o artigo e importa só ele',
      JSON.stringify(db.pedidos[0]?.b) === '{"editado":false}' &&
        db.pedidos[1]?.b.p.categorias[0].artigos.length === 1,
      JSON.stringify(db.pedidos)
    );

    await p.click('[data-acao=mnaVoltar]');
    await p.click('[data-acao=mnaNovo]');
    await p.waitForSelector('#mna-titulo');
    await p.click('[data-acao=mnaSalvar][data-publicar=true]');
    checa('sem título não salva e diz o motivo', /título/.test(await texto(p, '#mna-erro')));
    await p.fill('#mna-titulo', 'Novidade: Ação & Gestão');
    checa('o endereço nasce do título', (await p.inputValue('#mna-slug')) === 'novidade-acao-gestao');
    await p.selectOption('#mna-assunto', 'c2');
    await p.click('[data-acao=mnaFerramenta][data-f=dica]');
    await p.setInputFiles('[data-acao-change=mnaImagem]', {
      name: 'Tela Nova.png',
      mimeType: 'image/png',
      buffer: Buffer.from('x')
    });
    await p.waitForFunction(() => /!\[/.test(document.getElementById('mna-conteudo').value));
    const txt = await p.inputValue('#mna-conteudo');
    checa(
      'botão de dica e imagem enviada entram no texto',
      /^> \*\*Dica:\*\*/.test(txt) &&
        /storage\/v1\/object\/public\/site\/manual\/\d+-tela-nova\.png/.test(txt),
      txt
    );
    await p.click('[data-acao=mnaSalvar][data-publicar=true]');
    await p.waitForSelector('#mna-tabela');
    const post = db.pedidos.find(x => x.m === 'POST' && /a1_manual_artigos/.test(x.url));
    checa(
      'publicar cria no fim do assunto',
      post && post.b.publicado === true && post.b.ordem === 40 && post.b.categoria_id === 'c2',
      JSON.stringify(post)
    );

    db.pedidos.length = 0;
    await p.click('[data-acao=mnaImportar]');
    await p.waitForSelector('#mna-importou:not([hidden])');
    const aviso = await texto(p, '#mna-importou');
    checa('importar manda um assunto por vez', db.pedidos.filter(x => /importar/.test(x.url)).length === 2);
    checa(
      'e diz o que entrou e o que ficou como o dono editou',
      /2 artigos novos/.test(aviso) && /como você editou: Cadastrar um lead/.test(aviso),
      aviso
    );

    await p.click('[data-acao=mnaTela][data-t=assuntos]');
    await p.click('[data-acao=mnaAssunto][data-id=novo]');
    await p.fill('#mna-a-nome', 'Busca');
    db.pedidos.length = 0;
    await p.click('[data-acao=mnaAssuntoSalvar]');
    checa('assunto "Busca" é recusado: o endereço é da página de resultados', db.pedidos.length === 0);
    await p.fill('#mna-a-nome', 'Novidades');
    await p.click('[data-acao=mnaAssuntoSalvar]');
    await p.waitForTimeout(400);
    checa(
      'assunto novo entra no fim, com endereço',
      ult().b.slug === 'novidades' && ult().b.ordem === 40,
      JSON.stringify(ult())
    );
    checa(
      'só assunto vazio pode ser excluído',
      !(await p.$('[data-acao=mnaAssuntoExcluir][data-id=c2]')) &&
        !!(await p.$('[data-acao=mnaAssuntoExcluir][data-id=c3]'))
    );
    checa('nenhuma carga de XSS executou', (await p.evaluate(() => window.__XSS)) === 0);
    await b.close();
    todos = todos.concat(erros);
  }

  process.exit(resumo(todos) ? 1 : 0);
})();
