// A página dos anúncios para correspondente bancário (/correspondente).
//
// O PEDIDO DO DONO
//   "crie essa pagina só para correspondentes"
//
// O que este arquivo prova:
//   - a planilha da abertura se organiza por dias parado, sozinha e no botão;
//   - o anúncio de origem vai escrito no WhatsApp e no pedido, já limpo;
//   - sem número de WhatsApp, o botão leva ao formulário em vez de sumir;
//   - o pedido grava só o que a política do banco aceita (source 'landing');
//   - os preços são os do banco, e a falha de leitura não deixa buraco;
//   - nenhum script de fora: a política de privacidade promete isso;
//   - cabe no celular e nada vira HTML.
const { abrir, checa, resumo } = require('./comum');
const { lerFonte } = require('./fonte');
const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const TIPO = 'correspondente_bancario';

const PLANOS = [
  { tipo: 'corretor', plano: 'start', nome: 'De outro tipo', usuarios: 1, preco: 97, modulos: ['crm'] },
  { tipo: TIPO, plano: 'start', nome: 'Start', usuarios: 3, preco: 297, modulos: ['PRE_ANALISE', 'repasse'] },
  {
    tipo: TIPO,
    plano: 'pro',
    nome: 'Pro ' + XSS,
    usuarios: 8,
    preco: 597,
    modulos: ['PRE_ANALISE', 'repasse', 'registro']
  }
];
const MODULOS = [
  { tipo: TIPO, modulo_key: 'PRE_ANALISE', nome: 'Pré-análise' },
  { tipo: TIPO, modulo_key: 'repasse', nome: 'Repasse' },
  { tipo: TIPO, modulo_key: 'registro', nome: 'Registro ' + XSS }
];
const banco = (extra = () => undefined) => ({
  antes: (u, m, corpo) => {
    const r = extra(u, m, corpo);
    if (r !== undefined) return r;
    if (/a1_site_planos/.test(u)) return PLANOS;
    if (/a1_site_modulos/.test(u)) return MODULOS;
    if (/a1_site_tipos/.test(u)) return [{ tipo: TIPO }];
    return undefined;
  }
});
const nomes = p => p.$$eval('#co-linhas li', l => l.map(x => x.querySelector('.co-s b').textContent));
const zapDoTopo = p => p.$eval('.co-abre [data-zap]', a => a.href);
const pedidos = p =>
  p.evaluate(() => window.__POSTS.filter(x => /a1_leads/.test(x.url)).map(x => JSON.parse(x.body)));

(async () => {
  let todos = [];

  console.log('\nA planilha que se organiza');
  {
    const { b, p, erros } = await abrir('correspondente', banco());
    checa('começa como planilha, fora de ordem', (await nomes(p))[0] === 'Marina Duarte');
    await p.waitForFunction(() => document.getElementById('co-demo').dataset.modo === 'siimob', null, {
      timeout: 8000
    });
    const n = await nomes(p);
    checa('sozinha, passa a mostrar o mais parado primeiro', n[0] === 'Leandro Pires', n.join(', '));
    const dias = await p.$$eval('.co-dias em', l => l.map(x => parseInt(x.textContent)));
    checa(
      'está em ordem de dias parado',
      dias.every((d, i) => !i || dias[i - 1] >= d),
      dias.join()
    );
    checa(
      'a frase do rodapé bate com as linhas (4 acima de 10 dias, 3 na conformidade)',
      dias.filter(d => d > 10).length === 4 &&
        (await p.$$eval(
          '#co-linhas li',
          l => l.slice(0, 4).filter(x => /Conformidade/.test(x.textContent)).length
        )) === 3
    );
    await p.click('[data-acao="coModo"][data-modo="planilha"]');
    checa('o botão volta para a planilha', (await nomes(p))[0] === 'Marina Duarte');
    checa(
      'o botão diz qual está ligado',
      (await p.getAttribute('[data-acao="coModo"][data-modo="planilha"]', 'aria-pressed')) === 'true'
    );
    checa('sem anúncio, o WhatsApp não inventa origem', !/ref/.test(await zapDoTopo(p)));

    console.log('\nPlanos');
    const t = await p.$eval('#co-tabela', x => x.textContent);
    checa('preços do banco', /R\$\s?297/.test(t) && /R\$\s?597/.test(t));
    checa('só planos de correspondente', !/De outro tipo/.test(t));
    checa('o segundo plano diz só o que acrescenta', /Tudo do Start, mais: Registro/.test(t));
    checa(
      'assinar leva aos planos de correspondente',
      (await p.getAttribute('.co-plano a', 'href')) === `/planos?tipo=${TIPO}`
    );
    checa('nome de plano não vira HTML', (await p.evaluate(() => window.__XSS)) === 0);
    await b.close();
    todos = todos.concat(erros);
  }

  console.log('\nDe qual anúncio veio, e o pedido');
  {
    const { b, p, erros } = await abrir(
      'correspondente?utm_source=meta&utm_content=' + encodeURIComponent('parados"><img>'),
      { ...banco(), viewport: { width: 375, height: 760 } }
    );
    const z = decodeURIComponent(await zapDoTopo(p));
    checa('o WhatsApp leva o anúncio, sem lixo', z.endsWith('(ref: meta-paradosimg)'), z);
    checa(
      'cabe no celular, sem rolar para o lado',
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    );
    // 320 px pega o estouro com qualquer fonte: a CI tem fontes mais largas que a
    // máquina de quem desenvolve, e um nome de plano comprido vazava só lá.
    await p.setViewportSize({ width: 320, height: 700 });
    checa(
      'nem no celular mais estreito, com nome de plano comprido',
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    );
    await p.setViewportSize({ width: 375, height: 760 });
    checa(
      'o selo Kortex não fica cortado pelo botão do WhatsApp',
      await p.evaluate(() => document.getElementById('kortex-selo').getBoundingClientRect().left >= 0)
    );
    await p.click('#co-enviar');
    checa('sem nome não envia', /nome/.test(await p.textContent('#co-erro')) && !(await pedidos(p)).length);
    await p.fill('#co-nome', 'Ana Teste');
    await p.fill('#co-fone', '989');
    await p.fill('#co-email', 'ana@x.com');
    await p.click('#co-enviar');
    checa(
      'telefone curto não envia',
      /WhatsApp/.test(await p.textContent('#co-erro')) && !(await pedidos(p)).length
    );
    await p.fill('#co-fone', '');
    await p.type('#co-fone', '98999990000');
    checa('o telefone ganha máscara', (await p.inputValue('#co-fone')) === '(98) 99999-0000');
    await p.selectOption('#co-volume', '51 a 150');
    await p.click('#co-enviar');
    await p.waitForSelector('#co-ok:not([hidden])');
    const [c, ...resto] = await pedidos(p);
    checa(
      'grava um pedido, com origem que o banco aceita',
      !resto.length &&
        c.source === 'landing' &&
        c.segment === 'Correspondente bancário' &&
        c.volume === '51 a 150' &&
        /Anúncio: meta-paradosimg\./.test(c.message),
      JSON.stringify(c)
    );
    checa('o formulário some e a confirmação aparece', !(await p.isVisible('#co-form')));
    await b.close();
    todos = todos.concat(erros);
  }

  console.log('\nQuando o banco não responde');
  {
    const { b, p } = await abrir(
      'correspondente',
      banco((u, m) => {
        if (/a1_site_/.test(u)) return { __status: 500, corpo: {} };
        if (/a1_leads/.test(u) && m === 'POST') return { __status: 500, corpo: {} };
        return undefined;
      })
    );
    checa('sem número, o botão do topo leva ao formulário', /#pedir$/.test(await zapDoTopo(p)));
    checa(
      'e diz o que faz',
      (await p.textContent('.co-abre [data-zap]')).trim() === 'Pedir demonstração' &&
        !(await p.isVisible('#zap'))
    );
    checa(
      'sem preço, aponta para /planos',
      !!(await p.$(`#co-tabela a[href="/planos?tipo=${TIPO}"]`)) &&
        /Não deu/.test(await p.textContent('#co-tabela'))
    );
    await p.fill('#co-nome', 'Ana Teste');
    await p.fill('#co-fone', '98999990000');
    await p.fill('#co-email', 'ana@x.com');
    await p.click('#co-enviar');
    await p.waitForSelector('#co-erro:not([hidden])');
    checa(
      'pedido recusado avisa e deixa tentar de novo',
      /não foi enviado/.test(await p.textContent('#co-erro')) &&
        (await p.isEnabled('#co-enviar')) &&
        (await p.inputValue('#co-nome')) === 'Ana Teste'
    );
    await b.close();
  }

  console.log('\nRotas e promessas');
  {
    const v = JSON.parse(lerFonte('vercel.json'));
    checa(
      'rota nos dois arquivos e no sitemap',
      v.rewrites.some(x => x.source === '/correspondente' && x.destination === '/correspondente.html') &&
        /^\/correspondente\s+\/correspondente\.html\s+200$/m.test(lerFonte('public/_redirects')) &&
        lerFonte('public/sitemap.xml').includes('https://siimob.com/correspondente<')
    );
    const h = lerFonte('src/pages/correspondente/index.html');
    checa('nenhum script de fora', !/<script[^>]+src="https?:/.test(h));
    checa('diz que não é da Caixa', /sem vínculo com a Caixa/.test(h));
  }

  process.exit(resumo(todos) ? 1 : 0);
})();
