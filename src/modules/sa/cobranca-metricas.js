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

/**
 * Tudo o que a visão geral mostra.
 * @param {any[]} clientes @param {any[]} faturas @param {string} hoje 'AAAA-MM-DD'
 */
export function resumo(clientes, faturas, hoje) {
  const cl = Array.isArray(clientes) ? clientes : [];
  const fs = (Array.isArray(faturas) ? faturas : []).filter(f => f && !f.removida);
  const esteMes = mes(hoje);
  const esteAno = hoje.slice(0, 4);

  const ativos = cl.filter(c => ['em_dia', 'aviso', 'alerta', 'bloqueado'].includes(situacaoDe(c)));
  const mrr = Math.round(ativos.reduce((s, c) => s + v(c.assinatura.valor), 0) * 100) / 100;

  const pagas = fs.filter(ehPaga);
  const abertas = fs.filter(ehAberta);
  const vencidas = abertas.filter(f => String(f.vencimento) < hoje);
  const pagasMes = pagas.filter(f => mes(f.pago_em) === esteMes);
  const aReceberMes = abertas.filter(f => mes(f.vencimento) === esteMes && String(f.vencimento) >= hoje);
  const faturadoMes = fs.filter(f => mes(f.vencimento) === esteMes && !ESTORNO.includes(f.status));
  const recebidoAno = pagas.filter(f => String(f.pago_em || '').slice(0, 4) === esteAno);
  const clientesAtraso = new Set(vencidas.map(f => f.tenant_id));

  const meses = ultimosMeses(hoje, 12).map(m => {
    const fat = fs.filter(f => mes(f.vencimento) === m && !ESTORNO.includes(f.status));
    const rec = pagas.filter(f => mes(f.pago_em) === m);
    return {
      mes: m,
      faturado: soma(fat),
      recebido: soma(rec),
      liquido: soma(rec, 'valor_liquido'),
      faturas: fat.length,
      pagas: rec.length
    };
  });

  const recebidoMes = soma(pagasMes);
  const liquidoMes = soma(pagasMes, 'valor_liquido');
  return {
    hoje,
    mes: esteMes,
    mrr,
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
    recebidoMes,
    liquidoMes,
    taxasMes: Math.round((recebidoMes - liquidoMes) * 100) / 100,
    pagasMes: pagasMes.length,
    faturadoMes: soma(faturadoMes),
    aReceberMes: soma(aReceberMes),
    qtdAReceberMes: aReceberMes.length,
    emAtraso: soma(vencidas),
    qtdEmAtraso: vencidas.length,
    clientesEmAtraso: clientesAtraso.size,
    // Inadimplência: quanto do que venceu até hoje (nos últimos 12 meses) ficou sem pagar.
    inadimplencia: (() => {
      const desde = ultimosMeses(hoje, 12)[0] + '-01';
      const venceu = fs.filter(
        f => String(f.vencimento) < hoje && String(f.vencimento) >= desde && !ESTORNO.includes(f.status)
      );
      const total = soma(venceu);
      return total ? Math.round((soma(venceu.filter(ehAberta)) / total) * 1000) / 10 : 0;
    })(),
    recebidoAno: soma(recebidoAno),
    liquidoAno: soma(recebidoAno, 'valor_liquido'),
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
