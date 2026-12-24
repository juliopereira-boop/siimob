// @ts-check
// ─── Financeiro › A vista aberta ─────────────────────────────────────────
// /financeiro/<vista>: o que desenhar em cada endereço.
import { botoesCarteira, filtrosCarteira, vistaCarteira } from '../../modules/financeiro/carteira.js';
import {
  botoesConciliacao,
  filtrosConciliacao,
  vistaConciliacao
} from '../../modules/financeiro/conciliacao.js';
import { botoesDre, filtrosDre, vistaDre } from '../../modules/financeiro/dre.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { esc } from '../../shared/utils/texto.js';
import { $, ROT_LANC, opcoes } from './base.js';
import { G, ST_COM, VISTAS, VISTA_PARCEIRO } from './estado.js';
import { cadastros } from './telas/cadastros.js';
import { comissoes, minhas } from './telas/comissoes.js';
import { fluxo, pagar, receber } from './telas/lancamentos.js';
import { negocios } from './telas/negocios.js';
import { painel } from './telas/painel.js';
import { regras } from './telas/regras.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnVista: el => irPara(el.dataset.vista || 'painel', true),
  fnFiltrar: () => {
    const m = /** @type {HTMLInputElement|null} */ (document.getElementById('fn-f-mes'));
    const s = /** @type {HTMLSelectElement|null} */ (document.getElementById('fn-f-status'));
    const d = /** @type {HTMLSelectElement|null} */ (document.getElementById('fn-f-direcao'));
    const b = /** @type {HTMLInputElement|null} */ (document.getElementById('fn-f-busca'));
    if (m) G.filtro.mes = m.value || G.filtro.mes;
    if (s) G.filtro.status = s.value;
    if (d) G.filtro.direcao = d.value;
    if (b) G.filtro.busca = b.value.trim().toLowerCase();
    const v = (/** @type {string} */ id) =>
      /** @type {HTMLInputElement|null} */ (document.getElementById(id))?.value;
    const novos = /** @type {Record<string,string|undefined>} */ ({
      cart: v('fn-f-cart'),
      ext: v('fn-f-ext'),
      contaExt: v('fn-f-conta'),
      dreDe: v('fn-f-dre-de'),
      dreAte: v('fn-f-dre-ate'),
      regime: v('fn-f-regime'),
      centro: v('fn-f-centro')
    });
    Object.entries(novos).forEach(([k, x]) => {
      if (x !== undefined && (x || k === 'centro')) G.filtro[k] = x;
    });
    desenharConteudo();
  }
});

// Cada vista tem endereço: /cliente/financeiro/<vista>; o Painel é a entrada.
export const ROTA = criarRota('financeiro', sub => irPara(sub || 'painel', false));

function irPara(/** @type {string} */ v, /** @type {boolean} */ gravar) {
  G.vista = VISTAS[v] ? v : 'painel';
  if (gravar) ROTA.ir(G.vista === 'painel' ? '' : G.vista);
  document
    .querySelectorAll('.sb-sub-item[data-vista]')
    .forEach(b => b.classList.toggle('ativo', /** @type {HTMLElement} */ (b).dataset.vista === G.vista));
  desenhar();
}

// ─── Desenho ─────────────────────────────────────────────────────────────────
export function desenhar() {
  if (!G.gestor) {
    $('lc-titulo').textContent = VISTA_PARCEIRO[0];
    $('lc-sub').textContent = VISTA_PARCEIRO[1];
    $('lc-cab-acoes').innerHTML = '';
    $('lc-filtros').innerHTML = '';
    $('lc-conteudo').innerHTML = minhas();
    return;
  }
  const [t, s] = VISTAS[G.vista];
  $('lc-titulo').textContent = t;
  $('lc-sub').textContent = s;
  const botoes = /** @type {Record<string,string>} */ ({
    negocios:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="fnNovoNegocio">+ Negócio à mão</button>',
    receber:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="fnNovoLanc" data-tipo="receber">+ Conta a receber</button>',
    pagar:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="fnNovoLanc" data-tipo="pagar">+ Conta a pagar</button>',
    regras: `${G.regras.length ? '' : '<button type="button" class="lc-btn" data-acao="fnRegrasModelo">Usar regras-modelo do meu tipo</button> '}<button type="button" class="lc-btn lc-btn-forte" data-acao="fnNovaRegra">+ Nova regra</button>`,
    carteira: botoesCarteira(),
    conciliacao: botoesConciliacao(),
    dre: botoesDre()
  });
  $('lc-cab-acoes').innerHTML = botoes[G.vista] || '';
  const busca = (/** @type {string} */ ph) =>
    `<input type="search" id="fn-f-busca" placeholder="${esc(ph)}" value="${esc(G.filtro.busca)}" data-espera data-acao-input="fnFiltrar">`;
  const mesF = `<label>Mês <input type="month" id="fn-f-mes" value="${esc(G.filtro.mes)}" data-acao-change="fnFiltrar"></label>`;
  const filtros = /** @type {Record<string,string>} */ ({
    negocios: busca('Buscar ID, cliente, empreendimento ou participante'),
    comissoes: `<label>Direção <select id="fn-f-direcao" data-acao-change="fnFiltrar">${opcoes({ pagar: 'A pagar', receber: 'A receber (empresa)' }, G.filtro.direcao)}</select></label>
      <label>Situação <select id="fn-f-status" data-acao-change="fnFiltrar">${opcoes({ todas: 'Todas', ...ST_COM }, ST_COM[G.filtro.status] ? G.filtro.status : 'todas')}</select></label>
      ${busca('Buscar beneficiário ou negócio')}`,
    receber: `${mesF}<label>Situação <select id="fn-f-status" data-acao-change="fnFiltrar">${opcoes({ todas: 'Todas', aberto: 'Em aberto', vencido: 'Vencidas', pago: 'Pagas', cancelado: 'Canceladas' }, ROT_LANC[G.filtro.status] ? G.filtro.status : 'todas')}</select></label>${busca('Buscar descrição ou pessoa')}`,
    pagar: `${mesF}<label>Situação <select id="fn-f-status" data-acao-change="fnFiltrar">${opcoes({ todas: 'Todas', aberto: 'Em aberto', vencido: 'Vencidas', pago: 'Pagas', cancelado: 'Canceladas' }, ROT_LANC[G.filtro.status] ? G.filtro.status : 'todas')}</select></label>${busca('Buscar descrição ou pessoa')}`,
    fluxo: mesF,
    carteira: filtrosCarteira(),
    conciliacao: filtrosConciliacao(),
    dre: filtrosDre()
  });
  $('lc-filtros').innerHTML = filtros[G.vista] || '';
  desenharConteudo();
}
export function desenharConteudo() {
  const f = /** @type {any} */ ({
    painel,
    negocios,
    comissoes,
    carteira: vistaCarteira,
    receber,
    pagar,
    conciliacao: vistaConciliacao,
    fluxo,
    dre: vistaDre,
    regras,
    cadastros
  })[G.vista];
  $('lc-conteudo').innerHTML = G.gestor ? f() : minhas();
}
