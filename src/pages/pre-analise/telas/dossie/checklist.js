// ─── Pré-análise › Dossiê › Checklist ────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR, toast } from '../../base.js';
import { G } from '../../estado.js';
import { nivelNaSituacao, perm } from '../../regras.js';
import { renderDossie } from './dossie.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  checklist
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  marcarChecklistOperacional: el => marcarChecklistOperacional(el.dataset.itemId, el.checked)
});

// O checklist não é decorativo: cada linha é exatamente uma condição que o
// banco vai conferir na hora de destravar a Venda.
export function checklist() {
  const temTitular = G.atualPart.some(p => p.papel === 'TITULAR');
  const aprovado = G.atualCred.some(c => c.status === 'APROVADO');
  const invalidada = G.atualCred.some(c => c.status === 'INVALIDADA') && !aprovado;
  const docsPend = G.atualDocs.filter(d => d.status !== 'APROVADO').length;
  return [
    {
      ok: temTitular,
      txt: 'Titular definido',
      obs: temTitular ? '' : 'sem titular o cartão de Repasse não tem nome de cliente'
    },
    {
      ok: G.atualPart.some(p => Number(p.renda_declarada) > 0),
      txt: 'Renda declarada informada',
      obs: 'usada na composição de renda'
    },
    { ok: G.atualDocs.length > 0, txt: 'Documentos enviados', obs: G.atualDocs.length + ' arquivo(s)' },
    {
      ok: docsPend === 0 && G.atualDocs.length > 0,
      txt: 'Documentos analisados',
      obs: docsPend ? docsPend + ' pendente(s)' : ''
    },
    {
      ok: aprovado,
      txt: 'Decisão de crédito aprovada e válida',
      obs: invalidada ? 'havia uma aprovação, mas um dado material mudou e ela foi invalidada' : ''
    }
  ];
}

export function dosChecklist() {
  const podeMarcar = perm('pa_editar') && nivelNaSituacao(G.atual.situacao_id) === 'editar';
  const padrao = checklist()
    .map(
      i => `
    <div class="linha">
      <div><div class="nm">${i.ok ? '✓' : '○'} ${esc(i.txt)}</div>
        ${i.obs ? `<div class="mt">${esc(i.obs)}</div>` : ''}</div>
      <span class="pill ${i.ok ? 'ok' : 'wt'}">${i.ok ? 'ok' : 'falta'}</span>
    </div>`
    )
    .join('');
  const operacional = (G.atualChecklist || [])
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
  return `${padrao}${operacional ? `<div class="sec-title" style="margin-top:1rem">Checklist operacional</div>${operacional}` : ''}`;
}
async function marcarChecklistOperacional(itemId, concluido) {
  const res = await fetch(A1.rpc('a1_checklist_marcar'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      p_modulo: 'PRE_ANALISE',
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
