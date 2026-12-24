// ─── O estado do Repasse ─────────────────────────────────────────────────
// A pessoa, os processos carregados e a vista que o endereço pediu.

export const G = {
  // Arquivado não é apagado: é um cartão que saiu de vista. O quadro mostra os
  // ativos, e este interruptor mostra os guardados — sem ele, arquivar seria
  // apagar com outro nome.
  verArquivados: false,
  user: null,
  slug: null,
  tenant: null,
  stages: [],
  cases: [],
  groups: [],
  currentGroup: '__all__',
  currentView: 'andamento',
  filters: { search: '', empr: '', parceiro: '', re: '', analista: '', entrevista: '', usuario: '' },
  activeTab: 'dashboard',
  editingCaseId: null,
  editingCaseData: null,
  pdfData: null,
  flags: [],
  edges: {},
  dashFilters: { regional: '', empr: '', parceiro: '', re: '', analista: '', search: '' },
  // analistas de crédito
  analistas: [],
  analistaFiltered: [],
  analistaPage: 0,
  analistaPerPage: 25,
  editingAnalistaId: null,
  analistasLoaded: false,
  // partners / usuários correspondentes
  partners: [],
  ptFiltered: [],
  ptPage: 0,
  ptPerPage: 25,
  editingPartnerId: null,
  partnersLoaded: false,
  // empresas correspondentes
  empresas: [],
  ceFiltered: [],
  cePage: 0,
  cePerPage: 25,
  editingEmpresaId: null,
  empresasLoaded: false,
  // empreendimentos
  empreendimentos: [],
  emprLoaded: false,
  editingEmprId: null,
  emprTipo: 'blocos',
  // imobiliarias
  imobs: [],
  imobFiltered: [],
  imobPage: 0,
  imobPerPage: 25,
  editingImobId: null,
  imobsLoaded: false
};

// ─── Init ─────────────────────────────────────────────────────────────────────

// Qual vista esta tela mostra. Dashboard, Andamento e Listagem eram três
// arquivos 96% iguais, e uma correção feita num deles não chegava aos outros
// (o histórico do processo, a permissão de criar, o espaço não separável do
// importador do CV: cada um tinha ficado para trás em alguma cópia). Agora são
// uma tela só, e o endereço decide a vista:
//   /cliente/repasse           → Dashboard
//   /cliente/repasse/andamento → quadro
//   /cliente/repasse/listagem  → lista
// Os endereços antigos (/cliente/andamento e /cliente/listagem) continuam valendo.
export const VISTA = /\/andamento(\.html)?\/?$/.test(location.pathname)
  ? 'andamento'
  : /\/listagem(\.html)?\/?$/.test(location.pathname)
    ? 'listagem'
    : 'dashboard';

// "Dashboard do Repasse" (a sub-barra do Repasse leva a /cliente/repasse sem
// ?painel=): é o painel DESTE módulo, dentro do módulo. Antes a tela acendia a
// aba Geral e ainda podia abrir o painel de outro módulo (o último visto,
// guardado na sessão). Com ?painel=, segue o painel unificado de sempre, que é
// por onde Pré-análise e Venda chegam.
export const PAINEL_DO_REPASSE = VISTA === 'dashboard' && !new URLSearchParams(location.search).get('painel');
