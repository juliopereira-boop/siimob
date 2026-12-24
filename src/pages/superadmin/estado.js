// ─── O estado do superadmin ──────────────────────────────────────────────
// A chave em uso e o que mais de uma aba lê.

export let SA_URL = '';
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirSaUrl(valor) {
  SA_URL = valor;
}
export let SA_KEY = '';
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirSaKey(valor) {
  SA_KEY = valor;
}
export let TENANTS = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirTenants(valor) {
  TENANTS = valor;
}
export let ALL_MODULES = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirAllModules(valor) {
  ALL_MODULES = valor;
}
export let PLANS = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirPlans(valor) {
  PLANS = valor;
}
export let CONTRACT_TENANT = null;
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirContractTenant(valor) {
  CONTRACT_TENANT = valor;
}
export let CONTRACT_MODS = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirContractMods(valor) {
  CONTRACT_MODS = valor;
}

// `types`: tipos de cliente para os quais o módulo é ofertável. Ausente = todos.
export const MODULES_DEF = [
  // A ordem da lista é a ordem do processo — Leads → Pré-análise → Venda →
  // Repasse → Registro — e é a mesma da barra de abas e do editor de workflow.
  // Todos continuam nascendo desligados para todo cliente; ordem não é licença.
  //
  // 'crm' chamava-se "CRM Básico" e era ofertado só a imobiliária e construtora.
  // O nome virou Leads porque é assim que a tela, a barra e o dono o chamam — e
  // catálogo que diz um nome com a tela dizendo outro faz o gestor licenciar a
  // coisa errada. O tipo de cliente saiu: correspondente e despachante também
  // recebem lead, e a restrição só impedia de vender o módulo a quem o quer.
  {
    key: 'crm',
    name: 'Leads',
    desc: 'Funil de leads com quadro, qualificação, proposta, tarefas e histórico. É a porta de entrada da jornada: o lead qualificado vira Pré-análise.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora', 'despachante'],
    dependeDe: []
  },
  // Dentro de Leads: os leads das integrações entram numa caixa de conversa,
  // o gestor qualifica e a roleta distribui para os corretores. A ELIA (agente de IA, SDR) será
  // outro módulo, contratado à parte.
  {
    key: 'ATENDIMENTO',
    name: 'Central de atendimento',
    desc: 'Caixa de entrada omnichannel dos leads das integrações: conversa, nota interna, qualificação e distribuição por roleta para os corretores, com o lead indo para a etapa Em atendimento.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora', 'despachante'],
    dependeDe: ['crm']
  },
  {
    key: 'PRE_ANALISE',
    name: 'Pré-análise',
    desc: 'Entrada do processo: pessoas, dossiê, renda, FGTS, subsídio, correspondente e decisão de crédito. Esteira própria.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora'],
    dependeDe: []
  },
  {
    key: 'COMERCIAL',
    name: 'Venda',
    desc: 'Proposta, negociação, contrato e assinatura. Pode abrir Repasse na etapa que o cliente escolher.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora'],
    dependeDe: ['PRE_ANALISE']
  },
  // Só construtora: é ela quem tem unidade para vender. A imobiliária vai
  // enxergar a disposição da construtora pela conexão entre clientes, não por
  // uma licença própria deste módulo. A Venda não é dependência: sem ela a
  // reserva segura a unidade sozinha; com ela, a reserva já abre a venda.
  {
    key: 'DISPOSICAO',
    name: 'Disposição de unidades',
    desc: 'Ficha de cada unidade, mapa de preço, parâmetros de pagamento, planta com a situação de cada unidade em tempo real e reserva com fluxo de pagamento.',
    types: ['construtora'],
    dependeDe: []
  },
  // Administração de aluguéis: cadastro próprio de imóveis, proprietários e
  // inquilinos, contrato, cobrança mensal e repasse ao proprietário. Só o
  // gestor do cliente opera (o banco confere: a1_lc_pode()).
  {
    key: 'LOCACAO',
    name: 'Locação',
    desc: 'Administração de aluguéis: imóveis, proprietários e inquilinos, contrato com garantia, cobrança mensal com multa e juros e repasse ao proprietário com taxa de administração.',
    types: ['imobiliaria', 'construtora', 'correspondente_bancario'],
    dependeDe: []
  },
  {
    key: 'repasse',
    name: 'Repasse Imobiliário',
    desc: 'Pipeline completo de repasse bancário com Kanban, documentos e acompanhamento.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora']
  },
  {
    key: 'registro',
    name: 'Registro em Cartório',
    desc: 'Módulo despachante: ITBI, protocolos, exigências e matrícula atualizada.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora', 'despachante']
  },
  {
    key: 'financeiro',
    name: 'Módulo Financeiro',
    desc: 'Controle de comissões, repasse financeiro e fluxo de caixa.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora']
  },
  {
    key: 'simulador',
    name: 'Simulador de Crédito',
    desc: 'Simulação de financiamento consignado e habitacional integrada.',
    types: ['correspondente_bancario', 'imobiliaria', 'construtora']
  },
  {
    key: 'portal_parceiro',
    name: 'Portal Parceiro',
    desc: 'Acesso externo para correspondentes parceiros acompanharem seus processos.',
    types: ['correspondente_bancario']
  },
  {
    key: 'ocr',
    name: 'Leitor OCR',
    desc: 'Extração automática de dados de documentos PDF via inteligência artificial.'
  },
  {
    key: 'workflow_avancado',
    name: 'Workflow Avançado',
    desc: 'Motor de automação com pré-requisitos, ações e gatilhos personalizados.'
  },
  {
    key: 'multi_regional',
    name: 'Multi-Regional',
    desc: 'Segregação de dados e relatórios por região geográfica.'
  }
  // Os módulos novos subiram para o topo da lista, na ordem do processo. Eles
  // continuam nascendo desligados para todo cliente: as tabelas deles só
  // respondem depois que a licença é criada aqui — não é a tela que esconde, é
  // a política do banco que não entrega linha.
];
