// ─── O estado de Leads ───────────────────────────────────────────────────
// A pessoa, os leads carregados e a vista aberta.

import { workflowLivre } from '../../shared/utils/trava-do-workflow.js';

export const G = {
  user: null,
  slug: null,
  stages: [],
  leads: [],
  editingId: null,
  editingData: null,
  activeMt: 'dados',
  pipe: null,
  // Arquivado não é apagado: some do quadro e volta pela vista Arquivados da
  // Listagem. Aqui o arquivado é payload.archived, e não a coluna do Repasse.
  verArquivados: false,
  // A trava do Editor de Workflow. Livre até o banco dizer o contrário.
  trava: workflowLivre(),
  cad: {},
  cadCur: null,
  // A próxima visita de cada lead (selo Agendamento), para o chip do cartão.
  visitas: {},
  // Prazo do primeiro atendimento em aberto, por lead (só com a Central).
  prazos: {},
  corretores: [],
  imobiliarias: [],
  agendaTasks: {}
};
export const INTERACTIONS = {
  call: 'Ligação',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  visit: 'Visita',
  note: 'Anotação'
};
