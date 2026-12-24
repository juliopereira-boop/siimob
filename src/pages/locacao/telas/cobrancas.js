// @ts-check
// ─── Locação › Cobranças ─────────────────────────────────────────────────
// /locacao/cobrancas
import {
  $,
  FORMAS,
  G,
  ROT_COB,
  abrirModal,
  aviso,
  brl,
  campo,
  contrato,
  data,
  dias,
  gravar,
  imovel,
  mes,
  nomeImovel,
  num,
  opcoes,
  pessoa,
  rpc,
  selo,
  stCobranca,
  tabela
} from '../../../modules/locacao/base.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcLancar: el => formLancamento(el.dataset.id || ''),
  lcBaixar: el => formBaixa(el.dataset.id || ''),
  lcBaixaPrevia: () => previaBaixa(),
  lcCancelar: el => formCancelar(el.dataset.id || '')
});

export function listaCobrancas(/** @type {any[]} */ l, /** @type {string} */ vazio) {
  if (!l.length) return `<p class="lc-vazio">${esc(vazio)}</p>`;
  return `<ul class="lc-lista">${l
    .map(b => {
      const c = contrato(b.contrato_id);
      return `<li><span>${esc((pessoa(c && c.inquilino_id) || {}).nome || '—')}<small>vence ${esc(data(b.vencimento))} · ${esc(nomeImovel(imovel(c && c.imovel_id)))}</small></span><b>${esc(brl(b.valor_total))}</b></li>`;
    })
    .join('')}</ul>`;
}

export function cobrancas() {
  const comp = `${G.filtro.competencia}-01`;
  const st = G.filtro.status;
  const l = G.cobrancas.filter(b => b.competencia === comp && (st === 'todas' || stCobranca(b) === st));
  const total = l.filter(b => b.status !== 'cancelada').reduce((s, b) => s + Number(b.valor_total), 0);
  const pago = l.filter(b => b.status === 'paga').reduce((s, b) => s + Number(b.valor_pago || 0), 0);
  return `<p class="lc-resumo">${esc(String(l.length))} cobrança(s) · previsto ${esc(brl(total))} · recebido ${esc(brl(pago))}</p>${tabela(
    ['Inquilino', 'Imóvel', 'Vencimento', 'Valor', 'Situação', 'Pagamento', ''],
    l.map(b => {
      const c = contrato(b.contrato_id);
      const s = stCobranca(b);
      const acoesB =
        b.status === 'aberta'
          ? `<button class="lc-btn lc-btn-p lc-btn-forte" data-acao="lcBaixar" data-id="${esc(b.id)}">Baixar</button>
             <button class="lc-btn lc-btn-p lc-perigo" data-acao="lcCancelar" data-id="${esc(b.id)}">Cancelar</button>`
          : b.status === 'paga'
            ? `<button class="lc-btn lc-btn-p" data-acao="lcEstornar" data-id="${esc(b.id)}">Estornar</button>`
            : '';
      return `<tr data-id="${esc(b.id)}">
        <td>${esc((pessoa(c && c.inquilino_id) || {}).nome || '—')}</td>
        <td>${esc(nomeImovel(imovel(c && c.imovel_id)))}</td>
        <td>${esc(data(b.vencimento))}</td>
        <td class="lc-num">${esc(brl(b.valor_total))}<small>${(b.itens || []).map((/** @type {any} */ i) => `${esc(i.descricao)} ${esc(brl(i.valor))}`).join(' · ')}</small></td>
        <td>${selo(s === 'paga' ? 'ok' : s === 'atrasada' ? 'erro' : s === 'aberta' ? 'info' : 'off', ROT_COB[s])}</td>
        <td>${b.status === 'paga' ? `${esc(data(b.pago_em))} · ${esc(brl(b.valor_pago))}<small>${esc(FORMAS[b.forma_pagamento] || '')}${Number(b.multa) || Number(b.juros) ? ` · multa ${esc(brl(b.multa))} + juros ${esc(brl(b.juros))}` : ''}</small>` : b.status === 'cancelada' ? `<small>${esc(b.observacao || '')}</small>` : ''}</td>
        <td class="lc-acoes">${acoesB}</td></tr>`;
    }),
    `Nenhuma cobrança para ${mes(G.filtro.competencia)} com este filtro. Use "Gerar cobranças" para criar as do mês.`
  )}`;
}
export const somaDias = (/** @type {string} */ iso, /** @type {number} */ n) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);

function formLancamento(/** @type {string} */ id) {
  const c = contrato(id);
  if (!c) return;
  const donos = G.donos.filter(d => d.imovel_id === c.imovel_id);
  abrirModal(
    'Lançar despesa ou crédito do proprietário',
    `<div class="lc-form">
      <label class="lc-largo">Descrição *<input id="ll-desc" maxlength="200" placeholder="Ex.: Conserto do chuveiro"></label>
      <label>Tipo<select id="ll-tipo">${opcoes({ despesa: 'Despesa (desconta do proprietário)', credito: 'Crédito (soma ao proprietário)' }, 'despesa')}</select></label>
      <label>Valor (R$) *<input id="ll-valor" inputmode="decimal"></label>
      <label class="lc-largo">De quem<select id="ll-dono"><option value="">Todos os proprietários, pela parte de cada um</option>${donos
        .map(
          d => `<option value="${esc(d.pessoa_id)}">${esc((pessoa(d.pessoa_id) || {}).nome || '—')}</option>`
        )
        .join('')}</select></label>
      <p class="lc-largo lc-dica">Entra no próximo repasse deste contrato (quando a próxima cobrança for baixada). Até lá ele aparece na ficha do contrato e em Repasses, e pode ser excluído.</p>
    </div>`,
    async () => {
      const desc = campo('ll-desc');
      const v = num(campo('ll-valor'));
      if (desc.length < 2) throw new Error('Informe a descrição.');
      if (!Number.isFinite(v) || v <= 0) throw new Error('Informe o valor.');
      await gravar(
        'a1_lc_lancamentos',
        {
          tenant_id: c.tenant_id,
          contrato_id: c.id,
          proprietario_id: campo('ll-dono') || null,
          descricao: desc,
          valor: campo('ll-tipo') === 'credito' ? -v : v
        },
        null
      );
      aviso('Lançamento registrado. Entra no próximo repasse. Veja em Repasses.');
    }
  );
}

function formBaixa(/** @type {string} */ id) {
  const b = G.cobrancas.find(x => x.id === id);
  if (!b) return;
  const c = contrato(b.contrato_id);
  abrirModal(
    'Baixar pagamento',
    `<div class="lc-form">
      <p class="lc-largo"><b>${esc((pessoa(c && c.inquilino_id) || {}).nome || '')}</b> · competência ${esc(mes(b.competencia))} · vencimento ${esc(data(b.vencimento))} · ${esc(brl(b.valor_total))}</p>
      <label>Pago em *<input type="date" id="lb-data" value="${esc(hojeISO())}" data-acao-change="lcBaixaPrevia"></label>
      <label>Forma<select id="lb-forma">${opcoes(FORMAS, 'pix')}</select></label>
      <label>Desconto (R$)<input id="lb-desc" inputmode="decimal" value="0" data-acao-input="lcBaixaPrevia"></label>
      <label class="lc-check"><input type="checkbox" id="lb-isentar" data-acao-change="lcBaixaPrevia"> Isentar multa e juros</label>
      <div class="lc-largo lc-previa" id="lb-previa" data-id="${esc(b.id)}"></div>
    </div>`,
    async () => {
      const desc = num(campo('lb-desc') || '0');
      if (!Number.isFinite(desc) || desc < 0) throw new Error('Desconto inválido.');
      const r = await rpc('a1_lc_baixar_cobranca', {
        p_cobranca: b.id,
        p_pago_em: campo('lb-data'),
        p_forma: campo('lb-forma'),
        p_versao: b.versao,
        p_desconto: desc,
        p_isentar_multa: /** @type {HTMLInputElement} */ ($('lb-isentar')).checked
      });
      aviso(`Pagamento de ${brl(r.valor_pago)} baixado. ${r.repasses || 0} repasse(s) gerado(s).`);
    },
    'Baixar'
  );
  previaBaixa();
}
/** A mesma conta do banco (a1_lc_baixar_cobranca), só para mostrar antes. */
function previaBaixa() {
  const el = document.getElementById('lb-previa');
  if (!el) return;
  const b = G.cobrancas.find(x => x.id === el.dataset.id);
  const c = b && contrato(b.contrato_id);
  if (!b || !c) return;
  const pago = campo('lb-data');
  const d = pago ? Math.max(0, dias(b.vencimento, pago)) : 0;
  const isentar = /** @type {HTMLInputElement} */ ($('lb-isentar')).checked;
  const multa = d > 0 && !isentar ? Math.round(Number(b.valor_total) * Number(c.multa_atraso_pct)) / 100 : 0;
  const juros =
    d > 0 && !isentar
      ? Math.round(((Number(b.valor_total) * Number(c.juros_mes_pct)) / 100 / 30) * d * 100) / 100
      : 0;
  const desc = num(campo('lb-desc') || '0') || 0;
  el.innerHTML = `<span>${d > 0 ? `${esc(String(d))} dia(s) de atraso · multa ${esc(brl(multa))} + juros ${esc(brl(juros))}` : 'Em dia: sem multa nem juros'}${desc ? ` · desconto ${esc(brl(desc))}` : ''}</span>
    <b>${esc(brl(Number(b.valor_total) + multa + juros - desc))}</b>`;
}

function formCancelar(/** @type {string} */ id) {
  const b = G.cobrancas.find(x => x.id === id);
  if (!b) return;
  abrirModal(
    'Cancelar cobrança',
    `<div class="lc-form"><label class="lc-largo">Motivo *<input id="lx-motivo" maxlength="300" placeholder="Ex.: carência negociada"></label>
      <p class="lc-largo lc-dica">A cobrança cancelada não gera repasse. Se precisar, gere de novo depois.</p></div>`,
    async () => {
      await rpc('a1_lc_cancelar_cobranca', {
        p_cobranca: b.id,
        p_versao: b.versao,
        p_motivo: campo('lx-motivo')
      });
      aviso('Cobrança cancelada.');
    },
    'Cancelar cobrança'
  );
}
