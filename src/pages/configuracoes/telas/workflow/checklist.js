// ─── Configurações › Checklist operacional ───────────────────────────────
// /configuracoes/workflow/checklist
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { showToast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atualizarAcoesChecklist: () => atualizarAcoesChecklist(),
  deleteChecklistItem: el => deleteChecklistItem(el.dataset.id),
  saveChecklistItem: () => saveChecklistItem(),
  toggleChecklistAtivo: el => toggleChecklistAtivo(el.dataset.id),
  toggleChecklistObrigatorio: el => toggleChecklistObrigatorio(el.dataset.id)
});

// ── Checklist operacional ───────────────────────────────────────────────────
function nomeModuloChecklist(mod) {
  return { PRE_ANALISE: 'Pré-análise', COMERCIAL: 'Venda' }[mod] || mod;
}
function atualizarAcoesChecklist() {
  const mod = document.getElementById('cl-module')?.value,
    sel = document.getElementById('cl-auto');
  if (!sel) return;
  const opcoes =
    mod === 'PRE_ANALISE'
      ? [
          ['MANUAL', 'Preenchimento manual'],
          ['DOCUMENTO_ENVIADO', 'Documento enviado'],
          ['CREDITO_ANALISADO', 'Crédito analisado'],
          ['CREDITO_APROVADO', 'Crédito aprovado']
        ]
      : [
          ['MANUAL', 'Preenchimento manual'],
          ['CONTRATO_ASSINADO', 'Contrato assinado'],
          ['REPASSE_CRIADO', 'Repasse criado']
        ];
  sel.innerHTML = opcoes.map(([v, t]) => '<option value="' + v + '">' + t + '</option>').join('');
}
export async function loadChecklistItems() {
  atualizarAcoesChecklist();
  const tb = document.getElementById('cl-tbody');
  if (!tb) return;
  tb.innerHTML = '<tr><td colspan="5" class="pt-empty">Carregando...</td></tr>';
  const rows = await fetch(`${A1.rest('a1_checklist_itens')}?order=module_key.asc,ordem.asc,nome.asc`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  G.checklistItems = Array.isArray(rows) ? rows : [];
  renderChecklistItems();
}
function renderChecklistItems() {
  const tb = document.getElementById('cl-tbody');
  if (!tb) return;
  const list = G.checklistItems || [];
  if (!list.length) {
    tb.innerHTML = '<tr><td colspan="5" class="pt-empty">Nenhum item configurado.</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(
      i => `<tr>
    <td>${esc(i.nome)}</td><td>${esc(nomeModuloChecklist(i.module_key))}<div style="font-size:.66rem;color:var(--t3);margin-top:.15rem">${esc(i.acao_automatica || 'MANUAL').replaceAll('_', ' ')}</div></td>
    <td><label style="display:flex;align-items:center;gap:.35rem;font-size:.75rem"><input type="checkbox" ${i.obrigatorio ? 'checked' : ''} data-acao-change="toggleChecklistObrigatorio" data-id="${esc(i.id)}">${i.obrigatorio ? 'Sim' : 'Não'}</label></td>
    <td><span style="font-size:.68rem;font-weight:700;padding:.15rem .5rem;border-radius:20px;background:${i.ativo === false ? '#fee2e2' : '#dcfce7'};color:${i.ativo === false ? '#b91c1c' : '#166534'}">${i.ativo === false ? 'Inativo' : 'Ativo'}</span></td>
    <td style="text-align:right"><button class="btn btn-ghost btn-sm" data-acao="toggleChecklistAtivo" data-id="${esc(i.id)}">${i.ativo === false ? 'Ativar' : 'Desativar'}</button>
    <button class="btn btn-danger btn-sm" data-acao="deleteChecklistItem" data-id="${esc(i.id)}">Excluir</button></td>
  </tr>`
    )
    .join('');
}
async function saveChecklistItem() {
  const nome = (document.getElementById('cl-name').value || '').trim();
  if (!nome) {
    showToast('Informe o item do checklist', 'error');
    return;
  }
  const module_key = document.getElementById('cl-module').value;
  if (
    (G.checklistItems || []).some(
      i => i.module_key === module_key && i.nome.toLowerCase() === nome.toLowerCase()
    )
  ) {
    showToast('Este item já existe no módulo', 'error');
    return;
  }
  const ordem = (G.checklistItems || []).filter(i => i.module_key === module_key).length;
  const body = {
    tenant_id: G.user.tenant_id,
    module_key,
    nome,
    acao_automatica: document.getElementById('cl-auto').value || 'MANUAL',
    obrigatorio: document.getElementById('cl-obrigatorio').checked,
    ordem
  };
  const res = await fetch(A1.rest('a1_checklist_itens'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    showToast('Não foi possível cadastrar o item', 'error');
    return;
  }
  document.getElementById('cl-name').value = '';
  document.getElementById('cl-obrigatorio').checked = false;
  await loadChecklistItems();
  showToast('Item de checklist cadastrado');
}
async function patchChecklistItem(id, body) {
  const res = await fetch(`${A1.rest('a1_checklist_itens')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    showToast('Não foi possível atualizar o item', 'error');
    return;
  }
  const item = (G.checklistItems || []).find(i => i.id === id);
  if (item) Object.assign(item, body);
  renderChecklistItems();
}
function toggleChecklistObrigatorio(id) {
  const i = (G.checklistItems || []).find(x => x.id === id);
  if (i) patchChecklistItem(id, { obrigatorio: !i.obrigatorio });
}
function toggleChecklistAtivo(id) {
  const i = (G.checklistItems || []).find(x => x.id === id);
  if (i) patchChecklistItem(id, { ativo: i.ativo === false });
}
async function deleteChecklistItem(id) {
  if (!confirm('Excluir este item de checklist?')) return;
  const res = await fetch(`${A1.rest('a1_checklist_itens')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (!res.ok) {
    showToast('Não foi possível excluir o item', 'error');
    return;
  }
  G.checklistItems = (G.checklistItems || []).filter(i => i.id !== id);
  renderChecklistItems();
  showToast('Item removido', 'info');
}
