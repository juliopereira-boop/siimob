// @ts-check
// ─── /correspondente ─────────────────────────────────────────────────────────
//
// O PEDIDO DO DONO
//   "crie essa pagina só para correspondentes": o destino dos anúncios para
//   correspondente bancário. Uma oferta só, sem o menu do site, para a pessoa
//   chamar no WhatsApp ou pedir demonstração.
//
// DE QUAL ANÚNCIO VEIO, SEM COOKIE
//   A política de privacidade diz que o site não usa rastreamento de terceiros,
//   e a CSP não deixa entrar script de fora. Por isso não há pixel aqui: a
//   origem vem do próprio endereço (?utm_source=meta&utm_content=parados) e vai
//   escrita no WhatsApp e no pedido que cai em Superadmin › Interessados.
//   Pôr pixel da Meta ou do Google exige mudar a CSP, a política e pedir
//   consentimento antes de carregar.
//
// O FORMULÁRIO
//   Grava em a1_leads com source 'landing': a política do banco só aceita
//   'landing' e 'contato'.
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { montarCasca } from '../../modules/site/casca.js';
import { icone, marcaSvg, NOME_MARCA } from '../../modules/site/marca.js';
import { enviarContato, lerConfig, linkWhatsapp } from '../../modules/site/dados.js';
import { brl, lerTabela, mascaraFone, txtUsuarios } from '../../modules/site/planos.js';

const TIPO = 'correspondente_bancario';
const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

// ── De onde a pessoa veio ───────────────────────────────────────────────────
const limpo = (/** @type {string|null} */ s) =>
  String(s || '')
    .replace(/[^\w-]/g, '')
    .slice(0, 40);

/** "meta-parados", "google" ou '' quando não veio de anúncio. */
function origem() {
  const q = new URLSearchParams(location.search);
  const fonte = limpo(q.get('utm_source')) || (q.has('gclid') ? 'google' : q.has('fbclid') ? 'meta' : '');
  return [fonte, limpo(q.get('utm_campaign')), limpo(q.get('utm_content'))].filter(Boolean).join('-');
}
const ORIGEM = origem();

// ── A demonstração: a mesma lista, na planilha e no SIIMOB ──────────────────
// Clientes fictícios, os mesmos das telas da página. Os dias são fixos e a data
// da planilha é contada a partir de hoje, para uma coisa nunca desmentir a outra.
const LINHAS = [
  {
    nome: 'Marina Duarte',
    sit: 'ag. doc',
    obs: 'falta holerite',
    etapa: 'Documentação',
    quem: 'Lívia',
    dias: 2
  },
  {
    nome: 'Leandro Pires',
    sit: 'CONFORMIDADE',
    obs: 'cobrar!!',
    etapa: 'Conformidade',
    quem: 'Lívia',
    dias: 31,
    cor: 1
  },
  { nome: 'Juliana Matos', sit: 'analise', obs: '', etapa: 'Análise de crédito', quem: 'Marcos', dias: 3 },
  {
    nome: 'André Nunes',
    sit: 'conf.',
    obs: 'Renata vai ver',
    etapa: 'Conformidade',
    quem: 'Renata',
    dias: 23
  },
  {
    nome: 'Caio Brandão',
    sit: 'assinar 5ª?',
    obs: 'ver agenda',
    etapa: 'Assinatura',
    quem: 'Marcos',
    dias: 2,
    cor: 2
  },
  {
    nome: 'Bruna Castro',
    sit: 'aval',
    obs: 'eng. remarcou',
    etapa: 'Avaliação do imóvel',
    quem: 'Renata',
    dias: 12
  },
  { nome: 'Sílvia Rocha', sit: 'conformid', obs: '?', etapa: 'Conformidade', quem: 'Marcos', dias: 18 },
  {
    nome: 'Fábio Moura',
    sit: 'em análise',
    obs: 'voltou p/ mim',
    etapa: 'Análise de crédito',
    quem: 'Renata',
    dias: 9,
    cor: 1
  }
];
const MAIOR = Math.max(...LINHAS.map(l => l.dias));
const PE = {
  planilha: 'Oito clientes. Quais estão atrasados?',
  siimob: 'Quatro estão parados há mais de 10 dias, e três deles na conformidade.'
};
const semMovimento = matchMedia('(prefers-reduced-motion: reduce)').matches;

function dataPlanilha(/** @type {number} */ dias, /** @type {number} */ i) {
  const d = new Date();
  d.setDate(d.getDate() - dias);
  const dd = String(d.getDate()).padStart(2, '0');
  // Cada um anota de um jeito, como em toda planilha de verdade.
  return i % 3 === 2
    ? `${d.getDate()}-${d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')}`
    : `${dd}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function linhaHtml(/** @type {any} */ l, /** @type {number} */ i) {
  const grau = l.dias > 14 ? 'alto' : l.dias > 7 ? 'medio' : 'baixo';
  return `<li data-i="${i}">
    <div class="co-p">
      <i aria-hidden="true">${i + 2}</i><span>${esc(l.nome)}</span><span${l.cor ? ` class="co-cor${l.cor}"` : ''}>${esc(l.sit)}</span><span>${esc(l.obs)}</span><span>${dataPlanilha(l.dias, i)}</span>
    </div>
    <div class="co-s">
      <b>${esc(l.nome)}</b><span class="co-etapa">${esc(l.etapa)}</span><span class="co-quem">${esc(l.quem)}</span>
      <span class="co-dias co-${grau}"><u style="width:${Math.round((l.dias / MAIOR) * 100)}%" aria-hidden="true"></u><em>${l.dias} dias</em></span>
    </div>
  </li>`;
}

function mudarModo(/** @type {'planilha'|'siimob'} */ modo) {
  const demo = $('co-demo');
  const lista = $('co-linhas');
  if (demo.dataset.modo === modo && lista.dataset.pronta) return;
  const itens = /** @type {HTMLElement[]} */ ([...lista.children]);
  const antes = new Map(itens.map(li => [li, li.getBoundingClientRect().top]));
  demo.dataset.modo = modo;
  lista.dataset.pronta = '1';
  demo
    .querySelectorAll('[data-acao="coModo"]')
    .forEach(b =>
      b.setAttribute('aria-pressed', String(/** @type {HTMLElement} */ (b).dataset.modo === modo))
    );
  itens
    .sort((a, b) => {
      const x = Number(a.dataset.i);
      const y = Number(b.dataset.i);
      return modo === 'siimob' ? LINHAS[y].dias - LINHAS[x].dias || x - y : x - y;
    })
    .forEach(li => lista.append(li));
  $('co-demo-pe').textContent = PE[modo];
  if (semMovimento) return;
  // Cada linha sai de onde estava e anda até o lugar novo.
  itens.forEach(li => {
    const d = /** @type {number} */ (antes.get(li)) - li.getBoundingClientRect().top;
    li.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], {
      duration: 700,
      easing: 'cubic-bezier(.2,.8,.2,1)'
    });
  });
}

/** Uma vez, quando a demonstração aparece: a planilha se organiza sozinha. */
let relogio = 0;
function armarDemo() {
  $('co-linhas').innerHTML = LINHAS.map(linhaHtml).join('');
  $('co-demo-pe').textContent = PE.planilha;
  if (semMovimento || !('IntersectionObserver' in window)) return mudarModo('siimob');
  const io = new IntersectionObserver(
    e => {
      if (!e.some(x => x.isIntersecting)) return;
      io.disconnect();
      relogio = window.setTimeout(() => mudarModo('siimob'), 2200);
    },
    { threshold: 0.6 }
  );
  io.observe($('co-demo'));
}

// ── WhatsApp ────────────────────────────────────────────────────────────────
function ligarWhatsapp(/** @type {import('../../modules/site/dados.js').ConfigSite} */ c) {
  const link = linkWhatsapp(
    c,
    'Olá! Sou correspondente e quero ver o SIIMOB com os meus processos.' +
      (ORIGEM ? ` (ref: ${ORIGEM})` : '')
  );
  // Sem número cadastrado, o botão do topo continua levando ao formulário.
  if (!link) {
    const b = document.querySelector('.co-abre [data-zap]');
    if (b) b.textContent = 'Pedir demonstração';
    return;
  }
  document.querySelectorAll('[data-zap]').forEach(x => {
    const a = /** @type {HTMLAnchorElement} */ (x);
    a.href = link;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.hidden = false;
    a.insertAdjacentHTML('afterbegin', icone('whatsapp'));
  });
}

// ── Planos: os preços são os do banco, os mesmos de /planos ─────────────────
async function pintarPlanos() {
  const alvo = $('co-tabela');
  try {
    const t = await lerTabela();
    const planos = t.planos.filter(p => p.tipo === TIPO);
    if (!planos.length) throw new Error('sem_planos');
    const nome = new Map(t.modulos.filter(m => m.tipo === TIPO).map(m => [m.modulo_key, m.nome]));
    let antes = /** @type {string[]} */ ([]);
    let nomeAntes = '';
    alvo.innerHTML = planos
      .map(p => {
        const novos = p.modulos.filter((/** @type {string} */ m) => !antes.includes(m));
        const lista = novos.map((/** @type {string} */ m) => nome.get(m) || m).join(', ');
        const inclui = nomeAntes ? `Tudo do ${nomeAntes}${lista ? ', mais: ' + lista : ''}` : lista;
        antes = p.modulos;
        nomeAntes = p.nome;
        return `<div class="co-plano">
          <h3>${esc(p.nome)}</h3>
          <p class="co-usuarios">${esc(txtUsuarios(p.usuarios))}</p>
          <p class="co-inclui">${esc(inclui)}</p>
          <p class="co-preco"><b>${esc(brl(p.preco))}</b> por mês</p>
          <a class="sx-btn sx-btn-linha" href="/planos?tipo=${TIPO}" aria-label="Assinar o plano ${esc(p.nome)}">Assinar</a>
        </div>`;
      })
      .join('');
  } catch {
    alvo.innerHTML = `<p class="co-carrega">Não deu para carregar os preços agora. <a href="/planos?tipo=${TIPO}">Abra a página de planos</a>.</p>`;
  }
}

// ── Formulário ──────────────────────────────────────────────────────────────
function erro(/** @type {string} */ msg, /** @type {string=} */ campo) {
  const e = $('co-erro');
  e.textContent = msg;
  e.hidden = !msg;
  ['co-nome', 'co-fone', 'co-email'].forEach(i => $(i).setAttribute('aria-invalid', String(i === campo)));
  if (campo) $(campo).focus();
}

function mostrarOk() {
  $('co-form').hidden = true;
  $('co-ok').hidden = false;
  $('co-ok').focus();
}

async function enviar(/** @type {SubmitEvent} */ ev) {
  ev.preventDefault();
  const d = /** @type {Record<string,string>} */ (
    Object.fromEntries(new FormData(/** @type {HTMLFormElement} */ (ev.target)).entries())
  );
  if (d.website) return mostrarOk();
  if (d.name.trim().length < 2) return erro('Informe o seu nome.', 'co-nome');
  if (![10, 11].includes(d.phone.replace(/\D/g, '').length))
    return erro('Confira o WhatsApp: DDD e número.', 'co-fone');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(d.email.trim()))
    return erro('Confira o e-mail: ele parece incompleto.', 'co-email');
  erro('');
  const btn = /** @type {HTMLButtonElement} */ ($('co-enviar'));
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  try {
    await enviarContato({
      name: d.name,
      email: d.email,
      phone: d.phone,
      segment: 'Correspondente bancário',
      volume: d.volume,
      message: 'Pediu demonstração na página do correspondente.' + (ORIGEM ? ` Anúncio: ${ORIGEM}.` : ''),
      source: 'landing'
    });
    mostrarOk();
  } catch {
    erro('O pedido não foi enviado. Confira a internet e tente de novo, ou chame no WhatsApp.');
    btn.disabled = false;
    btn.textContent = 'Pedir demonstração';
  }
}

acoes({
  coModo: el => {
    clearTimeout(relogio);
    mudarModo(el.dataset.modo === 'siimob' ? 'siimob' : 'planilha');
  },
  coMascaraFone: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = mascaraFone(i.value);
  }
});

$('co-marca').innerHTML = marcaSvg({ id: 'mco', tamanho: 30 }) + NOME_MARCA;
montarCasca({ ativo: '' });
armarDemo();
pintarPlanos();
lerConfig().then(ligarWhatsapp);
$('co-form').addEventListener('submit', enviar);
