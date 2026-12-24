// ─── Configurações › Tipos de documento ──────────────────────────────────
// /configuracoes/workflow/tipos-de-documento
import { a1DocsPadrao } from '../../../../modules/documentos/documentos.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { showToast } from '../../base.js';
import { G } from '../../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  switchDocTypeModule,
  toggleDocTypeObrigatorio,
  usarDocTypesPadrao
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteDocType: el => deleteDocType(el.dataset.id),
  saveDocType: () => saveDocType(),
  switchDocTypeModule: el => switchDocTypeModule(el.dataset.mod, el),
  toggleDocType: el => toggleDocType(el.dataset.id),
  toggleDocTypeObrigatorio: el => toggleDocTypeObrigatorio(el.dataset.id),
  usarDocTypesPadrao: () => usarDocTypesPadrao()
});

// ── Tipos de documento ───────────────────────────────────────────────────────
async function fetchDocTypes(force) {
  if (G.docTypes && !force) return G.docTypes;
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.doc_types&select=value`, { headers: A1.headers() })
    .then(r => r.json())
    .catch(() => []);
  let list = [];
  try {
    list = JSON.parse((rows && rows[0] && rows[0].value) || '[]');
  } catch {
    list = [];
  }
  G.docTypes = Array.isArray(list) ? list : [];
  return G.docTypes;
}
async function persistDocTypes() {
  const body = { tenant_id: G.user.tenant_id, key: 'doc_types', value: JSON.stringify(G.docTypes || []) };
  await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify(body)
  });
}
export async function initDocTypesView() {
  const _dtReg = document.getElementById('dt-mod-registro');
  if (_dtReg) _dtReg.style.display = G.hasRegistro ? '' : 'none';
  const _dtPA = document.getElementById('dt-mod-PRE_ANALISE');
  if (_dtPA) _dtPA.style.display = G.temPA ? '' : 'none';
  // Quem estava na aba de um módulo e perdeu a licença ficaria preso numa aba
  // que não existe mais, com a lista vazia e sem botão para sair.
  if (
    !G.docTypeModule ||
    (G.docTypeModule === 'registro' && !G.hasRegistro) ||
    (G.docTypeModule === 'PRE_ANALISE' && !G.temPA)
  )
    G.docTypeModule = 'repasse';
  document.querySelectorAll('#cfg-view-doctypes .dt-mod-btn').forEach(b => b.classList.remove('active'));
  const _act = document.getElementById('dt-mod-' + G.docTypeModule);
  if (_act) _act.classList.add('active');
  await fetchDocTypes(true);
  renderDocTypesList();
}
function switchDocTypeModule(mod, el) {
  G.docTypeModule = mod;
  document.querySelectorAll('#cfg-view-doctypes .dt-mod-btn').forEach(b => b.classList.remove('active'));
  el.classList.add('active');
  renderDocTypesList();
}
// O que a lista padrão deste módulo ainda tem a acrescentar. Comparação por
// nome em minúsculas: o gestor que já digitou "CPF" não deve receber outro.
function docTypesPadraoFaltando() {
  const mod = G.docTypeModule || 'repasse';
  const jaTem = new Set(
    (G.docTypes || []).filter(t => t.module === mod).map(t => (t.name || '').trim().toLowerCase())
  );
  return a1DocsPadrao(mod).filter(n => !jaTem.has(n.trim().toLowerCase()));
}

function pintarDocTypesPadrao() {
  const wrap = document.getElementById('dt-padrao-wrap');
  if (!wrap) return;
  const faltam = docTypesPadraoFaltando();
  // Módulo sem lista padrão, ou lista inteira já adotada: o botão sai de cena.
  // Botão que não faz nada é pior que botão ausente.
  wrap.style.display = faltam.length ? 'flex' : 'none';
  const hint = document.getElementById('dt-padrao-hint');
  if (hint)
    hint.textContent = faltam.length
      ? `Acrescenta ${faltam.length} tipo(s) sugerido(s): ${faltam.join(', ')}.`
      : '';
}

async function usarDocTypesPadrao() {
  const mod = G.docTypeModule || 'repasse';
  await fetchDocTypes();
  const faltam = docTypesPadraoFaltando();
  if (!faltam.length) {
    showToast('A lista padrão já está toda cadastrada', 'info');
    return;
  }
  // O índice entra no id porque Date.now() é o mesmo para o laço inteiro: sem
  // ele, dois tipos da mesma leva poderiam nascer com o mesmo id, e apagar um
  // apagaria o outro.
  faltam.forEach((name, i) => {
    G.docTypes.push({
      id: 't' + Date.now().toString(36) + i.toString(36) + Math.random().toString(36).slice(2, 6),
      name,
      module: mod,
      active: true
    });
  });
  await persistDocTypes();
  renderDocTypesList();
  showToast(`${faltam.length} tipo(s) da lista padrão cadastrado(s)`);
}

function renderDocTypesList() {
  const tb = document.getElementById('dt-tbody');
  if (!tb) return;
  pintarDocTypesPadrao();
  // Só Pré-análise e Repasse leem estes tipos; a do Registro fica guardada.
  document.getElementById('dt-so-cadastro').style.display = G.docTypeModule === 'registro' ? '' : 'none';
  const list = (G.docTypes || []).filter(t => t.module === (G.docTypeModule || 'repasse'));
  if (!list.length) {
    tb.innerHTML = '<tr><td colspan="4" class="pt-empty">Nenhum tipo cadastrado para este módulo.</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(t => {
      const on = t.active !== false;
      // A leitura do obrigatório é a mesma do banco: só o texto 'true' obriga.
      const obr = String(t.obrigatorio) === 'true';
      return `<tr>
      <td>${esc(t.name)}</td>
      <td><label style="display:flex;align-items:center;gap:.4rem;font-size:.75rem;cursor:pointer" title="Sem este documento anexado o processo não avança de etapa.">
        <input type="checkbox" ${obr ? 'checked' : ''} data-acao-change="toggleDocTypeObrigatorio" data-id="${esc(t.id)}" style="width:15px;height:15px;accent-color:#0E8C7F;cursor:pointer">
        ${obr ? 'Sim' : 'Não'}</label></td>
      <td><span style="font-size:.68rem;font-weight:700;padding:.15rem .5rem;border-radius:20px;background:${on ? '#dcfce7' : '#fee2e2'};color:${on ? '#166534' : '#b91c1c'}">${on ? 'Ativo' : 'Inativo'}</span></td>
      <td style="text-align:right;white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-acao="toggleDocType" data-id="${esc(t.id)}">${on ? 'Desativar' : 'Ativar'}</button>
        <button class="btn btn-danger btn-sm" data-acao="deleteDocType" data-id="${esc(t.id)}">Excluir</button>
      </td></tr>`;
    })
    .join('');
}
async function saveDocType() {
  const inp = document.getElementById('dt-name');
  const name = (inp.value || '').trim();
  if (!name) {
    showToast('Informe o nome do tipo', 'error');
    return;
  }
  await fetchDocTypes();
  const mod = G.docTypeModule || 'repasse';
  if ((G.docTypes || []).some(t => t.module === mod && (t.name || '').toLowerCase() === name.toLowerCase())) {
    showToast('Tipo já cadastrado', 'error');
    return;
  }
  G.docTypes.push({
    id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    module: mod,
    active: true
  });
  await persistDocTypes();
  inp.value = '';
  renderDocTypesList();
  showToast('Tipo cadastrado');
}
// Marcar como obrigatório é a coisa mais consequente desta tela: a partir daqui
// nenhum processo do módulo avança de etapa sem este documento. Por isso o
// aviso diz o que vai acontecer, e não um "salvo com sucesso".
async function toggleDocTypeObrigatorio(id) {
  const t = (G.docTypes || []).find(x => x.id === id);
  if (!t) return;
  // Grava booleano, como `active` já faz. A LEITURA é que é tolerante
  // (String(...)==='true'), porque o mesmo JSON é lido pelo SQL com ->>, que
  // devolve texto — e por telas antigas que gravaram valores estranhos.
  const virou = String(t.obrigatorio) !== 'true';
  t.obrigatorio = virou;
  await persistDocTypes();
  renderDocTypesList();
  showToast(
    virou
      ? `"${t.name}" agora é obrigatório: sem ele o processo não avança de etapa.`
      : `"${t.name}" deixou de ser obrigatório.`,
    virou ? 'success' : 'info'
  );
}

async function toggleDocType(id) {
  const t = (G.docTypes || []).find(x => x.id === id);
  if (!t) return;
  t.active = t.active === false;
  await persistDocTypes();
  renderDocTypesList();
}
async function deleteDocType(id) {
  if (!confirm('Excluir este tipo de documento?')) return;
  G.docTypes = (G.docTypes || []).filter(x => x.id !== id);
  await persistDocTypes();
  renderDocTypesList();
  showToast('Tipo removido', 'info');
}
