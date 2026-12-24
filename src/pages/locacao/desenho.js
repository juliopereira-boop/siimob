// @ts-check
// ─── Locação › A vista aberta ────────────────────────────────────────────
// /locacao/<vista>: o que desenhar em cada endereço.
import { $, G, mes, opcoes } from '../../modules/locacao/base.js';
import { vistorias } from '../../modules/locacao/vistorias.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { esc } from '../../shared/utils/texto.js';
import { VISTAS } from './estado.js';
import { cobrancas } from './telas/cobrancas.js';
import { contratos } from './telas/contratos.js';
import { imoveis } from './telas/imoveis.js';
import { painel } from './telas/painel.js';
import { pessoas } from './telas/pessoas.js';
import { repasses } from './telas/repasses.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcVista: el => irPara(el.dataset.vista || 'painel', true),
  lcFiltrar: () => {
    const c = /** @type {HTMLInputElement|null} */ (document.getElementById('lc-f-comp'));
    const s = /** @type {HTMLSelectElement|null} */ (document.getElementById('lc-f-status'));
    const b = /** @type {HTMLInputElement|null} */ (document.getElementById('lc-f-busca'));
    if (c) G.filtro.competencia = c.value || G.filtro.competencia;
    if (s) G.filtro.status = s.value;
    if (b) G.filtro.busca = b.value.trim().toLowerCase();
    desenharConteudo();
  }
});

// Cada vista tem endereço: /cliente/locacao/<vista>; o Painel é a entrada.
export const ROTA = criarRota('locacao', sub => irPara(sub || 'painel', false));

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
  const [t, s] = VISTAS[G.vista];
  $('lc-titulo').textContent = t;
  $('lc-sub').textContent = s;
  const botoes = {
    painel: '',
    contratos:
      '<button type="button" class="lc-btn" data-acao="lcModelos">Modelos de documento</button> <button type="button" class="lc-btn lc-btn-forte" data-acao="lcNovoContrato">+ Novo contrato</button>',
    vistorias:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="lcVistNova">+ Nova vistoria</button>',
    cobrancas: `<button type="button" class="lc-btn lc-btn-forte" data-acao="lcGerarMes">Gerar cobranças de ${esc(mes(G.filtro.competencia))}</button>`,
    repasses: '',
    imoveis:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="lcNovoImovel">+ Novo imóvel</button>',
    pessoas:
      '<button type="button" class="lc-btn lc-btn-forte" data-acao="lcNovaPessoa">+ Nova pessoa</button>'
  };
  $('lc-cab-acoes').innerHTML = /** @type {any} */ (botoes)[G.vista];
  const filtros = {
    cobrancas: `<label>Competência <input type="month" id="lc-f-comp" value="${esc(G.filtro.competencia)}" data-acao-change="lcFiltrar"></label>
      <label>Situação <select id="lc-f-status" data-acao-change="lcFiltrar">${opcoes({ todas: 'Todas', aberta: 'Em aberto', atrasada: 'Atrasadas', paga: 'Pagas', cancelada: 'Canceladas' }, G.filtro.status)}</select></label>`,
    repasses: `<label>Situação <select id="lc-f-status" data-acao-change="lcFiltrar">${opcoes({ todas: 'Todos', pendente: 'Pendentes', pago: 'Pagos' }, G.filtro.status === 'todas' || ['pendente', 'pago'].includes(G.filtro.status) ? G.filtro.status : 'todas')}</select></label>`,
    contratos: `<label>Competência das ações <input type="month" id="lc-f-comp" value="${esc(G.filtro.competencia)}" data-acao-change="lcFiltrar"></label>
      <input type="search" id="lc-f-busca" placeholder="Buscar ID, inquilino ou endereço" value="${esc(G.filtro.busca)}" data-espera data-acao-input="lcFiltrar">`,
    vistorias: `<input type="search" id="lc-f-busca" placeholder="Buscar imóvel" value="${esc(G.filtro.busca)}" data-espera data-acao-input="lcFiltrar">`,
    imoveis: `<input type="search" id="lc-f-busca" placeholder="Buscar ID ou endereço" value="${esc(G.filtro.busca)}" data-espera data-acao-input="lcFiltrar">`,
    pessoas: `<input type="search" id="lc-f-busca" placeholder="Buscar nome" value="${esc(G.filtro.busca)}" data-espera data-acao-input="lcFiltrar">`
  };
  $('lc-filtros').innerHTML = /** @type {any} */ (filtros)[G.vista] || '';
  desenharConteudo();
}

function desenharConteudo() {
  const alvo = $('lc-conteudo');
  const f = /** @type {any} */ ({ painel, contratos, cobrancas, repasses, imoveis, pessoas, vistorias })[
    G.vista
  ];
  alvo.innerHTML = f();
}
