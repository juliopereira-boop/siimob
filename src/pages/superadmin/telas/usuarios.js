// ─── Superadmin › Usuários do cliente ────────────────────────────────────
// A janela de pessoas, aberta pela lista de clientes.
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { openModal, saHash, saHeaders, saRest, toast } from '../base.js';
import { TENANTS } from '../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openUsersModal
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  createUserForTenant: () => createUserForTenant(),
  deleteUser: el => deleteUser(el.dataset.userId, el.dataset.userName),
  openUsersModal: el => openUsersModal(el.dataset.tenantId, el.dataset.tenantName),
  resetPw: el => resetPw(el.dataset.userId),
  remover2fa: el => remover2fa(el.dataset.cpf, el.dataset.nome),
  toggleUser: el => toggleUser(el.dataset.userId, el.dataset.current === 'true')
});

// ─── Users modal ──────────────────────────────────────────────────────────────
export let ACTIVE_TENANT_ID = null;
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirActiveTenantId(valor) {
  ACTIVE_TENANT_ID = valor;
}

async function openUsersModal(tenantId, tenantName) {
  ACTIVE_TENANT_ID = tenantId;
  document.getElementById('um-tenant-name').textContent = tenantName;
  ['um-name', 'um-cpf', 'um-pw'].forEach(id => (document.getElementById(id).value = ''));
  document.getElementById('um-err').style.display = 'none';
  openModal('modal-users');
  await loadTenantUsers();
}

// A janela mostrava só a1_users — os gestores. Correspondente, analista e
// corretor vivem em a1_partners e ficavam invisíveis aqui, que é justamente
// onde estão quase todos os problemas relatados pelos clientes. Agora aparecem
// os dois, cada um com o botão de entrar como ele.
async function loadTenantUsers() {
  const [users, partners, com2fa] = await Promise.all([
    fetch(`${saRest('a1_users')}?tenant_id=eq.${ACTIVE_TENANT_ID}&order=created_at.asc`, {
      headers: saHeaders()
    })
      .then(r => r.json())
      .catch(() => []),
    fetch(
      `${saRest('a1_partners')}?tenant_id=eq.${ACTIVE_TENANT_ID}&select=id,name,cpf,type,is_active,approved&order=name.asc`,
      { headers: saHeaders() }
    )
      .then(r => r.json())
      .catch(() => []),
    // Só o CPF: o segredo do autenticador nunca sai do banco.
    fetch(`${saRest('a1_acesso')}?tenant_id=eq.${ACTIVE_TENANT_ID}&totp=not.is.null&select=cpf`, {
      headers: saHeaders()
    })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
  ]);

  const t = TENANTS.find(x => x.id === ACTIVE_TENANT_ID) || {};
  // Empresa de um dono só que perdeu o celular: ninguém lá dentro consegue tirar.
  const cpfs2fa = new Set((Array.isArray(com2fa) ? com2fa : []).map(a => a.cpf));
  const botao2fa = p =>
    p.cpf && cpfs2fa.has(p.cpf)
      ? `<button class="btn btn-ghost btn-xs" title="Remover a verificação em duas etapas"
        data-acao="remover2fa" data-cpf="${esc(p.cpf)}" data-nome="${esc(p.name)}">Tirar 2FA</button>`
      : '';
  const botaoAcessar = (id, papel, nome) =>
    t.slug
      ? `<button class="btn btn-xs" style="background:#0d9488;color:#fff"
        title="Abrir o sistema numa aba nova, com a sessão desta pessoa"
        data-acao="acessarComo" data-tenant-id="${esc(ACTIVE_TENANT_ID)}" data-slug="${esc(t.slug)}" data-tenant-name="${esc(t.name)}" data-user-id="${esc(id)}" data-papel="${esc(papel)}" data-nome="${esc(nome)}">Acessar</button>`
      : '';

  const linhasUsuarios = (Array.isArray(users) ? users : [])
    // Fora os usuários-sombra. a1_partner_login cria, para cada parceiro que
    // entra, uma linha em a1_users com o mesmo CPF e role='partner' — é ela que
    // a sessão referencia. Listada aqui, a mesma pessoa aparecia DUAS vezes: uma
    // como "gestor" de papel partner e outra na família de parceiros logo abaixo.
    // Pior que confundir: a linha do sombra oferecia "Excluir", e apagá-la
    // arrebentaria o vínculo entre o login do parceiro e a sessão dele.
    .filter(u => u.role !== 'partner')
    .map(
      u => `<tr>
      <td style="font-weight:600">${esc(u.name)}</td>
      <td class="mono">${esc(u.cpf || '—')}</td>
      <td><span class="badge badge-gray">${esc(u.role)}</span></td>
      <td>${u.is_active ? '<span class="badge badge-green">Ativo</span>' : '<span class="badge badge-red">Inativo</span>'}</td>
      <td style="display:flex;gap:.3rem;flex-wrap:wrap">
        ${botaoAcessar(u.id, u.role, u.name)}
        <button class="btn btn-ghost btn-xs" data-acao="toggleUser" data-user-id="${esc(u.id)}" data-current="${esc(u.is_active)}">${u.is_active ? 'Desativar' : 'Ativar'}</button>
        <button class="btn btn-ghost btn-xs" data-acao="resetPw" data-user-id="${esc(u.id)}">Senha</button>
        ${botao2fa(u)}
        <button class="btn btn-danger btn-xs" data-acao="deleteUser" data-user-id="${esc(u.id)}" data-user-name="${esc(u.name)}">Excluir</button>
      </td>
    </tr>`
    )
    .join('');

  const ROTULO = {
    cca: 'correspondente',
    analista: 'analista',
    corretor: 'corretor',
    despachante: 'despachante',
    imobiliaria: 'imobiliária',
    coordenador: 'coordenador'
  };
  const linhasParceiros = (Array.isArray(partners) ? partners : [])
    // imobiliária e coordenador são cadastro, não gente que entra no sistema
    .filter(p => !['imobiliaria', 'coordenador'].includes(p.type))
    .map(
      p => `<tr>
      <td style="font-weight:600">${esc(p.name)}</td>
      <td class="mono">${esc(p.cpf || '—')}</td>
      <td><span class="badge badge-gray">${esc(ROTULO[p.type] || p.type || 'parceiro')}</span></td>
      <td>${
        p.is_active === false
          ? '<span class="badge badge-red">Inativo</span>'
          : p.approved === false
            ? '<span class="badge badge-gray">Aguardando</span>'
            : '<span class="badge badge-green">Ativo</span>'
      }</td>
      <td style="display:flex;gap:.3rem;flex-wrap:wrap">
        ${botaoAcessar(p.id, 'partner', p.name)}
        ${botao2fa(p)}
      </td>
    </tr>`
    )
    .join('');

  const cab = (txt, n) => `<tr><td colspan="5" style="padding:.45rem .6rem;background:#F1F5F9;
      font-size:.66rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--t3)">
      ${txt} · ${n}</td></tr>`;

  const html =
    linhasUsuarios || linhasParceiros
      ? (linhasUsuarios ? cab('Gestores e administradores', (users || []).length) + linhasUsuarios : '') +
        (linhasParceiros
          ? cab('Correspondentes, analistas e corretores', linhasParceiros.split('<tr>').length - 1) +
            linhasParceiros
          : '')
      : '<tr><td colspan="5" style="padding:1.5rem;text-align:center;color:var(--t3)">Nenhum usuário. Crie o primeiro acima.</td></tr>';

  document.getElementById('um-tbody').innerHTML = html;
}

async function createUserForTenant() {
  const name = document.getElementById('um-name').value.trim();
  const cpf = document.getElementById('um-cpf').value.replace(/\D/g, '');
  const pw = document.getElementById('um-pw').value;
  const role = document.getElementById('um-role').value;
  const errEl = document.getElementById('um-err');
  errEl.style.display = 'none';
  if (!name || !cpf || !pw) {
    errEl.textContent = 'Preencha todos os campos.';
    errEl.style.display = 'block';
    return;
  }
  if (pw.length < 8) {
    errEl.textContent = 'Senha mínima: 8 caracteres.';
    errEl.style.display = 'block';
    return;
  }
  const hash = await saHash(pw);
  const res = await fetch(saRest('a1_users'), {
    method: 'POST',
    headers: saHeaders(),
    body: JSON.stringify({
      tenant_id: ACTIVE_TENANT_ID,
      name,
      cpf,
      password_hash: hash,
      role,
      is_active: true
    })
  });
  if (res.ok) {
    toast('Usuário criado.', 'success');
    ['um-name', 'um-cpf', 'um-pw'].forEach(id => (document.getElementById(id).value = ''));
    loadTenantUsers();
  } else {
    const err = await res.json();
    errEl.textContent = err?.message?.includes('unique')
      ? 'CPF já cadastrado neste cliente.'
      : 'Erro ao criar.';
    errEl.style.display = 'block';
  }
}

async function toggleUser(userId, current) {
  await fetch(`${saRest('a1_users')}?id=eq.${userId}`, {
    method: 'PATCH',
    headers: saHeaders(),
    body: JSON.stringify({ is_active: !current })
  });
  toast(current ? 'Usuário desativado.' : 'Usuário ativado.', 'success');
  loadTenantUsers();
}

async function deleteUser(userId, userName) {
  if (!confirm(`Excluir permanentemente "${userName}"?\n\nEsta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${saRest('a1_users')}?id=eq.${userId}`, {
    method: 'DELETE',
    headers: saHeaders()
  });
  if (res.ok || res.status === 204) {
    toast(`Usuário "${userName}" excluído.`, 'info');
    loadTenantUsers();
  } else {
    toast('Erro ao excluir usuário.', 'error');
  }
}

async function remover2fa(cpf, nome) {
  if (
    !confirm(
      `Tirar a verificação em duas etapas de "${nome}"?\n\nConfirme antes, por telefone, que é a própria pessoa pedindo.`
    )
  )
    return;
  const res = await fetch(saRest('rpc/a1_sa_2fa_remover'), {
    method: 'POST',
    headers: saHeaders(),
    body: JSON.stringify({ p_tenant: ACTIVE_TENANT_ID, p_cpf: cpf })
  });
  const ok = res.ok && (await res.json().catch(() => false)) === true;
  toast(ok ? 'Verificação em duas etapas removida.' : 'Não foi possível remover.', ok ? 'success' : 'error');
  loadTenantUsers();
}

async function resetPw(userId) {
  const pw = prompt('Nova senha (mínimo 8 caracteres):');
  if (!pw || pw.length < 8) {
    toast('Senha inválida.', 'error');
    return;
  }
  const hash = await saHash(pw);
  await fetch(`${saRest('a1_users')}?id=eq.${userId}`, {
    method: 'PATCH',
    headers: saHeaders(),
    body: JSON.stringify({ password_hash: hash })
  });
  toast('Senha redefinida.', 'success');
}
