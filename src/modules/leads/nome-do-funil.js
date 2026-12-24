// ─── O nome dos funis de Leads ───────────────────────────────────────────
// O funil de uma etapa é o group_key dela. O quadro de Leads e o Editor de
// Workflow mostram o mesmo nome, por isso ele mora aqui.
const NOMES = {
  vendas: 'Vendas — Imóveis Prontos',
  lancamentos: 'Vendas — Lançamentos',
  locacao: 'Locação',
  geral: 'Funil'
};

/** Etapa sem group_key cai no funil 'geral'. */
export function chaveDoFunil(etapa) {
  return (etapa && etapa.group_key) || 'geral';
}

export function nomeDoFunil(chave) {
  return Object.prototype.hasOwnProperty.call(NOMES, chave) ? NOMES[chave] : chave;
}
