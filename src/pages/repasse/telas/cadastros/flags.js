// ─── Repasse › Cadastros › Flags ─────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { cor, esc } from '../../../../shared/utils/texto.js';
import { motivoDoErro, toast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  addFlag: () => addFlag(),
  removeFlag: el => removeFlag(el.dataset.id)
});

// ─── Flags ────────────────────────────────────────────────────────────────────
export async function loadFlags() {
  G.flags = await fetch(`${A1.rest('a1_stage_flags')}?order=name.asc`, { headers: A1.headers() })
    .then(r => r.json())
    .catch(() => []);
  renderFlags();
  const el = document.getElementById('regionals-cfg-list');
  el.innerHTML = G.groups.length
    ? G.groups.map(g => `<div class="tag-item">${esc(g)}</div>`).join('')
    : '<span style="color:var(--t3);font-size:.77rem">Nenhuma regional. Defina group_key no Workflow.</span>';
}

function renderFlags() {
  const el = document.getElementById('flags-list');
  el.innerHTML = G.flags.length
    ? G.flags
        .map(
          f =>
            `<div class="tag-item"><span style="width:8px;height:8px;border-radius:50%;background:${cor(f.color)};display:inline-block"></span>${esc(f.name)}<span class="tag-rm" data-acao="removeFlag" data-id="${esc(f.id)}">x</span></div>`
        )
        .join('')
    : '<span style="color:var(--t3);font-size:.77rem">Nenhuma flag cadastrada.</span>';
}

async function addFlag() {
  const input = document.getElementById('new-flag-input'),
    name = input.value.trim();
  if (!name) {
    toast('Informe o nome', 'error');
    return;
  }
  if (G.flags.some(f => (f.name || '').toLowerCase() === name.toLowerCase())) {
    toast('Já existe uma flag com esse nome', 'error');
    return;
  }
  // tenant_id é obrigatório na tabela (NOT NULL) e exigido pela RLS — sem ele o
  // insert falhava e a flag nunca era criada. A cor vem do seletor ao lado, que
  // antes era ignorado (a cor ia fixa no código).
  const color = document.getElementById('new-flag-color')?.value || '#0E8C7F';
  const res = await fetch(A1.rest('a1_stage_flags'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify({ tenant_id: G.user.tenant_id, name, color })
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    toast('Erro ao criar flag: ' + (err.message || 'HTTP ' + res.status), 'error');
    return;
  }
  const [flag] = await res.json().catch(() => [null]);
  if (flag) {
    G.flags.push(flag);
    renderFlags();
    input.value = '';
    toast('Flag criada', 'success');
  } else toast('Erro ao criar flag', 'error');
}

async function removeFlag(id) {
  const res = await fetch(`${A1.rest('a1_stage_flags')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  }).catch(() => null);
  if (!res || !res.ok) {
    toast(res ? await motivoDoErro(res) : 'Sem resposta do servidor. A flag não foi removida.', 'error');
    return;
  }
  G.flags = G.flags.filter(f => f.id !== id);
  renderFlags();
  toast('Flag removida', 'info');
}
