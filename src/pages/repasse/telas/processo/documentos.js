// ─── Repasse › Processo › Documentos ─────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { recusaDoDocumento } from '../../../../shared/utils/documento.js';
import { expor } from '../../../../shared/utils/expor.js';
import { arquivoEmbutido, esc } from '../../../../shared/utils/texto.js';
import { fmtDT, motivoDoErro, toast } from '../../base.js';
import { G } from '../../estado.js';
import { hasPerm, motivoDeNaoEditar, podeEditarConferindo, podeEditarProcesso } from '../../regras.js';
import { anotarNoProcesso, completarArquivos, docsAntigos } from './fluxo.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  attachDoc,
  removeDoc,
  switchDocTypeModule
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  attachDoc: el => attachDoc(el.files[0]),
  deleteDocType: el => deleteDocType(el.dataset.id),
  openDoc: el => openDoc(el.dataset.path),
  removeDoc: el => removeDoc(el.dataset.docId),
  saveDocType: () => saveDocType(),
  switchDocTypeModule: el => switchDocTypeModule(el.dataset.mod, el),
  toggleDocType: el => toggleDocType(el.dataset.id)
});

// ─── Documentos (organizados por tipo) ────────────────────────────────────────
export async function fetchDocTypes(force) {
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

// Devolve se gravou. A recusa era ignorada e a tela dizia "Tipo cadastrado" com a
// lista antiga ainda no banco. A lista da tela só muda depois do aceite.
async function persistDocTypes(lista) {
  const body = { tenant_id: G.user.tenant_id, key: 'doc_types', value: JSON.stringify(lista) };
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify(body)
  }).catch(() => null);
  if (!res || !res.ok) {
    toast(res ? await motivoDoErro(res) : 'Sem resposta do servidor. Nada foi gravado.', 'error');
    return false;
  }
  G.docTypes = lista;
  return true;
}
export async function initDocTypesView() {
  G.docTypesLoaded = true;
  const _dtReg = document.getElementById('dt-mod-registro');
  if (_dtReg) _dtReg.style.display = G.hasRegistro ? '' : 'none';
  if (!G.docTypeModule || (G.docTypeModule === 'registro' && !G.hasRegistro)) G.docTypeModule = 'repasse';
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
function renderDocTypesList() {
  const tb = document.getElementById('dt-tbody');
  if (!tb) return;
  const list = (G.docTypes || []).filter(t => t.module === (G.docTypeModule || 'repasse'));
  if (!list.length) {
    tb.innerHTML = '<tr><td colspan="3" class="pt-empty">Nenhum tipo cadastrado para este módulo.</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(t => {
      const on = t.active !== false;
      return `<tr>
      <td>${esc(t.name)}</td>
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
    toast('Informe o nome do tipo', 'error');
    return;
  }
  await fetchDocTypes();
  const mod = G.docTypeModule || 'repasse';
  if ((G.docTypes || []).some(t => t.module === mod && (t.name || '').toLowerCase() === name.toLowerCase())) {
    toast('Tipo já cadastrado', 'error');
    return;
  }
  const novo = {
    id: 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    name,
    module: mod,
    active: true
  };
  if (!(await persistDocTypes([...(G.docTypes || []), novo]))) return;
  inp.value = '';
  renderDocTypesList();
  toast('Tipo cadastrado', 'success');
}
async function toggleDocType(id) {
  const lista = (G.docTypes || []).map(x => (x.id === id ? { ...x, active: x.active === false } : x));
  if (!(await persistDocTypes(lista))) return;
  renderDocTypesList();
}
async function deleteDocType(id) {
  if (!confirm('Excluir este tipo de documento?')) return;
  if (!(await persistDocTypes((G.docTypes || []).filter(x => x.id !== id)))) return;
  renderDocTypesList();
  toast('Tipo removido', 'info');
}

// O arquivo antigo vai embutido no processo (data:...), num campo de texto que
// qualquer parceiro do processo pode gravar. Só PDF e imagem viram link.
function linkArquivoAntigo(dado, nome) {
  const href = arquivoEmbutido(dado);
  return href
    ? `<a href="${esc(href)}" download="${esc(nome || 'documento')}" target="_blank" rel="noopener" class="btn btn-ghost btn-sm">Abrir</a>`
    : '<span class="doc-type-lbl" title="O conteúdo gravado não é um PDF nem uma imagem">Arquivo inválido</span>';
}
function docRow(d) {
  // d.path = novo (Storage, signed URL sob demanda); d.data = legado (base64 antigo, ainda funciona)
  const openBtn = d.path
    ? `<button class="btn btn-ghost btn-sm" data-acao="openDoc" data-path="${esc(d.path)}">Abrir</button>`
    : linkArquivoAntigo(d.data, d.name);
  return `<div class="doc-row">
    <div style="flex:1"><div class="doc-name">${esc(d.name || 'Documento')}</div><div class="doc-type-lbl">${esc(d.type || 'Sem tipo')}${d.uploaded_at ? ' · ' + fmtDT(d.uploaded_at) : ''}</div></div>
    ${openBtn}
    <button class="btn btn-danger btn-sm" data-acao="removeDoc" data-doc-id="${esc(d.id)}">Remover</button>
  </div>`;
}

async function openDoc(path) {
  const url = await A1.storageSignedUrl('case-documents', path, 60);
  if (!url) {
    toast('Erro ao abrir documento. Tente novamente.', 'error');
    return;
  }
  window.open(url, '_blank', 'noopener');
}

export async function renderModalDocs() {
  const body = document.getElementById('mc-body');
  body.innerHTML = '<div class="spinner" style="margin:1.5rem auto;display:block"></div>';
  // Os arquivos em base64 vivem no banco e só esta aba precisa deles. Buscar
  // aqui é o que mantém o clique no cartão instantâneo.
  if (G.editingCaseId) await completarArquivos(G.editingCaseId);
  const c = G.editingCaseData || {};
  await fetchDocTypes();
  // documentos NOVOS ficam em coluna própria (fora do payload) — carrega sob demanda só nesta aba.
  // IMPORTANTE: nunca fazer fallback/merge do payload.documents (base64 antigo) para dentro de
  // c.documents — isso faria attachDoc/removeDoc regravar o arquivo antigo inteiro no banco a
  // cada anexo novo, recriando o mesmo problema de peso que esta migração resolve.
  if (c.documents === undefined && G.editingCaseId) {
    const _d = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.editingCaseId}&select=documents`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .then(a => (a && a[0] ? a[0].documents : null))
      .catch(() => null);
    c.documents = Array.isArray(_d) ? _d : [];
  }
  const types = (G.docTypes || []).filter(t => t.active !== false && (t.module === 'repasse' || !t.module));
  const docs = Array.isArray(c.documents) ? c.documents : [];
  // Documentos ANTIGOS (base64 dentro do payload) só para exibir/abrir — nunca regravados junto.
  // O SQL de desempenho move estes documentos de payload.documents para a
  // coluna legacy_docs, para não virem junto da listagem. Lê dos dois lugares:
  // antes de rodar o SQL vale o primeiro, depois vale o segundo.
  const legacyDocs = docsAntigos(c);
  const opts = types.length
    ? types.map(t => `<option value="${esc(t.name)}">${esc(t.name)}</option>`).join('')
    : '<option value="">Nenhum tipo cadastrado</option>';
  const legacy = c.attachment_pdf
    ? `<div class="doc-row"><div style="flex:1"><div class="doc-name">${esc(c.attachment_name || 'Documento.pdf')}</div><div class="doc-type-lbl">Anexo antigo</div></div>${linkArquivoAntigo(c.attachment_pdf, c.attachment_name || 'documento.pdf')}</div>`
    : '';
  body.innerHTML = `
    <div class="form-section-title">Anexar documento</div>
    <div style="display:flex;gap:.5rem;align-items:flex-end;margin-bottom:.5rem;flex-wrap:wrap">
      <div class="form-group" style="flex:1;min-width:180px"><label>Tipo de documento</label><select id="doc-type-sel">${opts}</select></div>
      <button class="btn btn-primary btn-sm" data-acao="clicarAlvo" data-alvo="doc-attach" ${types.length ? '' : 'disabled'}>Selecionar arquivo</button>
      <input type="file" id="doc-attach" accept=".pdf,.png,.jpg,.jpeg" style="display:none" data-acao-change="attachDoc">
    </div>
    ${types.length ? '' : '<div style="font-size:.72rem;color:#9A6008;margin-bottom:.75rem">Cadastre os tipos em Configurações → Tipos de documento.</div>'}
    <div class="form-section-title" style="margin-top:1rem">Documentos anexados</div>
    <div id="doc-list">${docs.length || legacyDocs.length || legacy ? docs.map(docRow).join('') + legacyDocs.map(docRow).join('') + legacy : '<div style="color:var(--t3);font-size:.77rem">Nenhum documento anexado.</div>'}</div>`;
}

async function attachDoc(file) {
  if (!file || !G.editingCaseId) return;
  if (!(await podeEditarConferindo(G.editingCaseData))) {
    toast(motivoDeNaoEditar(G.editingCaseData, 'anexar documentos'), 'error');
    return;
  }
  const recusa = recusaDoDocumento(file);
  if (recusa) {
    toast(recusa, 'error');
    return;
  }
  const type = document.getElementById('doc-type-sel')?.value || '';
  const docId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const safeName = (file.name || 'documento').replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${G.user.tenant_id}/${G.editingCaseId}/${docId}_${safeName}`;
  toast('Enviando arquivo...', 'info');
  const ok = await A1.storageUpload('case-documents', path, file);
  if (!ok) {
    toast('Erro ao enviar arquivo', 'error');
    return;
  }
  const doc = {
    id: docId,
    type,
    name: file.name,
    path,
    uploaded_at: new Date().toISOString(),
    by: (G.user && G.user.name) || ''
  };
  const docs = Array.isArray(G.editingCaseData.documents) ? [...G.editingCaseData.documents] : [];
  docs.push(doc);
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.editingCaseId}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ documents: docs })
  });
  if (res.ok) {
    anotarNoProcesso(G.editingCaseId, { documents: docs });
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: G.editingCaseId,
        type: 'document',
        description: `Documento anexado: ${type || 'sem tipo'} — ${file.name}`,
        actor_name: G.user.name
      })
    }).catch(() => {});
    renderModalDocs();
    toast('Documento anexado', 'success');
  } else {
    A1.storageRemove('case-documents', path).catch(() => {});
    toast('Erro ao anexar documento', 'error');
  }
}

async function removeDoc(docId) {
  if (!G.editingCaseId) return;
  if (!hasPerm('editar_repasses')) {
    toast('Sem permissão para remover documentos.', 'error');
    return;
  }
  if (!podeEditarProcesso(G.editingCaseData)) {
    toast(motivoDeNaoEditar(G.editingCaseData), 'error');
    return;
  }
  if (!confirm('Remover este documento?')) return;
  const list = Array.isArray(G.editingCaseData.documents) ? G.editingCaseData.documents : [];
  if (list.some(d => d.id === docId)) {
    // documento novo (Storage) — vive na coluna documents
    const target = list.find(d => d.id === docId);
    const docs = list.filter(d => d.id !== docId);
    const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.editingCaseId}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ documents: docs })
    });
    if (res.ok) {
      anotarNoProcesso(G.editingCaseId, { documents: docs });
      if (target && target.path) A1.storageRemove('case-documents', target.path).catch(() => {});
      renderModalDocs();
      toast('Documento removido', 'info');
    } else toast('Erro ao remover', 'error');
    return;
  }
  // Documento antigo em base64. Depois do SQL de desempenho ele vive na coluna
  // legacy_docs; antes, dentro do payload. Remove de onde estiver — gravar no
  // lugar errado apagaria o documento sem apagar a referência, ou o contrário.
  const naColuna = Array.isArray(G.editingCaseData.legacy_docs);
  const legacyList = docsAntigos(G.editingCaseData);
  const restantes = legacyList.filter(d => d.id !== docId);
  const corpo = naColuna
    ? { legacy_docs: restantes }
    : { payload: { ...(G.editingCaseData.payload || {}), documents: restantes } };
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${G.editingCaseId}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  });
  if (res.ok) {
    if (naColuna) anotarNoProcesso(G.editingCaseId, { legacy_docs: restantes });
    else anotarNoProcesso(G.editingCaseId, { payload: corpo.payload });
    renderModalDocs();
    toast('Documento removido', 'info');
  } else toast('Erro ao remover', 'error');
}
