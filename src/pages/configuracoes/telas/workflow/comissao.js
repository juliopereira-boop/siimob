// ─── Configurações › Configuração de Comissão ────────────────────────────
// /configuracoes/workflow/comissao
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { showToast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  saveCommission: () => saveCommission(),
  toggleCommissionFields: () => toggleCommissionFields()
});

// ── Configuração de Comissão ─────────────────────────────────────────────────
export async function loadCommission() {
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.commission&select=value`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  let cm = null;
  try {
    cm = JSON.parse((rows && rows[0] && rows[0].value) || 'null');
  } catch {
    cm = null;
  }
  G.commission = cm;
  renderCommissionForm();
}
function renderCommissionForm() {
  const cm = G.commission || { type: 'PERCENTAGE', fixed_value: '', percentage_value: '' };
  const t = document.getElementById('cm-type');
  if (!t) return;
  t.value = cm.type || 'PERCENTAGE';
  document.getElementById('cm-fixed').value = cm.fixed_value != null ? cm.fixed_value : '';
  document.getElementById('cm-pct').value = cm.percentage_value != null ? cm.percentage_value : '';
  toggleCommissionFields();
}
function toggleCommissionFields() {
  const t = document.getElementById('cm-type').value;
  document.getElementById('cm-fixed-wrap').style.display = t === 'FIXED' ? '' : 'none';
  document.getElementById('cm-pct-wrap').style.display = t === 'PERCENTAGE' ? '' : 'none';
}
async function saveCommission() {
  const type = document.getElementById('cm-type').value;
  const fixed =
    parseFloat(
      String(document.getElementById('cm-fixed').value || '')
        .replace(/\./g, '')
        .replace(',', '.')
    ) || null;
  const pct = parseFloat(String(document.getElementById('cm-pct').value || '').replace(',', '.')) || null;
  if (type === 'FIXED' && !(fixed > 0)) {
    showToast('Informe um valor fixo válido', 'error');
    return;
  }
  if (type === 'PERCENTAGE' && !(pct > 0)) {
    showToast('Informe um percentual válido', 'error');
    return;
  }
  const cm = {
    type,
    fixed_value: type === 'FIXED' ? fixed : null,
    percentage_value: type === 'PERCENTAGE' ? pct : null,
    is_active: true
  };
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({ tenant_id: G.user.tenant_id, key: 'commission', value: JSON.stringify(cm) })
  });
  if (res.ok) {
    G.commission = cm;
    showToast('Configuração de comissão salva');
  } else showToast('Erro ao salvar', 'error');
}
