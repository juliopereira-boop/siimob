// ─── Superadmin › Módulos ────────────────────────────────────────────────
// /superadmin/modulos: a licença de cada cliente.
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { saHeaders, saRest, toast } from '../base.js';
import { ALL_MODULES, MODULES_DEF, TENANTS, definirAllModules } from '../estado.js';
import { renderTenantsTable } from './clientes.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  loadTenantModulesFor
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeDespLimitModal: () => closeDespLimitModal(),
  confirmDespLimit: () => confirmDespLimit(),
  fecharLimitePeloFundo: (el, ev) => {
    if (ev.target === el) closeDespLimitModal();
  },
  loadTenantModulesFor: () => loadTenantModulesFor(),
  lockModuleFor: el => lockModuleFor(el.dataset.tenantId, el.dataset.moduleKey),
  unlockModuleFor: el => unlockModuleFor(el.dataset.tenantId, el.dataset.moduleKey)
});

// Dependência entre módulos. Não é bloqueio: Venda funciona sozinho para
// quem já negocia fora do sistema. É aviso — sem Pré-análise, o caminho
// automático "aprovou → abre o comercial" simplesmente não existe, e é melhor
// dizer isso na hora de liberar do que o cliente descobrir depois.
function avisoDependencia(mod, activeKeys) {
  const faltando = (mod.dependeDe || []).filter(k => !activeKeys.has(k));
  if (!faltando.length) return '';
  const nomes = faltando.map(k => (MODULES_DEF.find(m => m.key === k) || {}).name || k);
  return `<div style="font-size:.66rem;color:#9A6008;background:#FFFBEB;border:1px solid #FDE68A;
    border-radius:6px;padding:.35rem .5rem;margin-top:.4rem;line-height:1.4">
    Funciona sozinho, mas o fluxo automático precisa de <b>${esc(nomes.join(', '))}</b>.</div>`;
}

export async function loadAllModules() {
  const data = await fetch(saRest('a1_tenant_modules') + '?order=unlocked_at.desc', {
    headers: saHeaders()
  }).then(r => r.json());
  definirAllModules(Array.isArray(data) ? data : []);
  renderAllModulesTable();
  // A coluna "Módulos ativos" da lista de clientes lê ALL_MODULES, e as duas
  // cargas saem JUNTAS num Promise.all. Clientes são três linhas e chegavam
  // primeiro: a tabela desenhava com ALL_MODULES ainda vazio e todo cliente
  // saía "nenhum" — inclusive os que têm Pré-análise e Venda ligadas. Não era
  // licença faltando, era ordem de chegada.
  //
  // Redesenhar aqui conserta os dois lados: a corrida da carga inicial e a
  // coluna que também não acompanhava depois de ligar ou revogar um módulo.
  if (TENANTS.length) renderTenantsTable(TENANTS);
}

// ─── Modules ──────────────────────────────────────────────────────────────────
function loadTenantModulesFor() {
  const tenantId = document.getElementById('mod-tenant').value;
  if (!tenantId) {
    document.getElementById('mod-grid-wrap').innerHTML =
      '<div style="text-align:center;padding:3rem;color:var(--t3);font-size:.82rem">Selecione um cliente para gerenciar os módulos.</div>';
    return;
  }
  const tenant = TENANTS.find(t => t.id === tenantId);
  const activeKeys = new Set(ALL_MODULES.filter(m => m.tenant_id === tenantId).map(m => m.module_key));
  const tipo = tenant?.tipo_cliente;
  // Mostra apenas módulos ofertáveis para o tipo de cliente (ex.: CRM não aparece para Correspondente)
  const mods = MODULES_DEF.filter(mod => !mod.types || !tipo || mod.types.includes(tipo));

  document.getElementById('mod-grid-wrap').innerHTML = `
    <div style="font-size:.78rem;font-weight:700;margin-bottom:.75rem">
      Módulos de <strong>${esc(tenant?.name || tenantId)}</strong>
    </div>
    <div class="mod-grid">
      ${mods
        .map(mod => {
          const isActive = activeKeys.has(mod.key);
          const activeRow = ALL_MODULES.find(m => m.tenant_id === tenantId && m.module_key === mod.key);
          const expiryStr = activeRow?.expires_at
            ? `Expira: ${new Date(activeRow.expires_at).toLocaleDateString('pt-BR')}`
            : activeRow
              ? 'Permanente'
              : '';
          return `<div class="mod-card ${isActive ? 'active-mod' : ''}">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.35rem">
            <span class="badge ${isActive ? 'badge-emerald' : 'badge-gray'}">${isActive ? 'Ativo' : 'Inativo'}</span>
          </div>
          <div class="mod-name">${esc(mod.name)}</div>
          <div class="mod-key">${esc(mod.key)}</div>
          <div class="mod-desc">${esc(mod.desc)}</div>
          ${avisoDependencia(mod, activeKeys)}
          ${expiryStr ? `<div style="font-size:.68rem;color:var(--t3);margin-bottom:.45rem">${expiryStr}</div>` : ''}
          <div class="mod-actions">
            ${
              isActive
                ? `<button class="btn btn-danger btn-xs" data-acao="lockModuleFor" data-tenant-id="${esc(tenantId)}" data-module-key="${esc(mod.key)}">Revogar</button>`
                : `<button class="btn btn-primary btn-xs" data-acao="unlockModuleFor" data-tenant-id="${esc(tenantId)}" data-module-key="${esc(mod.key)}">Liberar</button>`
            }
          </div>
        </div>`;
        })
        .join('')}
    </div>`;
}

async function unlockModuleFor(tenantId, moduleKey) {
  // When enabling Registro for a Correspondente Bancário, ask for despachante limit first
  if (moduleKey === 'registro') {
    const tenant = TENANTS.find(t => t.id === tenantId);
    if (tenant && tenant.tipo_cliente === 'correspondente_bancario') {
      openDespLimitModal(tenantId, moduleKey);
      return;
    }
  }
  await _doUnlockModule(tenantId, moduleKey);
  toast(`Módulo "${moduleKey}" liberado.`, 'success');
}

async function lockModuleFor(tenantId, moduleKey) {
  if (!confirm(`Revogar acesso ao módulo "${moduleKey}"?`)) return;
  const res = await fetch(
    `${saRest('a1_tenant_modules')}?tenant_id=eq.${tenantId}&module_key=eq.${moduleKey}`,
    {
      method: 'DELETE',
      headers: saHeaders()
    }
  );
  if (res.ok) {
    toast(`Módulo "${moduleKey}" revogado.`, 'warn');
    await loadAllModules();
    loadTenantModulesFor();
    renderTenantsTable(TENANTS);
  } else {
    toast('Erro ao revogar módulo.', 'error');
  }
}

function renderAllModulesTable() {
  const tbody = document.getElementById('all-modules-tbody');
  tbody.innerHTML = ALL_MODULES.length
    ? ALL_MODULES.map(r => {
        const t = TENANTS.find(x => x.id === r.tenant_id);
        return `<tr>
          <td><span style="font-weight:600">${esc(t?.name || r.tenant_id?.slice(0, 8) || '—')}</span></td>
          <td><span class="badge badge-emerald">${esc(r.module_key)}</span></td>
          <td class="mono" style="font-size:.72rem">${new Date(r.unlocked_at).toLocaleString('pt-BR')}</td>
          <td style="color:${r.expires_at ? '#C87E12' : '#0B7568'};font-size:.73rem;font-weight:600">
            ${r.expires_at ? new Date(r.expires_at).toLocaleDateString('pt-BR') : 'Permanente'}
          </td>
          <td style="font-size:.72rem;color:var(--t3)">${esc(r.unlocked_by || '—')}</td>
          <td>
            <button class="btn btn-danger btn-xs" data-acao="lockModuleFor" data-tenant-id="${esc(r.tenant_id)}" data-module-key="${esc(r.module_key)}">Revogar</button>
          </td>
        </tr>`;
      }).join('')
    : '<tr><td colspan="6" style="padding:1.5rem;text-align:center;color:var(--t3)">Nenhum módulo liberado manualmente.</td></tr>';
}

// ─── Despachante limit popup ──────────────────────────────────────────────────
let _pendingUnlock = null;

function openDespLimitModal(tenantId, moduleKey) {
  _pendingUnlock = { tenantId, moduleKey };
  document.getElementById('desp-limit-input').value = '';
  document.getElementById('desp-limit-err').style.display = 'none';
  document.getElementById('modal-desp-limit').classList.remove('hidden');
  setTimeout(() => document.getElementById('desp-limit-input').focus(), 80);
}

export function closeDespLimitModal() {
  document.getElementById('modal-desp-limit').classList.add('hidden');
  _pendingUnlock = null;
}

async function confirmDespLimit() {
  const val = parseInt(document.getElementById('desp-limit-input').value, 10);
  const errEl = document.getElementById('desp-limit-err');
  if (!val || val < 1) {
    errEl.textContent = 'Informe um número válido (mínimo 1).';
    errEl.style.display = '';
    return;
  }
  if (!_pendingUnlock) {
    closeDespLimitModal();
    return;
  }
  const { tenantId, moduleKey } = _pendingUnlock;
  closeDespLimitModal();

  // Store limit locally (keyed by tenantId) — replace with DB column if schema allows
  const limits = JSON.parse(localStorage.getItem('a1_desp_limits') || '{}');
  limits[tenantId] = val;
  localStorage.setItem('a1_desp_limits', JSON.stringify(limits));

  // Proceed with actual unlock
  await _doUnlockModule(tenantId, moduleKey);
  toast(
    `Módulo Registro liberado · ${val} despachante${val > 1 ? 's' : ''} permitido${val > 1 ? 's' : ''}.`,
    'success'
  );
}

async function _doUnlockModule(tenantId, moduleKey) {
  const expiresAt = document.getElementById('mod-expires')?.value || null;
  const res = await fetch(saRest('a1_tenant_modules'), {
    method: 'POST',
    headers: saHeaders({ Prefer: 'resolution=merge-duplicates' }),
    body: JSON.stringify({
      tenant_id: tenantId,
      module_key: moduleKey,
      unlocked_by: 'superadmin@corban.app',
      expires_at: expiresAt ? new Date(expiresAt).toISOString() : null
    })
  });
  if (res.ok) {
    await loadAllModules();
    loadTenantModulesFor();
    renderTenantsTable(TENANTS);
  } else {
    toast('Erro ao liberar módulo.', 'error');
  }
}
