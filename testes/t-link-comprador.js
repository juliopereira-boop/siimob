// O link do comprador, nas três telas que ele tem.
//
// O banco tem a própria prova (testes/sql/prova-link-comprador.sql). Aqui:
//   - desligado, a aba não existe no DOM do processo;
//   - Configurações: o palpite não grava sozinho, ligar sem fase é recusado, e o
//     que vai para o banco é só o que ainda existe;
//   - processo: gera, copia, manda, atualiza e cancela, com a recusa dita em
//     português e sem mudar a tela;
//   - /acompanhar: cada motivo de link parado, o erro de CPF, as fases, e nada
//     do que veio do banco vira HTML.
const { chromium } = require('playwright');
const { abrir, checa, resumo } = require('./comum');
const { D } = require('./fake');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
const MAU = '<img src=x onerror="window.__XSS=1">';
const TOKEN = 'ab12'.repeat(8);
const CONFIG = {
  ligado: true,
  dias: 60,
  whatsapp: '98999990000',
  fases: [
    { id: 'f1', nome: 'Documentação ' + MAU, texto: 'Estamos juntando os documentos.' },
    { id: 'f2', nome: 'Banco', texto: 'O banco está analisando.' }
  ],
  etapas: { s1: 'f1', s3: 'contato', sumiu: 'f2' }
};
const TIPOS = JSON.stringify([
  { id: 'd1', name: 'RG ' + MAU, module: 'repasse', active: true, obrigatorio: true },
  { id: 'd2', name: 'Comprovante de renda', module: 'repasse', active: true, obrigatorio: true },
  { id: 'd3', name: 'Certidão', module: 'repasse', active: true, obrigatorio: false },
  { id: 'd4', name: 'Inativo', module: 'repasse', active: false, obrigatorio: true },
  { id: 'd5', name: 'Do cartório', module: 'registro', active: true, obrigatorio: true }
]);
const amanha = new Date(Date.now() + 864e5).toISOString();
const LINK = {
  id: 'l1',
  case_id: 'c1',
  token: TOKEN,
  pendentes: ['Comprovante de renda', 'Fatura ' + MAU],
  recado: 'Traga ' + MAU,
  expira_em: amanha,
  acessos: 2,
  ultimo_acesso: '2026-12-20T12:00:00Z',
  erros: 0,
  criado_por: 'Ana ' + MAU
};

/** O servidor de mentira. e = { config, links, recusa }. */
function servidor(e, idas) {
  return (url, metodo, corpo) => {
    const c = corpo ? JSON.parse(corpo) : null;
    if (/a1_config/.test(url) && /link_comprador/.test(url + (corpo || ''))) {
      if (metodo === 'POST') {
        idas.push({ nome: 'config', c });
        return e.recusaConfig || {};
      }
      return e.semResposta
        ? { __status: 500, corpo: {} }
        : e.config
          ? [{ value: JSON.stringify(e.config) }]
          : [];
    }
    if (/rpc\/a1_comprador_gerar/.test(url)) {
      idas.push({ nome: 'gerar', c });
      if (e.recusa) return { __status: 400, corpo: { message: e.recusa } };
      e.links = [
        { ...LINK, id: 'l2', token: 'novo', pendentes: c.p_pendentes, recado: c.p_recado, acessos: 0 }
      ];
      return e.links[0];
    }
    if (/a1_comprador_links/.test(url)) {
      if (metodo === 'GET') return e.links || [];
      idas.push({ nome: 'patch', c, url });
      if (e.some) return [];
      const l = { ...e.links[0], ...c };
      if (c.cancelado_em) e.links = [];
      else e.links = [l];
      return [l];
    }
    return undefined;
  };
}
const texto = (p, s) => p.locator(s).innerText();
const semXss = async (p, onde) =>
  checa(`${onde}: nenhum XSS`, (await p.evaluate(() => window.__XSS || 0)) === 0);

(async () => {
  let ruins = [];

  console.log('Configurações › Link do comprador');
  {
    const idas = [];
    const e = {};
    const { b, p, erros } = await abrir('thecred/configuracoes/repasse/link-do-comprador', {
      antes: servidor(e, idas)
    });
    checa('o endereço abre a tela', await p.locator('#lc-ligado').isVisible());
    checa('nasce desligado', !(await p.isChecked('#lc-ligado')));
    checa(
      'sugere a fase pelo nome da etapa',
      (await p.inputValue('#lc-e-s1')) === 'documentos' && (await p.inputValue('#lc-e-s2')) === 'banco'
    );
    checa(
      'e pede para conferir, sem gravar nada',
      (await p.locator('.lc-sugestao').count()) === 1 && !idas.length
    );
    for (const s of ['s1', 's2', 's3']) await p.selectOption(`#lc-e-${s}`, '');
    await p.check('#lc-ligado');
    await p.click('#lc-salvar');
    checa(
      'ligar sem fase nenhuma é recusado',
      /pelo menos uma etapa/.test(await texto(p, '#lc-aviso')) && !idas.length
    );
    await p.selectOption('#lc-e-s1', 'banco');
    await p.fill('#lc-zap', '9999');
    await p.click('#lc-salvar');
    checa('WhatsApp sem DDD é recusado', /DDD/.test(await texto(p, '#lc-aviso')) && !idas.length);
    await p.fill('#lc-zap', '(98) 99999-0000');
    await p.click('[data-acao="lcFaseNova"]');
    await p.click('#lc-salvar');
    checa('fase sem nome é recusada', /nome a cada fase/.test(await texto(p, '#lc-aviso')) && !idas.length);
    await p.click('[data-acao="lcFaseTirar"][data-i="5"]');
    await p.selectOption('#lc-e-s2', 'registro');
    await p.selectOption('#lc-e-s3', 'contato');
    await p.click('[data-acao="lcFaseTirar"][data-i="3"]');
    checa('fase removida solta a etapa que a usava', (await p.inputValue('#lc-e-s2')) === '');
    await p.click('[data-acao="lcFaseMover"][data-i="0"][data-para="1"]');
    await p.fill('#lc-nome-0', 'Seu banco');
    await p.selectOption('#lc-dias', '30');
    await p.click('#lc-salvar');
    await p.waitForTimeout(200);
    const v = idas[0] && JSON.parse(idas[0].c.value);
    checa(
      'grava ligado, prazo, telefone só com números e a ordem nova',
      v &&
        idas[0].c.key === 'link_comprador' &&
        v.ligado === true &&
        v.dias === 30 &&
        v.whatsapp === '98999990000' &&
        v.fases.map(f => f.nome).join() === 'Seu banco,Documentação,Contrato,Concluído',
      JSON.stringify(v)
    );
    checa(
      'e só as etapas com fase',
      v && JSON.stringify(v.etapas) === '{"s1":"banco","s3":"contato"}',
      JSON.stringify(v && v.etapas)
    );
    e.recusaConfig = { __status: 403, corpo: { message: 'new row violates row-level security policy' } };
    await p.click('#lc-salvar');
    await p.waitForTimeout(200);
    checa('recusa do banco é dita', /Só o gestor/.test(await texto(p, '#lc-aviso')));
    await semXss(p, 'Configurações');
    ruins.push(...erros.filter(x => !/403/.test(x)));
    await b.close();
  }
  {
    const { b, p, erros } = await abrir('thecred/configuracoes/repasse/link-do-comprador', {
      antes: servidor({ config: CONFIG }, [])
    });
    checa(
      'o que foi salvo volta',
      (await p.isChecked('#lc-ligado')) &&
        (await p.inputValue('#lc-nome-0')) === CONFIG.fases[0].nome &&
        (await p.inputValue('#lc-dias')) === '60' &&
        (await p.locator('.lc-sugestao').count()) === 0
    );
    await semXss(p, 'Configurações com texto hostil');
    ruins.push(...erros);
    await b.close();
  }
  {
    const { b, p } = await abrir('thecred/configuracoes/repasse/link-do-comprador', {
      antes: servidor({ semResposta: true }, [])
    });
    checa(
      'sem a leitura, não há o que salvar',
      (await p.locator('#lc-salvar').count()) === 0 &&
        /Não foi possível carregar/.test(await texto(p, '#lc-corpo'))
    );
    await b.close();
  }

  console.log('\nProcesso › aba Link do comprador');
  const aba = '#modal-card-bg [data-mtab="link"]';
  for (const [nome, e] of [
    ['desligado', { config: { ...CONFIG, ligado: false } }],
    ['nunca configurado', {}],
    ['sem resposta', { semResposta: true }]
  ]) {
    const { b, p } = await abrir('thecred/andamento', { antes: servidor(e, []) });
    await p.evaluate(() => openCard('c1'));
    await p.waitForTimeout(400);
    checa(
      `${nome}: a aba não existe no DOM`,
      (await p.locator(aba).count()) === 0 && (await p.locator('#e-name').isVisible())
    );
    await b.close();
  }
  {
    const idas = [];
    const e = { config: CONFIG };
    const { b, p, erros } = await abrir('thecred/andamento', { docTypes: TIPOS, antes: servidor(e, idas) });
    await p.evaluate(() => openCard('c1'));
    await p.waitForSelector(aba);
    await p.click(aba);
    await p.waitForSelector('#lk-gerar');
    const marcadas = await p.$$eval('.lk-doc', l => l.map(i => [i.value, i.checked]));
    checa(
      'lista os documentos do Repasse, com os obrigatórios marcados',
      JSON.stringify(marcadas) ===
        JSON.stringify([
          ['RG ' + MAU, true],
          ['Comprovante de renda', true],
          ['Certidão', false]
        ]),
      JSON.stringify(marcadas)
    );
    checa(
      'diz a fase que o comprador vai ler',
      (await texto(p, '#mc-body')).includes(`a fase "${CONFIG.fases[0].nome}"`)
    );
    await p.uncheck('#lk-doc-0');
    await p.fill('#lk-outras', 'Conta de luz\n\n Conta de luz ');
    await p.fill('#lk-recado', '  Venha na terça.  ');
    e.recusa = 'comprador_desligado';
    await p.click('#lk-gerar');
    await p.waitForTimeout(200);
    checa(
      'recusa do banco é traduzida e o formulário fica',
      /desligado em Configurações/.test(await texto(p, '#toast-wrap')) &&
        (await p.inputValue('#lk-recado')).includes('terça') &&
        (await p.isEnabled('#lk-gerar'))
    );
    e.recusa = null;
    await p.click('#lk-gerar');
    await p.waitForSelector('#lk-url');
    const g = idas[idas.length - 1].c;
    checa(
      'gera com o que foi escolhido, sem repetir',
      g.p_case === 'c1' &&
        JSON.stringify(g.p_pendentes) === '["Comprovante de renda","Conta de luz"]' &&
        g.p_recado === 'Venha na terça.',
      JSON.stringify(g)
    );
    checa('o link leva o segredo depois do #', (await p.inputValue('#lk-url')) === `${BASE}/acompanhar#novo`);
    const zap = decodeURIComponent(await p.getAttribute('#lk-zap', 'href'));
    checa(
      'sem telefone, o WhatsApp abre para escolher o contato',
      zap.startsWith('https://wa.me/?text=Olá, Maria!') && zap.includes('/acompanhar#novo'),
      zap
    );
    await p.fill('#lk-recado', 'Mudou');
    await p.click('#lk-salvar');
    await p.waitForTimeout(200);
    const u = idas[idas.length - 1];
    checa(
      'atualizar mantém o link e manda só o que muda',
      u.nome === 'patch' &&
        Object.keys(u.c).join() === 'pendentes,recado' &&
        /id=eq\.l2/.test(u.url) &&
        (await p.inputValue('#lk-url')).endsWith('#novo')
    );
    await p.click('#lk-cancelar');
    await p.waitForSelector('#lk-url', { state: 'detached' });
    checa(
      'cancelar volta para gerar',
      !!idas[idas.length - 1].c.cancelado_em && (await p.locator('#lk-url').count()) === 0
    );
    await semXss(p, 'Processo sem link');
    ruins.push(...erros.filter(x => !/400/.test(x)));
    await b.close();
  }
  {
    const e = { config: CONFIG, links: [{ ...LINK }] };
    const caso = D.cases.find(c => c.id === 'c1');
    caso.client_phone = '(98) 98888-7777';
    const { b, p, erros } = await abrir('thecred/andamento', { docTypes: TIPOS, antes: servidor(e, []) });
    delete caso.client_phone;
    await p.evaluate(() => openCard('c1'));
    await p.waitForSelector(aba);
    await p.click(aba);
    await p.waitForSelector('#lk-url');
    checa(
      'com telefone, vai direto para a conversa',
      (await p.getAttribute('#lk-zap', 'href')).startsWith('https://wa.me/5598988887777?')
    );
    checa('mostra quantas vezes abriu', /Aberto 2 vezes/.test(await texto(p, '#mc-body')));
    checa(
      'pendência escrita à mão volta no campo dela',
      (await p.inputValue('#lk-outras')) === LINK.pendentes[1] &&
        !(await p.isChecked('#lk-doc-0')) &&
        (await p.isChecked('#lk-doc-1'))
    );
    e.some = true;
    await p.click('#lk-salvar');
    await p.waitForTimeout(300);
    checa(
      'gravação que não achou o link não finge sucesso',
      /Nada foi gravado/.test(await texto(p, '#toast-wrap'))
    );
    await semXss(p, 'Processo com link');
    ruins.push(...erros);
    await b.close();
  }
  for (const [nome, mais, frase] of [
    ['vencido', { expira_em: '2026-01-01T00:00:00Z' }, /Vencido/],
    ['travado', { erros: 15 }, /Travado/]
  ]) {
    const { b, p } = await abrir('thecred/andamento', {
      antes: servidor({ config: CONFIG, links: [{ ...LINK, ...mais }] }, [])
    });
    await p.evaluate(() => openCard('c1'));
    await p.waitForSelector(aba);
    await p.click(aba);
    await p.waitForSelector('#lk-gerar');
    checa(
      `link ${nome}: não dá para mandar, e pede outro`,
      frase.test(await texto(p, '#mc-body')) && (await p.locator('#lk-url, #lk-zap').count()) === 0
    );
    await b.close();
  }
  {
    const caso = D.cases.find(c => c.id === 'c1');
    const cpf = caso.client_cpf;
    caso.client_cpf = '';
    const { b, p } = await abrir('thecred/andamento', { antes: servidor({ config: CONFIG }, []) });
    await p.evaluate(() => openCard('c1'));
    await p.waitForSelector(aba);
    await p.click(aba);
    await p.waitForSelector('.lk-nota');
    checa(
      'sem CPF, explica o que falta e não oferece gerar',
      /preencha o CPF/.test(await texto(p, '#mc-body')) && (await p.locator('#lk-gerar').count()) === 0
    );
    caso.client_cpf = cpf;
    await b.close();
  }

  console.log('\n/acompanhar');
  const b = await chromium.launch();
  const publico = async (link, ver, celular = true) => {
    const p = await b.newPage({
      viewport: celular ? { width: 390, height: 844 } : { width: 1280, height: 900 }
    });
    const idas = [];
    p.on('pageerror', x => ruins.push('JS: ' + x.message));
    await p.addInitScript(() => {
      window.__XSS = 0;
      document.addEventListener('securitypolicyviolation', x => {
        if (x.blockedURI === 'inline' && /^script/.test(x.effectiveDirective)) window.__XSS++;
      });
    });
    await p.route(/supabase\.co/, r => {
      const c = JSON.parse(r.request().postData() || '{}');
      const nome = r.request().url().split('/').pop();
      idas.push({ nome, c });
      const d = nome === 'a1_comprador_link' ? link : ver(c);
      return d ? r.fulfill({ json: d, headers: { 'access-control-allow-origin': '*' } }) : r.abort();
    });
    return { p, idas };
  };
  const EMPRESA = 'THE CRED ' + MAU;
  const VISTA = {
    ok: true,
    empresa: EMPRESA,
    nome: 'Maria' + MAU,
    imovel: { empreendimento: 'Jardim ' + MAU, bloco: 'B1', unidade: '101' },
    fases: ['Documentação ' + MAU, 'Banco', 'Registro'],
    atual: 1,
    texto: 'O banco está analisando. ' + MAU,
    contato: false,
    desde: '2026-12-10T15:00:00Z',
    pendentes: ['RG ' + MAU, 'Comprovante de renda'],
    recado: 'Traga o original ' + MAU,
    whatsapp: '98999990000'
  };
  {
    const { p, idas } = await publico({ ok: true, empresa: EMPRESA }, c =>
      c.p_final === '4725'
        ? VISTA
        : c.p_final === '9999'
          ? null
          : { error: c.p_final === '1111' ? 'espere' : 'cpf' }
    );
    await p.goto(`${BASE}/acompanhar#${TOKEN}`);
    await p.waitForSelector('#ac-entrar:not([hidden])');
    checa(
      'antes do CPF, só a empresa aparece',
      (await texto(p, '#ac-empresa')) === EMPRESA && (await p.locator('#ac-processo').innerHTML()) === ''
    );
    checa(
      'o endereço não vai para buscador nem é repassado',
      (await p.locator('meta[name=robots][content=noindex]').count()) === 1 &&
        (await p.locator('meta[name=referrer][content=no-referrer]').count()) === 1
    );
    await p.fill('#ac-cpf', '12');
    await p.press('#ac-cpf', 'Enter');
    checa(
      'menos de 4 números nem chega ao banco',
      /4 números/.test(await texto(p, '#ac-erro')) && idas.length === 1
    );
    const tentar = async n => {
      await p.fill('#ac-cpf', n);
      await p.click('#ac-btn');
      await p.waitForTimeout(150);
      return p.locator('#ac-erro').innerText();
    };
    checa('CPF errado', /não conferem/.test(await tentar('0000')));
    checa('muitas tentativas', /15 minutos/.test(await tentar('1111')));
    checa(
      'queda de rede não tira do formulário',
      /internet/.test(await tentar('9999')) && (await p.isVisible('#ac-cpf'))
    );
    await p.fill('#ac-cpf', '4725');
    await p.click('#ac-btn');
    await p.waitForSelector('#ac-processo:not([hidden])');
    checa(
      'manda o segredo do link e os 4 números',
      idas[idas.length - 1].c.p_token === TOKEN && idas[idas.length - 1].c.p_final === '4725'
    );
    const t = await texto(p, '#ac-processo');
    checa(
      'nome, imóvel, pendências e recado, como texto',
      [VISTA.nome, 'bloco B1, unidade 101', 'Faltam 2 itens', VISTA.pendentes[0], VISTA.recado].every(x =>
        t.includes(x)
      ),
      t
    );
    checa(
      'uma fase feita, uma atual com texto, uma por vir',
      (await p.locator('.ac-fases .feita').count()) === 1 &&
        (await p.locator('.ac-fases .depois').count()) === 1 &&
        (await texto(p, '.ac-fases [aria-current=step]')).includes('O banco está analisando') &&
        (await p.locator('.ac-fases .depois p').count()) === 0
    );
    checa('data por extenso', /Desde 10 de dezembro/.test(t));
    checa(
      'botão do WhatsApp da empresa',
      (await p.getAttribute('.ac-zap', 'href')).startsWith('https://wa.me/5598999990000?')
    );
    checa(
      'não rola para o lado no celular',
      await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
    );
    await semXss(p, '/acompanhar');
    await p.close();
  }
  for (const [nome, mais, frase, fases] of [
    ['etapa que pede contato', { contato: true, atual: null, texto: null }, /Fale com a nossa equipe/, 0],
    ['nenhuma fase ainda', { atual: null, texto: null }, /está em andamento/, 0],
    ['nada pendente', { pendentes: [], recado: null, whatsapp: null }, /O banco está analisando/, 3]
  ]) {
    const { p } = await publico({ ok: true, empresa: 'THE CRED' }, () => ({ ...VISTA, ...mais }), false);
    await p.goto(`${BASE}/acompanhar#${TOKEN}`);
    await p.fill('#ac-cpf', '4725');
    await p.press('#ac-cpf', 'Enter');
    await p.waitForSelector('#ac-processo:not([hidden])');
    checa(
      nome,
      frase.test(await texto(p, '#ac-processo')) && (await p.locator('.ac-fases li').count()) === fases
    );
    if (nome === 'nada pendente')
      checa(
        'sem pendência, recado nem telefone, os blocos somem',
        (await p.locator('.ac-falta, .ac-bilhete, .ac-zap').count()) === 0
      );
    await p.close();
  }
  for (const [motivo, frase] of [
    ['invalido', /não vale mais/],
    ['vencido', /venceu/],
    ['travado', /travado/],
    ['encerrado', /terminou/],
    ['indisponivel', /indisponível/],
    ['novidade', /não vale mais/]
  ]) {
    const { p } = await publico({ error: motivo }, () => ({}));
    await p.goto(`${BASE}/acompanhar#${TOKEN}`);
    await p.waitForSelector('#ac-recado:not([hidden])');
    checa(
      `link ${motivo}: diz o que houve e não pede CPF`,
      frase.test(await texto(p, '#ac-recado-titulo')) && !(await p.isVisible('#ac-cpf'))
    );
    await p.close();
  }
  {
    const { p, idas } = await publico({ ok: true }, () => ({}));
    await p.goto(`${BASE}/acompanhar`);
    await p.waitForSelector('#ac-recado:not([hidden])');
    checa('sem segredo no endereço, não pergunta nada ao banco', !idas.length);
    await p.close();
  }
  await b.close();
  process.exit(resumo(ruins) ? 1 : 0);
})();
