// ─── Repasse › Cadastros › Bancos ────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { _combina, _listaEl, closeModal, idChip, toast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  editBanco: el => editBanco(el.dataset.id),
  filtrarBancos: () => filtrarBancos(),
  openBancoModal: () => openBancoModal(),
  saveBanco: () => saveBanco()
});

export async function loadBancos() {
  G.bancosLoaded = true;
  const list = _listaEl('bancos-list', 'banco-list');
  if (!list) return;
  list.innerHTML = '<p style="color:#888;padding:1rem">Carregando…</p>';
  try {
    const rows = await fetch(A1.tbl('bancos') + '?order=nome.asc', { headers: A1.headers() }).then(r =>
      r.json()
    );
    G.bancos = Array.isArray(rows) ? rows : [];
  } catch (e) {
    list.innerHTML = '<p style="color:#c00;padding:1rem">Erro ao carregar bancos.</p>';
    return;
  }
  renderBancos();
}

function renderBancos() {
  const list = _listaEl('bancos-list', 'banco-list');
  if (!list) return;
  const q = (document.getElementById('banco-search')?.value || '').toLowerCase();
  const rows = (G.bancos || []).filter(b => _combina(`${b.nome || ''} ${b.codigo || ''}`, q));
  if (!rows.length) {
    list.innerHTML = `<p style="color:#888;padding:1rem">${(G.bancos || []).length ? 'Nenhum banco encontrado.' : 'Nenhum banco cadastrado.'}</p>`;
    return;
  }
  list.innerHTML = rows
    .map(
      b => `
      <div class="cfg-list-row">
        <div>
          <div class="cfg-list-name">${esc(b.nome) || '—'}</div>
          <div class="cfg-list-sub">${b.codigo ? 'Cód. ' + esc(b.codigo) : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:.4rem">
          ${idChip(b.id)}
          <button class="btn-icon" data-acao="editBanco" data-id="${esc(b.id)}">✏️</button>
        </div>
      </div>`
    )
    .join('');
}
function filtrarBancos() {
  renderBancos();
}
function editBanco(id) {
  toast('Em breve: editar banco', 'info');
}

// ── Crud Modals: Banco ────────────────────────────────────────────────────────
function openBancoModal() {
  ['banco-nome', 'banco-codigo'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('banco-err').style.display = 'none';
  document.getElementById('modal-banco-bg').classList.remove('hidden');
  setTimeout(() => document.getElementById('banco-nome').focus(), 60);
}

async function saveBanco() {
  const nome = document.getElementById('banco-nome').value.trim();
  const errEl = document.getElementById('banco-err');
  if (!nome) {
    errEl.textContent = 'Nome é obrigatório.';
    errEl.style.display = '';
    return;
  }
  errEl.style.display = 'none';
  const body = { nome, codigo: document.getElementById('banco-codigo').value.trim() || null };
  const res = await fetch(A1.tbl('bancos'), {
    method: 'POST',
    headers: { ...A1.headers(), Prefer: 'return=minimal' },
    body: JSON.stringify(body)
  });
  if (res.ok || res.status === 201) {
    toast('Banco cadastrado.', 'success');
    closeModal('modal-banco-bg');
    G.bancosLoaded = false;
    loadBancos();
  } else {
    const err = await res.json().catch(() => ({}));
    errEl.textContent = err.message || 'Erro ao salvar.';
    errEl.style.display = '';
  }
}
