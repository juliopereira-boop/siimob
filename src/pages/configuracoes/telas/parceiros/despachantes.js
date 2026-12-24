// ─── Configurações › Despachantes ────────────────────────────────────────
// /configuracoes/parceiros/despachantes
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
  editDespachante: el => openDespModal(el.dataset.id),
  deleteDespachante: el => deleteDespachante(el.dataset.id),
  filtrarDespachantes: () => filtrarDespachantes(),
  openDespModal: () => openDespModal(),
  saveDespachante: () => saveDespachante()
});

export async function loadDespachantes() {
  G.despLoaded = true;
  const list = _listaEl('desp-list');
  if (!list) return;
  list.innerHTML = '<p style="color:#888;padding:1rem">Carregando…</p>';
  try {
    const rows = await fetch(A1.tbl('despachantes') + '?order=nome.asc', { headers: A1.headers() }).then(r =>
      r.json()
    );
    G.despachantes = Array.isArray(rows) ? rows : [];
  } catch (e) {
    list.innerHTML = '<p style="color:#c00;padding:1rem">Erro ao carregar despachantes.</p>';
    return;
  }
  renderDespachantes();
}

function renderDespachantes() {
  const list = _listaEl('desp-list');
  if (!list) return;
  const q = (document.getElementById('desp-search')?.value || '').toLowerCase();
  const rows = (G.despachantes || []).filter(d =>
    _combina(`${d.nome || ''} ${d.email || ''} ${d.telefone || ''}`, q)
  );
  if (!rows.length) {
    list.innerHTML = `<p style="color:#888;padding:1rem">${(G.despachantes || []).length ? 'Nenhum despachante encontrado.' : 'Nenhum despachante cadastrado.'}</p>`;
    return;
  }
  list.innerHTML = rows
    .map(
      d => `
      <div class="cfg-list-row">
        <div>
          <div class="cfg-list-name">${esc(d.nome) || '—'}</div>
          <div class="cfg-list-sub">${esc(d.email || '')} ${d.telefone ? '· ' + esc(d.telefone) : ''}</div>
        </div>
        <div style="display:flex;align-items:center;gap:.4rem">
          ${idChip(d.id)}
          <button class="btn btn-ghost btn-sm" data-acao="editDespachante" data-id="${esc(d.id)}">Editar</button>
          <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteDespachante" data-id="${esc(d.id)}">Excluir</button>
        </div>
      </div>`
    )
    .join('');
}
function filtrarDespachantes() {
  renderDespachantes();
}

// O que está aberto na janela: null = cadastro novo.
let EDITANDO = null;
const CAMPOS = { 'desp-nome': 'nome', 'desp-cpf': 'cpf_cnpj', 'desp-email': 'email', 'desp-tel': 'telefone' };

function openDespModal(id) {
  const atual = id ? (G.despachantes || []).find(x => x.id === id) : null;
  EDITANDO = atual ? atual.id : null;
  document.getElementById('desp-title').textContent = atual ? 'Editar despachante' : 'Novo despachante';
  Object.entries(CAMPOS).forEach(([campo, coluna]) => {
    const el = document.getElementById(campo);
    if (el) el.value = (atual && atual[coluna]) || '';
  });
  document.getElementById('desp-err').style.display = 'none';
  document.getElementById('modal-desp-bg').classList.remove('hidden');
  setTimeout(() => document.getElementById('desp-nome').focus(), 60);
}

async function saveDespachante() {
  const nome = document.getElementById('desp-nome').value.trim();
  const errEl = document.getElementById('desp-err');
  if (!nome) {
    errEl.textContent = 'Nome é obrigatório.';
    errEl.style.display = '';
    return;
  }
  errEl.style.display = 'none';
  const body = {
    nome,
    cpf_cnpj: document.getElementById('desp-cpf').value.trim() || null,
    email: document.getElementById('desp-email').value.trim() || null,
    telefone: document.getElementById('desp-tel').value.trim() || null
  };
  try {
    await gravarCadastro('despachantes', EDITANDO, body);
  } catch (e) {
    errEl.textContent = e.message || 'Erro ao salvar.';
    errEl.style.display = '';
    return;
  }
  toast(EDITANDO ? 'Despachante atualizado.' : 'Despachante cadastrado.', 'success');
  closeModal('modal-desp-bg');
  loadDespachantes();
}

async function deleteDespachante(id) {
  const atual = (G.despachantes || []).find(x => x.id === id);
  if (await excluirCadastro('despachantes', id, atual?.nome)) loadDespachantes();
}
