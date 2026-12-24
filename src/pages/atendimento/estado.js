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
  // Etapas de Leads liberadas ao corretor (permissão crm_etapas). null = todas.
  etapas: /** @type {Record<string,string>|null} */ (null),
  // Mensagens padrão de WhatsApp (Configurações › Leads).
  mensagens: /** @type {{name:string, corpo:string}[]} */ ([]),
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
// O corretor de quem é a conversa. O lead manda: conversa distribuída antes de
// 2026-12-27 pode ter ficado com o nome de quem saiu, porque trocar o corretor na
// ficha não chegava aqui.
export function corretorDa(/** @type {any} */ c) {
  const l = G.leads[c.case_id];
  return (c.status === 'distribuida' && l ? l.broker_name : c.corretor_nome) || '';
}

// /cliente/atendimento/<conversa>
export const ROTA = criarRota('atendimento', () => {});
