// ─── Repasse › Processo › Fluxo ──────────────────────────────────────────
// A janela rápida, que abre pelo cartão.
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { cor, esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { G } from '../../estado.js';
import { wfLocked } from '../../regras.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  openFluxo: (el, ev) => openFluxo(ev, el.dataset.caseId, el.dataset.stageId)
});

// ─── Fluxo popup ──────────────────────────────────────────────────────────────
function openFluxo(e, caseId, stageId) {
  e.stopPropagation();
  const targets = (G.edges[stageId] || []).map(id => G.stages.find(s => s.id === id)).filter(Boolean);
  // Com a trava ligada só aparecem as etapas ligadas — nada de listar todas.
  const list = wfLocked() ? targets : targets.length ? targets : G.stages.filter(s => s.id !== stageId);
  if (!list.length) {
    toast(
      wfLocked()
        ? 'Workflow bloqueado e esta etapa não tem saída desenhada. Ajuste o workflow.'
        : 'Sem proximas etapas.',
      'info'
    );
    return;
  }
  const popup = document.getElementById('fluxo-popup');
  popup.innerHTML =
    '<div style="font-size:.65rem;font-weight:800;text-transform:uppercase;letter-spacing:.08em;color:var(--t3);margin-bottom:.45rem">Mover para:</div>' +
    list
      .map(
        s =>
          `<div class="fluxo-stage-opt" data-acao="moverPeloFluxo" data-case-id="${esc(caseId)}" data-stage-id="${esc(s.id)}"><div class="fluxo-dot" style="background:${cor(s.color)}"></div>${esc(s.name)}</div>`
      )
      .join('');
  popup.classList.remove('hidden');
  const r = e.target.getBoundingClientRect();
  // A lista é fixa na janela: perto do rodapé ela abre para cima, senão as
  // últimas etapas ficam fora da tela e sem como rolar até elas.
  const { offsetWidth: larg, offsetHeight: alt } = popup;
  const cabe = r.bottom + 4 + alt <= innerHeight - 8;
  popup.style.top = Math.max(8, cabe ? r.bottom + 4 : Math.min(r.top - 4, innerHeight - 8) - alt) + 'px';
  popup.style.left = Math.max(8, Math.min(r.left, innerWidth - 8 - larg)) + 'px';
  setTimeout(() => document.addEventListener('click', closeFluxo, { once: true }), 10);
}
// De onde vêm os documentos antigos em base64. Aceita os dois formatos para o
// sistema funcionar antes e depois do SQL de desempenho.
export function docsAntigos(c) {
  if (c && Array.isArray(c.legacy_docs)) return c.legacy_docs;
  if (c && c.payload && Array.isArray(c.payload.documents)) return c.payload.documents;
  return [];
}

// Traz do banco o que a listagem deixou de carregar por peso: anexo antigo em
// base64 e o payload completo. Guarda no processo em memória, então abrir o
// mesmo cartão de novo não repete a busca.
export async function completarProcesso(id) {
  const c = G.cases.find(x => x.id === id);
  if (!c) return null;
  if (c.__completo) {
    G.editingCaseData = { ...c, payload: { ...(c.payload || {}) } };
    return c;
  }
  const linha = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}&select=payload,documents`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .then(a => (a && a[0]) || null)
    .catch(() => null);
  if (!linha) return null;
  if (linha.payload && typeof linha.payload === 'object') c.payload = linha.payload;
  c.documents = Array.isArray(linha.documents) ? linha.documents : [];
  c.__completo = true;
  if (G.editingCaseId === id) G.editingCaseData = { ...c, payload: { ...(c.payload || {}) } };
  return c;
}

// Os arquivos em base64 (anexo antigo e documentos legados) só interessam a
// quem abre a aba de documentos. Buscar isso ao abrir o cartão deixaria cada
// clique esperando por centenas de KB sem motivo.
export async function completarArquivos(id) {
  const c = G.cases.find(x => x.id === id);
  if (!c || c.__arquivos) return c;
  const linha = await fetch(
    `${A1.rest('a1_cases')}?id=eq.${id}&select=attachment_pdf,attachment_name,attachment_doc2,attachment_doc2_name,legacy_docs`,
    { headers: A1.headers() }
  )
    .then(r => r.json())
    .then(a => (a && a[0]) || null)
    .catch(() => null);
  if (!linha) return null;
  c.attachment_pdf = linha.attachment_pdf;
  c.attachment_name = linha.attachment_name;
  c.attachment_doc2 = linha.attachment_doc2;
  c.attachment_doc2_name = linha.attachment_doc2_name;
  if ('legacy_docs' in linha) c.legacy_docs = Array.isArray(linha.legacy_docs) ? linha.legacy_docs : [];
  c.__arquivos = true;
  if (G.editingCaseId === id) {
    Object.assign(G.editingCaseData, {
      attachment_pdf: c.attachment_pdf,
      attachment_name: c.attachment_name,
      attachment_doc2: c.attachment_doc2,
      attachment_doc2_name: c.attachment_doc2_name,
      legacy_docs: c.legacy_docs
    });
  }
  return c;
}

// Gravação de payload feita FORA do modal (agendar entrevista, mudar status).
// Lê o payload de verdade no banco na hora, junta a mudança e grava. Assim não
// depende do que a listagem trouxe e não atropela alteração feita por outra
// pessoa nos campos que não estão sendo mexidos.
// Grava o valor NO PROCESSO DA LISTA e na cópia que o cartão está usando.
//
// O cartão trabalha com uma cópia rasa do processo (G.editingCaseData). Escrever
// só na cópia funciona enquanto o cartão está aberto e desaparece no
// fechar-e-reabrir, porque o cartão é remontado a partir da lista — e a lista
// ainda tem o objeto velho, marcado como "já carregado". Foi exatamente assim
// que documento anexado sumia da tela: estava gravado no banco, o sistema dizia
// "salvo", e ao voltar no cliente a tela relia o objeto antigo.
//
// Toda escrita feita de dentro do cartão passa por aqui.
export function anotarNoProcesso(id, campos) {
  const c = G.cases.find(x => x.id === id);
  if (c) Object.assign(c, campos);
  if (G.editingCaseData && G.editingCaseData.id === id) Object.assign(G.editingCaseData, campos);
}

export async function gravarPayload(caseId, mudancas) {
  const atual = await fetch(`${A1.rest('a1_cases')}?id=eq.${caseId}&select=payload`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .then(a => (a && a[0] && a[0].payload) || {})
    .catch(() => null);
  if (atual === null) {
    toast('Não foi possível salvar agora. Tente de novo.', 'error');
    return null;
  }
  const payload = { ...atual, ...mudancas };
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${caseId}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ payload })
  });
  if (!res.ok) {
    toast('Não foi possível salvar agora. Tente de novo.', 'error');
    return null;
  }
  const idx = G.cases.findIndex(x => x.id === caseId);
  if (idx > -1) G.cases[idx].payload = payload;
  return payload;
}

export function closeFluxo() {
  document.getElementById('fluxo-popup').classList.add('hidden');
}
