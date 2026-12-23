// A política de segurança do navegador (CSP) e as janelas que o sistema abre.
//
// POR QUE ESTE ARQUIVO EXISTE
// A suíte inteira roda com os cabeçalhos de vercel.json (testes/roda-tudo.js), e
// uma tela que quebrasse sob a política apareceria nos testes dela. Aqui se
// confere o contrário: que a política está LIGADA e segura o que tem de segurar.
// E as três janelas que levavam mais do que deviam:
//   - acessar um cliente pelo superadmin entregava o token do superadmin à aba do
//     cliente;
//   - o contrato era escrito com os campos do cliente sem escape;
//   - a ficha de aprovação nunca abria (window.open com noopener devolve null).
const { chromium } = require('playwright');
const { abrir, checa, resumo } = require('./comum');
const { lerFonte } = require('./fonte');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
const XSS = '<img src=x onerror="window.__XSS=(window.__XSS||0)+1">';

const diretiva = (csp, nome) =>
  csp
    .split(';')
    .map(s => s.trim())
    .find(s => s.startsWith(nome + ' ')) || '';

(async () => {
  const todos = [];
  const b = await chromium.launch();

  console.log('== OS CABEÇALHOS ==');
  {
    const p = await b.newPage();
    await p.route(/supabase\.co/, r =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '[]' })
    );
    const r = await p.goto(BASE + '/thecred/login', { waitUntil: 'load' });
    const h = r.headers();
    const csp = h['content-security-policy'] || '';
    const script = diretiva(csp, 'script-src');
    checa('a CSP vale (não é só relatório)', !!csp && !h['content-security-policy-report-only']);
    checa('script só do próprio sistema', /'self'/.test(script) && !/https?:/.test(script), script);
    checa("sem 'unsafe-inline' nem 'unsafe-eval' em script", !/'unsafe-inline'|'unsafe-eval'/.test(script));
    checa(
      'ninguém coloca o sistema dentro de um iframe',
      /frame-ancestors 'none'/.test(csp) || !!h['x-frame-options']
    );
    checa(
      'sem plugin e sem base trocada',
      /object-src 'none'/.test(csp) && /base-uri '(self|none)'/.test(csp)
    );
    checa(
      'HSTS de dois anos, sem valer para subdomínio',
      h['strict-transport-security'] === 'max-age=63072000'
    );
    checa(
      'câmera, microfone e localização desligados',
      /camera=\(\).*microphone=\(\).*geolocation=\(\)/.test(h['permissions-policy'] || '')
    );
    const correu = await p.evaluate(async () => {
      window.__CORREU = 0;
      const d = document.createElement('div');
      d.innerHTML = '<img src=x onerror="window.__CORREU++">';
      document.body.append(d);
      const s = document.createElement('script');
      s.textContent = 'window.__CORREU++';
      document.body.append(s);
      await new Promise(ok => setTimeout(ok, 400));
      return window.__CORREU;
    });
    checa('script plantado na página não roda', correu === 0);
    await p.close();
  }
  checa(
    'nenhuma tela busca script em outro servidor',
    !/<script[^>]+src="https?:/.test(lerFonte('src/pages/repasse/index.html'))
  );

  console.log('\n== SUPERADMIN: ACESSAR UM CLIENTE ==');
  {
    const cliente = {
      id: 'aaaaaaaa-0000-0000-0000-000000000001',
      name: 'Cliente ' + XSS,
      slug: 'vella',
      status: 'active',
      plan_key: 'starter',
      max_users: 3,
      email: XSS,
      cnpj: XSS,
      created_at: '2026-01-01'
    };
    const ctx = await b.newContext();
    const p = await ctx.newPage();
    p.on('pageerror', e => todos.push('superadmin: ' + e.message));
    await ctx.route(/supabase\.co/, r => {
      const u = r.request().url();
      const json = d => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) });
      if (u.includes('/a1_tenants')) return json([cliente]);
      if (u.includes('/a1_users'))
        return json([{ id: 'u9', tenant_id: cliente.id, name: 'Dona', role: 'owner', is_active: true }]);
      if (u.includes('/a1_sessions')) return json([{ token: 'tok-suporte' }]);
      return json([]);
    });
    await p.goto(BASE + '/superadmin.html', { waitUntil: 'load' });
    await p.fill('#sa-url-input', '');
    await p.fill('#sa-key-input', 'chave');
    await p.click('button:has-text("Entrar como Superadmin")');
    await p.waitForTimeout(1200);
    await p.evaluate(() => sessionStorage.setItem('a1_sa_sessao', 'segredo-do-superadmin'));
    const [aba] = await Promise.all([
      ctx.waitForEvent('page'),
      p.evaluate(id => acessarComo(id, 'vella', 'Cliente', 'u9', 'owner', 'Dona'), cliente.id)
    ]);
    await aba.waitForLoadState('domcontentloaded');
    const la = await aba.evaluate(() => ({
      sessao: sessionStorage.getItem('a1_sa_sessao'),
      modo: sessionStorage.getItem('a1_sa_mode'),
      opener: !!window.opener
    }));
    checa('a aba do cliente não leva a sessão do superadmin', la.sessao === null, String(la.sessao));
    checa('nem alcança a aba de onde veio', la.opener === false);
    checa('e continua sendo sessão de suporte', la.modo === '1');
    checa(
      'a aba do superadmin continua com a dela',
      (await p.evaluate(() => sessionStorage.getItem('a1_sa_sessao'))) === 'segredo-do-superadmin'
    );
    await aba.close();

    console.log('\n== CONTRATO COM NOME HOSTIL ==');
    await p.evaluate(() => {
      window.__IMPRIMIU = 0;
      window.print = () => {};
    });
    await p.evaluate(id => {
      const el = document.createElement('button');
      el.dataset.acao = 'openContrato';
      el.dataset.tenantId = id;
      document.body.append(el);
      el.click();
      const por = (i, v) => (document.getElementById(i).value = v);
      por('ct-sa-razao_social', 'SIIMOB');
      por('ct-sa-cnpj', '1');
      por('ct-sa-endereco', 'Rua');
      por('ct-sa-cidade_uf', 'São Luís/MA');
      por('ct-sa-rep_legal', 'Julio');
      por('ct-valor-plan', '100,00');
    }, cliente.id);
    const [folha] = await Promise.all([
      ctx.waitForEvent('page'),
      p.evaluate(() => {
        const el = document.createElement('button');
        el.dataset.acao = 'gerarContratoPDF';
        document.body.append(el);
        el.click();
      })
    ]);
    await folha.waitForTimeout(700);
    const f = await folha.evaluate(() => ({ html: document.body.innerHTML, img: document.images.length }));
    checa('o contrato sai com o nome do cliente', /&lt;img src=x/.test(f.html));
    checa('e o nome não vira marcação', f.img === 0, String(f.img));
    checa('nem leva script dentro', !/<script/i.test(f.html));
    await ctx.close();
  }
  await b.close();

  console.log('\n== FICHA DE APROVAÇÃO ABRE ==');
  {
    const { b, p, erros } = await abrir('pre-analise.html', { modulos: ['PRE_ANALISE'] });
    const abriu = p
      .context()
      .waitForEvent('page', { timeout: 5000 })
      .catch(() => null);
    await p.evaluate(() => {
      G.atual = G.lista[0];
      G.atualCred = [{ status: 'APROVADO', versao: 1, criado_em: '2026-12-01T10:00:00Z' }];
      const el = document.createElement('button');
      el.dataset.acao = 'gerarFichaAprovacao';
      document.body.append(el);
      el.click();
    });
    const ficha = await abriu;
    checa('a janela abre', !!ficha);
    if (ficha) {
      await ficha.waitForTimeout(500);
      checa('com a ficha escrita', (await ficha.evaluate(() => document.body.innerText.length)) > 100);
      checa('e sem alcance de volta', await ficha.evaluate(() => window.opener === null));
    }
    checa(
      'sem culpar o bloqueador de pop-up',
      !/bloqueou a janela/.test(await p.evaluate(() => document.body.innerText))
    );
    todos.push(...erros);
    await b.close();
  }
  process.exit(resumo(todos) ? 1 : 0);
})();
