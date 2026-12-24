// ─── Superadmin › Clientes ───────────────────────────────────────────────
// /superadmin: a lista, o cadastro, o plano e a situação de cada cliente.
import { cobrancaPrazos, seloPrazo } from '../../../modules/sa/cobranca-asaas.js';
import { precosCarregar, precosPlanosVigentes } from '../../../modules/sa/tabela-precos.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { saHash, saHeaders, saRest, setEl, toast } from '../base.js';
import { ALL_MODULES, PLANS, TENANTS, definirPlans, definirTenants } from '../estado.js';
import { loadAll } from '../painel.js';
import { autoCobrancaCheck } from './mensalidade.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  changePlan: el => changePlan(el.dataset.tenantId),
  createTenant: () => createTenant(),
  deleteTenant: el => deleteTenant(el.dataset.tenantId, el.dataset.tenantName),
  filterTenants: () => filterTenants(),
  reactivateTenant: el => reactivateTenant(el.dataset.tenantId),
  setUserLimit: el => setUserLimit(el.dataset.tenantId, el.value),
  suspendTenant: el => suspendTenant(el.dataset.tenantId),
  toggleCustomLimit: () => toggleCustomLimit()
});

export async function loadTenants() {
  const data = await fetch(saRest('a1_tenants') + '?order=created_at.desc', { headers: saHeaders() }).then(
    r => r.json()
  );
  definirTenants(Array.isArray(data) ? data : []);
  renderTenantsTable(TENANTS);
  document.getElementById('sa-tenant-count').textContent = `${TENANTS.length} clientes`;
  autoCobrancaCheck();
  carregarPrazos();
}

// Contagem para o bloqueio de quem está com fatura vencida (cobrança Asaas).
// Vem depois da lista: se a cobrança não estiver instalada, a lista segue igual.
/** @type {Map<string, any>} */
let PRAZOS = new Map();
async function carregarPrazos() {
  try {
    PRAZOS = await cobrancaPrazos();
  } catch {
    PRAZOS = new Map();
  }
  if (TENANTS.length) renderTenantsTable(_filtered.length ? _filtered : TENANTS);
}

export async function loadPlans() {
  const data = await fetch(saRest('a1_plans'), { headers: saHeaders() })
    .then(r => r.json())
    .catch(() => []);
  definirPlans(Array.isArray(data) ? data : []);
  preencherPlanosDoCadastro();
  await precosCarregar(PLANS);
}

// O cadastro de cliente oferece os planos da tabela vigente (a1_plans com
// tabela 2026) + Customizado. Sem a tabela instalada, ficam as opções antigas
// do HTML. Clientes nos planos antigos continuam neles.
function preencherPlanosDoCadastro() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('n-plan'));
  const vigentes = precosPlanosVigentes(PLANS);
  if (!sel || !vigentes.length) return;
  const atual = sel.value;
  sel.innerHTML =
    vigentes
      .map(
        p =>
          `<option value="${esc(p.key)}">${esc(p.name)} · R$ ${Number(p.price_brl).toLocaleString('pt-BR')}/mês</option>`
      )
      .join('') + '<option value="custom">Customizado</option>';
  if ([...sel.options].some(o => o.value === atual)) sel.value = atual;
}

/** Limite de usuários de um plano (a1_plans; os antigos têm reserva fixa). */
function limiteDoPlano(/** @type {string} */ key) {
  const p = PLANS.find(x => x.key === key);
  if (p) return Number(p.max_users);
  return { starter: 3, pro: 10, enterprise: 30 }[key];
}

/** Nome do plano para mostrar (a1_plans; reserva para os antigos e Customizado). */
export function nomeDoPlano(/** @type {string} */ key) {
  const p = PLANS.find(x => x.key === key);
  if (p) return p.name;
  return { starter: 'Starter', pro: 'Pro', enterprise: 'Enterprise', custom: 'Customizado' }[key] || key;
}

export function updateKPIs() {
  setEl('kpi-total', TENANTS.length);
  setEl('kpi-ativos', TENANTS.filter(t => t.status === 'active').length);
  setEl('kpi-trial', TENANTS.filter(t => t.status === 'trial').length);
  setEl('kpi-susp', TENANTS.filter(t => t.status === 'suspended').length);
}

// ─── Tenants table ────────────────────────────────────────────────────────────
let _filtered = [];
export function renderTenantsTable(list) {
  _filtered = list;
  const tbody = document.getElementById('tenant-tbody');
  if (!list.length) {
    tbody.innerHTML =
      '<tr><td colspan="9" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum cliente cadastrado.</td></tr>';
    return;
  }
  const TIPO_LABELS = {
    construtora: 'Construtora',
    imobiliaria: 'Imobiliária',
    correspondente_bancario: 'Correspondente',
    despachante: 'Despachante'
  };
  tbody.innerHTML = list
    .map(t => {
      const tenantMods = ALL_MODULES.filter(m => m.tenant_id === t.id);
      const statusCls =
        t.status === 'active' ? 'badge-green' : t.status === 'trial' ? 'badge-amber' : 'badge-red';
      const tipoLabel = TIPO_LABELS[t.tipo_cliente] || '—';
      return `<tr>
      <td><span style="font-weight:700">${esc(t.name)}</span></td>
      <td><span class="mono">${esc(t.slug)}</span></td>
      <td><span style="font-size:.72rem;font-weight:600;color:var(--t2)">${tipoLabel}</span></td>
      <td><span class="badge badge-gray">${esc(t.plan_key)}</span></td>
      <td>
        <input type="number" value="${t.max_users}" min="1" style="width:4rem;border:1px solid var(--border);border-radius:4px;padding:.2rem .4rem;font-size:.75rem;text-align:center"
               data-acao-change="setUserLimit" data-tenant-id="${esc(t.id)}">
      </td>
      <td><span class="badge ${statusCls}">${t.status}</span>${seloPrazo(PRAZOS.get(t.id))}</td>
      <td style="font-size:.73rem;color:var(--t3)">${t.trial_ends_at ? new Date(t.trial_ends_at).toLocaleDateString('pt-BR') : '—'}</td>
      <td>
        <div style="display:flex;flex-wrap:wrap;gap:.25rem">
          ${tenantMods.map(m => `<span class="badge badge-emerald">${esc(m.module_key)}</span>`).join('') || '<span style="color:var(--t3);font-size:.72rem">nenhum</span>'}
        </div>
      </td>
      <td>
        <div style="display:flex;gap:.3rem;flex-wrap:wrap">
          <button class="btn btn-xs" style="background:#0E8C7F;color:#fff"
            title="${t.status === 'suspended' ? 'Acessar em modo suporte — cliente suspenso' : 'Acessar cliente'}"
            data-acao="accessTenant" data-tenant-id="${esc(t.id)}" data-slug="${esc(t.slug)}" data-tenant-name="${esc(t.name)}">Acessar</button>
          <button class="btn btn-primary btn-xs" data-acao="openUsersModal" data-tenant-id="${esc(t.id)}" data-tenant-name="${esc(t.name)}" title="Usuários">Usuários</button>
          <button class="btn btn-ghost btn-xs" data-acao="changePlan" data-tenant-id="${esc(t.id)}">Plano</button>
          <button class="btn btn-ghost btn-xs" style="color:#7c3aed;border-color:#e0e7ff" data-acao="openContrato" data-tenant-id="${esc(t.id)}">Contrato</button>
          <button class="btn btn-ghost btn-xs" style="color:#0d9488;border-color:#ccfbf1" data-acao="openCobranca" data-tenant-id="${esc(t.id)}" data-name="${esc(t.name)}" data-email="${esc(t.email || '')}">Cobrança<span id="cob-hint-${t.id}" style="margin-left:.3rem;font-size:.62rem;font-weight:700"></span></button>
          ${
            t.status !== 'suspended'
              ? `<button class="btn btn-danger btn-xs" data-acao="suspendTenant" data-tenant-id="${esc(t.id)}">Suspender</button>`
              : `<button class="btn btn-warn btn-xs" data-acao="reactivateTenant" data-tenant-id="${esc(t.id)}">Reativar</button>`
          }
          <button class="btn btn-danger btn-xs" style="background:#7f1d1d;color:#fff;border-color:#991b1b" data-acao="deleteTenant" data-tenant-id="${esc(t.id)}" data-tenant-name="${esc(t.name)}">Excluir</button>
        </div>
      </td>
    </tr>`;
    })
    .join('');
}

function filterTenants() {
  const q = document.getElementById('tenant-search').value.toLowerCase();
  const list = q
    ? TENANTS.filter(t => t.name.toLowerCase().includes(q) || t.slug.toLowerCase().includes(q))
    : TENANTS;
  renderTenantsTable(list);
}

export function populateTenantSelect() {
  const sel = document.getElementById('mod-tenant');
  const cur = sel.value;
  sel.innerHTML =
    '<option value="">Selecione um cliente...</option>' +
    TENANTS.map(t => `<option value="${esc(t.id)}">${esc(t.name)} (${esc(t.slug)})</option>`).join('');
  if (cur) sel.value = cur;
}

// ─── Tenant CRUD ──────────────────────────────────────────────────────────────
const SLUGS_RESERVADOS = [
  'login',
  'entrar',
  'conheca',
  'siimob',
  'blog',
  'links',
  'contato',
  'manual',
  'superadmin',
  'indica',
  'indicasii',
  'cadastro-corretor',
  'static',
  'assets',
  'images',
  'src'
];

async function createTenant() {
  const name = document.getElementById('n-name').value.trim();
  const slug = document
    .getElementById('n-slug')
    .value.trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  const email = document.getElementById('n-email').value.trim();
  const plan = document.getElementById('n-plan').value;
  const cnpj = document.getElementById('n-cnpj').value.trim();
  const tipo = document.getElementById('n-tipo').value;
  const trialDays = parseInt(document.getElementById('n-trial').value) || 0;
  const ownerName = document.getElementById('n-owner-name').value.trim();
  const ownerCpf = document.getElementById('n-owner-cpf').value.replace(/\D/g, '');
  const ownerPw = document.getElementById('n-owner-pw').value;
  const errEl = document.getElementById('n-err');

  errEl.style.display = 'none';
  if (!name || !slug || !email) {
    nErr('Preencha nome, slug e e-mail.');
    return;
  }
  // Endereços do site e do sistema: uma empresa com esse slug teria rotas
  // engolidas (siimob.com/blog/geral abriria o blog, não a empresa).
  if (SLUGS_RESERVADOS.includes(slug)) {
    nErr(`O slug "${slug}" é um endereço do site. Escolha outro.`);
    return;
  }
  if (!ownerName || !ownerCpf || !ownerPw) {
    nErr('Preencha os dados do usuário owner.');
    return;
  }
  if (ownerPw.length < 8) {
    nErr('Senha mínima: 8 caracteres.');
    return;
  }

  let maxUsers = limiteDoPlano(plan);
  if (plan === 'custom') {
    maxUsers = parseInt(document.getElementById('n-custom-limit').value);
    if (!maxUsers || maxUsers < 1) {
      nErr('Informe o limite de usuários para o plano customizado.');
      return;
    }
  }
  const tenantPayload = {
    name,
    slug,
    email,
    cnpj,
    plan_key: plan,
    tipo_cliente: tipo,
    max_users: maxUsers,
    status: trialDays > 0 ? 'trial' : 'active'
  };
  if (trialDays > 0) {
    tenantPayload.trial_ends_at = new Date(Date.now() + trialDays * 86400000).toISOString();
  }

  const tenantRes = await fetch(saRest('a1_tenants'), {
    method: 'POST',
    headers: saHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify(tenantPayload)
  });

  if (!tenantRes.ok) {
    const err = await tenantRes.json();
    nErr(err?.message?.includes('unique') ? 'Slug já em uso.' : `Erro: ${err?.message}`);
    return;
  }

  const [tenant] = await tenantRes.json();
  const hash = await saHash(ownerPw);
  const userRes = await fetch(saRest('a1_users'), {
    method: 'POST',
    headers: saHeaders(),
    body: JSON.stringify({
      tenant_id: tenant.id,
      name: ownerName,
      cpf: ownerCpf,
      password_hash: hash,
      role: 'owner',
      is_active: true
    })
  });

  if (!userRes.ok) {
    toast(`Tenant criado, mas erro ao criar owner. Use botão Usuários para criar manualmente.`, 'warn');
  } else {
    toast(
      `Cliente "${name}" criado! Login: /${slug}/login | CPF: ${document.getElementById('n-owner-cpf').value}`,
      'success'
    );
  }

  ['n-name', 'n-slug', 'n-email', 'n-cnpj', 'n-owner-name', 'n-owner-cpf', 'n-owner-pw'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('n-tipo').value = 'construtora';
  const selPlano = /** @type {HTMLSelectElement} */ (document.getElementById('n-plan'));
  selPlano.value = selPlano.options[0] ? selPlano.options[0].value : 'starter';
  document.getElementById('n-custom-limit').value = '';
  document.getElementById('n-custom-limit-wrap').style.display = 'none';
  await loadAll();
}

function toggleCustomLimit() {
  const isCustom = document.getElementById('n-plan').value === 'custom';
  document.getElementById('n-custom-limit-wrap').style.display = isCustom ? '' : 'none';
  if (!isCustom) document.getElementById('n-custom-limit').value = '';
}

function nErr(msg) {
  const el = document.getElementById('n-err');
  el.textContent = msg;
  el.style.display = 'block';
}

async function changePlan(tenantId) {
  const vigentes = precosPlanosVigentes(PLANS);
  const opcoes = vigentes.length
    ? [...vigentes.map(p => p.key), 'custom']
    : ['starter', 'pro', 'enterprise', 'custom'];
  const lista = vigentes.length
    ? vigentes
        .map(p => `${p.key} (${p.name}, R$ ${Number(p.price_brl).toLocaleString('pt-BR')})`)
        .join('\n') + '\ncustom'
    : opcoes.join(' / ');
  const plan = (prompt(`Novo plano:\n${lista}`) || '').trim();
  if (!opcoes.includes(plan)) {
    toast('Plano inválido.', 'error');
    return;
  }
  const maxUsers = plan === 'custom' ? 999 : limiteDoPlano(plan);
  await fetch(`${saRest('a1_tenants')}?id=eq.${tenantId}`, {
    method: 'PATCH',
    headers: saHeaders(),
    body: JSON.stringify({ plan_key: plan, max_users: maxUsers, status: 'active' })
  });
  toast('Plano atualizado.', 'success');
  await loadTenants();
  updateKPIs();
}

async function deleteTenant(tenantId, tenantName) {
  const confirm1 = confirm(
    `Excluir o cliente "${tenantName}"?\n\nTodos os usuários, dados e módulos serão removidos permanentemente. Esta ação NÃO pode ser desfeita.`
  );
  if (!confirm1) return;
  const typed = prompt(`Para confirmar, digite exatamente o nome do cliente:\n\n${tenantName}`);
  if (typed !== tenantName) {
    toast('Nome não confere. Exclusão cancelada.', 'error');
    return;
  }

  // Uma chamada só, no banco, numa transação: ou apaga o cliente com tudo o que
  // é dele, ou não apaga nada. Antes eram quatro DELETE soltos daqui do
  // navegador: as licenças saíam e o resto travava (409), deixando o cliente
  // pela metade. Ver database/migrations/2026-11-25_excluir_cliente.sql.
  try {
    const res = await fetch(saRest('rpc/a1_sa_excluir_cliente'), {
      method: 'POST',
      headers: saHeaders(),
      body: JSON.stringify({ p_tenant: tenantId })
    });
    const r = await res.json().catch(() => null);
    if (res.ok && r && r.ok) {
      toast(`Cliente "${tenantName}" excluído permanentemente.`, 'info');
      await loadAll();
    } else if (r && r.erro === 'nao_encontrado') {
      toast('Este cliente já não existe.', 'warn');
      await loadAll();
    } else if (res.status === 404) {
      toast(
        'A exclusão ainda não foi instalada no banco (2026-11-25_excluir_cliente.sql). Nada foi apagado.',
        'error'
      );
    } else {
      toast('Não foi possível excluir. Nada foi apagado.', 'error');
    }
  } catch {
    toast('Não foi possível excluir. Nada foi apagado.', 'error');
  }
}

async function suspendTenant(tenantId) {
  if (!confirm('Suspender este cliente? O acesso será bloqueado imediatamente.')) return;
  const res = await fetch(`${saRest('a1_tenants')}?id=eq.${tenantId}`, {
    method: 'PATCH',
    headers: saHeaders({ Prefer: 'return=representation' }),
    body: JSON.stringify({ status: 'suspended' })
  });
  if (!res.ok) {
    const erro = await res.json().catch(() => ({}));
    toast('Não foi possível suspender: ' + (erro.message || `HTTP ${res.status}`), 'error');
    return;
  }
  const alterados = await res.json().catch(() => []);
  if (!alterados.length || alterados[0].status !== 'suspended') {
    toast('A suspensão não foi confirmada pelo banco.', 'error');
    return;
  }
  toast('Conta suspensa.', 'warn');
  await loadTenants();
  updateKPIs();
}

async function reactivateTenant(tenantId) {
  await fetch(`${saRest('a1_tenants')}?id=eq.${tenantId}`, {
    method: 'PATCH',
    headers: saHeaders(),
    body: JSON.stringify({ status: 'active' })
  });
  toast('Conta reativada.', 'success');
  await loadTenants();
  updateKPIs();
}

async function setUserLimit(tenantId, val) {
  await fetch(`${saRest('a1_tenants')}?id=eq.${tenantId}`, {
    method: 'PATCH',
    headers: saHeaders(),
    body: JSON.stringify({ max_users: parseInt(val) })
  });
  toast('Limite atualizado.', 'success');
}
