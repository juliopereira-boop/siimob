// ─── Repasse › Processo › Valores ────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { brNum, fmtNum, toast, v } from '../../base.js';
import { G } from '../../estado.js';
import { renderDashboard } from '../dashboard.js';
import { renderKanban } from '../quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  recalcValores: () => recalcValores(),
  saveValores: () => saveValores()
});

export function renderModalValores() {
  const vr = G.editingCaseData?.payload?.valores || {};
  const f = (id, label, val, hint) =>
    `<div class="form-group"><label>${label}</label><input id="${id}" value="${esc(val || '')}" placeholder="0,00" data-acao-input="recalcValores">${hint ? `<div style="font-size:.62rem;color:var(--t3);margin-top:.15rem">${hint}</div>` : ''}</div>`;
  const ro = (id, label, hint) =>
    `<div class="form-group"><label>${label}</label><input id="${id}" value="" readonly style="background:var(--bg);font-weight:700;color:var(--t2)">${hint ? `<div style="font-size:.62rem;color:var(--t3);margin-top:.15rem">${hint}</div>` : ''}</div>`;
  document.getElementById('mc-body').innerHTML = `
    <div class="form-section-title">Valores de Repasse</div>
    <div class="form-grid">
      ${f('vr-previsto', 'Valor Previsto', vr.valor_previsto, 'valor da venda')}
      ${f('vr-divida', 'Valor da Dívida', vr.valor_divida, 'financiado pelo banco')}
      ${f('vr-subsidio', 'Valor do Subsídio', vr.valor_subsidio, 'custeio do governo')}
      ${f('vr-fgts', 'Valor do FGTS', vr.valor_fgts)}
      ${ro('vr-financiado', 'Valor Financiado', 'dívida + subsídio + FGTS (automático)')}
      ${ro('vr-saldo', 'Saldo Devedor', 'venda − financiado (automático)')}
      ${f('vr-parcela-concl', 'Parcela de Conclusão', vr.parcela_conclusao)}
      <div class="form-group"><label>Parcela Baixada</label><select id="vr-parcela-baixada"><option value="Não" ${vr.parcela_baixada !== 'Sim' ? 'selected' : ''}>Não</option><option value="Sim" ${vr.parcela_baixada === 'Sim' ? 'selected' : ''}>Sim</option></select></div>
      ${f('vr-contrato', 'Valor Contrato', vr.valor_contrato)}
      <div class="form-group"><label>Data de assinatura</label><input id="vr-data-assinatura" type="date" value="${esc(vr.data_assinatura || '')}"></div>
      <div class="form-group"><label>Previsão de repasse</label><input id="vr-data-previsao" type="date" value="${esc(vr.data_previsao_repasse || '')}"></div>
    </div>
    <div style="margin-top:1rem"><button class="btn btn-primary btn-sm" data-acao="saveValores">Salvar valores</button></div>`;
  recalcValores();
}

function recalcValores() {
  const fin = brNum(v('vr-divida')) + brNum(v('vr-subsidio')) + brNum(v('vr-fgts'));
  const saldo = brNum(v('vr-previsto')) - fin;
  const fEl = document.getElementById('vr-financiado');
  if (fEl) fEl.value = fmtNum(fin);
  const sEl = document.getElementById('vr-saldo');
  if (sEl) sEl.value = fmtNum(saldo);
}

export async function saveValores() {
  if (!G.editingCaseId) return;
  const fin = brNum(v('vr-divida')) + brNum(v('vr-subsidio')) + brNum(v('vr-fgts'));
  const saldo = brNum(v('vr-previsto')) - fin;
  const valores = {
    valor_previsto: v('vr-previsto'),
    valor_divida: v('vr-divida'),
    valor_subsidio: v('vr-subsidio'),
    valor_fgts: v('vr-fgts'),
    valor_financiado: fmtNum(fin),
    saldo_devedor: fmtNum(saldo),
    parcela_conclusao: v('vr-parcela-concl'),
    parcela_baixada: document.getElementById('vr-parcela-baixada')?.value || 'Não',
    valor_contrato: v('vr-contrato'),
    data_assinatura: document.getElementById('vr-data-assinatura')?.value || '',
    data_previsao_repasse: document.getElementById('vr-data-previsao')?.value || ''
  };
  const payload = { ...(G.editingCaseData.payload || {}), valores };
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.editingCaseId}`, {
    method: 'PATCH',
    headers: A1.returnHeaders(),
    body: JSON.stringify({ payload })
  });
  if (res.ok) {
    G.editingCaseData.payload = payload;
    const idx = G.cases.findIndex(c => c.id === G.editingCaseId);
    if (idx > -1) G.cases[idx].payload = payload;
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: G.editingCaseId,
        type: 'edit',
        description: 'Valores de repasse atualizados',
        actor_name: G.user.name
      })
    }).catch(() => {});
    renderKanban();
    renderDashboard();
    toast('Valores salvos', 'success');
  } else toast('Erro ao salvar valores', 'error');
}
