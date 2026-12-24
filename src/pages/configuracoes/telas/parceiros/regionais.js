// ─── Configurações › Regionais ───────────────────────────────────────────
// /configuracoes/parceiros/regionais
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { etapasLista } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  addRegional: () => addRegional(),
  removeRegional: el => removeRegional(Number(el.dataset.i))
});

// ── Regionais (cadastro em a1_config key='regionais') ─────────────────────────

export async function loadRegionaisCfg() {
  try {
    const rows = await fetch(
      `${A1.rest('a1_config')}?tenant_id=eq.${G.user.tenant_id}&key=eq.regionais&select=value`,
      { headers: A1.headers() }
    ).then(r => r.json());
    let list = [];
    try {
      list = JSON.parse((rows && rows[0] && rows[0].value) || '[]');
    } catch {
      list = [];
    }
    G.regionais = Array.isArray(list) ? list : [];
  } catch {
    G.regionais = [];
  }
  renderRegionaisList();
}
function renderRegionaisList() {
  const el = document.getElementById('regionais-list');
  if (!el) return;
  const list = G.regionais || [];
  if (!list.length) {
    el.innerHTML = '<span style="color:var(--t3);font-size:.77rem">Nenhuma regional cadastrada ainda.</span>';
    return;
  }
  el.innerHTML = list
    .map(
      (r, i) => `
    <div style="display:flex;align-items:center;justify-content:space-between;padding:.5rem .7rem;border:1px solid var(--border);border-radius:8px;margin-bottom:.4rem">
      <span style="font-size:.82rem;font-weight:600;color:var(--t1)">${esc(r)}</span>
      <div style="display:flex;align-items:center;gap:.5rem">
        <code data-acao="copiarId" data-id="${esc(r)}" title="Regional é identificada pelo nome. Clique para copiar."
          style="cursor:pointer;font-size:.68rem;background:var(--bg);border:1px solid var(--border);border-radius:4px;padding:.1rem .35rem;color:var(--t3)">pelo nome</code>
        <button class="btn-icon" title="Remover" data-acao="removeRegional" data-i="${esc(i)}">🗑️</button>
      </div>
    </div>`
    )
    .join('');
}
function regErr(m) {
  const e = document.getElementById('reg-err');
  if (e) {
    e.textContent = m || '';
    e.style.display = m ? 'block' : 'none';
  }
}
async function persistRegionais() {
  const body = { tenant_id: G.user.tenant_id, key: 'regionais', value: JSON.stringify(G.regionais || []) };
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify(body)
  });
  return res.ok;
}
async function addRegional() {
  regErr('');
  const inp = document.getElementById('reg-new');
  const name = (inp.value || '').trim();
  if (!name) {
    regErr('Digite o nome da regional.');
    return;
  }
  if (!Array.isArray(G.regionais)) G.regionais = [];
  if (G.regionais.some(r => r.toLowerCase() === name.toLowerCase())) {
    regErr('Essa regional já existe.');
    return;
  }
  G.regionais.push(name);
  inp.value = '';
  renderRegionaisList();
  if (!(await persistRegionais())) {
    regErr('Erro ao salvar. Tente novamente.');
  }
}
async function removeRegional(i) {
  if (!Array.isArray(G.regionais)) return;
  G.regionais.splice(i, 1);
  renderRegionaisList();
  if (!(await persistRegionais())) {
    regErr('Erro ao salvar. Tente novamente.');
  }
}

// As regionais são cadastradas em Configurações > Regionais (a1_config), mas só
// eram carregadas ao abrir aquela tela. Quem ia direto para Empreendimentos
// pegava a lista vazia.
export async function garantirRegionais() {
  if (Array.isArray(G.regionais) && G.regionais.length) return G.regionais;
  try {
    const rows = await fetch(`${A1.rest('a1_config')}?key=eq.regionais&select=value`, {
      headers: A1.headers()
    }).then(r => r.json());
    let list = [];
    try {
      list = JSON.parse((rows && rows[0] && rows[0].value) || '[]');
    } catch {}
    G.regionais = Array.isArray(list) ? list : [];
  } catch {
    G.regionais = G.regionais || [];
  }
  return G.regionais;
}

// Monta o seletor de regional. Inclui a regional já gravada no registro que
// está sendo editado mesmo que ela não esteja mais no cadastro — sem isso o
// campo abria vazio e a regional era apagada no primeiro Salvar.
export function preencherSelectRegional(sel, atual) {
  if (!sel) return;
  const usadas = (Array.isArray(G.empreendimentos) ? G.empreendimentos : [])
    .map(e => e.regional)
    .filter(Boolean);
  const antigas = etapasLista()
    .map(s => s.group_key)
    .filter(Boolean); // modelo antigo
  const cadastradas = Array.isArray(G.regionais) ? G.regionais : [];
  const lista = [...new Set([...cadastradas, ...usadas, ...antigas, ...(atual ? [atual] : [])])]
    .filter(x => typeof x === 'string')
    .sort((x, y) => x.localeCompare(y));
  sel.innerHTML =
    '<option value="">Selecione...</option>' +
    lista.map(r => `<option value="${esc(r)}"${r === atual ? ' selected' : ''}>${esc(r)}</option>`).join('');
  sel.value = atual || '';
}
