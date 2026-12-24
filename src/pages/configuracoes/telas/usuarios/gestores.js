// ─── Configurações › Usuários Gestores ───────────────────────────────────
// /configuracoes/usuarios/gestores
import { A1 } from '../../../../shared/api/config.js';
import { a1ClearModuleCache, a1HasModule } from '../../../../shared/auth/auth.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { SENHA_MINIMA, closeModal, idChip, openModal, sha256, toast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteGestor: el => deleteGestor(el.dataset.id),
  openGestor: el => openGestor(el.dataset.id ?? null),
  saveGestor: () => saveGestor()
});

// ═══ Usuários gestores ════════════════════════════════════════════════════════
// Gestor vive em a1_users (role owner/admin) e entra pelo login de Gestor.
// Só gestor cadastra gestor — a regra vale na tela E no banco: a política de
// a1_users só aceita escrita de quem tem papel owner/admin na sessão.
let GESTORES = [];
function souGestor() {
  return G.user && (G.user.role === 'owner' || G.user.role === 'admin');
}

export async function loadGestores() {
  if (!souGestor()) {
    document.getElementById('gestor-tbody').innerHTML =
      '<tr><td colspan="6" class="pt-empty">Somente gestor.</td></tr>';
    return;
  }
  const [usuarios, marcas] = await Promise.all([
    fetch(
      `${A1.rest('a1_users')}?role=in.(owner,admin)&order=created_at.asc&select=id,name,cpf,email,role,is_active,created_at`,
      { headers: A1.headers() }
    )
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_user_permissions')}?select=user_id,permission`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => [])
  ]);
  GESTORES = Array.isArray(usuarios) ? usuarios : [];
  const por = {};
  (Array.isArray(marcas) ? marcas : []).forEach(x => {
    (por[x.user_id] ||= []).push(x.permission);
  });
  GESTORES.forEach(u => (u.dashboard_permissions = por[u.id] || []));
  renderGestores();
}
function renderGestores() {
  const tb = document.getElementById('gestor-tbody');
  if (!tb) return;
  if (!GESTORES.length) {
    tb.innerHTML = '<tr><td colspan="7" class="pt-empty">Nenhum gestor cadastrado.</td></tr>';
    return;
  }
  tb.innerHTML = GESTORES.map(
    u =>
      `<tr><td><b>${esc(u.name)}</b></td><td>${esc(u.cpf || '—')}</td><td>${esc(u.email || '—')}</td><td>${u.role === 'owner' ? 'Proprietário' : 'Gestor'}</td><td>${u.is_active !== false ? 'Ativo' : 'Inativo'}</td><td>${idChip(u.id)}</td><td><button class="btn btn-ghost btn-sm" data-acao="openGestor" data-id="${esc(u.id)}">Editar</button> ${u.id === G.user.id ? '' : `<button class="btn btn-danger btn-sm" data-acao="deleteGestor" data-id="${esc(u.id)}">Excluir</button>`}</td></tr>`
  ).join('');
}
let EDIT_GESTOR_ID = null;
const GE_DASHBOARDS = [
  ['ver_dashboard_lead', 'crm', 'Leads'],
  ['ver_dashboard_pre_analise', 'PRE_ANALISE', 'Pré-análise'],
  ['ver_dashboard_venda', 'COMERCIAL', 'Venda'],
  ['ver_dashboard_repasse', 'repasse', 'Repasse'],
  ['ver_dashboard_registro', 'registro', 'Registro']
];
async function geMontarDashboards(u) {
  const box = document.getElementById('ge-dashboard-checks');
  if (!box) return;
  const marcadas = new Set(u?.dashboard_permissions || []);
  box.innerHTML = GE_DASHBOARDS.map(
    ([k, m, l]) =>
      `<label data-modulo="${m}" style="display:none;align-items:center;gap:.25rem;font-size:.78rem"><input class="ge-dashboard-perm" type="checkbox" value="${k}" ${marcadas.has(k) ? 'checked' : ''}> ${l}</label>`
  ).join('');
  const tem = await Promise.all(GE_DASHBOARDS.map(([, m]) => a1HasModule(m).catch(() => false)));
  [...box.children].forEach((el, i) => (el.style.display = tem[i] === true ? 'flex' : 'none'));
}
function openGestor(id) {
  if (!souGestor()) {
    toast('Somente gestor.', 'error');
    return;
  }
  const u = id ? GESTORES.find(x => x.id === id) : null;
  EDIT_GESTOR_ID = u?.id || null;
  document.getElementById('gestor-modal-title').textContent = u ? 'Editar gestor' : 'Novo gestor';
  document.getElementById('ge-name').value = u?.name || '';
  document.getElementById('ge-cpf').value = u?.cpf || '';
  document.getElementById('ge-email').value = u?.email || '';
  document.getElementById('ge-password').value = '';
  document.getElementById('ge-role').value = u?.role || 'admin';
  document.getElementById('ge-active').checked = u ? u.is_active !== false : true;
  openModal('modal-gestor-bg');
  geMontarDashboards(u);
}
async function saveGestor() {
  if (!souGestor()) return;
  const name = document.getElementById('ge-name').value.trim(),
    cpf = document.getElementById('ge-cpf').value.replace(/\D/g, ''),
    pw = document.getElementById('ge-password').value;
  if (!name || cpf.length !== 11) {
    toast('Informe o nome e o CPF com 11 dígitos.', 'error');
    return;
  }
  // Na edição, em branco mantém a atual.
  if ((!EDIT_GESTOR_ID || pw) && pw.length < SENHA_MINIMA) {
    toast(`A senha deve ter ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }
  const body = {
    tenant_id: G.user.tenant_id,
    name,
    cpf,
    email: document.getElementById('ge-email').value.trim(),
    role: document.getElementById('ge-role').value,
    is_active: document.getElementById('ge-active').checked
  };
  if (pw) body.password_hash = await sha256(pw + '::a1');
  const res = EDIT_GESTOR_ID
    ? // `select=id` também aqui: a linha inteira tem a coluna da senha, que não é
      // legível, e pedindo tudo de volta o banco recusava a edição do gestor.
      await fetch(`${A1.rest('a1_users')}?id=eq.${EDIT_GESTOR_ID}&select=id`, {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(body)
      })
    : await fetch(`${A1.rest('a1_users')}?select=id`, {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(body)
      });
  if (!res.ok) {
    toast('Erro ao salvar gestor.', 'error');
    return;
  }
  const id = EDIT_GESTOR_ID || ((await res.json().catch(() => []))[0] || {}).id;
  if (!id) {
    toast('Gestor salvo; não foi possível salvar os módulos.', 'error');
    return;
  }
  const keys = ['dashboard_access_configured', ...GE_DASHBOARDS.map(x => x[0])];
  await fetch(`${A1.rest('a1_user_permissions')}?user_id=eq.${id}&permission=in.(${keys.join(',')})`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  const selected = [...document.querySelectorAll('.ge-dashboard-perm:checked')].map(x => x.value);
  const p = await fetch(A1.rest('a1_user_permissions'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(
      ['dashboard_access_configured', ...selected].map(permission => ({ user_id: id, permission }))
    )
  });
  if (!p.ok) {
    toast('Gestor salvo, mas os módulos não foram gravados.', 'error');
    return;
  }
  a1ClearModuleCache();
  toast('Gestor e módulos atualizados', 'success');
  closeModal('modal-gestor-bg');
  loadGestores();
}

async function deleteGestor(id) {
  if (!souGestor()) {
    toast('Somente um gestor pode remover outro gestor.', 'error');
    return;
  }
  if (id === G.user.id) {
    toast('Você não pode excluir o próprio usuário.', 'error');
    return;
  }
  const u = GESTORES.find(x => x.id === id);
  if (!confirm(`Excluir o gestor ${u ? u.name : ''}? Ele perde o acesso ao sistema.`)) return;
  const res = await fetch(`${A1.rest('a1_users')}?id=eq.${id}`, { method: 'DELETE', headers: A1.headers() });
  if (res.ok) {
    toast('Gestor excluído', 'info');
    loadGestores();
  } else toast('Não foi possível excluir', 'error');
}
