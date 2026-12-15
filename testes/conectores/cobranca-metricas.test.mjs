// Superadmin › Financeiro: as contas da visão geral, do extrato e do CSV.
//   src/modules/sa/cobranca-metricas.js
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resumo,
  ultimosMeses,
  situacaoFatura,
  filtrarFaturas,
  csvFaturas,
  hojeBr,
  situacaoDe
} from '../../src/modules/sa/cobranca-metricas.js';

const HOJE = '2026-12-15';
const cli = (id, a) => ({ tenant_id: id, nome: id, assinatura: a });
const CLIENTES = [
  cli('a', { ativa: true, isento: false, valor: 1000, situacao: 'em_dia' }),
  cli('b', { ativa: true, isento: false, valor: 500, situacao: 'bloqueado' }),
  cli('c', { ativa: true, isento: true, valor: 900, situacao: 'em_dia' }),
  cli('d', { ativa: false, valor: 700 }),
  cli('e', null)
];
const fat = (t, venc, status, o = {}) => ({
  tenant_id: t,
  asaas_id: `${t}-${venc}-${status}`,
  valor: 100,
  vencimento: venc,
  status,
  ...o
});
const FATURAS = [
  fat('a', '2026-12-10', 'RECEIVED', { pago_em: '2026-12-11', valor: 1000, valor_liquido: 998 }),
  fat('a', '2026-11-10', 'CONFIRMED', { pago_em: '2026-11-10', valor: 1000, valor_liquido: 998 }),
  fat('a', '2025-12-10', 'RECEIVED', { pago_em: '2025-12-10', valor: 1000, valor_liquido: 998 }),
  fat('b', '2026-12-01', 'OVERDUE', { valor: 500 }),
  fat('b', '2026-11-01', 'PENDING', { valor: 500 }),
  fat('b', '2026-12-20', 'PENDING', { valor: 500 }),
  fat('b', '2026-12-05', 'OVERDUE', { valor: 999, removida: true }),
  fat('a', '2026-12-02', 'REFUNDED', { valor: 300, pago_em: '2026-12-02' })
];

test('hoje em Brasília e os 12 meses até ele', () => {
  assert.equal(hojeBr(Date.parse('2026-12-16T02:00:00Z')), '2026-12-15');
  const m = ultimosMeses(HOJE, 12);
  assert.equal(m.length, 12);
  assert.equal(m[0], '2026-01');
  assert.equal(m[11], '2026-12');
  assert.deepEqual(ultimosMeses('2026-02-10', 3), ['2025-12', '2026-01', '2026-02']);
});

test('situação do cliente: desligada, isento, a da régua', () => {
  assert.deepEqual(CLIENTES.map(situacaoDe), ['em_dia', 'bloqueado', 'isento', 'desligada', 'desligada']);
});

test('MRR só de quem paga: ligado e não isento', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  assert.equal(r.mrr, 1500);
  assert.equal(r.arr, 18000);
  assert.equal(r.ativas, 2);
  assert.equal(r.ticket, 750);
  assert.deepEqual(
    {
      em_dia: r.contagem.em_dia,
      bloqueado: r.contagem.bloqueado,
      isento: r.contagem.isento,
      desligada: r.contagem.desligada
    },
    { em_dia: 1, bloqueado: 1, isento: 1, desligada: 2 }
  );
});

test('recebido no mês e no ano: pagas pela data do pagamento, líquido e taxas', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  assert.equal(r.recebidoMes, 1000);
  assert.equal(r.liquidoMes, 998);
  assert.equal(r.taxasMes, 2);
  assert.equal(r.pagasMes, 1);
  assert.equal(r.recebidoAno, 2000, 'a de 2025 fica fora');
});

test('em atraso, a receber e inadimplência; removida e estorno não contam', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  assert.equal(r.emAtraso, 1000, 'duas vencidas de 500; a removida de 999 fica fora');
  assert.equal(r.qtdEmAtraso, 2);
  assert.equal(r.clientesEmAtraso, 1);
  assert.equal(r.aReceberMes, 500, 'só a do dia 20, ainda no prazo');
  // Venceu até hoje nos 12 meses (sem estorno): 1000 + 1000 + 500 + 500 = 3000; aberto 1000.
  assert.equal(r.inadimplencia, 33.3);
});

test('receita mensal: faturado pelo vencimento, recebido pelo pagamento', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  const dez = r.meses.find(m => m.mes === '2026-12');
  const nov = r.meses.find(m => m.mes === '2026-11');
  assert.deepEqual([dez.faturado, dez.recebido, dez.liquido], [2000, 1000, 998]);
  assert.deepEqual([nov.faturado, nov.recebido], [1500, 1000]);
  assert.equal(r.meses.length, 12);
});

test('sem nada: tudo zero, sem dividir por zero', () => {
  const r = resumo([], [], HOJE);
  assert.equal(r.mrr, 0);
  assert.equal(r.ticket, 0);
  assert.equal(r.inadimplencia, 0);
  assert.equal(
    r.meses.every(m => m.faturado === 0 && m.recebido === 0),
    true
  );
});

test('situação da fatura e filtros do extrato', () => {
  assert.equal(situacaoFatura(fat('x', '2026-12-01', 'PENDING'), HOJE), 'vencida');
  assert.equal(situacaoFatura(fat('x', '2026-12-20', 'PENDING'), HOJE), 'aberta');
  assert.equal(situacaoFatura(fat('x', '2026-12-20', 'PENDING', { removida: true }), HOJE), 'removida');
  assert.equal(situacaoFatura(fat('x', '2026-12-20', 'REFUND_IN_PROGRESS'), HOJE), 'estornada');
  assert.equal(filtrarFaturas(FATURAS, { tenant: 'b' }, HOJE).length, 4);
  assert.equal(filtrarFaturas(FATURAS, { situacao: 'vencida' }, HOJE).length, 2);
  assert.equal(filtrarFaturas(FATURAS, { mes: '2026-11' }, HOJE).length, 2);
});

test('CSV: separador ;, decimal com vírgula, BOM e fórmula vira texto', () => {
  const csv = csvFaturas(
    [
      fat('a', '2026-12-10', 'RECEIVED', {
        valor: 1234.5,
        valor_liquido: 1232.51,
        pago_em: '2026-12-11',
        forma: 'PIX'
      })
    ],
    { a: '=HYPERLINK("x")' },
    HOJE
  );
  assert.equal(csv.charCodeAt(0), 0xfeff);
  const [cab, linha] = csv.slice(1).split('\r\n');
  assert.match(cab, /^"Cliente";"Referente";"Vencimento";"Valor"/);
  assert.match(linha, /^"'=HYPERLINK\(""x""\)";"Mensalidade";"2026-12-10";1234,50;1232,51;"paga";"PIX"/);
});
