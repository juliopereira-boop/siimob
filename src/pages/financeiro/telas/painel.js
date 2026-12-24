// @ts-check
// ─── Financeiro › Painel ─────────────────────────────────────────────────
// /financeiro
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { brl, data, idNeg, kpi, selo, somaDias, vencido } from '../base.js';
import { G, ORIGENS } from '../estado.js';

/** Saldo de cada conta: saldo inicial + o que entrou − o que saiu desde então. */
export function saldos() {
  return G.contas.map(c => {
    const mov = G.lancamentos
      .filter(l => l.status === 'pago' && l.conta_id === c.id && l.pago_em >= c.saldo_inicial_em)
      .reduce((s, l) => s + (l.tipo === 'receber' ? 1 : -1) * Number(l.valor_pago || 0), 0);
    return { ...c, saldo: Number(c.saldo_inicial || 0) + mov };
  });
}

export const somaSaldos = (/** @type {any[]} */ l) => l.reduce((s, c) => s + c.saldo, 0);
/** Quanto há em contas inativas, em centavos exatos (0,1 + 0,2 não vira "saldo"). */
export const emInativas = (/** @type {any[]} */ l) =>
  Math.round(somaSaldos(l.filter(c => !c.ativo)) * 100) / 100;

export function painel() {
  const hoje = hojeISO();
  const ym = hoje.slice(0, 7);
  const pagos = G.lancamentos.filter(l => l.status === 'pago' && String(l.pago_em).slice(0, 7) === ym);
  const entrou = pagos.filter(l => l.tipo === 'receber').reduce((s, l) => s + Number(l.valor_pago), 0);
  const saiu = pagos.filter(l => l.tipo === 'pagar').reduce((s, l) => s + Number(l.valor_pago), 0);
  const venc = (/** @type {string} */ t) => G.lancamentos.filter(l => l.tipo === t && vencido(l));
  const comPagar = G.lancamentos.filter(
    l => l.tipo === 'pagar' && l.origem === 'comissao' && l.status === 'aberto'
  );
  const negMes = G.negocios.filter(n => n.status === 'ativo' && String(n.data).slice(0, 7) === ym);
  const contas = saldos();
  const ativas = contas.filter(c => c.ativo);
  // Conta inativa não paga nada: o dinheiro que ficou nela aparece à parte.
  const parado = emInativas(contas);
  const prox = G.lancamentos
    .filter(l => l.status === 'aberto' && l.vencimento >= hoje && l.vencimento <= somaDias(hoje, 7))
    .slice(0, 8);
  const porPessoa = new Map();
  comPagar.forEach(l =>
    porPessoa.set(l.pessoa || '—', (porPessoa.get(l.pessoa || '—') || 0) + Number(l.valor))
  );
  const ranking = [...porPessoa.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const setup = !G.regras.length
    ? `<div class="lc-previa fn-aviso"><span>Nenhuma regra de comissão ainda: os negócios entram, mas sem comissão. Comece pelas regras-modelo do seu tipo de empresa e ajuste os percentuais.</span>
        <button type="button" class="lc-btn lc-btn-forte" data-acao="fnRegrasModelo">Usar regras-modelo</button></div>`
    : '';
  return `${setup}<div class="lc-kpis">
      ${kpi(
        'Saldo em contas',
        brl(somaSaldos(ativas)),
        `${ativas.length} conta(s) ativa(s)${parado ? ` · mais ${brl(parado)} em conta inativa` : ''}`
      )}
      ${kpi('Entrou no mês', brl(entrou), `saiu ${brl(saiu)} · resultado ${brl(entrou - saiu)}`)}
      ${kpi('Vencido a receber', brl(venc('receber').reduce((s, l) => s + Number(l.valor), 0)), `${venc('receber').length} conta(s)`, venc('receber').length ? 'lc-kpi-alerta' : '')}
      ${kpi('Comissões a pagar', brl(comPagar.reduce((s, l) => s + Number(l.valor), 0)), `${negMes.length} negócio(s) no mês · ${brl(negMes.reduce((s, n) => s + Number(n.valor), 0))}`)}
    </div>
    <div class="lc-grade">
      <section class="lc-bloco"><h3>Vence nos próximos 7 dias</h3>${
        prox.length
          ? `<ul class="lc-lista">${prox
              .map(
                l =>
                  `<li><span>${esc(l.descricao)}<small>${l.tipo === 'receber' ? 'a receber' : 'a pagar'} · ${esc(data(l.vencimento))}</small></span><b class="${l.tipo === 'pagar' ? 'fn-saida' : 'fn-entrada'}">${esc(brl(l.valor))}</b></li>`
              )
              .join('')}</ul>`
          : '<p class="lc-vazio">Nada vence nos próximos 7 dias.</p>'
      }</section>
      <section class="lc-bloco"><h3>Comissões a pagar por pessoa</h3>${
        ranking.length
          ? `<ul class="lc-lista">${ranking.map(([p, v]) => `<li><span>${esc(p)}</span><b>${esc(brl(v))}</b></li>`).join('')}</ul>`
          : '<p class="lc-vazio">Nenhuma comissão liberada a pagar.</p>'
      }</section>
      <section class="lc-bloco"><h3>Vencido a pagar</h3>${
        venc('pagar').length
          ? `<ul class="lc-lista">${venc('pagar')
              .slice(0, 8)
              .map(
                l =>
                  `<li><span>${esc(l.descricao)}<small>venceu ${esc(data(l.vencimento))}</small></span><b class="fn-saida">${esc(brl(l.valor))}</b></li>`
              )
              .join('')}</ul>`
          : '<p class="lc-vazio">Nada vencido a pagar.</p>'
      }</section>
      <section class="lc-bloco"><h3>Últimos negócios</h3>${
        G.negocios.length
          ? `<ul class="lc-lista">${G.negocios
              .slice(0, 8)
              .map(
                n =>
                  `<li><span>${esc(idNeg(n))} · ${esc(n.descricao || n.cliente_nome || '')}<small>${esc(ORIGENS[n.origem] || n.origem)} · ${esc(data(n.data))}</small></span>${n.status === 'cancelado' ? selo('off', 'Cancelado') : `<b>${esc(brl(n.valor))}</b>`}</li>`
              )
              .join('')}</ul>`
          : '<p class="lc-vazio">Nenhum negócio ainda. Eles nascem quando um lead entra no Ganho, uma venda vira Vendido ou um processo chega na etapa configurada.</p>'
      }</section>
    </div>`;
}
