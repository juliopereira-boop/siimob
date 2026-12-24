// ─── Configurações › Bancos ──────────────────────────────────────────────
// /configuracoes/repasse/bancos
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
  editBanco: el => openBancoModal(el.dataset.id),
  deleteBanco: el => deleteBanco(el.dataset.id),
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
          <button class="btn btn-ghost btn-sm" data-acao="editBanco" data-id="${esc(b.id)}">Editar</button>
          <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteBanco" data-id="${esc(b.id)}">Excluir</button>
        </div>
      </div>`
    )
    .join('');
}
function filtrarBancos() {
  renderBancos();
}

// O que está aberto na janela: null = cadastro novo.
let EDITANDO = null;
const CAMPOS = { 'banco-nome': 'nome', 'banco-codigo': 'codigo' };

function openBancoModal(id) {
  const atual = id ? (G.bancos || []).find(x => x.id === id) : null;
  EDITANDO = atual ? atual.id : null;
  document.getElementById('banco-title').textContent = atual ? 'Editar banco' : 'Novo banco';
  Object.entries(CAMPOS).forEach(([campo, coluna]) => {
    const el = document.getElementById(campo);
    if (el) el.value = (atual && atual[coluna]) || '';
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
  try {
    await gravarCadastro('bancos', EDITANDO, body);
  } catch (e) {
    errEl.textContent = e.message || 'Erro ao salvar.';
    errEl.style.display = '';
    return;
  }
  toast(EDITANDO ? 'Banco atualizado.' : 'Banco cadastrado.', 'success');
  closeModal('modal-banco-bg');
  loadBancos();
}

async function deleteBanco(id) {
  const atual = (G.bancos || []).find(x => x.id === id);
  if (await excluirCadastro('bancos', id, atual?.nome)) loadBancos();
}
