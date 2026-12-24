// ─── Registro › Carga e filtros ──────────────────────────────────────────
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { populateSelect } from './base.js';
import { G } from './estado.js';
import { renderDashboard } from './telas/dashboard.js';
import { renderList } from './telas/listagem.js';
import { renderKanban } from './telas/quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  clearDashFilters,
  dashCases,
  filteredCases
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  applyDashFilter: () => applyDashFilter(),
  applyFilter: () => applyFilter(),
  applyListFilter: () => applyListFilter(),
  clearDashFilters: () => clearDashFilters()
});

// ─── Data ──────────────────────────────────────────────────────────────────────
export function buscarDados() {
  const h = { headers: A1.headers() };
  return Promise.all([
    fetch(`${A1.rest('a1_stages')}?module_key=eq.registro&order=position.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // A resposta é guardada INTEIRA, e não só o corpo: quando a coluna archived
    // não existe o PostgREST devolve 400, e `.catch(()=>[])` transformava isso
    // em "nenhum processo" — a tela mentia com toda a confiança. Ver avisarLeitura().
    // `select=` explicito e A1.buscarTudo nao sao zelo: sem o select, o
    // PostgREST manda TODAS as colunas, e a1_cases guarda PDF em base64
    // (attachment_pdf, attachment_doc2, legacy_docs) — um processo com dois
    // anexos vira megabytes de JSON que a tela nem usa. E sem buscarTudo o
    // corte em 1.000 acontece EM SILENCIO: a tela mostra mil e diz que sao
    // todos, que e o pior jeito de errar um numero.
    // Coluna que a ficha GRAVA tem de estar aqui: faltavam os três vínculos, a
    // ficha abria com eles vazios e Salvar apagava o que estava no banco.
    A1.buscarTudo(
      `${A1.rest('a1_cases')}?module_key=eq.registro&archived=eq.${G.verArquivados ? 'true' : 'false'}&order=created_at.desc&select=id,tenant_id,module_key,stage_id,stage_name,stage_entered_at,client_name,client_cpf,client_email,client_phone,development,block,unit,region,contract_value,partner_name,broker_name,real_estate_name,manager_name,empresa_id,correspondente_id,analista_id,payload,observations,archived,created_at,updated_at`
    ).catch(() => ({ linhas: [], total: 0, completo: false, erro: 'rede' })),
    // Os três cadastros de vínculo, na mesma carga da tela: um seletor por vez
    // faria o despachante esperar em cada processo que abre.
    fetch(`${A1.rest('a1_corr_empresas')}?select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.cca&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_partners')}?type=eq.analista&select=id,name&order=name.asc`, h)
      .then(r => r.json())
      .catch(() => []),
    // As setas e a trava do workflow. Ver regras.js.
    fetch(`${A1.rest('a1_stage_edges')}?select=from_id,to_id`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_config')}?key=eq.wf_lock_registro&select=key,value`, h)
      .then(r => r.json())
      .catch(() => [])
  ]);
}
// Quem alterna entre duas abas do navegador voltava para cá várias vezes por
// minuto, e cada volta relia a carteira inteira. Dado de menos de 30 s serve.
export const VOLTA_RECENTE_MS = 30_000;
export let carregadoEm = 0;

export async function loadData(dados = buscarDados()) {
  const [stages, cases, emps, ccas, anas, setas, trava] = await dados;
  // Leitura recusada não conta: a próxima volta tenta de novo.
  if (!cases || !cases.erro) carregadoEm = Date.now();
  G.stages = Array.isArray(stages) ? stages : [];
  // buscarTudo devolve {linhas, total, completo, erro}. O `erro` continua sendo
  // a diferenca entre "nao ha processo" e "a consulta foi recusada" — que e a
  // razao de avisarLeitura() existir. `completo:false` sem erro significa que o
  // volume passou do teto: a tela mostra o que veio e DIZ que nao e tudo.
  G.cases = Array.isArray(cases && cases.linhas) ? cases.linhas : [];
  G.erroLeitura = (cases && cases.erro) || '';
  G.totalNoBanco = (cases && cases.total) || G.cases.length;
  G.leituraCompleta = !cases || cases.completo !== false;
  G.empresas = Array.isArray(emps) ? emps : [];
  G.ccas = Array.isArray(ccas) ? ccas : [];
  G.analistas = Array.isArray(anas) ? anas : [];
  G.edges = {};
  for (const s of Array.isArray(setas) ? setas : []) (G.edges[s.from_id] ||= []).push(s.to_id);
  // Só 'true' trava. Quem nunca abriu o cadeado do Workflow não tem a chave, e
  // continua movendo para onde quiser, como sempre foi.
  G.wfLock =
    Array.isArray(trava) && trava.some(c => c.key === 'wf_lock_registro' && String(c.value) === 'true');

  // Populate datalists
  const emprs = [...new Set(G.cases.map(c => c.development).filter(Boolean))];
  const bancos = [...new Set(G.cases.map(c => c.payload?.banco_name).filter(Boolean))];
  const cartorios = [...new Set(G.cases.map(c => c.payload?.cartorio_name).filter(Boolean))];
  populateDL('dl-emprs', emprs);
  populateDL('dl-bancos', bancos);
  populateDL('dl-cartorios', cartorios);
}

// Quadro vazio por falta de processo e quadro vazio por consulta recusada são
// a mesma tela e problemas opostos. Dizer qual é dos dois — e qual arquivo
// resolve — é a diferença entre cinco minutos e uma tarde.
export function avisarLeitura() {
  const alvo = document.getElementById('rg-kanban');
  if (!alvo || !G.erroLeitura) return false;
  const semColuna = /archived/.test(G.erroLeitura);
  alvo.innerHTML = `<div style="max-width:560px;margin:2rem auto;background:#FFFBEB;
      border:1px solid #FDE68A;border-radius:10px;padding:1.25rem;color:#92400E">
    <div style="font-weight:800;margin-bottom:.4rem">Os processos não puderam ser lidos</div>
    <div style="font-size:.82rem;line-height:1.55">${
      semColuna
        ? 'O banco deste cliente ainda não tem a coluna <b>archived</b> em a1_cases. ' +
          'Rode <b>sql/2026-09-11_registro_arquivar.sql</b> no Supabase — até lá o Registro não abre.'
        : 'O servidor recusou a consulta. Recarregue; se continuar, avise o suporte.'
    }</div>
    <div style="font-size:.7rem;margin-top:.6rem;opacity:.75">${esc(String(G.erroLeitura).slice(0, 200))}</div>
  </div>`;
  return true;
}

function populateDL(id, items) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = items.map(v => `<option value="${esc(v)}">`).join('');
}

// ─── Filtering ──────────────────────────────────────────────────────────────────
export function filteredCases() {
  const { search, empr, banco, itbi } = G.filters;
  return G.cases.filter(c => {
    if (empr && c.development !== empr) return false;
    if (banco && (c.payload?.banco_name || '') !== banco) return false;
    if (itbi && (c.payload?.itbi_status || '') !== itbi) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        (c.client_name || '').toLowerCase().includes(q) ||
        (c.client_cpf || '').includes(q) ||
        (c.unit || '').toLowerCase().includes(q) ||
        (c.development || '').toLowerCase().includes(q)
      );
    }
    return true;
  });
}

export function dashCases() {
  const { empr, banco, cartorio, search } = G.dashFilters;
  return G.cases.filter(c => {
    if (empr && c.development !== empr) return false;
    if (banco && (c.payload?.banco_name || '') !== banco) return false;
    if (cartorio && (c.payload?.cartorio_name || '') !== cartorio) return false;
    if (search) {
      const q = search.toLowerCase();
      return (c.client_name || '').toLowerCase().includes(q) || (c.client_cpf || '').includes(q);
    }
    return true;
  });
}

function applyFilter() {
  G.filters.search = document.getElementById('rg-search').value.toLowerCase();
  G.filters.empr = document.getElementById('rg-filter-empr').value;
  G.filters.banco = document.getElementById('rg-filter-banco').value;
  G.filters.itbi = document.getElementById('rg-filter-itbi').value;
  renderKanban();
}

function applyDashFilter() {
  G.dashFilters.empr = document.getElementById('dg-empr').value;
  G.dashFilters.banco = document.getElementById('dg-banco').value;
  G.dashFilters.cartorio = document.getElementById('dg-cartorio').value;
  G.dashFilters.search = document.getElementById('dg-search').value;
  renderDashboard();
}

function clearDashFilters() {
  G.dashFilters = { empr: '', banco: '', cartorio: '', search: '' };
  ['dg-empr', 'dg-banco', 'dg-cartorio', 'dg-search'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderDashboard();
}

function applyListFilter() {
  renderList();
}

// Os filtros nasciam DENTRO de renderDashboard, que só roda quando alguém abre
// a aba Dashboard. Quem entrava direto no quadro ou na listagem — que é o
// caminho normal — encontrava "Todos os empreendimentos" e mais nada, e a
// regra da casa (todo cadastro reflete no filtro) parecia quebrada por falta
// de cadastro. Não era: era a ordem das telas.
export function popularFiltros() {
  const todos = G.cases || [];
  const allEmprs = [...new Set(todos.map(c => c.development).filter(Boolean))];
  const allBancos = [...new Set(todos.map(c => c.payload?.banco_name).filter(Boolean))];
  const allCartorios = [...new Set(todos.map(c => c.payload?.cartorio_name).filter(Boolean))];
  populateSelect('dg-empr', allEmprs, 'Todos empreendimentos', G.dashFilters.empr);
  populateSelect('dg-banco', allBancos, 'Todos os bancos', G.dashFilters.banco);
  populateSelect('dg-cartorio', allCartorios, 'Todos os cartórios', G.dashFilters.cartorio);
  populateSelect('rg-filter-empr', allEmprs, 'Todos os empreendimentos', G.filters.empr);
  populateSelect('rg-filter-banco', allBancos, 'Todos os bancos', G.filters.banco);
  populateSelect(
    'rg-list-stage',
    G.stages.map(s => s.name),
    'Todas as etapas',
    ''
  );
  // Aqui havia um laço que desmarcava a etapa logo depois de montar as opções.
  // Como esta função roda em toda carga e depois de todo salvar, a etapa que a
  // pessoa escolheu na lista voltava para "Todas" a cada vez (THE CRED, 27/10).
  // populateSelect agora mantém o que estava escolhido, e o laço saiu.
}
