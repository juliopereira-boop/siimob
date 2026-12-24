// ─── Repasse › Feedback ──────────────────────────────────────────────────
// Sugestão ou problema, direto para o superadmin.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { toast } from '../base.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  openFeedbackModal: () => openFeedbackModal(),
  saveFeedback: () => saveFeedback()
});

// ─── Feedback / Melhorias ─────────────────────────────────────────────────────
function openFeedbackModal() {
  document.getElementById('fb-title').value = '';
  document.getElementById('fb-desc').value = '';
  document.getElementById('feedback-form-wrap').classList.remove('hidden');
  document.getElementById('feedback-success-wrap').classList.add('hidden');
  document.getElementById('feedback-footer').style.display = '';
  const btn = document.getElementById('fb-save-btn');
  btn.disabled = false;
  btn.textContent = 'Enviar sugestão';
  document.getElementById('modal-feedback-bg').classList.remove('hidden');
}

async function saveFeedback() {
  const title = document.getElementById('fb-title').value.trim();
  if (!title) {
    toast('Informe o título da melhoria', 'error');
    return;
  }
  const btn = document.getElementById('fb-save-btn');
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  const payload = {
    tenant_id: G.user.tenant_id,
    tenant_name: G.tenant?.slug || G.slug || '',
    author_name: G.user.name,
    author_role: G.user.role,
    title,
    description: document.getElementById('fb-desc').value.trim(),
    status: 'pending'
  };
  const res = await fetch(A1.rest('a1_feedback'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify(payload)
  });
  if (res.ok || res.status === 201) {
    document.getElementById('feedback-form-wrap').classList.add('hidden');
    document.getElementById('feedback-footer').style.display = 'none';
    document.getElementById('feedback-success-wrap').classList.remove('hidden');
  } else {
    toast('Erro ao enviar. Tente novamente.', 'error');
    btn.disabled = false;
    btn.textContent = 'Enviar sugestão';
  }
}
