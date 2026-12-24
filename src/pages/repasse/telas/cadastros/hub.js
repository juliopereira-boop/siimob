// ─── Repasse › Cadastros ─────────────────────────────────────────────────
// As sub-telas de cadastro de antes de Configurações existir.
// Quem cadastra hoje usa /configuracoes; os carregadores daqui ainda
// alimentam os formulários e filtros do Repasse.
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { G } from '../../estado.js';
import { initDocTypesView } from '../processo/documentos.js';
import { loadAnalistas } from './analistas.js';
import { loadBancos } from './bancos.js';
import { loadCartorios } from './cartorios.js';
import { loadEmpresas, loadPartners } from './correspondentes.js';
import { loadDespachantes } from './despachantes.js';
import { loadEmpreendimentos } from './empreendimentos.js';
import { loadImobs } from './imobiliarias.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeCfgView,
  openCfgView
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeCfgView: () => closeCfgView(),
  openCfgView: el => openCfgView(el.dataset.name)
});

// ─── Config sub-views ─────────────────────────────────────────────────────────
export const CFG_VIEWS = [
  'wf',
  'flags',
  'regionais',
  'empreendimentos',
  'imobiliarias',
  'doctypes',
  'analistas',
  'correspondentes',
  'despachantes',
  'bancos',
  'cartorios'
];

function openCfgView(name) {
  document.getElementById('cfg-hub').style.display = 'none';
  CFG_VIEWS.forEach(v => (document.getElementById('cfg-view-' + v).style.display = v === name ? '' : 'none'));
  if (name === 'correspondentes' && !G.partnersLoaded) loadPartners();
  if (name === 'correspondentes' && !G.empresasLoaded) loadEmpresas();
  if (name === 'empreendimentos' && !G.emprLoaded) loadEmpreendimentos();
  if (name === 'imobiliarias' && !G.imobsLoaded) loadImobs();
  if (name === 'doctypes' && !G.docTypesLoaded) initDocTypesView();
  if (name === 'analistas' && !G.analistasLoaded) loadAnalistas();
  if (name === 'despachantes' && !G.despLoaded) loadDespachantes();
  if (name === 'bancos' && !G.bancosLoaded) loadBancos();
  if (name === 'cartorios' && !G.cartoriosLoaded) loadCartorios();
}

export function closeCfgView() {
  document.getElementById('cfg-hub').style.display = '';
  CFG_VIEWS.forEach(v => (document.getElementById('cfg-view-' + v).style.display = 'none'));
}
