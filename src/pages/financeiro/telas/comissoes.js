// @ts-check
// ─── Financeiro › Comissões ──────────────────────────────────────────────
// /financeiro/comissoes, e a visão do corretor.
import { esc } from '../../../shared/utils/texto.js';
import { brl, data, idNeg, kpi, negocio, pct, seloCom, tabela } from '../base.js';
import { G, LIBERACAO, PAPEIS, ST_COM } from '../estado.js';

export function comissoes() {
  const q = G.filtro.busca;
  const st = G.filtro.status;
  const l = G.comissoes.filter(c => {
    if (c.direcao !== G.filtro.direcao) return false;
    if (ST_COM[st] && c.status !== st) return false;
    if (!q) return true;
    return `${c.beneficiario} ${idNeg(negocio(c.negocio_id))}`.toLowerCase().includes(q);
  });
  const soma = (/** @type {string} */ k) => l.reduce((s, c) => s + Number(c[k] || 0), 0);
  return `<p class="lc-resumo">${esc(String(l.length))} comissão(ões) · total ${esc(brl(soma('valor')))} · liberado ${esc(brl(soma('valor_liberado')))} · pago ${esc(brl(soma('valor_pago')))}</p>${tabela(
    [
      'Beneficiário',
      'Papel',
      'Negócio',
      'Regra',
      'Base',
      'Valor',
      'Liberação',
      'Liberado / pago',
      'Situação',
      ''
    ],
    l.map(c => {
      const n = negocio(c.negocio_id);
      const pode =
        c.direcao === 'pagar' && c.status !== 'cancelada' && Number(c.valor_liberado) < Number(c.valor);
      return `<tr data-id="${esc(c.id)}">
        <td>${esc(c.beneficiario)}</td>
        <td>${esc(PAPEIS[c.papel] || c.papel)}</td>
        <td class="lc-mono">${esc(idNeg(n))}<small>${esc((n && (n.descricao || n.cliente_nome)) || '')}</small></td>
        <td>${esc(c.regra_nome || '—')}</td>
        <td class="lc-num">${esc(brl(c.base_valor))}${c.percentual != null ? `<small>× ${esc(pct(c.percentual))}${Number(c.imposto_pct) ? ` · −${esc(pct(c.imposto_pct))} imposto` : ''}</small>` : '<small>valor fixo</small>'}</td>
        <td class="lc-num"><b>${esc(brl(c.valor))}</b></td>
        <td>${esc(LIBERACAO[c.liberacao] || c.liberacao)}</td>
        <td class="lc-num">${esc(brl(c.valor_liberado))}<small>pago ${esc(brl(c.valor_pago))}</small></td>
        <td>${seloCom(c)}</td>
        <td class="lc-acoes">${pode ? `<button class="lc-btn lc-btn-p" data-acao="fnLiberar" data-id="${esc(c.id)}">Liberar agora</button>` : ''}</td></tr>`;
    }),
    G.regras.length
      ? 'Nenhuma comissão com este filtro.'
      : 'Nenhuma comissão. Cadastre as regras de comissão (ou use as regras-modelo) para os negócios gerarem comissão.'
  )}`;
}

export function minhas() {
  const l = G.minhas || [];
  const soma = (/** @type {(c:any)=>boolean} */ f, /** @type {string} */ k) =>
    l.filter(f).reduce((s, c) => s + Number(c[k] || 0), 0);
  const ativas = (/** @type {any} */ c) => c.status !== 'cancelada';
  return `<div class="lc-kpis">
      ${kpi('Previsto', brl(soma(ativas, 'valor') - soma(ativas, 'valor_liberado')), 'ainda não liberado')}
      ${kpi('Liberado a receber', brl(soma(ativas, 'valor_liberado') - soma(ativas, 'valor_pago')), 'a empresa já pode pagar')}
      ${kpi('Recebido', brl(soma(ativas, 'valor_pago')), `${l.filter(c => c.status === 'paga').length} comissão(ões) paga(s)`)}
      ${kpi('Negócios', String(new Set(l.map(c => c.negocio)).size), 'em que você participa')}
    </div>
    ${tabela(
      ['Negócio', 'Data', 'Papel', 'Regra', 'Base', 'Valor', 'Liberação', 'Liberado / pago', 'Situação'],
      l.map(
        c => `<tr><td class="lc-mono">${esc(c.negocio)}<small>${esc(c.descricao || '')}</small></td><td>${esc(data(c.data))}</td>
          <td>${esc(PAPEIS[c.papel] || c.papel)}</td><td>${esc(c.regra || '—')}</td>
          <td class="lc-num">${esc(brl(c.base_valor))}${c.percentual != null ? `<small>× ${esc(pct(c.percentual))}</small>` : ''}</td>
          <td class="lc-num"><b>${esc(brl(c.valor))}</b></td><td>${esc(LIBERACAO[c.liberacao] || c.liberacao)}</td>
          <td class="lc-num">${esc(brl(c.valor_liberado))}<small>pago ${esc(brl(c.valor_pago))}</small></td><td>${seloCom(c)}</td></tr>`
      ),
      'Você ainda não tem comissões registradas.'
    )}`;
}
