// ─── Venda › Dossiê › Checklist ──────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR, toast } from '../../base.js';
import { G } from '../../estado.js';
import { podeEditarNaSituacao } from '../../regras.js';
import { renderDossie } from './dossie.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  marcarChecklistOperacional: el => marcarChecklistOperacional(el.dataset.itemId, el.checked)
});

export function dosChecklist() {
  const podeMarcar = podeEditarNaSituacao(G.atual.situacao_id);
  const itens = G.atualChecklist || [];
  if (!itens.length) return '<div class="sub">Nenhum item configurado para o checklist da Venda.</div>';
  return itens
    .map(
      i => `
    <div class="linha">
      <label style="display:flex;align-items:flex-start;gap:.6rem;cursor:${podeMarcar ? 'pointer' : 'default'}">
        <input type="checkbox" ${i.concluido ? 'checked' : ''} ${podeMarcar && !i.automatico ? '' : 'disabled'}
          data-acao-change="marcarChecklistOperacional" data-item-id="${esc(i.id)}">
        <div><div class="nm">${esc(i.nome)} ${i.obrigatorio ? '<span class="pill wt" style="margin-left:.35rem">obrigatório</span>' : ''}</div>
          ${i.automatico ? '<div class="mt">Concluído automaticamente quando a ação ocorrer.</div>' : i.concluido_em ? `<div class="mt">Concluído em ${esc(dataHoraBR(i.concluido_em))}</div>` : ''}</div>
      </label>
      <span class="pill ${i.concluido ? 'ok' : 'wt'}">${i.concluido ? 'feito' : 'pendente'}</span>
    </div>`
    )
    .join('');
}
async function marcarChecklistOperacional(itemId, concluido) {
  const res = await fetch(A1.rpc('a1_checklist_marcar'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      p_modulo: 'COMERCIAL',
      p_processo: G.atual.id,
      p_item: itemId,
      p_concluido: concluido
    })
  });
  if (!res.ok) {
    toast('Não foi possível atualizar o checklist.', 'error');
    renderDossie();
    return;
  }
  const item = (G.atualChecklist || []).find(i => i.id === itemId);
  if (item) {
    item.concluido = concluido;
    item.concluido_em = concluido ? new Date().toISOString() : null;
  }
  G.atualEv.unshift({
    evento: 'checklist_atualizado',
    criado_em: new Date().toISOString(),
    ator_nome: (G.user || {}).name || null,
    ator_papel: G.user?.role === 'partner' ? G.user.type : G.user?.role
  });
  renderDossie();
  toast('Checklist atualizado.', 'success');
}
