// Senha recuperável e verificação em duas etapas, nas telas.
//
// O banco tem a própria prova (testes/sql/prova-senha-2fa.sql) e a função de
// e-mail também (testes/conectores/acesso-conta.test.mjs). Aqui:
//   - sem 2FA o login é o de sempre: a mesma chamada, sem janela nenhuma;
//   - com 2FA, os DOIS logins pedem o código, e fechar a janela não entra;
//   - empresa que exige: cadastra e entra com o mesmo código;
//   - "esqueci" responde igual para todo mundo, e o link sai da barra;
//   - Segurança da conta, o lembrete e a tela do gestor.
const { chromium, devices } = require('playwright');
const { abrir, checa, resumo } = require('./comum');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
const MAU = '<img src=x onerror="window.__XSS=1">';
const TOKEN = 'ab'.repeat(32);
const SEG = '3132333435363738393031323334353637383930';
const RESERVA = Array.from({ length: 10 }, (_, i) => `aaaa${i}-bbbb${i}`);
const SESSAO = {
  token: 'tok',
  user_id: 'u1',
  partner_id: 'p1',
  name: 'Julio',
  role: 'owner',
  tenant_id: 't1',
  status: 'active'
};

/** O servidor de mentira. `e` é o estado: quem tem 2FA, o que a empresa exige. */
function servidor(e, chamadas) {
  return (url, corpo, headers) => {
    const c = JSON.parse(corpo || '{}');
    const nome = (url.match(/(rpc|v1)\/([\w-]+)(\?|$)/) || [])[2];
    chamadas.push({ nome, c, headers });
    const certa = c.p_password === 'certa';
    switch (nome) {
      case 'a1_public_tenant_info':
        return { modules: ['repasse', 'registro'] };
      case 'a1_login':
      case 'a1_partner_login':
        if (!certa) return { error: 'invalid_credentials' };
        if (e.dois) return { error: '2fa' };
        return e.exige ? { error: '2fa_cadastrar', passe: 'passe-1' } : SESSAO;
      case 'a1_login_2fa':
        return c.p_codigo === '123456' ? SESSAO : { error: '2fa_codigo' };
      case 'a1_2fa_iniciar':
        if (c.p_passe === 'passe-1' || c.p_senha === 'certa') return { ok: true, segredo: SEG };
        return { error: 'senha_incorreta' };
      case 'a1_2fa_confirmar':
        if (c.p_codigo !== '123456') return { error: '2fa_codigo' };
        e.dois = true;
        return { ok: true, reserva: RESERVA };
      case 'a1_2fa_desligar':
        if (c.p_senha !== 'certa') return { error: 'senha_incorreta' };
        e.dois = false;
        return { ok: true };
      case 'a1_acesso_meu':
        return {
          email: e.email || null,
          sugestao: 'cadastro@x.com',
          link_para: e.email || e.linkPara || null,
          dois_fatores: !!e.dois,
          desde: '2026-12-24T12:00:00Z',
          reserva: 10,
          exigido: !!e.exige
        };
      case 'a1_senha_link':
        if (c.p_token !== TOKEN) return { error: 'link_vencido' };
        return { ok: true, nome: 'Ana ' + MAU, empresa: 'THE CRED', slug: 'thecred', dois_fatores: !!e.dois };
      case 'acesso-conta':
        if (c.acao === 'senha_pedir') return { ok: true };
        if (c.acao === 'senha_trocar')
          return e.dois && c.codigo !== '123456' ? { error: '2fa_codigo' } : { ok: true, empresa: 'thecred' };
        if (c.acao === 'email_pedir')
          return c.senha === 'certa' ? { ok: true } : { error: 'senha_incorreta' };
        if (c.codigo !== '654321') return { error: 'codigo_errado' };
        e.email = 'novo@x.com';
        return { ok: true, email: 'novo@x.com' };
    }
    return undefined;
  };
}

async function nova(b, estado, opc = {}) {
  const ctx = await b.newContext(opc.device || { viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage();
  const erros = [];
  const chamadas = [];
  p.on('pageerror', e => erros.push('JS: ' + e.message));
  await p.addInitScript(() => (window.__XSS = 0));
  await p.route(/fonts\.(googleapis|gstatic)\.com/, r =>
    r.fulfill({ status: 200, contentType: 'text/css', body: '' })
  );
  const s = servidor(estado, chamadas);
  await p.route(/supabase\.co/, r => {
    const d =
      opc.fora && opc.fora.test(r.request().url())
        ? null
        : s(r.request().url(), r.request().postData(), r.request().headers());
    if (d === null)
      return r.fulfill({ status: 404, contentType: 'application/json', body: '{"code":"PGRST202"}' });
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(d === undefined ? [] : d)
    });
  });
  return { ctx, p, erros, chamadas };
}
const texto = (p, s = 'dialog.ac') => p.textContent(s).then(t => t.replace(/\s+/g, ' '));
const digitar = async (p, codigo) => {
  await p.fill('#ac-codigo', codigo);
  await p.click('dialog.ac .ac-btn');
};
async function universal(p, perfil = 'gestor', senha = 'certa') {
  await p.goto(BASE + '/login?empresa=thecred', { waitUntil: 'load' });
  await p.click(`.en-perfil[data-key="${perfil}"]`);
  // A tela põe o foco no CPF logo depois de trocar de passo: preencher antes
  // disso disputa o foco com ela.
  await p.waitForFunction(() => document.activeElement.id === 'en-cpf');
  await p.fill('#en-cpf', '11111111111');
  await p.fill('#en-senha', senha);
  await p.click('#en-btn-entrar');
}
const saiu = p =>
  p
    .waitForURL(u => !/login/.test(u.pathname), { timeout: 5000 })
    .then(
      () => true,
      () => false
    );

(async () => {
  const b = await chromium.launch();
  const todos = [];
  const fechar = async x => {
    checa('sem script plantado', (await x.p.evaluate(() => window.__XSS)) === 0);
    todos.push(...x.erros);
    await x.ctx.close();
  };

  console.log('\nQuem não usa duas etapas');
  {
    const x = await nova(b, {});
    await universal(x.p);
    checa('entra como sempre', await saiu(x.p));
    const l = x.chamadas.filter(c => /login/.test(c.nome));
    checa(
      'com a mesma chamada de antes, sem campo novo',
      l.length === 1 &&
        l[0].nome === 'a1_login' &&
        Object.keys(l[0].c).sort().join() === 'p_cpf,p_password,p_tenant_slug',
      JSON.stringify(l.map(c => [c.nome, Object.keys(c.c)]))
    );
    await fechar(x);
  }

  console.log('\nCom duas etapas');
  {
    const x = await nova(b, { dois: true });
    await universal(x.p, 'gestor', 'errada');
    await x.p.waitForSelector('#en-erro-senha:not([hidden])');
    checa('senha errada não abre a janela do código', !(await x.p.$('dialog.ac')));
    await x.p.fill('#en-senha', 'certa');
    await x.p.click('#en-btn-entrar');
    await x.p.waitForSelector('#ac-codigo');
    checa('o foco já está no código', await x.p.evaluate(() => document.activeElement.id === 'ac-codigo'));
    await digitar(x.p, '000000');
    await x.p.waitForSelector('.ac-erro:not([hidden])');
    checa('código errado fica na janela e explica', /incorreto ou já usado/.test(await texto(x.p)));
    await x.p.click('.ac-x');
    checa(
      'fechar a janela não entra',
      /login/.test(x.p.url()) && !(await x.p.evaluate(() => localStorage.getItem('a1_token')))
    );
    checa(
      'e o botão volta a funcionar',
      await x.p
        .waitForFunction(
          () => {
            const b = document.getElementById('en-btn-entrar');
            return !b.disabled && b.textContent.trim() === 'Entrar';
          },
          { timeout: 3000 }
        )
        .then(
          () => true,
          () => false
        )
    );
    await x.p.click('#en-btn-entrar');
    await x.p.waitForSelector('#ac-codigo');
    await digitar(x.p, '123456');
    checa('o código certo entra', await saiu(x.p));
    const c = x.chamadas.filter(c => c.nome === 'a1_login_2fa').pop();
    checa(
      'pelo login de gestor',
      c && c.c.p_parceiro === false && c.c.p_tenant_slug === 'thecred' && c.c.p_cpf === '11111111111'
    );
    await fechar(x);

    const y = await nova(b, { dois: true });
    await y.p.goto(BASE + '/thecred/login', { waitUntil: 'load' });
    await y.p.click('.panel-card[data-key="cca"]');
    await y.p.fill('#cpf', '11111111111');
    await y.p.fill('#password', 'certa');
    await y.p.click('#btn-login');
    await y.p.waitForSelector('#ac-codigo');
    await digitar(y.p, '123456');
    checa('o login da empresa também pede e entra', await saiu(y.p));
    checa(
      'pelo login de parceiro',
      y.chamadas.some(c => c.nome === 'a1_login_2fa' && c.c.p_parceiro === true)
    );
    await fechar(y);
  }

  console.log('\nEmpresa que exige');
  {
    const x = await nova(b, { exige: true }, { device: devices['iPhone 13'] });
    await universal(x.p);
    await x.p.waitForSelector('.ac-qr svg');
    checa('explica e mostra o QR', /Sua empresa exige/.test(await texto(x.p)));
    checa(
      'a chave para digitar é o segredo do banco',
      (await x.p.textContent('.ac-chave')) === 'GEZD GNBV GY3T QOJQ GEZD GNBV GY3T QOJQ'
    );
    checa(
      'cabe na largura do celular',
      await x.p.evaluate(
        () =>
          document.querySelector('dialog.ac').scrollWidth <=
          document.querySelector('dialog.ac').clientWidth + 1
      )
    );
    await digitar(x.p, '12');
    checa('código curto nem chama o banco', !x.chamadas.some(c => c.nome === 'a1_2fa_confirmar'));
    await digitar(x.p, '123456');
    await x.p.waitForSelector('.ac-reserva');
    checa(
      'entrega os dez códigos de reserva',
      (await x.p.$$eval('.ac-reserva li', l => l.map(e => e.textContent).join())) === RESERVA.join()
    );
    checa(
      'o arquivo leva os mesmos códigos',
      RESERVA.every(async c =>
        decodeURIComponent(await x.p.getAttribute('.ac a[download]', 'href')).includes(c)
      )
    );
    checa(
      'a sessão já nasceu, com o mesmo código',
      (await x.p.evaluate(() => localStorage.getItem('a1_token'))) === 'tok'
    );
    await x.p.click('dialog.ac .ac-btn');
    checa('e segue para o sistema', await saiu(x.p));
    await fechar(x);
  }

  console.log('\nEsqueci a senha');
  {
    const x = await nova(b, {});
    await x.p.goto(BASE + '/login?empresa=thecred', { waitUntil: 'load' });
    await x.p.click('.en-perfil[data-key="gestor"]');
    await x.p.fill('#en-cpf', '11111111111');
    await x.p.click('[data-acao="enEsqueci"]');
    checa('leva o CPF já digitado', (await x.p.inputValue('#ac-cpf')).replace(/\D/g, '') === '11111111111');
    await x.p.click('dialog.ac .ac-btn');
    await x.p.waitForFunction(() =>
      /Confira o seu e-mail/.test(document.querySelector('dialog.ac').textContent)
    );
    checa('não diz se o CPF existe', /Se este CPF tiver/.test(await texto(x.p)));
    const c = x.chamadas.find(c => c.nome === 'acesso-conta');
    checa('pede para a empresa certa', c.c.empresa === 'thecred' && c.c.cpf === '11111111111');
    await fechar(x);

    const f = await nova(b, {}, { fora: /acesso-conta/ });
    await f.p.goto(BASE + '/thecred/login', { waitUntil: 'load' });
    await f.p.click('.panel-card[data-key="gestor"]');
    await f.p.click('[data-acao="esqueci"]');
    await f.p.fill('#ac-cpf', '11111111111');
    await f.p.click('dialog.ac .ac-btn');
    await f.p.waitForSelector('.ac-erro:not([hidden])');
    checa('função fora do ar manda procurar o gestor', /gestor/.test(await f.p.textContent('.ac-erro')));
    await fechar(f);
  }
  {
    const x = await nova(b, { dois: true });
    await x.p.goto(`${BASE}/redefinir-senha#${TOKEN}`, { waitUntil: 'load' });
    await x.p.waitForSelector('#rs-form:not([hidden])');
    checa('o link sai da barra de endereço', !x.p.url().includes(TOKEN));
    checa(
      'diz de quem é, sem virar HTML',
      (await x.p.textContent('#rs-quem')).includes(MAU) && !(await x.p.$('#rs-quem img'))
    );
    checa('com duas etapas, pede o código', await x.p.isVisible('#rs-codigo'));
    const salvar = async (a, r, cod = '') => {
      await x.p.fill('#rs-senha', a);
      await x.p.fill('#rs-repete', r);
      await x.p.fill('#rs-codigo', cod);
      await x.p.click('#rs-btn');
    };
    await salvar('curta', 'curta', '1');
    checa('senha curta', /8 caracteres/.test(await x.p.textContent('#rs-erro')));
    await salvar('nova-senha-1', 'nova-senha-2', '1');
    checa('senhas diferentes', /diferentes/.test(await x.p.textContent('#rs-erro')));
    checa('nada disso chamou o servidor', !x.chamadas.some(c => c.nome === 'acesso-conta'));
    await salvar('nova-senha-1', 'nova-senha-1', '999999');
    await x.p.waitForFunction(() => /Código incorreto/.test(document.getElementById('rs-erro').textContent));
    await salvar('nova-senha-1', 'nova-senha-1', '123456');
    await x.p.waitForSelector('#rs-fim:not([hidden])');
    checa(
      'troca e leva para o login da empresa',
      (await x.p.getAttribute('#rs-ir', 'href')) === '/login?empresa=thecred'
    );
    checa(
      'manda o link inteiro para o servidor',
      x.chamadas.filter(c => c.nome === 'acesso-conta').pop().c.token === TOKEN
    );
    await fechar(x);

    const v = await nova(b, {});
    await v.p.goto(`${BASE}/redefinir-senha#outro`, { waitUntil: 'load' });
    await v.p.waitForSelector('#rs-fim:not([hidden])');
    checa(
      'link vencido explica o que fazer',
      /não vale mais/.test(await v.p.textContent('#rs-fim')) && !(await v.p.isVisible('#rs-form'))
    );
    await fechar(v);
  }
  await b.close();

  console.log('\nSegurança da conta');
  {
    const estado = {};
    const chamadas = [];
    const s = servidor(estado, chamadas);
    const {
      b: bb,
      p,
      erros
    } = await abrir('geral.html', {
      antes: (url, m, corpo) => (/acesso-conta|a1_2fa|a1_acesso_meu/.test(url) ? s(url, corpo) : undefined)
    });
    await p.waitForSelector('.ac-lembrete', { timeout: 8000 });
    checa('quem não tem e-mail é lembrado', /esquecer a senha/.test(await p.textContent('.ac-lembrete')));
    await p.click('[data-acao="acLembreteNao"]');
    checa('"agora não" tira o cartão', !(await p.$('.ac-lembrete')));
    checa(
      'e ele só volta em quinze dias',
      /^1\|\d+$/.test(await p.evaluate(() => localStorage.getItem('a1_lembrete_email:u1')))
    );
    await p.click('#sb-avatar');
    await p.click('[data-acao="a1Seguranca"]');
    await p.waitForSelector('[data-acao="acLigar"]');
    checa(
      'mostra que está tudo desligado',
      /Sem e-mail confirmado/.test(await texto(p)) && /Desligada/.test(await texto(p))
    );

    // Com e-mail no cadastro, o link já tem para onde ir, e a tela diz para onde.
    estado.linkPara = 'cadastro@x.com' + MAU;
    await p.click('[data-acao="acFechar"]');
    await p.click('#sb-avatar');
    await p.click('[data-acao="a1Seguranca"]');
    await p.waitForSelector('[data-acao="acLigar"]');
    checa(
      'sem confirmado, diz que o link vai para o e-mail do cadastro',
      /o link vai para cadastro@x\.com.*, do seu cadastro/.test(await texto(p))
    );

    await p.click('[data-acao="acEmail"]');
    checa('sugere o e-mail do cadastro', (await p.inputValue('#ac-email')) === 'cadastro@x.com');
    await p.fill('#ac-email', 'novo@x.com');
    await p.fill('#ac-senha', 'errada');
    await p.click('dialog.ac .ac-btn');
    await p.waitForSelector('.ac-erro:not([hidden])');
    checa('senha errada não envia', /Senha incorreta/.test(await texto(p)));
    await p.fill('#ac-senha', 'certa');
    await p.click('dialog.ac .ac-btn');
    await p.waitForSelector('#ac-codigo');
    await digitar(p, '654321');
    await p.waitForSelector('.ac-ok');
    checa('confirmado, passa a mostrar o e-mail', /novo@x\.com/.test(await texto(p)));

    await p.click('[data-acao="acLigar"]');
    await p.fill('#ac-senha', 'errada');
    await p.click('dialog.ac .ac-btn');
    await p.waitForSelector('.ac-erro:not([hidden])');
    await p.fill('#ac-senha', 'certa');
    await p.click('dialog.ac .ac-btn');
    await p.waitForSelector('.ac-qr svg');
    await digitar(p, '123456');
    await p.waitForSelector('.ac-reserva');
    await p.click('dialog.ac .ac-btn');
    await p.waitForSelector('[data-acao="acDesligar"]');
    checa('liga e mostra desde quando', /Ligada em 24\/12\/2026/.test(await texto(p)));
    await p.click('[data-acao="acDesligar"]');
    await p.fill('#ac-senha', 'certa');
    await digitar(p, '123456');
    await p.waitForSelector('[data-acao="acLigar"]');
    checa(
      'desligar pede senha e código',
      chamadas.some(c => c.nome === 'a1_2fa_desligar' && c.c.p_senha === 'certa' && c.c.p_codigo === '123456')
    );
    estado.dois = estado.exige = true;
    await p.click('.ac-x');
    await p.click('#sb-avatar');
    await p.click('[data-acao="a1Seguranca"]');
    await p.waitForSelector('[data-acao="acReserva"]');
    checa(
      'com a empresa exigindo, não oferece desligar',
      !(await p.$('[data-acao="acDesligar"]')) && /Sua empresa exige/.test(await texto(p))
    );
    checa('sem script plantado', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await bb.close();
  }

  console.log('\nConfigurações do gestor');
  {
    const feito = [];
    let regra = 'ninguem';
    const equipe = () => ({
      exigir: regra,
      pessoas: [
        { cpf: '1', nome: 'Dona', tipo: 'owner', email: true, dois_fatores: false },
        { cpf: '2', nome: 'Ana ' + MAU, tipo: 'corretor', email: false, dois_fatores: true }
      ]
    });
    const antes = (url, m, corpo) => {
      if (/a1_acesso_meu/.test(url)) return { error: 'sem_sessao' };
      if (/a1_acesso_equipe/.test(url)) return equipe();
      if (/a1_acesso_regra_salvar/.test(url))
        return (regra = JSON.parse(corpo).p_exigir), feito.push(regra), { ok: true };
      if (/a1_2fa_remover/.test(url)) return feito.push(JSON.parse(corpo)), { ok: true };
    };
    const { b: bb, p, erros } = await abrir('configuracoes.html', { antes });
    checa('sem resposta do banco, nenhum lembrete', !(await p.$('.ac-lembrete')));
    await p.click('#cfg-card-seguranca');
    await p.waitForSelector('#seguranca-corpo table');
    checa(
      'mostra quem tem e quem não tem',
      /1 de 2 pessoas/.test((await p.textContent('.seg-resumo')).replace(/\s+/g, ' '))
    );
    checa('nasce opcional', await p.isChecked('input[value="ninguem"]'));
    checa('só oferece remover de quem tem', (await p.$$('[data-acao="segRemover"]')).length === 1);
    await p.click('[data-acao="segRemover"]');
    await p.waitForTimeout(200);
    checa('remove da pessoa certa', JSON.stringify(feito[0]) === '{"p_cpf":"2"}', JSON.stringify(feito));
    await p.check('input[value="gestores"]');
    await p.waitForTimeout(300);
    checa('salva a regra', feito[1] === 'gestores' && (await p.isChecked('input[value="gestores"]')));
    checa('sem script plantado', (await p.evaluate(() => window.__XSS)) === 0);
    todos.push(...erros);
    await bb.close();

    const c = await abrir('configuracoes.html', {
      usuario: {
        id: 'p1',
        tenant_id: 't1',
        name: 'Ana',
        role: 'partner',
        type: 'cca',
        permissions: { gerente: true }
      },
      antes
    });
    checa('parceiro não tem o cartão', !(await c.p.$('#cfg-card-seguranca')));
    await c.b.close();
  }
  process.exit(resumo(todos) ? 1 : 0);
})();
