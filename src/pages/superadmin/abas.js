// ─── As abas e os endereços ──────────────────────────────────────────────
// /superadmin/<aba>. Trocar de aba grava o endereço; abrir pelo endereço abre a aba.
import { cobrancaCarregar, cobrancaVista } from '../../modules/sa/cobranca-asaas.js';
import { siteAdminAbrir, siteAdminMontar, siteAdminVista } from '../../modules/site/admin-site.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { expor } from '../../shared/utils/expor.js';
import { toast } from './base.js';
import { SA_KEY, SA_URL } from './estado.js';
import { loadAvisos } from './telas/avisos.js';
import { acessoPintar } from './telas/entrada.js';
import { prepararEsteiras } from './telas/esteiras.js';
import { loadFeedback } from './telas/feedback.js';
import { loadIndicacoes } from './telas/indicacoes.js';
import { loadLeads } from './telas/interessados.js';
import { initLogoUpload } from './telas/logo.js';
import { manualAbrir, manualVista, podeTrocarDeAba } from './telas/manual/index.js';
import { manutCarregar } from './telas/manutencao.js';
import { loadMonitor } from './telas/monitor.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  switchSaTab
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  switchSaTab: el => {
    if (!podeTrocarDeAba()) return;
    // Clicar na aba Manual volta para a lista de artigos.
    if (el.dataset.name === 'manual') manualVista('');
    switchSaTab(el.dataset.name, el);
    ROTA.ir(enderecoDaAba());
  }
});

// ─── Tabs ─────────────────────────────────────────────────────────────────────
// /superadmin/<aba>, e /superadmin/financeiro/faturas ou /superadmin/site/blog
// nas abas que têm telas dentro. Clientes é a entrada.
export const ROTA = criarRota('superadmin', sub => abrirAbaDoEndereco(sub));
let SA_ABA = 'clientes';

export function enderecoDaAba() {
  if (SA_ABA === 'clientes') return '';
  if (SA_ABA === 'assinaturas') return ['financeiro', cobrancaVista()].filter(Boolean).join('/');
  if (SA_ABA === 'site') return ['site', siteAdminVista()].filter(Boolean).join('/');
  if (SA_ABA === 'manual') return ['manual', manualVista()].filter(Boolean).join('/');
  return SA_ABA;
}

export function abrirAbaDoEndereco(/** @type {string} */ sub) {
  const [pasta, tela = ''] = sub.split('/');
  const nome = pasta === 'financeiro' ? 'assinaturas' : pasta || 'clientes';
  const aba = [...document.querySelectorAll('.sa-tab')].find(t => t.dataset.name === nome);
  if (nome === 'assinaturas') cobrancaVista(tela);
  if (nome === 'manual') manualVista(sub.split('/').slice(1).join('/'));
  switchSaTab(aba ? nome : 'clientes', aba || document.querySelector('.sa-tab'));
  if (nome === 'site') siteAdminVista(tela);
  ROTA.trocar(enderecoDaAba());
}

function switchSaTab(name, el) {
  SA_ABA = name;
  document.querySelectorAll('.sa-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  [
    'clientes',
    'modulos',
    'planos',
    'assinaturas',
    'melhorias',
    'interessados',
    'esteiras',
    'monitor',
    'avisos',
    'site',
    'manual',
    'indica',
    'plataforma'
  ].forEach(t => {
    const div = document.getElementById(`satab-${t}`);
    if (div) div.style.display = t === name ? '' : 'none';
  });
  if (name === 'esteiras') prepararEsteiras();
  if (name === 'melhorias') loadFeedback();
  if (name === 'assinaturas') cobrancaCarregar();
  if (name === 'interessados') loadLeads();
  if (name === 'plataforma') {
    initLogoUpload();
    manutCarregar();
    acessoPintar();
  }
  if (name === 'monitor') loadMonitor();
  if (name === 'avisos') loadAvisos();
  if (name === 'site') {
    // A aba vive em src/modules/site/admin-site.js e usa o acesso desta tela.
    siteAdminMontar({
      url: () => SA_URL,
      key: () => SA_KEY,
      toast,
      aoTrocarVista: () => ROTA.ir(enderecoDaAba())
    });
    siteAdminAbrir();
  }
  if (name === 'manual') manualAbrir(() => ROTA.ir(enderecoDaAba()));
  if (name === 'indica') loadIndicacoes();
}
