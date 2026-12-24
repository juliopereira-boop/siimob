import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { A1 } from '../../shared/api/config.js';
import { a1RequireAuth, a1StartHeartbeat, a1VigiarManutencao } from '../../shared/auth/auth.js';
import { exporVariavel } from '../../shared/utils/expor.js';
import { buildColorRow } from './base.js';
import { load } from './dados.js';
import {
  MODULE,
  counts,
  definirCounts,
  definirDrag,
  definirEdges,
  definirModule,
  definirStages,
  definirWfUser,
  drag,
  edges,
  stages
} from './estado.js';
import {
  ROTA,
  WF_MODULES,
  enderecoDoModulo,
  marcarModuloAtivo,
  moduloDoEndereco,
  montarBotoesDeModulo
} from './modulos.js';
import { bindEvents } from './telas/quadro.js';

exporVariavel(
  'MODULE',
  () => MODULE,
  v => definirModule(v)
);
exporVariavel(
  'counts',
  () => counts,
  v => definirCounts(v)
);
exporVariavel(
  'drag',
  () => drag,
  v => definirDrag(v)
);
exporVariavel(
  'edges',
  () => edges,
  v => definirEdges(v)
);
exporVariavel(
  'stages',
  () => stages,
  v => definirStages(v)
);

// ─── Init ─────────────────────────────────────────────────────────────────────

async function init() {
  try {
    definirWfUser(a1RequireAuth());
  } catch {
    return;
  }
  a1StartHeartbeat('workflow');
  const slug = A1.slug;
  document.getElementById('back-btn').href = `/${slug}/configuracoes`;

  // carrega módulos ativos do tenant
  const activeMods = await fetch(`${A1.rest('a1_tenant_modules')}?select=module_key`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  const activeKeys = new Set(activeMods.map(m => m.module_key));

  // Só entram os módulos que o cliente TEM. A versão anterior listava todos com
  // um cadeado; mostrar o que não se pode escolher é oferecer o que não existe.
  const sel = document.getElementById('module-sel');
  sel.innerHTML = WF_MODULES.filter(m => activeKeys.has(m.key))
    .map(m => `<option value="${m.key}">${m.icone} ${m.label}</option>`)
    .join('');

  const requested = moduloDoEndereco(ROTA.inicial('module') || 'repasse');

  // se o módulo solicitado não está ativo, usa o primeiro disponível
  definirModule(
    activeKeys.has(requested) ? requested : WF_MODULES.find(m => activeKeys.has(m.key))?.key || 'repasse'
  );
  montarBotoesDeModulo(activeKeys);
  ROTA.trocar(enderecoDoModulo(MODULE));

  // se o módulo solicitado estava bloqueado, avisa
  if (requested !== MODULE) {
    const banner = document.createElement('div');
    banner.style.cssText =
      'position:fixed;top:52px;left:0;right:0;background:#1e1b4b;border-bottom:1px solid #312e81;padding:.5rem 1.25rem;font-size:.75rem;color:#a5b4fc;z-index:100;text-align:center';
    banner.textContent = `O módulo "${requested}" não está habilitado para esta conta. Exibindo o módulo disponível.`;
    document.body.appendChild(banner);
    setTimeout(() => banner.remove(), 5000);
  }

  sel.value = MODULE;
  document.getElementById('wf-module-label').textContent =
    `— ${WF_MODULES.find(m => m.key === MODULE)?.label || MODULE}`;
  marcarModuloAtivo();

  buildColorRow();
  await load();
  bindEvents();
}

init();
// Esta tela não tem heartbeat, então vigia a chave geral por conta própria.
a1VigiarManutencao();
