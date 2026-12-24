// ─── Repasse › Filtros recolhidos ────────────────────────────────────────
// A caixa de filtros que abre e fecha, e lembra como ficou.
import { acoes } from '../../../shared/ui/acoes.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  alternarFiltros: el => alternarFiltros(el.dataset.qual)
});

// ─── Filtros recolhidos ───────────────────────────────────────────────────────
// Cada barra guarda seu próprio estado (aberta/fechada) no navegador, por isso
// as duas chaves separadas. O contador é recalculado a cada mudança: sem ele,
// uma barra fechada com filtro ativo esconderia o motivo de a lista estar curta.
const _FILTROS_CHAVE = { dash: 'a1_filtros_dash', lista: 'a1_filtros_lista' };

function _filtrosLer(qual) {
  try {
    return localStorage.getItem(_FILTROS_CHAVE[qual]) === 'aberto';
  } catch {
    return false;
  }
}
function _filtrosGravar(qual, aberto) {
  try {
    localStorage.setItem(_FILTROS_CHAVE[qual], aberto ? 'aberto' : 'fechado');
  } catch {}
}

function alternarFiltros(qual) {
  const barra = document.getElementById(qual === 'dash' ? 'dash-filter-bar' : 'filter-bar');
  const botao = document.getElementById(qual === 'dash' ? 'btn-filtrar-dash' : 'btn-filtrar-lista');
  if (!barra || !botao) return;
  const aberto = barra.style.display === 'none';
  barra.style.display = aberto ? '' : 'none';
  botao.classList.toggle('aberto', aberto);
  _filtrosGravar(qual, aberto);
}

// Quantos filtros estão realmente valendo agora.
function _contarFiltros(obj) {
  return Object.values(obj || {}).filter(v => v !== '' && v !== null && v !== undefined).length;
}

export function pintarContadorFiltros() {
  const par = [
    ['dash', G.dashFilters, 'filtros-ativos-dash'],
    ['lista', G.filters, 'filtros-ativos-lista']
  ];
  for (const [qual, obj, id] of par) {
    const el = document.getElementById(id);
    if (!el) continue;
    const n = _contarFiltros(obj);
    el.innerHTML = n
      ? `<span class="filtros-pino">${n}</span> ${n === 1 ? 'filtro aplicado' : 'filtros aplicados'}
         <button class="filtros-limpar" data-acao="${qual === 'dash' ? 'clearDashFilters' : 'clearFilters'}">limpar</button>`
      : '';
  }
}

export function iniciarFiltros() {
  for (const qual of ['dash', 'lista']) {
    const barra = document.getElementById(qual === 'dash' ? 'dash-filter-bar' : 'filter-bar');
    const botao = document.getElementById(qual === 'dash' ? 'btn-filtrar-dash' : 'btn-filtrar-lista');
    if (!barra || !botao) continue;
    const aberto = _filtrosLer(qual);
    barra.style.display = aberto ? '' : 'none';
    botao.classList.toggle('aberto', aberto);
  }
  pintarContadorFiltros();
}
