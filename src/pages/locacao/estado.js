// @ts-check
// ─── As vistas da Locação ────────────────────────────────────────────────
// Os endereços e os nomes de cada código.

export const VISTAS = /** @type {Record<string,[string,string]>} */ ({
  painel: ['Painel', 'Visão geral dos aluguéis administrados.'],
  contratos: ['Contratos', 'Contratos de locação: partes, prazo, valor, garantia e taxa de administração.'],
  cobrancas: [
    'Cobranças',
    'Cobrança mensal de cada inquilino. A baixa calcula multa e juros e gera o repasse.'
  ],
  repasses: ['Repasses', 'O que cada proprietário recebe: aluguel − taxa de administração − despesas.'],
  imoveis: ['Imóveis', 'Imóveis administrados e seus proprietários.'],
  pessoas: ['Pessoas', 'Proprietários, inquilinos e fiadores.'],
  vistorias: ['Vistorias', 'Vistoria de entrada, saída e periódica, com fotos, laudo e comparativo.']
});
export const INDICE_NOME = /** @type {Record<string,string>} */ ({
  IGPM: 'IGP-M',
  IPCA: 'IPCA',
  INPC: 'INPC',
  NENHUM: 'Sem reajuste'
});
