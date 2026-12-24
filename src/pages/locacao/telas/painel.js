// @ts-check
// ─── Locação › Painel ────────────────────────────────────────────────────
// /locacao
import {
  G,
  atrasada,
  brl,
  data,
  dias,
  fimContrato,
  idContrato,
  pessoa,
  selo
} from '../../../modules/locacao/base.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { INDICE_NOME } from '../estado.js';
import { listaCobrancas } from './cobrancas.js';
import { indicesResumo, reajusteDoMes } from './contratos.js';

export function painel() {
  const hoje = hojeISO();
  const ativos = G.contratos.filter(c => c.status === 'ativo');
  const compAtual = hoje.slice(0, 7) + '-01';
  const doMes = G.cobrancas.filter(b => b.competencia === compAtual && b.status !== 'cancelada');
  const atrasadas = G.cobrancas.filter(atrasada);
  const em7 = G.cobrancas.filter(
    b => b.status === 'aberta' && b.vencimento >= hoje && dias(hoje, b.vencimento) <= 7
  );
  const repPend = G.repasses.filter(r => r.status === 'pendente');
  const vencendo = ativos.filter(c => {
    const d = dias(hoje, fimContrato(c));
    return d >= 0 && d <= 60;
  });
  const reajustes = ativos.filter(c => reajusteDoMes(c) === 'pendente');
  const kpi = (/** @type {string} */ r, /** @type {string} */ v, /** @type {string} */ d = '', tipo = '') =>
    `<div class="lc-kpi ${tipo}"><span>${esc(r)}</span><b>${esc(v)}</b>${d ? `<small>${esc(d)}</small>` : ''}</div>`;
  const recebido = doMes.filter(b => b.status === 'paga').reduce((s, b) => s + Number(b.valor_pago || 0), 0);
  const previsto = doMes.reduce((s, b) => s + Number(b.valor_total || 0), 0);
  return `<div class="lc-kpis">
      ${kpi('Contratos ativos', String(ativos.length), `${G.imoveis.filter(i => i.situacao === 'disponivel').length} imóvel(is) disponível(is)`)}
      ${kpi('Recebido no mês', brl(recebido), `de ${brl(previsto)} previstos`)}
      ${kpi('Em atraso', brl(atrasadas.reduce((s, b) => s + Number(b.valor_total), 0)), `${atrasadas.length} cobrança(s)`, atrasadas.length ? 'lc-kpi-alerta' : '')}
      ${kpi('Repasses a pagar', brl(repPend.reduce((s, r) => s + Number(r.valor_liquido), 0)), `${repPend.length} repasse(s)`)}
    </div>
    <div class="lc-grade">
      <section class="lc-bloco"><h3>Cobranças em atraso</h3>${listaCobrancas(atrasadas.slice(0, 8), 'Nenhuma cobrança em atraso.')}</section>
      <section class="lc-bloco"><h3>Vencem nos próximos 7 dias</h3>${listaCobrancas(em7.slice(0, 8), 'Nada vence nos próximos 7 dias.')}</section>
      <section class="lc-bloco"><h3>Repasses a pagar</h3>${
        repPend.length
          ? `<ul class="lc-lista">${repPend
              .slice()
              .sort((a, b) => String(a.previsto_para).localeCompare(String(b.previsto_para)))
              .slice(0, 8)
              .map(
                r =>
                  `<li><span>${esc((pessoa(r.proprietario_id) || {}).nome || '—')}<small>previsto ${esc(data(r.previsto_para))}</small></span><b>${esc(brl(r.valor_liquido))}</b></li>`
              )
              .join('')}</ul>`
          : '<p class="lc-vazio">Nenhum repasse pendente.</p>'
      }</section>
      <section class="lc-bloco"><h3>Contratos vencendo (60 dias) e reajustes do mês</h3>${
        vencendo.length || reajustes.length
          ? `<ul class="lc-lista">${vencendo
              .map(
                c =>
                  `<li><span>${esc((pessoa(c.inquilino_id) || {}).nome || '—')}<small>termina em ${esc(data(fimContrato(c)))}</small></span>${selo('alerta', 'Vencendo')}</li>`
              )
              .join('')}${reajustes
              .map(
                c =>
                  `<li><span>${esc((pessoa(c.inquilino_id) || {}).nome || '—')}<small>${esc(idContrato(c))} · reajuste ${esc(INDICE_NOME[c.indice_reajuste])} neste mês${c.reajuste_auto ? ' (automático)' : ''}</small></span><button class="lc-btn lc-btn-p" data-acao="lcReajustar" data-id="${esc(c.id)}">Reajustar</button></li>`
              )
              .join('')}</ul>`
          : '<p class="lc-vazio">Nenhum contrato vencendo e nenhum reajuste pendente neste mês.</p>'
      }</section>
    </div>
    <p class="lc-dica lc-indices">${indicesResumo()}</p>`;
}
