// @ts-check
// ─── As rotas do SIIMOB, lidas de vercel.json ────────────────────────────────
//
// POR QUE ESTE ARQUIVO EXISTE
// As rotas bonitas (/cliente/repasse) são reescritas, e o apelido do cliente é
// lido do próprio caminho (A1.slug). Quem serve o sistema fora da Vercel (o
// servidor de desenvolvimento, o da suíte de testes, o servidor local) precisa
// aplicar AS MESMAS regras. Antes, cada um tinha a sua cópia deste parser; agora
// todos leem vercel.json por aqui, e uma rota nova vale em todo lugar ao mesmo
// tempo.
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');

const padrao = (/** @type {string} */ fonte) =>
  new RegExp(
    '^' +
      fonte
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replace(/:\w+/g, '[^/]+')
        .replace(/\*/g, '.*') +
      '/?$'
  );

function carregarRotas(raiz = RAIZ) {
  const conf = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));
  return (conf.rewrites || []).map(r => ({
    re: padrao(r.source),
    fonte: r.source,
    destino: r.destination
  }));
}

// Endereços antigos que mudaram de lugar (/conheca → /). A Vercel responde 301
// antes de olhar as reescritas; os servidores locais fazem o mesmo.
function carregarRedirecionamentos(raiz = RAIZ) {
  const conf = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));
  return (conf.redirects || []).map(r => ({ re: padrao(r.source), destino: r.destination }));
}

/** Para onde o caminho é redirecionado, ou null. */
function redirecionar(caminho, redirecionamentos) {
  const regra = redirecionamentos.find(r => r.re.test(caminho));
  return regra ? regra.destino : null;
}

// Caminho pedido → arquivo publicado (o mesmo que a Vercel entregaria).
function reescrever(caminho, rotas) {
  const regra = rotas.find(r => r.re.test(caminho));
  return regra ? regra.destino : caminho;
}

// Os cabeçalhos de resposta (cache e segurança). A suíte serve o sistema com
// eles: política de segurança que só vale em produção quebra tela em produção.
function carregarCabecalhos(raiz = RAIZ) {
  const conf = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));
  return (conf.headers || []).map((/** @type {any} */ r) => ({
    re: new RegExp('^' + r.source + '$'),
    lista: r.headers
  }));
}

/** Os cabeçalhos do caminho pedido (antes da reescrita, como na Vercel). */
function cabecalhosDe(/** @type {string} */ caminho, /** @type {any[]} */ regras) {
  /** @type {Record<string, string>} */
  const h = {};
  for (const r of regras) if (r.re.test(caminho)) for (const { key, value } of r.lista) h[key] = value;
  return h;
}

module.exports = {
  carregarCabecalhos,
  cabecalhosDe,
  carregarRotas,
  carregarRedirecionamentos,
  redirecionar,
  reescrever,
  RAIZ
};
