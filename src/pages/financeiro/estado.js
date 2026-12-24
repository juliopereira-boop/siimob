// @ts-check
// ─── O estado do Financeiro ──────────────────────────────────────────────
// A pessoa, o que veio do banco, a vista aberta e os nomes de cada código.
import { ERROS_CARTEIRA } from '../../modules/financeiro/carteira.js';
import { ERROS_CONCILIACAO } from '../../modules/financeiro/conciliacao.js';
import { acoes } from '../../shared/ui/acoes.js';
import { hojeISO } from '../../shared/utils/datas.js';
import { executar, rpc } from './banco.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnEstornar: el => {
    const l = G.lancamentos.find(x => x.id === el.dataset.id);
    if (!l || !confirm('Estornar esta baixa? O lançamento volta a ficar em aberto.')) return;
    executar(() => rpc('a1_fin_estornar', { p_lancamento: l.id, p_versao: l.versao }), 'Baixa estornada.');
  },
  fnCancelarLanc: el => {
    const l = G.lancamentos.find(x => x.id === el.dataset.id);
    if (!l || !confirm('Cancelar este lançamento?')) return;
    executar(
      () => rpc('a1_fin_cancelar_lancamento', { p_lancamento: l.id, p_versao: l.versao }),
      'Lançamento cancelado.'
    );
  }
});

export const VISTAS = /** @type {Record<string,[string,string]>} */ ({
  painel: ['Painel', 'O caixa do mês, o que vence e as comissões a pagar.'],
  negocios: [
    'Negócios',
    'Cada venda ou serviço que gera comissão, vindo dos outros módulos ou lançado à mão.'
  ],
  comissoes: [
    'Comissões',
    'O que a empresa recebe e o que ela paga a cada participante, com a regra que gerou.'
  ],
  carteira: [
    'Carteira',
    'As parcelas de cada venda direta, com correção, atraso e o valor do dia para receber.'
  ],
  receber: ['A receber', 'Contas a receber: comissões, honorários, taxa de administração e outras receitas.'],
  pagar: ['A pagar', 'Contas a pagar: comissões liberadas e despesas da empresa.'],
  conciliacao: ['Conciliação', 'O extrato do banco (OFX) casado com os lançamentos e as parcelas.'],
  fluxo: ['Fluxo de caixa', 'Realizado e previsto, mês a mês, e o saldo de cada conta.'],
  dre: ['DRE', 'Demonstração do resultado por caixa ou competência, com o orçado ao lado.'],
  regras: ['Regras de comissão', 'Quem recebe quanto, sobre qual base e quando libera.'],
  cadastros: ['Cadastros', 'Contas, categorias e as etapas dos outros módulos que alimentam o Financeiro.']
});
export const VISTA_PARCEIRO = /** @type {[string,string]} */ ([
  'Minhas comissões',
  'As comissões em que você é o beneficiário: previstas, liberadas e pagas.'
]);
export const PAPEIS = /** @type {Record<string,string>} */ ({
  empresa: 'Empresa',
  corretor: 'Corretor',
  captador: 'Captador',
  coordenador: 'Coordenador',
  imobiliaria: 'Imobiliária parceira',
  correspondente: 'Correspondente',
  cca: 'CCA',
  analista: 'Analista',
  indicador: 'Indicador',
  outro: 'Outro'
});
export const ORIGENS = /** @type {Record<string,string>} */ ({
  crm: 'Leads (Ganho)',
  comercial: 'Venda (Vendido)',
  repasse: 'Repasse',
  registro: 'Registro',
  manual: 'Manual'
});
export const BASES = /** @type {Record<string,string>} */ ({
  valor: 'Valor do negócio',
  valor_financiado: 'Valor financiado',
  comissao_empresa: 'Comissão da empresa'
});
export const LIBERACAO = /** @type {Record<string,string>} */ ({
  recebimento: 'Ao receber',
  venda: 'Na venda',
  assinatura: 'Na assinatura'
});
export const ST_COM = /** @type {Record<string,string>} */ ({
  prevista: 'Prevista',
  liberada: 'Liberada',
  paga: 'Paga',
  cancelada: 'Cancelada'
});
export const FORMAS = /** @type {Record<string,string>} */ ({
  pix: 'PIX',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  dinheiro: 'Dinheiro',
  cartao: 'Cartão',
  cheque: 'Cheque',
  outro: 'Outro'
});
export const TIPOS_CONTA = /** @type {Record<string,string>} */ ({
  banco: 'Conta bancária',
  caixa: 'Caixa',
  carteira: 'Carteira digital',
  aplicacao: 'Aplicação'
});
export const ERROS = /** @type {Record<string,string>} */ ({
  sem_permissao: 'Só o gestor (ou quem tem a permissão do Financeiro) pode fazer isso.',
  negocio_com_pagamento: 'Este negócio já tem pagamento: não dá para editar nem recalcular. Estorne antes.',
  negocio_nao_encontrado: 'Negócio não encontrado (ou já cancelado).',
  comissao_ja_paga: 'Isto desfaria uma comissão que já foi paga. Estorne o pagamento da comissão antes.',
  comissao_ja_liberada: 'Esta comissão já está liberada por inteiro.',
  comissao_invalida: 'Comissão inválida para esta ação.',
  lancamento_nao_aberto: 'Este lançamento não está mais em aberto. A tela foi atualizada.',
  lancamento_nao_pago: 'Este lançamento não está pago.',
  lancamento_nao_encontrado: 'Lançamento não encontrado.',
  lancamento_do_sistema: 'Lançamento gerado pelo sistema: cancele pelo negócio.',
  estorne_na_locacao: 'Esta receita vem da Locação: estorne a cobrança lá.',
  versao_desatualizada:
    'Outra pessoa mexeu neste lançamento agora. A tela foi atualizada; confira e tente de novo.',
  valor_invalido: 'Valor inválido.',
  data_invalida: 'Data inválida (não pode ser futura).',
  forma_invalida: 'Forma de pagamento inválida.',
  motivo_obrigatorio: 'Informe o motivo.',
  ja_tem_regras: 'Você já tem regras: as regras-modelo só entram quando não há nenhuma.',
  referencia_de_outro_cliente: 'Registro de outra empresa.',
  a1_fin_regra_coerente:
    'Confira a regra: "receber" é sempre da empresa; base "comissão da empresa" só para pagar; informe o percentual ou o valor fixo.',
  periodo_invalido: 'Período inválido (no máximo 3 anos).',
  dados_invalidos: 'Confira os dados informados.',
  ...ERROS_CARTEIRA,
  ...ERROS_CONCILIACAO,
  'row-level security': 'Sem permissão para gravar isto.'
});

export const G = {
  gestor: false,
  vista: 'painel',
  config: /** @type {any} */ ({}),
  contas: /** @type {any[]} */ ([]),
  categorias: /** @type {any[]} */ ([]),
  negocios: /** @type {any[]} */ ([]),
  participantes: /** @type {any[]} */ ([]),
  regras: /** @type {any[]} */ ([]),
  comissoes: /** @type {any[]} */ ([]),
  lancamentos: /** @type {any[]} */ ([]),
  parceiros: /** @type {any[]} */ ([]),
  etapas: /** @type {any[]} */ ([]),
  minhas: /** @type {any[]} */ ([]),
  // fase 2
  centros: /** @type {any[]} */ ([]),
  carteiras: /** @type {any[]} */ ([]),
  resumo: /** @type {Map<string, any>} */ (new Map()),
  // parcelas em aberto da carteira (null = não deu para ler)
  parcelasAbertas: /** @type {any[]|null} */ ([]),
  cartCfg: /** @type {any[]} */ ([]),
  empreendimentos: /** @type {any[]} */ ([]),
  extrato: /** @type {any[]} */ ([]),
  extratos: /** @type {any[]} */ ([]),
  filtro: /** @type {any} */ ({
    mes: hojeISO().slice(0, 7),
    status: 'todas',
    busca: '',
    direcao: 'pagar',
    cart: 'ativa',
    ext: 'pendente',
    contaExt: '',
    dreDe: '',
    dreAte: '',
    regime: 'caixa',
    centro: ''
  }),
  salvar: /** @type {null|(() => Promise<any>)} */ (null),
  ocupado: false
};
