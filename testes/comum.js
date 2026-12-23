const { chromium } = require('playwright');
const {
  responder,
  cumprir,
  usarExtras,
  liberarModulos,
  negarModulos,
  usarDocTypes,
  usarManutencao,
  usarRegrasPA
} = require('./fake');
const BASE = 'http://localhost:' + (process.env.PORTA_TESTE || 8099);
async function abrir(pag, opc = {}) {
  usarExtras(opc.extras === true);
  // Módulos novos nascem sem licença, como em todo cliente de hoje. Quem for
  // testá-los ligados pede: abrir('pre-analise.html', {modulos:['PRE_ANALISE']}).
  liberarModulos(opc.modulos || []);
  // Para provar o que some quando um módulo ANTIGO falta:
  // abrir('configuracoes.html', {semModulos:['repasse']}).
  negarModulos(opc.semModulos || []);
  // Tipos de documento do cliente; sem isto vale a lista antiga de strings.
  usarDocTypes(opc.docTypes);
  // Chave geral do superadmin: abrir('repasse.html', {manutencao:{ativa:true}}).
  usarManutencao(opc.manutencao);
  // Regras da pré-análise: abrir('pre-analise.html', {regrasPA:{exige_conjuge:true}}).
  usarRegrasPA(opc.regrasPA);
  const b = await chromium.launch();
  // A suíte roda sob a política de segurança de produção (os cabeçalhos saem de
  // vercel.json). Quem quer provar que o ESCAPE segura sozinho, sem a política
  // por trás, passa {semCsp:true}.
  const p = await b.newPage({
    viewport: opc.viewport || { width: 1400, height: 950 },
    bypassCSP: opc.semCsp === true
  });
  const erros = [];
  p.on('pageerror', e => erros.push('JS: ' + e.message));
  p.on('console', m => {
    const t = m.text();
    if (m.type() === 'error' && !/ERR_CONNECTION|ERR_TUNNEL|fonts\.g|favicon|net::/.test(t))
      erros.push('console: ' + t);
  });
  await p.addInitScript(
    cfg => {
      localStorage.setItem('a1_token', 'tok');
      localStorage.setItem('a1_slug', 'thecred');
      localStorage.setItem(
        'a1_user',
        JSON.stringify(
          cfg.usuario || { id: 'u1', tenant_id: 't1', name: 'Julio', role: 'owner', cpf: '99999999999' }
        )
      );
      if (cfg.superadmin) sessionStorage.setItem('a1_sa_mode', '1');
      window.__XSS = 0;
      // Com a política ligada, o script plantado não roda: ele é RECUSADO, e
      // __XSS continuaria em zero com a tela furada. A recusa conta igual.
      document.addEventListener('securitypolicyviolation', e => {
        if (e.blockedURI === 'inline' && /^script/.test(e.effectiveDirective)) window.__XSS++;
      });
      window.confirm = () => true; // aceita confirmações
      window.__POSTS = [];
      const f = window.fetch;
      window.fetch = function (u, o) {
        if (o && o.method && o.method !== 'GET')
          window.__POSTS.push({ url: String(u), m: o.method, body: o.body });
        return f.apply(this, arguments);
      };
    },
    { usuario: opc.usuario || null, superadmin: opc.superadmin === true }
  );
  await p.route(/supabase\.co/, r => {
    let d;
    try {
      // Cenário próprio do teste, antes do dublê compartilhado:
      // abrir('crm', {antes: (url, metodo, corpo) => undefined | resposta}).
      const proprio = opc.antes
        ? opc.antes(r.request().url(), r.request().method(), r.request().postData())
        : undefined;
      d =
        proprio !== undefined
          ? proprio
          : responder(r.request().url(), r.request().method(), r.request().postData(), r.request().headers());
    } catch (e) {
      d = [];
    }
    // Resposta com outro status: {__status: 429, corpo: {...}}.
    cumprir(r, d);
  });
  await p.goto(BASE + '/' + pag, { waitUntil: 'load' });
  await p.waitForTimeout(1600);
  // Os filtros agora nascem recolhidos. Os testes que mexem neles precisam da
  // barra visível; quem testa o recolhimento em si passa {filtros:false}.
  if (opc.filtros !== false) {
    await p.evaluate(() => {
      ['dash-filter-bar', 'filter-bar'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.style.display = '';
      });
    });
    await p.waitForTimeout(150);
  }
  return { b, p, erros };
}
let ok = 0,
  bad = 0;
function checa(nome, cond, extra = '') {
  if (cond) {
    ok++;
    console.log(`  ✓ ${nome}`);
  } else {
    bad++;
    console.log(`  ✗ ${nome} ${extra}`);
  }
}
function resumo(erros) {
  if (erros.length) {
    console.log('\n  ERROS DE JS:');
    erros.slice(0, 10).forEach(e => console.log('    ' + e.slice(0, 160)));
  }
  console.log(
    `\n${bad + erros.length ? '>>> FALHAS: ' + (bad + erros.length) : '>>> tudo passou'}  (${ok} verificações ok)`
  );
  return bad + erros.length;
}
module.exports = { abrir, checa, resumo };
