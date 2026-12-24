// ─── Repasse › Cadastros › Analistas de crédito ──────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { closeModal, toast } from '../../base.js';
import { G } from '../../estado.js';
import { loadEmpresas } from './correspondentes.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openAnalista
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  analistaFilter: () => analistaFilter(),
  deleteAnalista: el => deleteAnalista(el.dataset.id, el.dataset.name),
  irParaPaginaAnalista: el => {
    G.analistaPage = Number(el.dataset.pagina);
    renderAnalistaList();
  },
  openAnalista: el => openAnalista(el.dataset.analista ? JSON.parse(el.dataset.analista) : null),
  saveAnalista: () => saveAnalista()
});

// ─── Analistas de Crédito ────────────────────────────────────────────────────
export async function loadAnalistas() {
  G.analistasLoaded = true;
  G.analistas = await lerParceiros('type=eq.analista&order=name.asc');
  analistaFilter();
}

function analistaFilter() {
  const q = (document.getElementById('analista-search')?.value || '').toLowerCase();
  const st = document.getElementById('analista-status-filter')?.value;
  G.analistaFiltered = G.analistas.filter(a => {
    if (q && !a.name.toLowerCase().includes(q)) return false;
    if (st !== '' && st !== undefined) {
      if (String(a.is_active !== false) !== st) return false;
    }
    return true;
  });
  G.analistaPage = 0;
  renderAnalistaList();
}

function renderAnalistaList() {
  const tbody = document.getElementById('analista-tbody');
  if (!tbody) return;
  const total = G.analistaFiltered.length;
  const page = G.analistaFiltered.slice(
    G.analistaPage * G.analistaPerPage,
    (G.analistaPage + 1) * G.analistaPerPage
  );
  if (!total) {
    tbody.innerHTML =
      '<tr><td colspan="5" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum analista encontrado.</td></tr>';
    return;
  }
  tbody.innerHTML = page
    .map(
      a => `<tr>
    <td style="font-weight:600">${esc(a.name)}</td>
    <td style="color:var(--t2)">${esc(a.email || '—')}</td>
    <td style="color:var(--t2)">${esc(a.phone || '—')}</td>
    <td>${a.is_active !== false ? '<span class="badge badge-green">Ativo</span>' : '<span class="badge badge-red">Inativo</span>'}</td>
    <td><div style="display:flex;gap:.3rem">
      <button class="btn btn-ghost btn-sm" data-acao="openAnalista" data-analista="${esc(JSON.stringify(a))}">Editar</button>
      <button class="btn btn-danger btn-sm" data-acao="deleteAnalista" data-id="${esc(a.id)}" data-name="${esc(a.name)}">Excluir</button>
    </div></td>
  </tr>`
    )
    .join('');
  // pagination
  const pages = Math.ceil(total / G.analistaPerPage);
  const pgEl = document.getElementById('analista-pg-btns');
  if (pgEl)
    pgEl.innerHTML =
      pages <= 1
        ? ''
        : `<button class="pt-pg-btn" ${G.analistaPage === 0 ? 'disabled' : ''} data-acao="irParaPaginaAnalista" data-pagina="${G.analistaPage - 1}">Anterior</button>` +
          Array.from(
            { length: pages },
            (_, i) =>
              `<button class="pt-pg-btn${G.analistaPage === i ? ' active' : ''}" data-acao="irParaPaginaAnalista" data-pagina="${i}">${i + 1}</button>`
          ).join('') +
          `<button class="pt-pg-btn" ${G.analistaPage === pages - 1 ? 'disabled' : ''} data-acao="irParaPaginaAnalista" data-pagina="${G.analistaPage + 1}">Próximo</button>`;
}

function openAnalista(a) {
  G.editingAnalistaId = a?.id || null;
  document.getElementById('analista-modal-title').textContent = a ? 'Editar analista' : 'Novo analista';
  // populate empresa select
  if (!G.empresasLoaded) loadEmpresas().then(() => _populateAnalistaEmpresa(a?.empresa_id));
  else _populateAnalistaEmpresa(a?.empresa_id);
  document.getElementById('analista-f-name').value = a?.name || '';
  document.getElementById('analista-f-email').value = a?.email || '';
  document.getElementById('analista-f-phone').value = a?.phone || '';
  document.getElementById('analista-f-active').checked = a ? a.is_active !== false : true;
  const btn = document.getElementById('analista-save-btn');
  btn.disabled = false;
  btn.textContent = 'Salvar';
  document.getElementById('modal-analista-bg').classList.remove('hidden');
}

function _populateAnalistaEmpresa(selectedId) {
  const sel = document.getElementById('analista-f-empresa');
  sel.innerHTML =
    '<option value="">Selecione...</option>' +
    G.empresas
      .filter(e => e.is_active !== false)
      .map(e => `<option value="${e.id}">${esc(e.name)}</option>`)
      .join('');
  if (selectedId) sel.value = selectedId;
}

async function saveAnalista() {
  const name = document.getElementById('analista-f-name').value.trim();
  if (!name) {
    toast('Informe o nome do analista', 'error');
    return;
  }
  const empresaId = document.getElementById('analista-f-empresa').value || null;
  const payload = {
    tenant_id: G.user.tenant_id,
    type: 'analista',
    name,
    email: document.getElementById('analista-f-email').value.trim(),
    phone: document.getElementById('analista-f-phone').value.trim(),
    is_active: document.getElementById('analista-f-active').checked,
    empresa_id: empresaId
  };
  const btn = document.getElementById('analista-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (G.editingAnalistaId) {
      const res = await fetch(urlGravarParceiro(G.editingAnalistaId), {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      const idx = G.analistas.findIndex(a => a.id === G.editingAnalistaId);
      if (idx !== -1) G.analistas[idx] = { ...G.analistas[idx], ...payload };
      toast('Analista atualizado', 'success');
    } else {
      const res = await fetch(urlGravarParceiro(null), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      const [created] = await res.json();
      if (created) G.analistas.push(created);
      G.analistas.sort((a, b) => a.name.localeCompare(b.name));
      toast('Analista criado', 'success');
    }
    closeModal('modal-analista-bg');
    analistaFilter();
  } catch {
    toast('Erro ao salvar analista', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteAnalista(id, name) {
  if (!confirm(`Excluir o analista "${name}"? Esta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.analistas = G.analistas.filter(a => a.id !== id);
    analistaFilter();
    toast('Analista removido', 'info');
  } else toast('Erro ao remover', 'error');
}
