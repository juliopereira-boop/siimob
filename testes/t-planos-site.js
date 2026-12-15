// Planos no site (/planos) e cadastro depois do pagamento (/cadastro).
//
// O PEDIDO DO DONO
//   "o lead chegar no site, ver os planos, escolher os planos, assinar o plano,
//   pagar a primeira mensalidade, e ja ser redirecionado para tela de cadastro
//   do siimob ... sem eu ter que falar com ninguem".
//
// O que este arquivo prova:
//   - /planos mostra os 4 planos do tipo escolhido; trocar o tipo troca preços;
//   - Personalizado: mínimo 3 usuários, dependência entra sozinha, total certo,
//     dica do plano fechado mais barato;
//   - Assinar confere CPF/CNPJ e aceite antes de chamar; manda tipo/plano (e
//     usuários/módulos no Personalizado), nunca o valor; vai para o pagamento;
//     erro da função aparece em português;
//   - /cadastro: aguardando (com "Já paguei"), pago (formulário conforme o
//     tipo: CNPJ obrigatório na imobiliária, CRECI no corretor), cadastrar e
//     entrar sozinho; conta já criada leva ao login;
//   - nada vira HTML (XSS).
const { chromium } = require('playwright');
const { checa, resumo } = require('./comum');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';
const TOKEN = 'a'.repeat(48);

const TIPOS = [
  {
    tipo: 'corretor',
    nome: 'Corretor',
    subtitulo: 'autônomo',
    preco_usuario: 29,
    ordem: 1,
    usuarios_fixo: 1
  },
  {
    tipo: 'imobiliaria',
    nome: 'Imobiliária',
    subtitulo: 'leads e vendas ' + XSS,
    preco_usuario: 49,
    ordem: 2
  }
];
const P = (tipo, plano, nome, usuarios, preco, modulos, destaque = false) => ({
  tipo,
  plano,
  nome,
  usuarios,
  preco,
  modulos,
  destaque
});
const PLANOS = [
  P('corretor', 'start', 'Start', 1, 97, ['crm']),
  P('corretor', 'pro', 'Pro', 1, 247, ['crm', 'ATENDIMENTO'], true),
  P('corretor', 'max', 'Max', 1, 347, ['crm', 'ATENDIMENTO', 'PRE_ANALISE', 'COMERCIAL']),
  P('corretor', 'business', 'Business', 1, 497, ['crm', 'ATENDIMENTO', 'PRE_ANALISE', 'COMERCIAL']),
  P('imobiliaria', 'start', 'Start', 3, 347, ['crm', 'ATENDIMENTO']),
  P('imobiliaria', 'pro', 'Pro', 8, 697, ['crm', 'ATENDIMENTO', 'PRE_ANALISE', 'COMERCIAL'], true),
  P('imobiliaria', 'max', 'Max', 20, 1397, ['crm', 'ATENDIMENTO', 'PRE_ANALISE', 'COMERCIAL', 'LOCACAO']),
  P('imobiliaria', 'business', 'Business', 50, 1890, [
    'crm',
    'ATENDIMENTO',
    'PRE_ANALISE',
    'COMERCIAL',
    'LOCACAO'
  ])
];
const M = (tipo, k, nome, preco, depende = []) => ({
  tipo,
  modulo_key: k,
  nome,
  descricao: 'Desc ' + nome,
  preco,
  depende
});
const MODULOS = [
  M('corretor', 'crm', 'Leads', 109),
  M('corretor', 'ATENDIMENTO', 'Central', 199, ['crm']),
  M('corretor', 'PRE_ANALISE', 'Pré-análise', 109),
  M('corretor', 'COMERCIAL', 'Venda', 89, ['PRE_ANALISE']),
  M('imobiliaria', 'crm', 'Leads', 179),
  M('imobiliaria', 'ATENDIMENTO', 'Central ' + XSS, 319, ['crm']),
  M('imobiliaria', 'PRE_ANALISE', 'Pré-análise', 179),
  M('imobiliaria', 'COMERCIAL', 'Venda', 139, ['PRE_ANALISE']),
  M('imobiliaria', 'LOCACAO', 'Locação', 229)
];

async function abrir(pagina, o = {}) {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1400, height: 950 } });
  const erros = [];
  const chamadas = [];
  p.on('pageerror', e => erros.push('JS: ' + e.message));
  await p.addInitScript(() => (window.__XSS = 0));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r =>
    r.fulfill({ status: 200, contentType: 'text/css', body: '' })
  );
  await p.route(/www\.asaas\.com/, r =>
    r.fulfill({ status: 200, contentType: 'text/html', body: '<h1>Pagamento</h1>' })
  );
  await p.route(/supabase\.co/, r => {
    const u = r.request().url();
    const corpo = JSON.parse(r.request().postData() || '{}');
    const j = (d, status = 200) =>
      r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(d) });
    if (/a1_site_tipos/.test(u)) return j(TIPOS);
    if (/a1_site_planos/.test(u)) return j(PLANOS);
    if (/a1_site_modulos/.test(u)) return j(MODULOS);
    if (/functions\/v1\/planos-checkout/.test(u)) {
      chamadas.push(corpo);
      if (o.checkout) return o.checkout(corpo, j);
      return j({ ok: true, token: TOKEN, link: 'https://www.asaas.com/i/pay_1' });
    }
    if (/rpc\/a1_vendas_status/.test(u)) {
      chamadas.push({ status: corpo.p_token });
      return j(o.pedido ? o.pedido() : { erro: 'nao_encontrado' });
    }
    if (/rpc\/a1_login/.test(u)) {
      chamadas.push({ login: corpo });
      return j({
        token: 'tok',
        user_id: 'u1',
        name: 'Ana',
        role: 'owner',
        tenant_id: 't1',
        tenant_name: 'Imob',
        status: 'active'
      });
    }
    return j([]);
  });
  await p.goto(BASE + pagina, { waitUntil: 'load' });
  await p.waitForTimeout(1000);
  return { b, p, erros, chamadas };
}
const texto = (p, s) => p.evaluate(x => (document.querySelector(x) || {}).textContent || '', s);

(async () => {
  const todos = [];

  console.log('\n/planos');
  {
    const { b, p, erros, chamadas } = await abrir('/planos.html');
    checa('mostra os 5 seletores de tipo vindos do banco (aqui 2)', (await p.$$('.pl-tipo')).length === 2);
    checa('começa em Imobiliária, com 4 planos', (await p.$$('.pl-card')).length === 4);
    const cards = await texto(p, '#pl-cards');
    checa(
      'preços da imobiliária',
      /347/.test(cards) && /697/.test(cards) && /1\.890/.test(cards),
      cards.slice(0, 200)
    );
    checa('o Pro é o destaque', !!(await p.$('.pl-card-destaque[data-plano="pro"]')));
    await p.click('.pl-tipo[data-tipo="corretor"]');
    await p.waitForTimeout(200);
    const c2 = await texto(p, '#pl-cards');
    checa('trocar para Corretor troca os preços', /247/.test(c2) && /497/.test(c2) && !/1\.890/.test(c2));
    checa(
      'corretor: todo plano é de 1 usuário, sem "por usuário"',
      (c2.match(/1 usuário/g) || []).length === 4 && !/por usuário/.test(c2) && !/até/.test(c2),
      c2.slice(0, 300)
    );
    checa('corretor: o Personalizado não tem seletor de usuários', !(await p.$('#pl-qtd')));
    const tc = await texto(p, '.pl-perso-total');
    // Leads + Central vêm da imobiliária: 29 (1 usuário) + 109 + 199 = 337; o Pro (247) cobre
    checa('corretor: total do Personalizado com 1 usuário', /1 usuário/.test(tc) && /337/.test(tc), tc);
    checa('corretor: sugere o Pro', /plano\s*Pro/.test(tc) && /247/.test(tc), tc);
    checa('o endereço guarda o tipo escolhido', /tipo=corretor/.test(p.url()));
    await p.click('.pl-tipo[data-tipo="imobiliaria"]');
    await p.waitForTimeout(200);

    // Personalizado
    await p.fill('#pl-qtd', '1');
    await p.dispatchEvent('#pl-qtd', 'change');
    await p.waitForTimeout(150);
    checa('não deixa menos de 3 usuários', (await p.inputValue('#pl-qtd')) === '3');
    checa('o botão de menos fica desligado no mínimo', await p.isDisabled('[data-acao="plMenos"]'));
    // Começa com Leads + Central; marca Venda: Pré-análise entra sozinha.
    await p.click('.pl-mod[data-modulo="COMERCIAL"]');
    await p.waitForTimeout(150);
    checa('Venda puxa a Pré-análise', !!(await p.$('.pl-mod.puxado[data-modulo="PRE_ANALISE"]')));
    const total = await texto(p, '.pl-perso-total');
    // 3 × 49 + 179 + 319 + 139 + 179 = 963
    checa('total do personalizado', /963/.test(total), total);
    checa(
      'sugere o plano fechado mais barato que cobre (Pro R$ 697)',
      /plano\s*Pro/.test(total) && /697/.test(total)
    );

    await p.click('[data-acao="plAssinarPerso"]');
    await p.waitForTimeout(250);
    checa('abre o formulário curto com o resumo', /963/.test(await texto(p, '#pl-dlg-resumo')));
    await p.fill('#pl-nome', 'Imob Teste');
    await p.fill('#pl-doc', '11222333000180');
    await p.fill('#pl-email', 'a@b.co');
    await p.check('#pl-aceite');
    await p.click('#pl-pagar');
    await p.waitForTimeout(200);
    checa(
      'CNPJ inválido é recusado antes de chamar',
      /CNPJ inválido/.test(await texto(p, '#pl-erro')) && chamadas.length === 0
    );
    await p.fill('#pl-doc', '11222333000181');
    await p.uncheck('#pl-aceite');
    await p.click('#pl-pagar');
    await p.waitForTimeout(150);
    checa('sem o aceite não segue', /aceite/.test(await texto(p, '#pl-erro')) && chamadas.length === 0);
    await p.check('#pl-aceite');
    await Promise.all([
      p.waitForURL(/asaas\.com\/i\/pay_1/, { timeout: 5000 }).catch(() => {}),
      p.click('#pl-pagar')
    ]);
    const c = chamadas.find(x => x.acao === 'criar') || {};
    checa(
      'manda tipo, plano, usuários e módulos com dependência, sem valor',
      c.tipo === 'imobiliaria' &&
        c.plano === 'personalizado' &&
        c.usuarios === 3 &&
        JSON.stringify(c.modulos) === JSON.stringify(['crm', 'ATENDIMENTO', 'PRE_ANALISE', 'COMERCIAL']) &&
        !('valor' in c),
      JSON.stringify(c)
    );
    checa('vai para a página de pagamento', /asaas\.com\/i\/pay_1/.test(p.url()));
    checa('nada vira HTML (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
    // A página do Asaas é outro domínio: volta ao site para ler o que ficou guardado.
    await p.goto(BASE + '/planos.html', { waitUntil: 'load' });
    checa(
      'guarda o pedido no navegador',
      (await p.evaluate(() => localStorage.getItem('a1_pedido_site'))) === TOKEN
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\n/planos: plano fechado e erro da função');
  {
    const { b, p, erros, chamadas } = await abrir('/planos.html?tipo=corretor', {
      checkout: (c, j) => j({ erro: 'muitas_tentativas' }, 429)
    });
    await p.click('.pl-card[data-plano="pro"] [data-acao="plAssinar"]');
    await p.waitForTimeout(200);
    await p.fill('#pl-nome', 'Ana Corretora');
    await p.fill('#pl-doc', '529.982.247-25');
    await p.fill('#pl-email', 'ana@x.com');
    await p.check('#pl-aceite');
    await p.click('#pl-pagar');
    await p.waitForTimeout(400);
    const c = chamadas[0] || {};
    checa(
      'plano fechado manda só tipo e plano',
      c.tipo === 'corretor' && c.plano === 'pro' && c.usuarios === null && c.modulos.length === 0
    );
    checa(
      'erro da função em português e botão de volta',
      /Muitas tentativas/.test(await texto(p, '#pl-erro')) && !(await p.isDisabled('#pl-pagar'))
    );
    todos.push(...erros);
    await b.close();
  }

  console.log('\n/cadastro');
  {
    let situacao = 'aguardando_pagamento';
    const pedido = () => ({
      status: situacao,
      tipo: 'imobiliaria',
      tipo_nome: 'Imobiliária',
      plano: 'pro',
      descricao: 'SIIMOB Pro · Imobiliária ' + XSS,
      valor: 697,
      nome: 'Imob Teste',
      email: 'fin@imob.com.br',
      cpf_cnpj: '11222333000181',
      telefone: '98999990000',
      link: 'https://www.asaas.com/i/pay_1'
    });
    const { b, p, erros, chamadas } = await abrir(`/cadastro.html?pedido=${TOKEN}`, {
      pedido,
      checkout: (c, j) => {
        if (c.acao === 'conferir') {
          situacao = 'pago';
          return j({ ok: true, situacao: 'pago', pago: true });
        }
        if (c.acao === 'cadastrar')
          return j({ ok: true, slug: 'imob-teste', cpf: '52998224725', assinatura: true });
        return j({});
      }
    });
    checa(
      'aguardando: explica e mostra o link para pagar',
      /Aguardando a confirmação/.test(await texto(p, '#cd-card')) &&
        !!(await p.$('a[href="https://www.asaas.com/i/pay_1"]'))
    );
    await p.click('[data-acao="cdConferir"]');
    await p.waitForTimeout(500);
    checa(
      '"Já paguei" confere e abre o cadastro',
      !!(await p.$('#cd-form')) && chamadas.some(c => c.acao === 'conferir' && c.token === TOKEN)
    );
    checa(
      'pré-preenche a empresa e o CNPJ do pedido',
      (await p.inputValue('#cd-empresa')) === 'Imob Teste' &&
        (await p.inputValue('#cd-cnpj')) === '11.222.333/0001-81'
    );
    checa('imobiliária pede CRECI jurídico', !!(await p.$('#cd-creci')));
    await p.fill('#cd-cnpj', '');
    await p.click('#cd-enviar');
    await p.waitForTimeout(150);
    checa('imobiliária sem CNPJ não segue', /CNPJ/.test(await texto(p, '#cd-erro')));
    await p.fill('#cd-cnpj', '11222333000181');
    await p.fill('#cd-resp', 'Ana Souza');
    await p.fill('#cd-cpf', '529.982.247-25');
    await p.fill('#cd-senha', 'senha-forte');
    await p.fill('#cd-senha2', 'outra-senha');
    await p.click('#cd-enviar');
    await p.waitForTimeout(150);
    checa('senhas diferentes não seguem', /não conferem/.test(await texto(p, '#cd-erro')));
    await p.fill('#cd-senha2', 'senha-forte');
    await p.selectOption('#cd-uf', 'MA');
    await p.click('#cd-enviar');
    await p.waitForTimeout(800);
    const cad = chamadas.find(c => c.acao === 'cadastrar') || {};
    checa(
      'manda o cadastro com o token do pedido',
      cad.token === TOKEN &&
        cad.dados.cnpj === '11222333000181' &&
        cad.dados.responsavel_cpf === '52998224725' &&
        cad.dados.uf === 'MA'
    );
    const login = chamadas.find(c => c.login);
    checa(
      'entra sozinho com o CPF e a senha criados',
      login && login.login.p_tenant_slug === 'imob-teste' && login.login.p_cpf === '52998224725'
    );
    checa('nada vira HTML (XSS)', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await b.close();
  }

  console.log('\n/cadastro: corretor, conta pronta e sem pedido');
  {
    const { b, p, erros } = await abrir(`/cadastro.html?pedido=${TOKEN}`, {
      pedido: () => ({
        status: 'pago',
        tipo: 'corretor',
        tipo_nome: 'Corretor',
        descricao: 'Pro',
        valor: 297,
        nome: 'Ana',
        email: 'a@b.co',
        cpf_cnpj: '52998224725'
      })
    });
    checa(
      'corretor: CRECI, sem razão social, CNPJ opcional',
      !!(await p.$('#cd-creci')) &&
        !(await p.$('#cd-razao')) &&
        !((await p.getAttribute('#cd-cnpj', 'required')) !== null)
    );
    checa(
      'corretor: CPF do pedido vai para o responsável',
      (await p.inputValue('#cd-cpf')) === '529.982.247-25'
    );
    todos.push(...erros);
    await b.close();
  }
  {
    const { b, p, erros } = await abrir(`/cadastro.html?pedido=${TOKEN}`, {
      pedido: () => ({
        status: 'cadastrado',
        tipo: 'imobiliaria',
        slug: 'imob-teste',
        descricao: 'Pro',
        valor: 697
      })
    });
    checa('conta pronta leva ao login da empresa', !!(await p.$('a[href="/login?empresa=imob-teste"]')));
    todos.push(...erros);
    await b.close();
  }
  {
    const { b, p, erros } = await abrir('/cadastro.html');
    checa(
      'sem pedido: leva aos planos',
      /Não encontramos/.test(await texto(p, '#cd-card')) && !!(await p.$('a[href="/planos"]'))
    );
    todos.push(...erros);
    await b.close();
  }

  process.exit(resumo(todos) ? 1 : 0);
})();
