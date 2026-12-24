// ─── Configurações › Imobiliárias ────────────────────────────────────────
// /configuracoes/parceiros/imobiliarias
import { A1 } from '../../../../shared/api/config.js';
import { COLUNAS_IMOBILIARIA, lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { closeModal, idChip, toast } from '../../base.js';
import { G } from '../../estado.js';
import { CAD } from '../repasse/listas-simples.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteImob: el => deleteImob(el.dataset.id, el.dataset.name),
  imobFilter: () => imobFilter(),
  irParaPaginaImob: el => {
    G.imobPage = Number(el.dataset.pagina);
    renderImobList();
  },
  openImob: el => openImob(el.dataset.imob ? JSON.parse(el.dataset.imob) : null),
  saveImob: () => saveImob()
});

// Nome da imobiliária vinculada a alguém. Usado na lista de corretores e no
// formulário; devolve '' quando o vínculo aponta para algo que não existe mais.
export function nomeImobiliaria(id) {
  if (!id) return '';
  const i = (CAD.imobiliaria || []).find(x => x.id === id);
  return i ? i.name : '';
}

export async function loadImobs() {
  G.imobsLoaded = true;
  G.imobs = await lerParceiros('type=eq.imobiliaria&order=name.asc', COLUNAS_IMOBILIARIA);
  imobFilter();
}

function imobFilter() {
  const q = (document.getElementById('imob-search')?.value || '').toLowerCase();
  const st = document.getElementById('imob-status')?.value || '';
  G.imobFiltered = G.imobs.filter(i => {
    if (st === 'active' && !i.is_active) return false;
    if (st === 'inactive' && i.is_active) return false;
    if (q) {
      const hay = `${i.name} ${i.cpf || ''} ${i.email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  G.imobPage = 0;
  renderImobList();
}

function renderImobList() {
  const tbody = document.getElementById('imob-tbody');
  const total = G.imobFiltered.length;
  const pp = G.imobPerPage;
  const page = G.imobPage;
  const slice = G.imobFiltered.slice(page * pp, page * pp + pp);
  if (!total) {
    tbody.innerHTML = `<tr><td colspan="8" class="pt-empty">${G.imobs.length ? 'Nenhuma imobiliária encontrada.' : 'Nenhuma imobiliária cadastrada ainda.'}</td></tr>`;
    document.getElementById('imob-count').textContent = '0 registros';
    document.getElementById('imob-pg-btns').innerHTML = '';
    return;
  }
  tbody.innerHTML = slice
    .map(
      i => `
    <tr>
      <td><strong>${esc(i.name)}</strong></td>
      <td>${esc(i.cpf || '—')}</td>
      <td>${esc(i.email || '—')}</td>
      <td>${esc(i.phone || '—')}</td>
      <td>${esc(i.region || '—')}</td>
      <td><span class="status-dot ${i.is_active ? 'active' : 'inactive'}"></span>${i.is_active ? 'Ativa' : 'Inativa'}</td>
      <td>${idChip(i.id)}</td>
      <td style="text-align:right;white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-acao="openImob" data-imob="${esc(JSON.stringify(i))}">Editar</button>
        <button class="btn btn-danger btn-sm" data-acao="deleteImob" data-id="${esc(i.id)}" data-name="${esc(i.name)}">Excluir</button>
      </td>
    </tr>`
    )
    .join('');
  document.getElementById('imob-count').textContent = `${total} imobiliária${total !== 1 ? 's' : ''}`;
  const pages = Math.ceil(total / pp);
  document.getElementById('imob-pg-btns').innerHTML =
    pages <= 1
      ? ''
      : Array.from(
          { length: pages },
          (_, k) =>
            `<button class="pg-btn${k === page ? ' active' : ''}" data-acao="irParaPaginaImob" data-pagina="${k}">${k + 1}</button>`
        ).join('');
}

function openImob(i) {
  G.editingImobId = i?.id || null;
  document.getElementById('imob-modal-title').textContent = i ? 'Editar imobiliária' : 'Nova imobiliária';
  document.getElementById('imob-f-name').value = i?.name || '';
  document.getElementById('imob-f-cnpj').value = i?.cpf || '';
  document.getElementById('imob-f-email').value = i?.email || '';
  document.getElementById('imob-f-phone').value = i?.phone || '';
  document.getElementById('imob-f-region').value = i?.region || '';
  document.getElementById('imob-f-site').value = i?.website || '';
  document.getElementById('imob-f-active').checked = i ? !!i.is_active : true;
  const btn = document.getElementById('imob-save-btn');
  btn.disabled = false;
  btn.textContent = 'Salvar';
  document.getElementById('modal-imob-bg').classList.remove('hidden');
}

async function saveImob() {
  const name = document.getElementById('imob-f-name').value.trim();
  if (!name) {
    toast('Informe o nome da imobiliária', 'error');
    return;
  }
  const _cnpj = document.getElementById('imob-f-cnpj').value.trim();
  const _email = document.getElementById('imob-f-email').value.trim();
  const payload = {
    tenant_id: G.user.tenant_id,
    type: 'imobiliaria',
    name,
    cpf: _cnpj || null,
    email: _email || null,
    phone: document.getElementById('imob-f-phone').value.trim() || null,
    region: document.getElementById('imob-f-region').value.trim() || null,
    website: document.getElementById('imob-f-site').value.trim() || null,
    is_active: document.getElementById('imob-f-active').checked
  };
  const btn = document.getElementById('imob-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (G.editingImobId) {
      const res = await fetch(urlGravarParceiro(G.editingImobId), {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(res.status);
      const idx = G.imobs.findIndex(i => i.id === G.editingImobId);
      if (idx !== -1) G.imobs[idx] = { ...G.imobs[idx], ...payload };
      toast('Imobiliária atualizada', 'success');
    } else {
      const res = await fetch(urlGravarParceiro(null), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(res.status);
      const [created] = await res.json();
      if (created) G.imobs.push(created);
      toast('Imobiliária cadastrada', 'success');
    }
    closeModal('modal-imob-bg');
    imobFilter();
  } catch (e) {
    toast(`Erro ao salvar: ${e.message}`, 'error');
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteImob(id, name) {
  if (!confirm(`Excluir a imobiliária "${name}"? Esta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.imobs = G.imobs.filter(i => i.id !== id);
    imobFilter();
    toast('Imobiliária removida', 'info');
  } else toast('Erro ao remover', 'error');
}
