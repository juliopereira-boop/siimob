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
  situacaoDe,
  mesesEntre,
  periodoDoAtalho,
  mrrLiquido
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

test('recebido, líquido e taxas no período, pela data do pagamento', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  assert.deepEqual(r.periodo, { de: '2026-12', ate: '2026-12', meses: 1 }, 'padrão: este mês');
  assert.equal(r.recebido, 1000);
  assert.equal(r.liquido, 998);
  assert.equal(r.taxas, 2);
  assert.equal(r.pagas, 1);
  const ano = resumo(CLIENTES, FATURAS, HOJE, periodoDoAtalho('ano', HOJE));
  assert.equal(ano.recebido, 2000, 'a de 2025 fica fora');
  assert.equal(ano.liquido, 1996);
  const passado = resumo(CLIENTES, FATURAS, HOJE, periodoDoAtalho('ano_passado', HOJE));
  assert.equal(passado.recebido, 1000);
  const escolhido = resumo(CLIENTES, FATURAS, HOJE, { de: '2026-11', ate: '2026-11' });
  assert.deepEqual([escolhido.recebido, escolhido.liquido, escolhido.faturado], [1000, 998, 1500]);
});

test('período inválido volta para este mês', () => {
  assert.equal(resumo(CLIENTES, FATURAS, HOJE, { de: '2026-12', ate: '2026-01' }).periodo.de, '2026-12');
  assert.equal(resumo(CLIENTES, FATURAS, HOJE, { de: 'x', ate: 'y' }).periodo.meses, 1);
});

test('atalhos e meses do período', () => {
  assert.deepEqual(periodoDoAtalho('mes_passado', HOJE), { de: '2026-11', ate: '2026-11' });
  assert.deepEqual(periodoDoAtalho('3m', HOJE), { de: '2026-10', ate: '2026-12' });
  assert.deepEqual(periodoDoAtalho('12m', HOJE), { de: '2026-01', ate: '2026-12' });
  assert.deepEqual(periodoDoAtalho('ano_passado', HOJE), { de: '2025-01', ate: '2025-12' });
  assert.deepEqual(periodoDoAtalho('mes', '2026-01-05'), { de: '2026-01', ate: '2026-01' });
  assert.deepEqual(mesesEntre('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(mesesEntre('2026-02', '2026-01'), []);
});

test('receita líquida mensal: pela última fatura de cada assinatura, sem inventar', () => {
  const ativos = [cli('a', { valor: 10 }), cli('b', { valor: 20 })];
  const fs = [
    fat('a', '2026-11-15', 'RECEIVED', { valor: 10, valor_liquido: 8.5 }),
    fat('a', '2026-12-15', 'PENDING', { valor: 10, valor_liquido: 8.92 }),
    fat('b', '2026-12-15', 'PENDING', { valor: 10, valor_liquido: 8.92 })
  ];
  // a: última fatura com o mesmo valor (8,92); b: valor mudou para 20, proporção 0,892.
  assert.equal(mrrLiquido(ativos, fs), 26.76);
  assert.equal(mrrLiquido(ativos, []), null);
  // Sem fatura própria, usa a proporção média das conhecidas.
  assert.equal(mrrLiquido([cli('c', { valor: 100 })], fs), 89.2);
});

test('receita mensal: faturado pelo vencimento, recebido pelo pagamento', () => {
  const r = resumo(CLIENTES, FATURAS, HOJE);
  assert.equal(r.meses.length, 12, 'um mês só: os 12 meses até ele');
  assert.deepEqual(
    r.meses.filter(m => m.noPeriodo).map(m => m.mes),
    ['2026-12']
  );
  assert.equal(resumo(CLIENTES, FATURAS, HOJE, periodoDoAtalho('3m', HOJE)).meses.length, 3);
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
