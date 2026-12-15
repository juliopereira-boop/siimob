// @ts-check
// ─── /planos ─────────────────────────────────────────────────────────────────
//
// O PEDIDO DO DONO
//   "um local super chamativo e bonito dos planos ... start, Pro, Max, bussines
//   e personalizado (módulos e usuários à escolha, mínimo 3) ... uma barra de
//   seleção para escolher o tipo: Corretor, imobiliaria, Correspondente,
//   despachante, Construtora ... o lead chegar no site, ver os planos,
//   escolher, assinar, pagar a primeira mensalidade e ser redirecionado para a
//   tela de cadastro ... sem eu ter que falar com ninguém".
//
// COMO FUNCIONA
//   A tabela de preços vem do banco (src/modules/site/planos.js). "Assinar"
//   abre o formulário curto (nome, CPF/CNPJ, WhatsApp, e-mail); a função
//   planos-checkout calcula o preço oficial, cria a cobrança da 1ª mensalidade
//   no Asaas e devolve o link; o lead paga e volta para /cadastro.
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { montarCasca } from '../../modules/site/casca.js';
import {
  MINIMO_USUARIOS,
  MAXIMO_USUARIOS,
  brl,
  checkout,
  comDependencias,
  docValido,
  erroTxt,
  lerTabela,
  mascaraDoc,
  mascaraFone,
  planoQueCobre,
  precoPersonalizado,
  txtUsuarios
} from '../../modules/site/planos.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
const GUARDA = 'a1_pedido_site';

/** @type {{tipos:any[], planos:any[], modulos:any[]}} */
let T = { tipos: [], planos: [], modulos: [] };
let TIPO = 'imobiliaria';
let USUARIOS = 5;
/** @type {string[]} */
let ESCOLHIDOS = [];
/** O que está sendo assinado: { plano, usuarios?, modulos? } */
let ESCOLHA = /** @type {any} */ (null);

const ICONE_TIPO = {
  corretor:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/></svg>',
  imobiliaria:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-6 8 6"/><path d="M6 10v9h12v-9"/><path d="M10 19v-5h4v5"/></svg>',
  correspondente_bancario:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9l9-5 9 5"/><path d="M5 10v7M9.7 10v7M14.3 10v7M19 10v7"/><path d="M3 20h18"/></svg>',
  despachante:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 13l2 2 3.5-3.5"/></svg>',
  construtora:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V9l6-4v16"/><path d="M10 21V11l10 3v7"/><path d="M3 21h18"/><path d="M13 16h1M16 17h1"/></svg>'
};
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7"/></svg>';
const TRACO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12h10"/></svg>';
const FRASE = {
  start: 'Para começar com o essencial.',
  pro: 'O equilíbrio para crescer.',
  max: 'Operação completa, mais gente.',
  business: 'Tudo, para equipes grandes.'
};
// Tipo de 1 usuário só (corretor): o plano muda pelos módulos, não pela equipe.
const FRASE_INDIVIDUAL = {
  start: 'O essencial para começar.',
  pro: 'O equilíbrio para crescer.',
  max: 'Mais ferramentas para vender.',
  business: 'Tudo o que o SIIMOB tem para você.'
};
const tipoAtual = () => T.tipos.find(t => t.tipo === TIPO) || {};
const individual = () => Number(tipoAtual().usuarios_fixo) === 1;

acoes({
  plTipo: el => trocarTipo(el.dataset.tipo || ''),
  plAssinar: el => abrir({ plano: el.dataset.plano || '' }),
  plAssinarPerso: () =>
    abrir({
      plano: 'personalizado',
      usuarios: Number(tipoAtual().usuarios_fixo) || USUARIOS,
      modulos: ESCOLHIDOS.slice()
    }),
  plModulo: el => {
    const k = el.dataset.modulo || '';
    ESCOLHIDOS = ESCOLHIDOS.includes(k) ? ESCOLHIDOS.filter(x => x !== k) : [...ESCOLHIDOS, k];
    pintarPerso();
  },
  plMenos: () => mudarUsuarios(USUARIOS - 1),
  plMais: () => mudarUsuarios(USUARIOS + 1),
  plUsuarios: el => mudarUsuarios(Number(/** @type {HTMLInputElement} */ (el).value)),
  plFechar: () => /** @type {HTMLDialogElement} */ (document.getElementById('pl-dlg')).close(),
  plMascaraDoc: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = mascaraDoc(i.value);
  },
  plMascaraFone: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = mascaraFone(i.value);
  }
});

const doTipo = (/** @type {any[]} */ l) => l.filter(x => x.tipo === TIPO);
const nomeModulo = (/** @type {string} */ k) =>
  (T.modulos.find(m => m.tipo === TIPO && m.modulo_key === k) || {}).nome || k;

// ─── Tipos ───────────────────────────────────────────────────────────────────
function pintarTipos() {
  $('pl-tipos').innerHTML = T.tipos
    .map(
      t => `<button type="button" role="tab" class="pl-tipo${t.tipo === TIPO ? ' on' : ''}" data-acao="plTipo" data-tipo="${esc(t.tipo)}"
        aria-selected="${t.tipo === TIPO}" tabindex="${t.tipo === TIPO ? 0 : -1}">
        <span class="pl-tipo-ic">${/** @type {any} */ (ICONE_TIPO)[t.tipo] || ''}</span>
        <span class="pl-tipo-txt"><b>${esc(t.nome)}</b><small>${esc(t.subtitulo || '')}</small></span>
      </button>`
    )
    .join('');
}

function trocarTipo(/** @type {string} */ t) {
  if (!T.tipos.some(x => x.tipo === t)) return;
  TIPO = t;
  // Mantém só os módulos que existem no tipo novo.
  ESCOLHIDOS = ESCOLHIDOS.filter(k => doTipo(T.modulos).some(m => m.modulo_key === k));
  if (!ESCOLHIDOS.length)
    ESCOLHIDOS = doTipo(T.modulos)
      .slice(0, 1)
      .map(m => m.modulo_key);
  try {
    history.replaceState(null, '', `?tipo=${encodeURIComponent(t)}`);
  } catch {
    /* sem histórico: segue */
  }
  pintarTipos();
  pintarCards();
  pintarPerso();
}

// ─── Planos fechados ─────────────────────────────────────────────────────────
function pintarCards() {
  const planos = doTipo(T.planos);
  const todos = doTipo(T.modulos);
  const frases = individual() ? FRASE_INDIVIDUAL : FRASE;
  $('pl-cards').innerHTML = planos
    .map(p => {
      const inclui = todos.filter(m => (p.modulos || []).includes(m.modulo_key));
      const fora = todos.filter(m => !(p.modulos || []).includes(m.modulo_key));
      return `<article class="pl-card${p.destaque ? ' pl-card-destaque' : ''}" data-plano="${esc(p.plano)}">
        ${p.destaque ? '<span class="pl-fita">Mais escolhido</span>' : ''}
        <h3>${esc(p.nome)}</h3>
        <p class="pl-frase">${esc(/** @type {any} */ (frases)[p.plano] || '')}</p>
        <div class="pl-preco"><span class="pl-rs">R$</span><b>${esc(Number(p.preco).toLocaleString('pt-BR'))}</b><span class="pl-mes">/mês</span></div>
        <p class="pl-usuarios">${
          Number(p.usuarios) === 1
            ? `<b>1 usuário</b> · ${esc(String((p.modulos || []).length))} módulo${(p.modulos || []).length === 1 ? '' : 's'}`
            : `<b>${esc(txtUsuarios(p.usuarios))}</b> · ${esc(brl(Number(p.preco) / p.usuarios))} por usuário`
        }</p>
        <button type="button" class="pl-btn ${p.destaque ? 'pl-btn-forte' : 'pl-btn-linha'}" data-acao="plAssinar" data-plano="${esc(p.plano)}">Assinar o ${esc(p.nome)}</button>
        <ul class="pl-lista">
          ${inclui.map(m => `<li class="sim">${CHECK}<span>${esc(m.nome)}</span></li>`).join('')}
          ${fora.map(m => `<li class="nao">${TRACO}<span>${esc(m.nome)}</span></li>`).join('')}
        </ul>
      </article>`;
    })
    .join('');
}

// ─── Personalizado ───────────────────────────────────────────────────────────
function mudarUsuarios(/** @type {number} */ n) {
  USUARIOS = Math.max(MINIMO_USUARIOS, Math.min(MAXIMO_USUARIOS, Math.round(Number(n) || MINIMO_USUARIOS)));
  pintarPerso();
}

function pintarPerso() {
  const tipo = T.tipos.find(t => t.tipo === TIPO);
  if (!tipo) return;
  const mods = doTipo(T.modulos);
  const r = precoPersonalizado(tipo, mods, USUARIOS, ESCOLHIDOS);
  const incluidos = new Set(r.modulos);
  const sugestao = r.modulos.length ? planoQueCobre(doTipo(T.planos), r.usuarios, r.modulos, r.valor) : null;
  $('pl-perso').innerHTML = `
  <div class="pl-perso-in">
    <div class="pl-perso-esq">
      <span class="pl-sobre pl-sobre-claro">Personalizado</span>
      <h3>Monte o seu plano</h3>
      <p>${
        tipo.usuarios_fixo
          ? 'Plano individual: escolha só os módulos que fazem sentido para o seu trabalho.'
          : 'Escolha quantas pessoas vão usar e só os módulos que fazem sentido para você.'
      }</p>
      ${
        tipo.usuarios_fixo
          ? `<div class="pl-qtd pl-qtd-fixo">
        <span>Usuários</span>
        <b>${esc(txtUsuarios(tipo.usuarios_fixo, false))}</b>
        <small>${esc(brl(Number(tipo.preco_usuario) * Number(tipo.usuarios_fixo)))} de acesso + os módulos</small>
      </div>`
          : `<div class="pl-qtd">
        <span>Usuários</span>
        <div class="pl-qtd-ctl">
          <button type="button" data-acao="plMenos" aria-label="Menos um usuário"${USUARIOS <= MINIMO_USUARIOS ? ' disabled' : ''}>−</button>
          <input id="pl-qtd" type="number" min="${MINIMO_USUARIOS}" max="${MAXIMO_USUARIOS}" value="${r.usuarios}" data-acao-change="plUsuarios" aria-label="Quantidade de usuários">
          <button type="button" data-acao="plMais" aria-label="Mais um usuário">+</button>
        </div>
        <small>mínimo de ${MINIMO_USUARIOS} · ${esc(brl(tipo.preco_usuario))} por usuário</small>
      </div>`
      }
    </div>
    <div class="pl-perso-mods" role="group" aria-label="Módulos">
      ${mods
        .map(m => {
          const escolhido = ESCOLHIDOS.includes(m.modulo_key);
          const puxado = !escolhido && incluidos.has(m.modulo_key);
          return `<button type="button" class="pl-mod${escolhido || puxado ? ' on' : ''}${puxado ? ' puxado' : ''}" data-acao="plModulo" data-modulo="${esc(m.modulo_key)}"
            aria-pressed="${escolhido || puxado}">
            <span class="pl-mod-cab"><b>${esc(m.nome)}</b><em>+ ${esc(brl(m.preco))}</em></span>
            <span class="pl-mod-desc">${esc(m.descricao || '')}</span>
            ${
              puxado
                ? `<span class="pl-mod-dep">Incluído por ${esc(
                    mods
                      .filter(
                        x => ESCOLHIDOS.includes(x.modulo_key) && (x.depende || []).includes(m.modulo_key)
                      )
                      .map(x => x.nome)
                      .join(', ') || 'dependência'
                  )}</span>`
                : ''
            }
            <span class="pl-mod-check" aria-hidden="true">${CHECK}</span>
          </button>`;
        })
        .join('')}
    </div>
    <div class="pl-perso-total">
      <div class="pl-total-linhas">
        <span>${esc(txtUsuarios(r.usuarios, false))} <b>${esc(brl(r.porUsuarios))}</b></span>
        <span>${r.modulos.length} módulo${r.modulos.length === 1 ? '' : 's'} <b>${esc(brl(r.porModulos))}</b></span>
      </div>
      <div class="pl-preco pl-preco-claro"><span class="pl-rs">R$</span><b>${esc(r.valor.toLocaleString('pt-BR'))}</b><span class="pl-mes">/mês</span></div>
      ${
        sugestao
          ? `<p class="pl-dica">Dica: o plano <b>${esc(sugestao.nome)}</b> tem tudo isso por <b>${esc(brl(sugestao.preco))}</b>.
            <button type="button" class="pl-link" data-acao="plAssinar" data-plano="${esc(sugestao.plano)}">Assinar o ${esc(sugestao.nome)}</button></p>`
          : ''
      }
      <button type="button" class="pl-btn pl-btn-forte" data-acao="plAssinarPerso"${r.modulos.length ? '' : ' disabled'}>Assinar o Personalizado</button>
    </div>
  </div>`;
}

// ─── Assinar ─────────────────────────────────────────────────────────────────
function resumoDaEscolha() {
  const tipo = T.tipos.find(t => t.tipo === TIPO) || {};
  if (ESCOLHA.plano === 'personalizado') {
    const r = precoPersonalizado(tipo, doTipo(T.modulos), ESCOLHA.usuarios, ESCOLHA.modulos);
    return { tipo, nome: 'Personalizado', usuarios: r.usuarios, modulos: r.modulos, valor: r.valor };
  }
  const p = doTipo(T.planos).find(x => x.plano === ESCOLHA.plano) || {};
  return { tipo, nome: p.nome, usuarios: p.usuarios, modulos: p.modulos || [], valor: Number(p.preco) };
}

function abrir(/** @type {any} */ escolha) {
  ESCOLHA = escolha;
  const r = resumoDaEscolha();
  if (!r.nome) return;
  $('pl-dlg-tipo').textContent = r.tipo.nome || '';
  $('pl-dlg-titulo').textContent = `Assinar o ${r.nome}`;
  $('pl-dlg-resumo').innerHTML =
    `<div class="pl-resumo-preco"><b>${esc(brl(r.valor))}</b><span>/mês</span></div>
    <div class="pl-resumo-txt">${esc(txtUsuarios(r.usuarios).replace(/^a/, 'A'))} · ${r.modulos.map(k => esc(nomeModulo(k))).join(', ')}</div>`;
  $('pl-erro').hidden = true;
  const d = /** @type {HTMLDialogElement} */ (document.getElementById('pl-dlg'));
  if (!d.open) d.showModal();
  setTimeout(() => $('pl-nome').focus(), 50);
}

function erro(/** @type {string} */ msg) {
  const e = $('pl-erro');
  e.textContent = msg;
  e.hidden = !msg;
}

let enviando = false;
async function pagar(/** @type {Event} */ ev) {
  ev.preventDefault();
  if (enviando || !ESCOLHA) return;
  const nome = $('pl-nome').value.trim();
  const doc = $('pl-doc').value.replace(/\D/g, '');
  const fone = $('pl-fone').value.replace(/\D/g, '');
  const email = $('pl-email').value.trim();
  if (nome.length < 3) return erro('Informe o nome completo ou a razão social.');
  if (!docValido(doc)) return erro('CPF ou CNPJ inválido. Confira os números.');
  if (fone && fone.length !== 10 && fone.length !== 11) return erro('Confira o WhatsApp (DDD + número).');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return erro('Confira o e-mail.');
  if (!$('pl-aceite').checked)
    return erro('Para seguir, aceite os termos de uso e a política de privacidade.');
  erro('');
  enviando = true;
  const btn = $('pl-pagar');
  btn.disabled = true;
  btn.textContent = 'Preparando o pagamento...';
  const corpo = {
    tipo: TIPO,
    plano: ESCOLHA.plano,
    usuarios: ESCOLHA.plano === 'personalizado' ? ESCOLHA.usuarios : null,
    modulos: ESCOLHA.plano === 'personalizado' ? comDependencias(doTipo(T.modulos), ESCOLHA.modulos) : [],
    nome,
    email,
    cpf_cnpj: doc,
    telefone: fone
  };
  const r = await checkout('criar', corpo);
  if (r.status === 200 && r.corpo && r.corpo.link) {
    try {
      localStorage.setItem(GUARDA, r.corpo.token);
    } catch {
      /* sem armazenamento: o retorno do Asaas leva o token na URL */
    }
    btn.textContent = 'Abrindo o pagamento...';
    window.location.href = r.corpo.link;
    return;
  }
  enviando = false;
  btn.disabled = false;
  btn.textContent = 'Ir para o pagamento';
  erro(erroTxt(r.corpo && r.corpo.erro));
}

// ─── Início ──────────────────────────────────────────────────────────────────
montarCasca({ ativo: 'planos' });
$('pl-form').addEventListener('submit', pagar);
lerTabela()
  .then(t => {
    T = t;
    const pedido = new URLSearchParams(location.search).get('tipo') || '';
    if (T.tipos.some(x => x.tipo === pedido)) TIPO = pedido;
    else if (!T.tipos.some(x => x.tipo === TIPO) && T.tipos[0]) TIPO = T.tipos[0].tipo;
    ESCOLHIDOS = doTipo(T.modulos)
      .slice(0, 2)
      .map(m => m.modulo_key);
    pintarTipos();
    pintarCards();
    pintarPerso();
  })
  .catch(() => {
    $('pl-cards').innerHTML =
      '<div class="pl-carregando">Não foi possível carregar os planos agora. Atualize a página ou <a href="/contato">fale com a gente</a>.</div>';
  });
