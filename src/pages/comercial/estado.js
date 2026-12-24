// ─── O estado da Venda ───────────────────────────────────────────────────
// A pessoa, as vendas carregadas e a que está aberta.

export const G = {
  user: null,
  slug: null,
  situacoes: [],
  transicoes: [],
  lista: [],
  titulares: {},
  corretores: [],
  imobiliarias: [],
  empreendimentos: [],
  filtroSla: '',
  vista: 'andamento',
  modulos: {},
  abaDossie: 'proposta',
  atual: null,
  atualContratos: [],
  // assinatura eletrônica: contas que a pessoa pode usar (null = não perguntou)
  assinaturaOpcoes: null,
  atualAssinaturas: [],
  atualDocs: [],
  atualEv: [],
  atualChecklist: [],
  arrastando: null,
  // Os três campos de vínculo — ver o bloco "OS TRÊS CAMPOS DE VÍNCULO" abaixo.
  empresas: [],
  ccas: [],
  analistas: []
};
