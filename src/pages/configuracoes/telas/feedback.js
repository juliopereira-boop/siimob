// ─── Configurações › Feedback ────────────────────────────────────────────
// Sugestão ou problema, direto para o superadmin.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { openModal, showToast } from '../base.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  openFeedbackModal: () => openFeedbackModal(),
  saveFeedback: () => saveFeedback()
});

// ── Feedback ──────────────────────────────────────────────────────────────────

function openFeedbackModal() {
  document.getElementById('feedback-form-wrap').classList.remove('hidden');
  document.getElementById('feedback-success-wrap').classList.add('hidden');
  document.getElementById('feedback-footer').style.display = '';
  document.getElementById('fb-title').value = '';
  document.getElementById('fb-desc').value = '';
  openModal('modal-feedback-bg');
}

async function saveFeedback() {
  const title = document.getElementById('fb-title').value.trim();
  if (!title) {
    showToast('Informe o título da melhoria', 'error');
    return;
  }
  const btn = document.getElementById('fb-save-btn');
  btn.disabled = true;
  btn.textContent = 'Enviando...';
  try {
    await fetch(A1.rest('a1_feedback'), {
      method: 'POST',
      headers: { ...A1.headers(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        user_id: G.user.id,
        title,
        description: document.getElementById('fb-desc').value.trim()
      })
    });
    document.getElementById('feedback-form-wrap').classList.add('hidden');
    document.getElementById('feedback-success-wrap').classList.remove('hidden');
    document.getElementById('feedback-footer').style.display = 'none';
  } catch (e) {
    showToast('Erro ao enviar. Tente novamente.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Enviar sugestão';
  }
}
