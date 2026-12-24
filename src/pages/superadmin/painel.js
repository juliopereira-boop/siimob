// ─── O painel aberto ─────────────────────────────────────────────────────
// Troca a entrada pelas abas e carrega o que elas mostram.
import { precosRedesenhar } from '../../modules/sa/tabela-precos.js';
import { acoes } from '../../shared/ui/acoes.js';
import { ROTA, abrirAbaDoEndereco } from './abas.js';
import { loadPlans, loadTenants, populateTenantSelect, updateKPIs } from './telas/clientes.js';
import { TOTP_CONFIGURADO } from './telas/entrada.js';
import { loadLeads } from './telas/interessados.js';
import { applyCustomLogo } from './telas/logo.js';
import { loadAllModules } from './telas/modulos.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  saMostrarChave: () => saMostrarGate('chave'),
  saMostrarCodigo: () => saMostrarGate('codigo')
});

/** Mostra o formulário do código ou o da chave. */
export function saMostrarGate(/** @type {'codigo'|'chave'} */ qual) {
  const codigo = qual === 'codigo';
  document.getElementById('sa-gate-codigo').hidden = !codigo;
  document.getElementById('sa-gate-chave').hidden = codigo;
  document.getElementById('sa-voltar-codigo').hidden = TOTP_CONFIGURADO !== true;
  document.getElementById('sa-gate-primeiro').hidden = TOTP_CONFIGURADO !== false;
  setTimeout(() => document.getElementById(codigo ? 'sa-codigo' : 'sa-key-input')?.focus(), 30);
}

export function abrirPainel(/** @type {'sessao'|'chave'} */ modo) {
  document.getElementById('auth-gate').style.display = 'none';
  document.getElementById('sa-panel').style.display = 'block';
  const badge = document.getElementById('sa-modo-badge');
  if (badge) badge.textContent = modo === 'sessao' ? 'Autenticador' : 'Service Role ativo';
  applyCustomLogo();
  if (ROTA.atual) abrirAbaDoEndereco(ROTA.atual);
}

export async function loadAll() {
  await Promise.all([loadTenants(), loadAllModules(), loadPlans(), loadLeads().catch(() => {})]);
  // a coluna "Clientes" dos planos depende da lista de clientes, que chega junto
  precosRedesenhar();
  updateKPIs();
  populateTenantSelect();
}
