// ─── Venda › Dossiê › Documentos ─────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR, toast } from '../../base.js';
import { G } from '../../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  baixarDocumentoOrigem: el => baixarDocumentoOrigem(el.dataset.id)
});

export function dosDocumentos() {
  const linhas = G.atualDocs
    .map(
      d => `
    <div class="linha">
      <div><div class="nm">${esc(d.tipo)}</div>
        <div class="mt">${esc(d.nome_arquivo || d.storage_key)} · enviado em ${esc(dataHoraBR(d.criado_em))}</div></div>
      <div style="display:flex;gap:.4rem;align-items:center">
        <span class="pill ${d.status === 'APROVADO' ? 'ok' : d.status === 'REPROVADO' ? 'no' : 'wt'}">${esc(d.status)}</span>
        <button class="btn btn-ghost btn-sm" data-acao="baixarDocumentoOrigem" data-id="${esc(d.id)}">Abrir</button>
      </div>
    </div>`
    )
    .join('');
  return `
    <div class="aviso i">Estes documentos pertencem à Pré-análise de origem. Eles seguem disponíveis aqui sem cópia duplicada, mantendo o histórico e a versão original.</div>
    ${linhas || '<div class="sub">Nenhum documento foi enviado na Pré-análise.</div>'}`;
}
async function baixarDocumentoOrigem(id) {
  const d = G.atualDocs.find(x => x.id === id);
  if (!d) return;
  const url = await A1.storageSignedUrl('case-documents', d.storage_key, 60);
  if (url) window.open(url, '_blank', 'noopener');
  else toast('Não foi possível abrir o arquivo.', 'error');
}
