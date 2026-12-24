// ─── Pré-análise › Dossiê › Documentos ───────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { ACEITA_DOC, recusaDoDocumento } from '../../../../shared/utils/documento.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR, mensagemErro, toast } from '../../base.js';
import { TIPOS_DOC_PADRAO } from '../../dados.js';
import { G } from '../../estado.js';
import { perm } from '../../regras.js';
import { montarRodapeDossie, renderDossie } from './dossie.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  analisarDoc: el => analisarDoc(el.dataset.id, el.dataset.status),
  baixarDoc: el => baixarDoc(el.dataset.id),
  enviarDoc: () => enviarDoc()
});

export function dosDocumentos() {
  const podeAnalisar = perm('analisar_credito');
  const linhas = G.atualDocs
    .map(
      d => `
    <div class="linha">
      <div><div class="nm">${esc(d.tipo)}</div>
        <div class="mt">${esc(d.nome_arquivo || d.storage_key)} · ${esc(dataHoraBR(d.criado_em))}</div></div>
      <div style="display:flex;gap:.4rem;align-items:center">
        <span class="pill ${d.status === 'APROVADO' ? 'ok' : d.status === 'REPROVADO' ? 'no' : 'wt'}">${esc(d.status)}</span>
        <button class="btn btn-ghost btn-sm" data-acao="baixarDoc" data-id="${esc(d.id)}">Abrir</button>
        ${
          podeAnalisar
            ? `<button class="btn btn-ghost btn-sm" data-acao="analisarDoc" data-id="${esc(d.id)}" data-status="APROVADO">Aprovar</button>
          <button class="btn btn-danger btn-sm" data-acao="analisarDoc" data-id="${esc(d.id)}" data-status="REPROVADO">Reprovar</button>`
            : ''
        }
      </div>
    </div>`
    )
    .join('');
  return `
    ${linhas || '<div class="sub">Nenhum documento enviado.</div>'}
    ${
      perm('pa_editar')
        ? `
      <div class="sec-title">Enviar documento</div>
      <div class="fgrid">
        <div class="fg"><label>Tipo</label>
          <select id="doc-tipo">${(G.tiposDoc || TIPOS_DOC_PADRAO)
            .map(t => `<option>${esc(t)}</option>`)
            .join('')}</select></div>
        <div class="fg"><label>Arquivo</label><input type="file" id="doc-arq" accept="${ACEITA_DOC}"></div>
      </div>
      <div style="margin-top:.8rem"><button class="btn btn-primary btn-sm" id="btn-doc" data-acao="enviarDoc">Enviar</button></div>
      <div class="aviso i" style="margin-top:.9rem">Enviar é de todos; <strong>aprovar é de quem analisa</strong>.
        Sem isso, uma transição que exige "documentos aprovados" seria satisfeita por quem enviou os documentos.</div>`
        : ''
    }`;
}

async function enviarDoc() {
  const arq = document.getElementById('doc-arq').files[0];
  if (!arq) {
    toast('Escolha um arquivo.', 'error');
    return;
  }
  const recusa = recusaDoDocumento(arq);
  if (recusa) {
    toast(recusa, 'error');
    return;
  }
  const btn = document.getElementById('btn-doc');
  btn.disabled = true;
  btn.textContent = 'Enviando…';
  try {
    const limpo = arq.name.replace(/[^\w.-]+/g, '_').slice(-80);
    const chave = `${G.user.tenant_id}/pre-analise/${G.atual.id}/${Date.now()}_${limpo}`;
    if (!(await A1.storageUpload('case-documents', chave, arq)))
      throw new Error('Falha no envio do arquivo.');
    const res = await fetch(A1.rest('a1_pa_documentos'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        pre_analise_id: G.atual.id,
        tipo: document.getElementById('doc-tipo').value,
        storage_key: chave,
        nome_arquivo: arq.name,
        mime: arq.type || null
      })
    });
    if (!res.ok)
      throw new Error(await mensagemErro(res, 'Não foi possível registrar o documento.', 'pa_editar'));
    G.atualDocs.unshift((await res.json())[0]);
    toast('Documento enviado.', 'success');
    renderDossie();
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    const b = document.getElementById('btn-doc');
    if (b) {
      b.disabled = false;
      b.textContent = 'Enviar';
    }
  }
}

async function baixarDoc(id) {
  const d = G.atualDocs.find(x => x.id === id);
  if (!d) return;
  const url = await A1.storageSignedUrl('case-documents', d.storage_key, 60);
  if (url) window.open(url, '_blank', 'noopener');
  else toast('Não foi possível abrir o arquivo.', 'error');
}

async function analisarDoc(id, status) {
  const res = await fetch(`${A1.rest('a1_pa_documentos')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ status, analisado_em: new Date().toISOString() })
  });
  if (!res.ok) {
    toast(await mensagemErro(res, 'Não foi possível analisar o documento.', 'analisar_credito'), 'error');
    return;
  }
  const d = G.atualDocs.find(x => x.id === id);
  if (d) d.status = status;
  toast(status === 'APROVADO' ? 'Documento aprovado.' : 'Documento reprovado.', 'success');
  montarRodapeDossie();
  renderDossie();
}
