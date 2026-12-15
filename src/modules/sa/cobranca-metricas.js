// ─── Superadmin › Financeiro: os números da cobrança dos clientes ────────────
//
// Contas puras (sem tela, sem rede) sobre o que o banco já tem:
//   - clientes: a lista de a1_cob_sa_lista() (assinatura de cada cliente);
//   - faturas:  as linhas de a1_cob_faturas (espelho das cobranças do Asaas).
// O que conta como pago e como em aberto é o mesmo da régua no banco
// (database/migrations/2026-12-15_cobranca_asaas.sql): só PENDING e OVERDUE
// são "em aberto"; cobrança removida não entra em conta nenhuma.

export const PAGO = ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH', 'DUNNING_RECEIVED'];
export const ABERTO = ['PENDING', 'OVERDUE'];
export const ESTORNO = ['REFUNDED', 'REFUND_REQUESTED', 'REFUND_IN_PROGRESS'];

export const ehPaga = f => !!f && !f.removida && PAGO.includes(f.status);
export const ehAberta = f => !!f && !f.removida && ABERTO.includes(f.status);
const v = x => Number(x || 0);
const soma = (lista, campo = 'valor') => Math.round(lista.reduce((s, f) => s + v(f[campo]), 0) * 100) / 100;
const mes = iso => String(iso || '').slice(0, 7);

/** Hoje em Brasília (UTC-3, sem horário de verão desde 2019), 'AAAA-MM-DD'. */
export const hojeBr = (agora = Date.now()) => new Date(agora - 3 * 3600 * 1000).toISOString().slice(0, 10);

/** Os últimos n meses até o mês de `hoje`, do mais antigo ao atual: ['2026-01', ...]. */
export function ultimosMeses(hoje, n = 12) {
  const [a, m] = hoje.split('-').map(Number);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    out.push(d.toISOString().slice(0, 7));
  }
  return out;
}

/** Situação comercial de um cliente na lista. */
export function situacaoDe(c) {
  const a = c && c.assinatura;
  if (!a || !a.ativa) return 'desligada';
  if (a.isento) return 'isento';
  return a.situacao || 'em_dia';
}

/** Meses de `de` a `ate` (inclusive), 'AAAA-MM'. Limite de 60 meses. */
export function mesesEntre(de, ate) {
  const out = [];
  if (!/^\d{4}-\d{2}$/.test(de) || !/^\d{4}-\d{2}$/.test(ate) || de > ate) return out;
  let [a, m] = de.split('-').map(Number);
  while (out.length < 60) {
    const k = `${a}-${String(m).padStart(2, '0')}`;
    out.push(k);
    if (k === ate) break;
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return out;
}

/** Atalhos do filtro de período. */
export const PERIODOS = [
  ['mes', 'Este mês'],
  ['mes_passado', 'Mês passado'],
  ['3m', 'Últimos 3 meses'],
  ['6m', 'Últimos 6 meses'],
  ['12m', 'Últimos 12 meses'],
  ['ano', 'Este ano'],
  ['ano_passado', 'Ano passado'],
  ['personalizado', 'Escolher meses']
];

/** { de, ate } ('AAAA-MM') de um atalho. */
export function periodoDoAtalho(k, hoje) {
  const atual = mes(hoje);
  const ano = hoje.slice(0, 4);
  const ult = n => ultimosMeses(hoje, n);
  switch (k) {
    case 'mes_passado': {
      const p = ult(2)[0];
      return { de: p, ate: p };
    }
    case '3m':
      return { de: ult(3)[0], ate: atual };
    case '6m':
      return { de: ult(6)[0], ate: atual };
    case '12m':
      return { de: ult(12)[0], ate: atual };
    case 'ano':
      return { de: `${ano}-01`, ate: atual };
    case 'ano_passado':
      return { de: `${Number(ano) - 1}-01`, ate: `${Number(ano) - 1}-12` };
    default:
      return { de: atual, ate: atual };
  }
}

/**
 * Receita líquida mensal esperada: o valor de cada assinatura ativa vezes a
 * proporção líquida da última fatura dela (o Asaas informa o líquido já na
 * criação da cobrança). Sem nenhuma fatura com líquido: null (não inventa).
 */
export function mrrLiquido(ativos, faturas) {
  const porCliente = {};
  for (const f of faturas) {
    if (f.removida || f.avulsa || !(v(f.valor) > 0) || f.valor_liquido == null) continue;
    const atual = porCliente[f.tenant_id];
    if (!atual || String(f.vencimento) > String(atual.vencimento)) porCliente[f.tenant_id] = f;
  }
  const conhecidas = Object.values(porCliente);
  if (!conhecidas.length) return null;
  const media = soma(conhecidas, 'valor_liquido') / soma(conhecidas);
  let total = 0;
  for (const c of ativos) {
    const f = porCliente[c.tenant_id];
    const valor = v(c.assinatura.valor);
    total += f
      ? v(f.valor) === valor
        ? v(f.valor_liquido)
        : (valor * v(f.valor_liquido)) / v(f.valor)
      : valor * media;
  }
  return Math.round(total * 100) / 100;
}

/**
 * Tudo o que a visão geral mostra.
 *   Período (filtro): recebido, líquido, taxas, faturado, a receber,
 *   inadimplência e o gráfico. Agora (sem filtro): MRR, assinaturas e atraso.
 * @param {any[]} clientes @param {any[]} faturas @param {string} hoje 'AAAA-MM-DD'
 * @param {{de:string, ate:string}} [periodo] meses 'AAAA-MM' (padrão: este mês)
 */
export function resumo(clientes, faturas, hoje, periodo) {
  const cl = Array.isArray(clientes) ? clientes : [];
  const fs = (Array.isArray(faturas) ? faturas : []).filter(f => f && !f.removida);
  const per = periodo && mesesEntre(periodo.de, periodo.ate).length ? periodo : periodoDoAtalho('mes', hoje);
  const mesesPer = mesesEntre(per.de, per.ate);
  const noPer = iso => {
    const m = mes(iso);
    return m >= per.de && m <= per.ate;
  };

  const ativos = cl.filter(c => ['em_dia', 'aviso', 'alerta', 'bloqueado'].includes(situacaoDe(c)));
  const mrr = Math.round(ativos.reduce((s, c) => s + v(c.assinatura.valor), 0) * 100) / 100;

  const pagas = fs.filter(ehPaga);
  const abertas = fs.filter(ehAberta);
  const vencidas = abertas.filter(f => String(f.vencimento) < hoje);
  const pagasPer = pagas.filter(f => noPer(f.pago_em));
  const aReceberPer = abertas.filter(f => noPer(f.vencimento) && String(f.vencimento) >= hoje);
  const faturadoPer = fs.filter(f => noPer(f.vencimento) && !ESTORNO.includes(f.status));
  const venceuPer = faturadoPer.filter(f => String(f.vencimento) < hoje);
  const clientesAtraso = new Set(vencidas.map(f => f.tenant_id));

  // Gráfico: os meses do período; com um mês só, os 12 meses até ele (e ele em foco).
  const janela = mesesPer.length >= 2 ? mesesPer : ultimosMeses(per.ate + '-01', 12);
  const meses = janela.map(m => {
    const fat = fs.filter(f => mes(f.vencimento) === m && !ESTORNO.includes(f.status));
    const rec = pagas.filter(f => mes(f.pago_em) === m);
    return {
      mes: m,
      faturado: soma(fat),
      recebido: soma(rec),
      liquido: soma(rec, 'valor_liquido'),
      faturas: fat.length,
      pagas: rec.length,
      noPeriodo: m >= per.de && m <= per.ate
    };
  });

  const recebido = soma(pagasPer);
  const liquido = soma(pagasPer, 'valor_liquido');
  const totalVenceu = soma(venceuPer);
  return {
    hoje,
    periodo: { de: per.de, ate: per.ate, meses: mesesPer.length },
    mrr,
    mrrLiquido: mrrLiquido(ativos, fs),
    arr: Math.round(mrr * 12 * 100) / 100,
    ativas: ativos.length,
    ticket: ativos.length ? Math.round((mrr / ativos.length) * 100) / 100 : 0,
    contagem: {
      total: cl.length,
      ativas: ativos.length,
      em_dia: cl.filter(c => situacaoDe(c) === 'em_dia').length,
      aviso: cl.filter(c => situacaoDe(c) === 'aviso').length,
      alerta: cl.filter(c => situacaoDe(c) === 'alerta').length,
      bloqueado: cl.filter(c => situacaoDe(c) === 'bloqueado').length,
      isento: cl.filter(c => situacaoDe(c) === 'isento').length,
      desligada: cl.filter(c => situacaoDe(c) === 'desligada').length
    },
    recebido,
    liquido,
    taxas: Math.round((recebido - liquido) * 100) / 100,
    pagas: pagasPer.length,
    faturado: soma(faturadoPer),
    qtdFaturado: faturadoPer.length,
    aReceber: soma(aReceberPer),
    qtdAReceber: aReceberPer.length,
    emAtraso: soma(vencidas),
    qtdEmAtraso: vencidas.length,
    clientesEmAtraso: clientesAtraso.size,
    // Do que venceu no período (até hoje), quanto ficou sem pagar.
    inadimplencia: totalVenceu ? Math.round((soma(venceuPer.filter(ehAberta)) / totalVenceu) * 1000) / 10 : 0,
    meses
  };
}

/** Filtra o extrato de faturas. `filtro`: { mes:'AAAA-MM'|'', situacao:'', tenant:'' } */
export function filtrarFaturas(faturas, filtro, hoje) {
  const f0 = filtro || {};
  return (Array.isArray(faturas) ? faturas : []).filter(f => {
    if (f0.tenant && f.tenant_id !== f0.tenant) return false;
    if (f0.mes && mes(f.pago_em || f.vencimento) !== f0.mes && mes(f.vencimento) !== f0.mes) return false;
    if (!f0.situacao) return true;
    return situacaoFatura(f, hoje) === f0.situacao;
  });
}

/** paga | aberta | vencida | estornada | removida | outra */
export function situacaoFatura(f, hoje) {
  if (f.removida) return 'removida';
  if (PAGO.includes(f.status)) return 'paga';
  if (ESTORNO.includes(f.status)) return 'estornada';
  if (ABERTO.includes(f.status)) return String(f.vencimento) < hoje ? 'vencida' : 'aberta';
  return 'outra';
}

/** CSV (separador ;, decimal com vírgula, como o Excel brasileiro abre). */
export function csvFaturas(faturas, nomes, hoje) {
  const q = s => {
    const t = String(s == null ? '' : s);
    // Fórmula no começo vira texto no Excel (injeção de CSV).
    const seguro = /^[=+\-@\t\r]/.test(t) ? "'" + t : t;
    return '"' + seguro.replace(/"/g, '""') + '"';
  };
  const n = x => (x == null || x === '' ? '' : Number(x).toFixed(2).replace('.', ','));
  const linhas = [
    ['Cliente', 'Referente', 'Vencimento', 'Valor', 'Líquido', 'Situação', 'Forma', 'Pago em', 'Id Asaas']
      .map(q)
      .join(';')
  ];
  for (const f of faturas) {
    linhas.push(
      [
        q(nomes[f.tenant_id] || f.tenant_id),
        q(f.avulsa ? f.descricao || 'Avulsa' : 'Mensalidade'),
        q(f.vencimento || ''),
        n(f.valor),
        n(f.valor_liquido),
        q(situacaoFatura(f, hoje)),
        q(f.forma || ''),
        q(f.pago_em || ''),
        q(f.asaas_id || '')
      ].join(';')
    );
  }
  return '﻿' + linhas.join('\r\n');
}
