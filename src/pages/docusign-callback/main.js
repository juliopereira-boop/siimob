// Volta da autorização da DocuSign: entrega o código à função assinaturas, que
// só aceita de quem começou, na mesma sessão, em até 10 minutos.
import { A1 } from '../../shared/api/config.js';
import { funcao } from '../../modules/assinatura/api.js';

async function concluir() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const state = params.get('state');
  const negou = params.has('error');
  history.replaceState(null, '', location.pathname);
  const message = document.getElementById('message');
  const back = document.getElementById('back');
  if (A1.slug && /^[a-z0-9-]+$/.test(A1.slug)) back.href = `/${A1.slug}/configuracoes#integracoes`;
  if (negou) {
    message.textContent = 'A autorização foi cancelada na DocuSign. Você pode tentar de novo em Integrações.';
    return;
  }
  if (!A1.token || !code || !state) {
    message.textContent =
      'Não foi possível concluir. Volte a Integrações e conecte de novo, na mesma sessão.';
    return;
  }
  try {
    await funcao('docusign_concluir', { code, state });
    message.textContent = 'DocuSign conectada. Os contratos já podem ser enviados para assinatura.';
  } catch (e) {
    message.textContent = e.message;
  }
}
concluir();
