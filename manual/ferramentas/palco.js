// ─── O palco das imagens do manual ───────────────────────────────────────────
//
// As imagens são tiradas do SIIMOB de verdade: o build (dist/) servido no
// endereço de produção, conversando com um PostgREST local sobre o banco da
// empresa fictícia (manual/ferramentas/banco.sh). Nada sai para a internet, a não
// ser as fontes do Google, que ficam em cache.
//
//   const { palco } = require('../ferramentas/palco');
//   palco('leads', async ({ abrir, foto, sql }) => {
//     const p = await abrir('andamento-leads');              // como a gestora Helena
//     await foto(p, 'criar-lead-1', { marcas: ['#btn-novo'] });
//   });
//
// foto() grava public/images/manual/<categoria>/<nome>.webp. Só nome novo cria
// arquivo; rodar de novo refaz os mesmos.
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { carregarRotas, carregarRedirecionamentos, redirecionar, reescrever } = require('../../tools/rotas');

const PROJETO = path.join(__dirname, '..', '..');
const DIST = process.env.DIST_MANUAL || path.join(PROJETO, 'dist');
const IMAGENS = path.join(PROJETO, 'public', 'images', 'manual');
const CACHE = path.join(os.tmpdir(), 'manual-fontes');
const PG = `postgres://postgres@127.0.0.1:${process.env.PGPORT_MANUAL || 5473}`;
const POSTGREST = process.env.POSTGREST || 'postgrest';
const NAVEGADOR = process.env.NAVEGADOR || '/opt/pw-browsers/chromium';
const MODELO = process.env.MODELO_MANUAL || 'siimob_modelo';
const EMPRESA = 'vilanova';
const TIPOS = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2'
};
// Quem pode abrir a tela: a chave é o primeiro nome, sem acento.
const GENTE = {
  helena: { nome: 'Helena Duarte', papel: 'owner' },
  renata: { nome: 'Renata Moura', tipo: 'coordenador' },
  camila: { nome: 'Camila Rocha', tipo: 'corretor' },
  diego: { nome: 'Diego Farias', tipo: 'corretor' },
  larissa: { nome: 'Larissa Mendes', tipo: 'corretor' },
  thiago: { nome: 'Thiago Barros', tipo: 'corretor' },
  ingrid: { nome: 'Ingrid Lopes', tipo: 'analista' },
  marcelo: { nome: 'Marcelo Pinho', tipo: 'analista' },
  sabrina: { nome: 'Sabrina Couto', tipo: 'cca' }
};

const psql = (banco, sql) =>
  execFileSync('psql', [`${PG}/${banco}`, '-v', 'ON_ERROR_STOP=1', '-q', '-At', '-c', sql], {
    encoding: 'utf8'
  }).trim();

const portaLivre = () =>
  new Promise(ok => {
    const s = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = /** @type {any} */ (s.address());
      s.close(() => ok(port));
    });
  });

async function subirApi(banco) {
  const porta = await portaLivre();
  const conf = path.join(os.tmpdir(), `${banco}.conf`);
  fs.writeFileSync(
    conf,
    [
      `db-uri = "${PG}/${banco}"`,
      'db-schemas = "public"',
      'db-anon-role = "anon"',
      'db-extra-search-path = "public, extensions"',
      'db-max-rows = 1000',
      'db-pool = 6',
      `server-port = ${porta}`,
      'server-host = "127.0.0.1"',
      'log-level = "crit"'
    ].join('\n')
  );
  const proc = spawn(POSTGREST, [conf], { stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    const vivo = await fetch(`http://127.0.0.1:${porta}/a1_modules?limit=1`).then(
      r => r.ok,
      () => false
    );
    if (vivo) return { proc, url: `http://127.0.0.1:${porta}` };
    await new Promise(r => setTimeout(r, 150));
  }
  proc.kill();
  throw new Error('O PostgREST não respondeu. Confira a variável POSTGREST (caminho do programa).');
}

// Fonte do Google, com cache em disco: a imagem precisa da letra de verdade.
function fonte(url) {
  fs.mkdirSync(CACHE, { recursive: true });
  const arq = path.join(CACHE, Buffer.from(url).toString('base64url').slice(-180));
  if (!fs.existsSync(arq))
    fs.writeFileSync(
      arq,
      execFileSync('curl', ['-sfL', '--max-time', '20', '-A', 'Mozilla/5.0 Chrome/140', url], {
        maxBuffer: 1e8
      })
    );
  return fs.readFileSync(arq);
}

// Um documento de mentira para toda foto, PDF e anexo que a tela pedir.
const DOCUMENTO = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#fff"/><rect x="60" y="70" width="220" height="26" rx="4" fill="#0E8C7F"/>${Array.from({ length: 16 }, (_, i) => `<rect x="60" y="${150 + i * 34}" width="${i % 4 === 3 ? 260 : 480}" height="12" rx="4" fill="#D9E2DF"/>`).join('')}</svg>`;

/** @param {string} categoria @param {(c: any) => Promise<void>} roteiro */
async function palco(categoria, roteiro) {
  const banco = `siimob_${categoria.replace(/\W/g, '_')}_${process.pid}`;
  psql('postgres', `create database ${banco} template ${MODELO}`);
  psql('postgres', `alter database ${banco} set search_path = public, extensions`);
  const api = await subirApi(banco);
  const nav = await chromium.launch(fs.existsSync(NAVEGADOR) ? { executablePath: NAVEGADOR } : {});
  const rotas = carregarRotas(PROJETO);
  const desvios = carregarRedirecionamentos(PROJETO);
  const pasta = path.join(IMAGENS, categoria);
  fs.mkdirSync(pasta, { recursive: true });
  const problemas = [];
  let fotos = 0;

  async function abrir(caminho, opc = {}) {
    const chave = opc.como || 'helena';
    const quem = GENTE[chave];
    const ctx = await nav.newContext({
      viewport: opc.tela || { width: 1480, height: 860 },
      deviceScaleFactor: 1.5,
      locale: 'pt-BR',
      timezoneId: 'America/Fortaleza',
      reducedMotion: 'reduce',
      serviceWorkers: 'block'
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => problemas.push(`${caminho}: ${e.message}`));
    p.on('dialog', d => d.accept().catch(() => {}));
    if (!opc.semSessao) {
      const linha = JSON.parse(
        psql(
          banco,
          chave === 'helena'
            ? `select row_to_json(u) from (select id, tenant_id, name, role, cpf, email from a1_users where name = '${quem.nome}') u`
            : `select row_to_json(p) from (select id, id as partner_id, tenant_id, name, 'partner' as role, type, cpf, email, permissions, perfil_id, developments, region from a1_partners where name = '${quem.nome}') p`
        )
      );
      await ctx.addInitScript(
        ([token, slug, u]) => {
          localStorage.setItem('a1_token', token);
          localStorage.setItem('a1_slug', slug);
          if (!localStorage.getItem('a1_user')) localStorage.setItem('a1_user', JSON.stringify(u));
        },
        [`demo-${chave}`, EMPRESA, { ...linha, tenant_name: 'Vila Nova Imóveis', status: 'active' }]
      );
    }
    await ctx.route('**/*', async r => {
      const req = r.request();
      const u = new URL(req.url());
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': '*',
        'access-control-allow-methods': '*',
        'access-control-expose-headers': '*'
      };
      try {
        if (/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))
          return await r.fulfill({
            body: fonte(req.url()),
            headers: { ...cors, 'content-type': u.hostname.includes('gstatic') ? 'font/woff2' : 'text/css' }
          });
        if (u.hostname.endsWith('.supabase.co')) {
          if (req.method() === 'OPTIONS') return await r.fulfill({ status: 204, headers: cors });
          if (u.pathname.startsWith('/rest/v1/')) {
            const h = { ...req.headers() };
            for (const k of [
              'authorization',
              'apikey',
              'host',
              'origin',
              'referer',
              'content-length',
              'accept-encoding'
            ])
              delete h[k];
            const resp = await fetch(api.url + u.pathname.slice('/rest/v1'.length) + u.search, {
              method: req.method(),
              headers: h,
              body: ['GET', 'HEAD'].includes(req.method()) ? undefined : req.postData() || undefined
            });
            const corpo = Buffer.from(await resp.arrayBuffer());
            if (resp.status >= 400)
              problemas.push(
                `${caminho}: ${req.method()} ${u.pathname} → ${resp.status} ${corpo.toString().slice(0, 200)}`
              );
            const saida = { ...cors };
            for (const k of ['content-type', 'content-range', 'location'])
              if (resp.headers.get(k)) saida[k] = resp.headers.get(k);
            return await r.fulfill({ status: resp.status, headers: saida, body: corpo });
          }
          if (u.pathname.startsWith('/functions/v1/')) {
            const nome = u.pathname.split('/')[3];
            let corpo = {};
            try {
              corpo = JSON.parse(req.postData() || '{}');
            } catch {}
            const f = (opc.funcoes || {})[nome];
            const resp = f ? await f(corpo, u, req) : { ok: true };
            return await r.fulfill({ status: 200, headers: cors, json: resp });
          }
          if (/\/object\/sign\//.test(u.pathname) && req.method() === 'POST')
            return await r.fulfill({
              headers: cors,
              json: { signedURL: '/object/sign/documento.svg?token=manual' }
            });
          if (req.method() !== 'GET') return await r.fulfill({ headers: cors, json: { Key: 'documento' } });
          return await r.fulfill({ headers: { ...cors, 'content-type': 'image/svg+xml' }, body: DOCUMENTO });
        }
        // O selo do rodapé cobre o canto da tela e não ensina nada.
        if (u.pathname === '/kortex.js')
          return await r.fulfill({ body: '', headers: { 'content-type': 'text/javascript' } });
        if (u.hostname === 'siimob.com') {
          const desvio = redirecionar(u.pathname, desvios);
          if (desvio) return await r.fulfill({ status: 301, headers: { location: desvio } });
          const arq = path.join(DIST, reescrever(decodeURIComponent(u.pathname), rotas));
          if (arq.startsWith(DIST) && fs.existsSync(arq) && fs.statSync(arq).isFile())
            return await r.fulfill({
              body: fs.readFileSync(arq),
              headers: { 'content-type': TIPOS[path.extname(arq)] || 'application/octet-stream' }
            });
          return await r.fulfill({ status: 404, body: '' });
        }
        await r.abort();
      } catch (e) {
        if (!/closed|disposed/.test(String(e))) problemas.push(`${caminho}: ${req.url()} → ${e}`);
        await r.abort().catch(() => {});
      }
    });
    const destino = caminho.startsWith('/') ? caminho : `/${EMPRESA}/${caminho}`;
    await p.goto('https://siimob.com' + destino, { waitUntil: 'load' });
    await calmo(p);
    return p;
  }

  // A tela parou de pedir coisas e as fontes chegaram.
  async function calmo(p, ms = 350) {
    await p.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await p.evaluate(() => document.fonts.ready.then(() => null)).catch(() => {});
    await p.waitForTimeout(ms);
  }

  /**
   * @param {any} p
   * @param {string} nome arquivo, sem extensão
   * @param {{ de?: any, folga?: number, marcas?: any[], altura?: number }} [opc]
   *   de      seletor (ou lista) que recorta a imagem; sem isto, a tela toda
   *   marcas  o que destacar: seletor, ou { em, n } para pôr o número do passo
   */
  async function foto(p, nome, opc = {}) {
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(nome)) throw new Error(`Nome de imagem inválido: ${nome}`);
    await calmo(p, 200);
    const caixa = async sel => {
      const l = typeof sel === 'string' ? p.locator(sel) : sel;
      const n = await l.count();
      for (let i = 0; i < n; i++) if (await l.nth(i).isVisible()) return l.nth(i).boundingBox();
      throw new Error(`${categoria}/${nome}: nada visível em ${sel}`);
    };
    const marcas = [];
    for (const m of opc.marcas || []) {
      const solto = typeof m === 'string' || typeof m.boundingBox === 'function';
      const c = await caixa(solto ? m : m.em);
      marcas.push({ x: c.x, y: c.y, w: c.width, h: c.height, n: solto ? null : m.n });
    }
    await p.evaluate(lista => {
      const capa = document.createElement('div');
      capa.id = 'manual-marcas';
      capa.setAttribute('popover', 'manual');
      capa.style.cssText =
        'position:fixed;inset:0;width:100vw;height:100vh;max-width:none;max-height:none;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none;z-index:2147483647';
      for (const m of lista) {
        const q = document.createElement('div');
        q.style.cssText = `position:absolute;left:${m.x - 5}px;top:${m.y - 5}px;width:${m.w + 10}px;height:${m.h + 10}px;box-sizing:border-box;border:3px solid #F2600C;border-radius:10px;box-shadow:0 0 0 4px rgba(242,96,12,.18)`;
        capa.append(q);
        if (m.n != null) {
          const b = document.createElement('div');
          b.textContent = m.n;
          b.style.cssText = `position:absolute;left:${Math.max(2, m.x - 19)}px;top:${Math.max(2, m.y - 19)}px;width:28px;height:28px;border-radius:50%;background:#F2600C;color:#fff;font:700 15px/28px Inter,sans-serif;text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.3)`;
          capa.append(b);
        }
      }
      document.body.append(capa);
      capa.showPopover?.();
    }, marcas);
    const v = p.viewportSize();
    let clip = { x: 0, y: 0, width: v.width, height: opc.altura || v.height };
    if (opc.de) {
      const cs = [];
      for (const s of Array.isArray(opc.de) ? opc.de : [opc.de])
        cs.push(typeof s === 'object' && 'width' in s ? s : await caixa(s));
      const f = opc.folga ?? 18;
      const x = Math.max(0, Math.min(...cs.map(c => c.x)) - f);
      const y = Math.max(0, Math.min(...cs.map(c => c.y)) - f);
      clip = {
        x,
        y,
        width: Math.min(v.width, Math.max(...cs.map(c => c.x + c.width)) + f) - x,
        height: Math.min(v.height, Math.max(...cs.map(c => c.y + c.height)) + f) - y
      };
    }
    const png = path.join(os.tmpdir(), `${banco}-${nome}.png`);
    await p.screenshot({ path: png, clip, animations: 'disabled', caret: 'hide' });
    await p.evaluate(() => document.getElementById('manual-marcas')?.remove());
    execFileSync('python3', [
      '-c',
      'import sys;from PIL import Image;Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2],"WEBP",quality=80,method=6)',
      png,
      path.join(pasta, nome + '.webp')
    ]);
    fs.unlinkSync(png);
    fotos++;
  }

  let erro = null;
  try {
    await roteiro({ abrir, foto, calmo, sql: s => psql(banco, s), EMPRESA });
  } catch (e) {
    erro = e;
  } finally {
    await nav.close();
    api.proc.kill();
    psql('postgres', `drop database if exists ${banco} with (force)`);
  }
  console.log(`${categoria}: ${fotos} imagens`);
  if (problemas.length) console.log('  avisos:\n   ' + [...new Set(problemas)].slice(0, 25).join('\n   '));
  if (erro) {
    console.error(erro);
    process.exitCode = 1;
  }
}

module.exports = { palco };
