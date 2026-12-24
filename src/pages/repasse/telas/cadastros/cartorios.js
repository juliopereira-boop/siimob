// ─── Repasse › Cadastros › Cartórios ─────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { _combina, _listaEl, closeModal, idChip, toast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  editCartorio: el => editCartorio(el.dataset.id),
  filtrarCartorios: () => filtrarCartorios(),
  openCartorioModal: () => openCartorioModal(),
  saveCartorio: () => saveCartorio()
});

export async function loadCartorios() {
  G.cartoriosLoaded = true;
  const list = _listaEl('cartorios-list', 'cart-list');
  if (!list) return;
  list.innerHTML = '<p style="color:#888;padding:1rem">Carregando…</p>';
  try {
    const rows = await fetch(A1.tbl('cartorios') + '?order=nome.asc', { headers: A1.headers() }).then(r =>
      r.json()
    );
    G.cartorios = Array.isArray(rows) ? rows : [];
  } catch (e) {
    list.innerHTML = '<p style="color:#c00;padding:1rem">Erro ao carregar cartórios.</p>';
    return;
  }
  renderCartorios();
}

function renderCartorios() {
  const list = _listaEl('cartorios-list', 'cart-list');
  if (!list) return;
  const q = (document.getElementById('cart-search')?.value || '').toLowerCase();
  const rows = (G.cartorios || []).filter(c =>
    _combina(`${c.nome || ''} ${c.municipio || ''} ${c.uf || ''}`, q)
  );
  if (!rows.length) {
    list.innerHTML = `<p style="color:#888;padding:1rem">${(G.cartorios || []).length ? 'Nenhum cartório encontrado.' : 'Nenhum cartório cadastrado.'}</p>`;
    return;
  }
  list.innerHTML = rows
    .map(
      c => `
      <div class="cfg-list-row">
        <div>
          <div class="cfg-list-name">${esc(c.nome) || '—'}</div>
          <div class="cfg-list-sub">${esc(c.municipio || '')} ${c.uf ? '– ' + esc(c.uf) : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:.4rem">
          ${idChip(c.id)}
          <button class="btn-icon" data-acao="editCartorio" data-id="${esc(c.id)}">✏️</button>
        </div>
      </div>`
    )
    .join('');
}
function filtrarCartorios() {
  renderCartorios();
}
function editCartorio(id) {
  toast('Em breve: editar cartório', 'info');
}

// ── Crud Modals: Cartório ─────────────────────────────────────────────────────
function openCartorioModal() {
  ['cart-nome', 'cart-mun', 'cart-uf', 'cart-cns'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('cart-err').style.display = 'none';
  document.getElementById('modal-cartorio-bg').classList.remove('hidden');
  setTimeout(() => document.getElementById('cart-nome').focus(), 60);
}

async function saveCartorio() {
  const nome = document.getElementById('cart-nome').value.trim();
  const errEl = document.getElementById('cart-err');
  if (!nome) {
    errEl.textContent = 'Nome é obrigatório.';
    errEl.style.display = '';
    return;
  }
  errEl.style.display = 'none';
  const body = {
    nome,
    municipio: document.getElementById('cart-mun').value.trim() || null,
    uf: (document.getElementById('cart-uf').value.trim() || null)?.toUpperCase(),
    cns: document.getElementById('cart-cns').value.trim() || null
  };
  const res = await fetch(A1.tbl('cartorios'), {
    method: 'POST',
    headers: { ...A1.headers(), Prefer: 'return=minimal' },
    body: JSON.stringify(body)
  });
  if (res.ok || res.status === 201) {
    toast('Cartório cadastrado.', 'success');
    closeModal('modal-cartorio-bg');
    G.cartoriosLoaded = false;
    loadCartorios();
  } else {
    const err = await res.json().catch(() => ({}));
    errEl.textContent = err.message || 'Erro ao salvar.';
    errEl.style.display = '';
  }
}
