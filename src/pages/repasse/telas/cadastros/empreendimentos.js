// ─── Repasse › Cadastros › Empreendimentos ───────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { G } from '../../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  editEmpreendimento
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeEmprForm: () => closeEmprForm(),
  deleteEmpreendimento: el => deleteEmpreendimento(el.dataset.id, el.dataset.name),
  editEmpreendimento: el => editEmpreendimento(el.dataset.id),
  emprPreview: () => emprPreview(),
  openEmprModal: () => openEmprModal(),
  saveEmpreendimento: () => saveEmpreendimento(),
  setEmprTipo: el => setEmprTipo(el.dataset.tipo),
  toggleEmprSemUnidades: () => toggleEmprSemUnidades()
});

// ─── Empreendimentos ──────────────────────────────────────────────────────────
export async function loadEmpreendimentos() {
  G.emprLoaded = true;
  G.empreendimentos = await fetch(`${A1.rest('a1_developments')}?order=name.asc`, { headers: A1.headers() })
    .then(r => r.json())
    .catch(() => []);
  renderEmprList();
  // Populate regional dropdown in empreendimento form
  const regs = [...new Set(G.stages.map(s => s.group_key).filter(Boolean))];
  const sel = document.getElementById('empr-f-regional');
  if (sel) {
    sel.innerHTML =
      '<option value="">Selecione...</option>' +
      regs.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
  }
}

function renderEmprList() {
  const el = document.getElementById('empr-list');
  if (!G.empreendimentos.length) {
    el.innerHTML = `<div style="color:var(--t3);font-size:.77rem;text-align:center;padding:1.5rem 0">Nenhum empreendimento cadastrado.</div>`;
    return;
  }
  el.innerHTML = `<table class="pt-table">
    <thead><tr><th>Nome</th><th>Regional</th><th>Tipo</th><th>Unidades</th><th></th></tr></thead>
    <tbody>${G.empreendimentos
      .map(
        d => `<tr>
      <td style="font-weight:600">${esc(d.name)}</td>
      <td>${esc(d.regional || '—')}</td>
      <td><span class="pt-type" style="background:#e0f2fe;color:#0284c7">${esc(d.tipo || 'blocos')}</span></td>
      <td style="font-family:'DM Mono',monospace;font-size:.73rem">${Number(d.unit_count) || 0} unidades</td>
      <td style="display:flex;gap:.35rem">
        <button class="pt-act" data-acao="editEmpreendimento" data-id="${esc(d.id)}">Editar</button>
        <button class="pt-act danger" data-acao="deleteEmpreendimento" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Excluir</button>
      </td>
    </tr>`
      )
      .join('')}</tbody>
  </table>`;
}

function toggleEmprSemUnidades() {
  const checked = document.getElementById('empr-f-sem-unidades').checked;
  document.getElementById('empr-unidades-wrap').style.display = checked ? 'none' : '';
  document.getElementById('empr-save-btn').textContent = checked
    ? G.editingEmprId
      ? 'Salvar Alterações'
      : 'Cadastrar'
    : G.editingEmprId
      ? 'Salvar Alterações'
      : 'Cadastrar Unidades';
}

function openEmprModal() {
  G.editingEmprId = null;
  document.getElementById('empr-form-title').textContent = 'Novo empreendimento';
  document.getElementById('empr-save-btn').textContent = 'Cadastrar Unidades';
  document.getElementById('empr-f-name').value = '';
  document.getElementById('empr-f-qtd').value = '1';
  document.getElementById('empr-f-pav').value = '1';
  document.getElementById('empr-f-upf').value = '4';
  document.getElementById('empr-f-regional').value = '';
  document.getElementById('empr-f-sem-unidades').checked = false;
  document.getElementById('empr-unidades-wrap').style.display = '';
  document.getElementById('empr-err').style.display = 'none';
  G.emprTipo = 'blocos';
  setEmprTipo('blocos');
  document.getElementById('empr-list-panel').style.display = 'none';
  document.getElementById('empr-form-panel').style.display = '';
  emprPreview();
}

function editEmpreendimento(id) {
  const d = G.empreendimentos.find(x => x.id === id);
  if (!d) return;
  G.editingEmprId = id;
  const semUnidades = !d.unit_count || d.unit_count === 0;
  document.getElementById('empr-form-title').textContent = 'Editar empreendimento';
  document.getElementById('empr-save-btn').textContent = 'Salvar Alterações';
  document.getElementById('empr-f-name').value = d.name || '';
  document.getElementById('empr-f-qtd').value = d.qtd_blocos || 1;
  document.getElementById('empr-f-pav').value = d.pavimentos || 1;
  document.getElementById('empr-f-upf').value = d.unidades_pav || 4;
  document.getElementById('empr-f-regional').value = d.regional || '';
  document.getElementById('empr-f-sem-unidades').checked = semUnidades;
  document.getElementById('empr-unidades-wrap').style.display = semUnidades ? 'none' : '';
  document.getElementById('empr-err').style.display = 'none';
  setEmprTipo(d.tipo || 'blocos');
  document.getElementById('empr-list-panel').style.display = 'none';
  document.getElementById('empr-form-panel').style.display = '';
  emprPreview();
}

function closeEmprForm() {
  G.editingEmprId = null;
  document.getElementById('empr-save-btn').textContent = 'Cadastrar Unidades';
  document.getElementById('empr-f-sem-unidades').checked = false;
  document.getElementById('empr-unidades-wrap').style.display = '';
  document.getElementById('empr-list-panel').style.display = '';
  document.getElementById('empr-form-panel').style.display = 'none';
}

function setEmprTipo(tipo) {
  G.emprTipo = tipo;
  const isBlocos = tipo === 'blocos';
  document.getElementById('empr-tipo-blocos').className = isBlocos
    ? 'btn btn-primary btn-sm'
    : 'btn btn-ghost btn-sm';
  document.getElementById('empr-tipo-quadras').className = !isBlocos
    ? 'btn btn-primary btn-sm'
    : 'btn btn-ghost btn-sm';
  document.getElementById('empr-qtd-label').textContent = isBlocos ? 'Qtd. Blocos' : 'Qtd. Quadras';
  emprPreview();
}

function emprPreview() {
  if (document.getElementById('empr-f-sem-unidades')?.checked) return;
  const qtd = Math.max(1, parseInt(document.getElementById('empr-f-qtd')?.value) || 1);
  const pav = Math.max(1, parseInt(document.getElementById('empr-f-pav')?.value) || 1);
  const upf = Math.max(1, parseInt(document.getElementById('empr-f-upf')?.value) || 1);
  const tipo = G.emprTipo;
  const prefix = tipo === 'blocos' ? 'B' : 'Q';
  const label = tipo === 'blocos' ? 'BLOCO' : 'QUADRA';
  const total = qtd * pav * upf;

  let html = '';
  for (let b = 1; b <= Math.min(qtd, 3); b++) {
    const units = [];
    for (let p = 1; p <= pav; p++) {
      for (let u = 1; u <= upf; u++) {
        const seq = `${p - 1}${u.toString().padStart(2, '0')}`;
        units.push(`${prefix}${b}-${seq}`);
      }
    }
    const shown = units.slice(0, 8).join('  ');
    const more = units.length > 8 ? ` <span style="color:var(--t3)">+${units.length - 8} mais</span>` : '';
    html += `<div style="margin-bottom:.5rem"><span style="font-weight:700;color:var(--t1)">${label} ${b}:</span>  ${shown}${more}</div>`;
  }
  if (qtd > 3)
    html += `<div style="color:var(--t3)">... e mais ${qtd - 3} ${tipo === 'blocos' ? 'blocos' : 'quadras'}</div>`;

  document.getElementById('empr-preview').innerHTML = html || '—';
  const lbl = document.getElementById('empr-total-label');
  if (lbl)
    lbl.textContent = `Total: ${total} unidades (${qtd} ${label.toLowerCase()}${qtd > 1 ? 's' : ''} × ${pav} pav. × ${upf} un./pav.)`;
}

async function saveEmpreendimento() {
  const name = document.getElementById('empr-f-name').value.trim();
  if (!name) {
    showEmprErr('Informe o nome do empreendimento');
    return;
  }
  const semUnidades = document.getElementById('empr-f-sem-unidades').checked;

  let units = [],
    qtd = 1,
    pav = 1,
    upf = 1;
  if (!semUnidades) {
    qtd = parseInt(document.getElementById('empr-f-qtd').value) || 1;
    pav = parseInt(document.getElementById('empr-f-pav').value) || 1;
    upf = parseInt(document.getElementById('empr-f-upf').value) || 1;
    const prefix = G.emprTipo === 'blocos' ? 'B' : 'Q';
    for (let b = 1; b <= qtd; b++) {
      for (let p = 1; p <= pav; p++) {
        for (let u = 1; u <= upf; u++) {
          const seq = `${p - 1}${u.toString().padStart(2, '0')}`;
          units.push(`${prefix}${b}-${seq}`);
        }
      }
    }
  }

  const payload = {
    name,
    regional: document.getElementById('empr-f-regional').value,
    unit_count: units.length,
    units: units,
    ...(semUnidades
      ? {}
      : {
          tipo: G.emprTipo,
          qtd_blocos: qtd,
          pavimentos: pav,
          unidades_pav: upf
        })
  };

  const btn = document.getElementById('empr-save-btn');
  const isEditing = !!G.editingEmprId;
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (isEditing) {
      const res = await fetch(`${A1.rest('a1_developments')}?id=eq.${G.editingEmprId}`, {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('patch failed');
      const idx = G.empreendimentos.findIndex(d => d.id === G.editingEmprId);
      if (idx >= 0) G.empreendimentos[idx] = { ...G.empreendimentos[idx], ...payload };
      G.empreendimentos.sort((a, b) => a.name.localeCompare(b.name));
      renderEmprList();
      closeEmprForm();
      toast(`"${name}" atualizado${units.length ? ` com ${units.length} unidades` : ''}.`, 'success');
    } else {
      const [created] = await fetch(A1.rest('a1_developments'), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify({ ...payload, tenant_id: G.user.tenant_id })
      }).then(r => r.json());
      if (!created) throw new Error('no data');
      G.empreendimentos.push(created);
      G.empreendimentos.sort((a, b) => a.name.localeCompare(b.name));
      renderEmprList();
      closeEmprForm();
      toast(`"${name}" cadastrado${units.length ? ` com ${units.length} unidades` : ''}.`, 'success');
    }
  } catch {
    showEmprErr('Erro ao salvar. Verifique os dados e tente novamente.');
  } finally {
    btn.disabled = false;
    btn.textContent = isEditing ? 'Salvar Alterações' : 'Cadastrar Unidades';
  }
}

function showEmprErr(msg) {
  const el = document.getElementById('empr-err');
  el.textContent = msg;
  el.style.display = '';
  setTimeout(() => {
    el.style.display = 'none';
  }, 4000);
}

async function deleteEmpreendimento(id, name) {
  if (!confirm(`Excluir o empreendimento "${name}"? Esta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${A1.rest('a1_developments')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.empreendimentos = G.empreendimentos.filter(d => d.id !== id);
    renderEmprList();
    toast('Empreendimento removido', 'info');
  } else toast('Erro ao remover', 'error');
}
