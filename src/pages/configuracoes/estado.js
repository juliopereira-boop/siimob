// ─── O estado de Configurações ───────────────────────────────────────────
// O que mais de uma tela lê: a pessoa, o cliente, as licenças e as listas já carregadas.
import { acoes } from '../../shared/ui/acoes.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  irParaImportar: () => {
    location.href = '/' + G.slug + '/importar';
  }
});

export const G = {
  user: null,
  slug: null,
  tenant: null,
  stages: [],
  flags: [],
  edges: {},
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
