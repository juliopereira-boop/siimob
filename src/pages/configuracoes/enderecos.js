// @ts-check
// ─── O endereço de cada tela de Configurações ────────────────────────────────
//
// À esquerda, o nome da tela no código (cfg-view-<nome>); à direita, o que
// aparece depois de /cliente/configuracoes/. As pastas seguem os grupos do hub.
// Tela nova entra aqui: sem linha, o endereço sai com o nome do código.

/** @type {Record<string, string>} */
const ENDERECOS = {
  geral: 'geral',
  // Workflow e etapas
  wf: 'workflow',
  flags: 'workflow/flags',
  doctypes: 'workflow/tipos-de-documento',
  checklist: 'workflow/checklist',
  comissao: 'workflow/comissao',
  // Pré-análise
  'ciclo-pa': 'pre-analise/ciclo-de-distribuicao',
  'regras-pa': 'pre-analise/regras',
  // Usuários e acesso
  perfis: 'usuarios/perfis',
  gestores: 'usuarios/gestores',
  analistas: 'usuarios/analistas',
  corretores: 'usuarios/corretores',
  precad: 'usuarios/validacao-de-corretores',
  coordenadores: 'usuarios/coordenadores',
  correspondentes: 'usuarios/correspondentes',
  seguranca: 'usuarios/seguranca',
  // Empreendimentos e parceiros
  empreendimentos: 'parceiros/empreendimentos',
  regionais: 'parceiros/regionais',
  imobiliarias: 'parceiros/imobiliarias',
  despachantes: 'parceiros/despachantes',
  // Cadastros do repasse
  convenios: 'repasse/convenios',
  modalidades: 'repasse/modalidades',
  agencias: 'repasse/agencias',
  bancos: 'repasse/bancos',
  cartorios: 'repasse/cartorios',
  'link-comprador': 'repasse/link-do-comprador',
  // Leads (as listas `lead-*` são tratadas abaixo)
  roleta: 'leads/roleta',
  // Integrações
  integracoes: 'integracoes',
  integra: 'integracoes/registro',
  // Área de risco
  excdef: 'exclusao-definitiva'
};
// Famílias de telas criadas em série pelos módulos.
const FAMILIAS = [
  ['lead-', 'leads/'],
  ['disp-', 'disposicao/']
];
const TELAS = Object.fromEntries(Object.entries(ENDERECOS).map(([tela, sub]) => [sub, tela]));

export function enderecoDaTela(/** @type {string} */ tela) {
  if (Object.hasOwn(ENDERECOS, tela)) return ENDERECOS[tela];
  const f = FAMILIAS.find(([p]) => tela.startsWith(p));
  return f ? f[1] + tela.slice(f[0].length).replace(/_/g, '-') : tela;
}

export function telaDoEndereco(/** @type {string} */ sub) {
  if (Object.hasOwn(TELAS, sub)) return TELAS[sub];
  const f = FAMILIAS.find(([, pasta]) => sub.startsWith(pasta));
  return f ? f[0] + sub.slice(f[1].length).replace(/-/g, '_') : sub;
}
