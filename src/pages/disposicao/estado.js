// ─── O estado da Disposição ──────────────────────────────────────────────
// A pessoa, o empreendimento aberto e as unidades dele.
import { acoes } from '../../shared/ui/acoes.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  rsAbrirVenda: (el, ev) => {
    // Dentro da linha da reserva, que também é clicável: a venda ganha.
    ev.stopPropagation();
    location.href = `/${encodeURIComponent(G.slug)}/comercial?id=${encodeURIComponent(el.dataset.id)}`;
  }
});

export const G = {
  user: /** @type {any} */ (null),
  slug: '',
  vista: 'mapa',
  empreendimentos: /** @type {any[]} */ ([]),
  empId: /** @type {string|null} */ (null),
  unidades: /** @type {any[]} */ ([]),
  // id → número, das reservas de TODOS os empreendimentos (unidades é só o aberto)
  codigos: /** @type {Record<string, string>} */ ({}),
  mapas: /** @type {any[]} */ ([]),
  preco: /** @type {Record<string, number>} */ ({}),
  avaliacao: /** @type {Record<string, number>} */ ({}),
  // A pré-análise que trouxe a pessoa até aqui (?pa=), já com os dados que a
  // reserva aproveita; e a lista das prontas para reservar, lida sob demanda.
  pa: /** @type {any} */ (null),
  paErro: '',
  paLista: /** @type {any[]|null} */ (null),
  paCarregando: false,
  temComercial: /** @type {boolean|null} */ (null),
  temPreAnalise: /** @type {boolean|null} */ (null),
  parametros: /** @type {any[]} */ ([]),
  config: /** @type {any} */ (null),
  reservas: /** @type {any[]} */ ([]),
  corretores: /** @type {any[]} */ ([]),
  status: /** @type {Set<string>} */ (new Set()),
  modo: 'planta',
  mudaram: /** @type {Set<string>} */ (new Set()),
  atualizadoEm: 0,
  fichaId: /** @type {string|null} */ (null),
  fichaHist: '',
  rs: /** @type {any} */ (null),
  pergunta: /** @type {any} */ (null),
  rsFiltro: 'ATIVA',
  timer: /** @type {any} */ (null)
};
