// @ts-check
// ─── Locação › Repasses ──────────────────────────────────────────────────
// /locacao/repasses
import {
  G,
  abrirModal,
  aviso,
  brl,
  campo,
  contrato,
  data,
  imovel,
  mes,
  nomeImovel,
  pessoa,
  rpc,
  selo,
  tabela
} from '../../../modules/locacao/base.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { lancamentosPendentes } from './lancamentos.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcPagarRepasse: el => formPagarRepasse(el.dataset.id || '')
});

export function repasses() {
  const st = G.filtro.status;
  const l = G.repasses.filter(
    r => r.status !== 'cancelado' && (st === 'todas' || !['pendente', 'pago'].includes(st) || r.status === st)
  );
  const pend = l.filter(r => r.status === 'pendente').reduce((s, r) => s + Number(r.valor_liquido), 0);
  return `<p class="lc-resumo">${esc(String(l.length))} repasse(s) · a pagar ${esc(brl(pend))}</p>${tabela(
    [
      'Proprietário',
      'Imóvel',
      'Competência',
      'Aluguel',
      'Encargos',
      'Taxa adm.',
      'Despesas',
      'Líquido',
      'Situação',
      ''
    ],
    l.map(r => {
      const c = contrato(r.contrato_id);
      const b = G.cobrancas.find(x => x.id === r.cobranca_id);
      const p = pessoa(r.proprietario_id) || {};
      return `<tr data-id="${esc(r.id)}">
        <td>${esc(p.nome || '—')}<small>${esc(String(Number(r.percentual)))}%${p.pix ? ` · PIX ${esc(p.pix)}` : ''}</small></td>
        <td>${esc(nomeImovel(imovel(c && c.imovel_id)))}</td>
        <td>${esc(mes(b ? b.competencia : ''))}</td>
        <td class="lc-num">${esc(brl(r.aluguel))}</td>
        <td class="lc-num">${esc(brl(r.encargos))}</td>
        <td class="lc-num">− ${esc(brl(r.taxa_adm))}</td>
        <td class="lc-num">${Number(r.lancamentos) >= 0 ? '− ' : '+ '}${esc(brl(Math.abs(Number(r.lancamentos))))}</td>
        <td class="lc-num"><b>${esc(brl(r.valor_liquido))}</b></td>
        <td>${r.status === 'pago' ? selo('ok', `Pago ${data(r.pago_em)}`) : selo('info', `Previsto ${data(r.previsto_para)}`)}</td>
        <td class="lc-acoes">${r.status === 'pendente' ? `<button class="lc-btn lc-btn-p lc-btn-forte" data-acao="lcPagarRepasse" data-id="${esc(r.id)}">Marcar pago</button>` : ''}</td></tr>`;
    }),
    'Nenhum repasse. Eles nascem quando uma cobrança é baixada.'
  )}${st === 'pago' ? '' : lancamentosPendentes()}`;
}

function formPagarRepasse(/** @type {string} */ id) {
  const r = G.repasses.find(x => x.id === id);
  if (!r) return;
  const p = pessoa(r.proprietario_id) || {};
  abrirModal(
    'Marcar repasse como pago',
    `<div class="lc-form">
      <p class="lc-largo"><b>${esc(p.nome || '')}</b> · ${esc(brl(r.valor_liquido))}${p.pix ? `<br>PIX: ${esc(p.pix)}` : ''}${p.banco ? `<br>${esc(p.banco)}` : ''}</p>
      <label>Pago em *<input type="date" id="lr-data" value="${esc(hojeISO())}"></label>
    </div>`,
    async () => {
      await rpc('a1_lc_pagar_repasse', { p_repasse: r.id, p_pago_em: campo('lr-data') });
      aviso('Repasse marcado como pago.');
    },
    'Marcar pago'
  );
}
