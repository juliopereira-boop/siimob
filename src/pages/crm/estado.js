// ─── O estado de Leads ───────────────────────────────────────────────────
// A pessoa, os leads carregados e a vista aberta.

export const G = {
  user: null,
  slug: null,
  stages: [],
  leads: [],
  editingId: null,
  editingData: null,
  activeMt: 'dados',
  pipe: null,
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
