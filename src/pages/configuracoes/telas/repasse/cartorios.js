// ─── Configurações › Cartórios ───────────────────────────────────────────
// /configuracoes/repasse/cartorios
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import {
  _combina,
  _listaEl,
  closeModal,
  excluirCadastro,
  gravarCadastro,
  idChip,
  toast
} from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  editCartorio: el => openCartorioModal(el.dataset.id),
  deleteCartorio: el => deleteCartorio(el.dataset.id),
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
          <button class="btn btn-ghost btn-sm" data-acao="editCartorio" data-id="${esc(c.id)}">Editar</button>
          <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteCartorio" data-id="${esc(c.id)}">Excluir</button>
        </div>
      </div>`
    )
    .join('');
}
function filtrarCartorios() {
  renderCartorios();
}

// O que está aberto na janela: null = cadastro novo.
let EDITANDO = null;
const CAMPOS = { 'cart-nome': 'nome', 'cart-mun': 'municipio', 'cart-uf': 'uf', 'cart-cns': 'cns' };

function openCartorioModal(id) {
  const atual = id ? (G.cartorios || []).find(x => x.id === id) : null;
  EDITANDO = atual ? atual.id : null;
  document.getElementById('cart-title').textContent = atual ? 'Editar cartório' : 'Novo cartório';
  Object.entries(CAMPOS).forEach(([campo, coluna]) => {
    const el = document.getElementById(campo);
    if (el) el.value = (atual && atual[coluna]) || '';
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
    // null (e não ausente) quando vazio: na edição, apagar a UF tem de apagar mesmo
    uf: document.getElementById('cart-uf').value.trim().toUpperCase() || null,
    cns: document.getElementById('cart-cns').value.trim() || null
  };
  try {
    await gravarCadastro('cartorios', EDITANDO, body);
  } catch (e) {
    errEl.textContent = e.message || 'Erro ao salvar.';
    errEl.style.display = '';
    return;
  }
  toast(EDITANDO ? 'Cartório atualizado.' : 'Cartório cadastrado.', 'success');
  closeModal('modal-cartorio-bg');
  loadCartorios();
}

async function deleteCartorio(id) {
  const atual = (G.cartorios || []).find(x => x.id === id);
  if (await excluirCadastro('cartorios', id, atual?.nome)) loadCartorios();
}
