// LGPD: dado pessoal fosco até o mouse chegar (esta tela não usa o casco).
import '../../shared/ui/lgpd.js';
import { chamarFuncao, sessaoSalva, statusAutenticador } from '../../modules/sa/acesso.js';
import { cobrancaConfigurar } from '../../modules/sa/cobranca-asaas.js';
import { precosConfigurar } from '../../modules/sa/tabela-precos.js';
import { A1_URL } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { exporVariavel } from '../../shared/utils/expor.js';
import { ROTA, enderecoDaAba } from './abas.js';
import { closeModal, saHeaders, saRest, toast } from './base.js';
import { TENANTS } from './estado.js';
import { saMostrarGate } from './painel.js';
import { loadPlans } from './telas/clientes.js';
import { definirTotpConfigurado, entrarComSessao, saAuth } from './telas/entrada.js';
import { COB, definirCob } from './telas/mensalidade.js';
import { closeDespLimitModal } from './telas/modulos.js';
import { ACTIVE_TENANT_ID, definirActiveTenantId } from './telas/usuarios.js';
// Telas que ninguém chama pelo nome: carregam para registrar as próprias ações.
import './telas/acessar-como.js';
import './telas/contrato.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  imagemDoAvisoFalhou: el => {
    el.replaceWith(
      Object.assign(document.createElement('div'), {
        textContent: 'Não consegui carregar esta imagem. Confira o endereço.',
        style: 'font-size:.75rem;color:#B91C1C'
      })
    );
  }
});

exporVariavel(
  'ACTIVE_TENANT_ID',
  () => ACTIVE_TENANT_ID,
  v => definirActiveTenantId(v)
);
exporVariavel(
  'COB',
  () => COB,
  v => definirCob(v)
);

// Superadmin › Planos (tabela de preços). Salvar um plano relê a1_plans para o
// cadastro de cliente já oferecer o valor novo.
cobrancaConfigurar({
  saRest,
  saHeaders,
  toast,
  chamar: chamarFuncao,
  aoTrocarVista: () => ROTA.ir(enderecoDaAba())
});

precosConfigurar({
  saRest,
  saHeaders,
  toast,
  clientes: () => TENANTS,
  aoSalvarPlano: () => loadPlans()
});

// ─── Bootstrap ────────────────────────────────────────────────────────────────
document.getElementById('sa-url-input').value = typeof A1_URL !== 'undefined' ? A1_URL : '';
document.getElementById('sa-key-input').addEventListener('keydown', e => {
  if (e.key === 'Enter') saAuth();
});
// Sessão viva nesta aba entra direto; senão, a função diz se já há autenticador.
// Sem resposta (função ainda não publicada), fica o formulário da chave.
(async () => {
  if (sessaoSalva()) {
    definirTotpConfigurado(true);
    await entrarComSessao();
    return;
  }
  const st = await statusAutenticador();
  definirTotpConfigurado(st ? st.configurado : null);
  if (document.getElementById('sa-panel').style.display === 'block') return;
  saMostrarGate(st && st.configurado ? 'codigo' : 'chave');
})();
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeModal('modal-users');
    closeDespLimitModal();
  }
});
