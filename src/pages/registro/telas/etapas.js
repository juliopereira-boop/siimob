// ─── Registro › Etapas ───────────────────────────────────────────────────
// A lista de etapas do módulo.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { closeModal, openModal, toast, val } from '../base.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  openStageModal: () => openStageModal(),
  saveStage: () => saveStage()
});

// ─── Config / Stages ──────────────────────────────────────────────────────────
export function renderConfigStages() {
  document.getElementById('cfg-stages-list').innerHTML =
    G.stages
      .map(
        s => `
    <div style="display:flex;align-items:center;gap:.65rem;background:var(--card);border:1px solid var(--border);border-radius:7px;padding:.55rem .875rem">
      <div style="width:10px;height:10px;border-radius:50%;background:${cor(s.color, '#cccccc')};flex-shrink:0"></div>
      <div style="flex:1;font-size:.8rem;font-weight:600">${esc(s.name)}</div>
      <div style="font-size:.68rem;color:var(--t3)">#${s.position}</div>
      ${s.is_initial ? '<span style="background:#E0E7FF;color:#3730A3;font-size:.62rem;font-weight:700;padding:.1rem .4rem;border-radius:3px">INICIAL</span>' : ''}
      ${s.is_final ? '<span style="background:#dbeafe;color:#1e40af;font-size:.62rem;font-weight:700;padding:.1rem .4rem;border-radius:3px">FINAL</span>' : ''}
    </div>`
      )
      .join('') || '<div style="color:var(--t3);font-size:.78rem">Nenhuma etapa configurada.</div>';
}

function openStageModal() {
  openModal('modal-stage-bg');
}

async function saveStage() {
  const name = val('st-name').trim();
  if (!name) {
    toast('Informe o nome da etapa.', 'error');
    return;
  }
  const body = {
    tenant_id: G.user?.tenant_id,
    module_key: 'registro',
    name,
    color: document.getElementById('st-color').value,
    position: parseInt(val('st-pos')) || 1,
    is_initial: document.getElementById('st-init').checked,
    is_final: document.getElementById('st-final').checked
  };
  const res = await fetch(A1.rest('a1_stages'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(body)
  });
  const [s] = await res.json();
  if (!s?.id) {
    toast('Erro ao salvar etapa.', 'error');
    return;
  }
  G.stages.push(s);
  G.stages.sort((a, b) => a.position - b.position);
  renderConfigStages();
  closeModal('modal-stage-bg');
  toast('Etapa adicionada.', 'success');
}
