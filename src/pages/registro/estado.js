// ─── O estado do Registro ────────────────────────────────────────────────
// A pessoa, os processos e a vista que o endereço pediu.

export const G = {
  user: null,
  slug: '',
  stages: [],
  cases: [],
  empresas: [],
  ccas: [],
  analistas: [],
  filters: { search: '', empr: '', banco: '', itbi: '' },
  dashFilters: { empr: '', banco: '', cartorio: '', search: '' },
  activeCase: null,
  verArquivados: false,
  /** @type {Record<string, string[]>} */
  edges: {},
  wfLock: false,
  itbiStatus: ''
};

// Quadro e Listagem do Registro eram dois arquivos, e a Listagem tinha ficado
// para trás: criar processo por ela perdia o telefone e os vínculos, e arquivar
// ou salvar dizia "ok" mesmo com o banco recusando. Agora são uma tela só, e o
// endereço decide a vista: /cliente/registro → quadro, /cliente/registro/listagem
// → lista.
export const VISTA = /\/registro[-/]listagem(\.html)?\/?$/.test(location.pathname) ? 'lista' : 'kanban';
