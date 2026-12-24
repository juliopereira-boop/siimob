// ─── O estado da Pré-análise ─────────────────────────────────────────────
// A pessoa, os processos carregados e o que está aberto.
import { acoes } from '../../shared/ui/acoes.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  associadoCampo: el => {
    G.rascunho.associados[Number(el.dataset.i)][el.dataset.campo] = el.value;
  },
  documentoMudou: () => {
    G.rascunho.cpfDuplicadoBloqueado = false;
    G.rascunho.pessoaExistente = null;
  }
});

export const G = {
  user: null,
  slug: null,
  situacoes: [],
  transicoes: [],
  lista: [],
  pessoas: {},
  corretores: [],
  imobiliarias: [],
  empreendimentos: [],
  // Os três campos de gente que o dono quer vinculativos em todos os módulos:
  // empresa correspondente (a1_corr_empresas), usuário correspondente
  // (a1_partners type=cca) e analista (a1_partners type=analista).
  empresasCorr: [],
  correspondentes: [],
  analistas: [],
  filtroSla: '',
  abaDossie: 'dados',
  atual: null,
  atualPart: [],
  atualCred: [],
  atualDocs: [],
  atualEv: [],
  atualCo: null,
  atualChecklist: [],
  // Veredito do banco sobre abrir a venda desta pré-análise: null = ainda não
  // perguntamos (ou não deu para perguntar), {ok:true} ou {ok:false,motivo}.
  podeVender: null,
  // A coluna do selo e a do analista são novas. Enquanto o SQL não rodar no
  // cliente, a tela tem de continuar inteira — ver seloDaSituacao() e dosDados().
  temSelo: false,
  temColunaAnalista: false,
  // ROTEAMENTO DE ANALISTAS — ainda não existe. Ver roteamentoDeAnalistasAtivo().
  roteamentoAnalistas: false,
  passo: 1,
  rascunho: {}
};
