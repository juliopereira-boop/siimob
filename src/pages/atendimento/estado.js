// ─── O estado da Central ─────────────────────────────────────────────────
// A pessoa, as conversas carregadas e a que está aberta.
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atQualEdicao: () => {
    G.qualDirty = true;
  }
});

export const AO_VIVO_MS = 8000;
export const G = {
  user: /** @type {any} */ (null),
  gestor: false,
  conversas: /** @type {any[]} */ ([]),
  leads: /** @type {Record<string, any>} */ ({}),
  msgs: /** @type {any[]} */ ([]),
  aberta: /** @type {string|null} */ (null),
  aba: 'fila',
  modo: 'humano',
  tipo: 'mensagem',
  busca: '',
  proximo: /** @type {string|null} */ (null),
  motivos: /** @type {string[]} */ ([]),
  desqualificando: false,
  qualDirty: false,
  qualVersao: /** @type {number|null} */ (null),
  enviando: false,
  // WhatsApp da empresa (oficial ou Evolution). Desligado: a mensagem abre no wa.me.
  wa: /** @type {{ligado:boolean, oficial?:boolean, reserva?:boolean, pausado_ate?:string|null, pausa_motivo?:string|null}} */ ({
    ligado: false
  }),
  modelos: /** @type {any[]} */ ([]),
  // Prazo do primeiro atendimento: entregas em aberto (vazio = regra desligada).
  prazos: /** @type {import('../../modules/leads/prazo.js').Prazo[]} */ ([])
};
// /cliente/atendimento/<conversa>
export const ROTA = criarRota('atendimento', () => {});
