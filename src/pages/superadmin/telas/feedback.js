// ─── Superadmin › Feedback ───────────────────────────────────────────────
// /superadmin/feedback
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { saHeaders, saRest } from '../base.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  loadFeedback: () => loadFeedback(),
  setFeedbackStatus: el => setFeedbackStatus(el.dataset.id, el.dataset.status)
});

// ─── Feedback / Melhorias ─────────────────────────────────────────────────────
const STATUS_LABELS = { pending: 'Pendente', accepted: 'Aceita', rejected: 'Rejeitada' };

export async function loadFeedback() {
  const statusFilter = document.getElementById('fb-filter-status')?.value || '';
  const list = document.getElementById('feedback-list');
  list.innerHTML =
    '<div style="padding:2rem;text-align:center;color:var(--t3);font-size:.77rem">Carregando...</div>';
  let url = saRest('a1_feedback') + '?order=created_at.desc';
  if (statusFilter) url += `&status=eq.${statusFilter}`;
  const data = await fetch(url, { headers: saHeaders() })
    .then(r => r.json())
    .catch(() => []);
  if (!Array.isArray(data) || !data.length) {
    list.innerHTML =
      '<div style="padding:2rem;text-align:center;color:var(--t3);font-size:.77rem">Nenhuma sugestão encontrada.</div>';
    document.getElementById('feedback-badge').style.display = 'none';
    return;
  }
  const pending = data.filter(f => f.status === 'pending').length;
  const badge = document.getElementById('feedback-badge');
  if (pending > 0) {
    badge.textContent = pending;
    badge.style.display = '';
  } else badge.style.display = 'none';

  list.innerHTML = data
    .map(
      f => `
    <div class="fb-card" id="fb-card-${esc(f.id)}">
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:.6rem;margin-bottom:.25rem;flex-wrap:wrap">
          <div class="fb-card-title">${esc(f.title)}</div>
          <span class="fb-badge ${esc(f.status)}">${esc(STATUS_LABELS[f.status] || f.status)}</span>
        </div>
        ${f.description ? `<div class="fb-card-desc">${esc(f.description)}</div>` : ''}
        <div class="fb-card-meta">
          ${esc(f.author_name)} · ${esc(f.tenant_name || '')} · ${new Date(f.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
        </div>
      </div>
      <div class="fb-actions">
        ${f.status !== 'accepted' ? `<button class="fb-btn fb-btn-accept" data-acao="setFeedbackStatus" data-id="${esc(f.id)}" data-status="accepted">✓ Aceitar</button>` : ''}
        ${f.status !== 'rejected' ? `<button class="fb-btn fb-btn-reject" data-acao="setFeedbackStatus" data-id="${esc(f.id)}" data-status="rejected">✕ Rejeitar</button>` : ''}
        ${f.status !== 'pending' ? `<button class="fb-btn" style="background:#f1f5f9;color:var(--t2)" data-acao="setFeedbackStatus" data-id="${esc(f.id)}" data-status="pending">↺ Pendente</button>` : ''}
      </div>
    </div>`
    )
    .join('');
}

async function setFeedbackStatus(id, status) {
  const res = await fetch(`${saRest('a1_feedback')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: { ...saHeaders(), 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ status })
  });
  if (res.ok || res.status === 204) loadFeedback();
  else alert('Erro ao atualizar status.');
}
