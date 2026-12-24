// ─── Disposição › Carga ──────────────────────────────────────────────────
// O que vem do banco, e a tela que se atualiza sozinha.
import { avaliacoesVigentes, carregar, motivo, precosVigentes, rpc } from '../../modules/disposicao/dados.js';
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { esc } from '../../shared/utils/texto.js';
import { $, ehGestor } from './base.js';
import { G } from './estado.js';
import { renderFicha } from './telas/ficha.js';
import { renderMapa } from './telas/mapa.js';
import { renderReservas } from './telas/reservas.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  trocarEmpreendimento: el => trocarEmpreendimento(el.value)
});

export async function carregarBase() {
  const [emps, params, cfg, mapas, reservas] = await Promise.all([
    carregar.empreendimentos(),
    carregar.parametros(true),
    carregar.config(),
    carregar.mapas(null),
    carregar.reservas()
  ]);
  G.empreendimentos = emps;
  G.parametros = params;
  G.config = cfg;
  G.mapas = mapas;
  G.reservas = reservas;
  await numerarReservas();
  if (ehGestor()) {
    G.corretores = await fetch(
      `${A1.rest('a1_partners')}?type=eq.corretor&select=id,name,extra,is_active&order=name`,
      { headers: A1.headers() }
    )
      .then(r => (r.ok ? r.json() : []))
      .catch(() => []);
  }
  let guardado = null;
  try {
    guardado = localStorage.getItem('dp_emp');
  } catch {}
  const daURL = new URLSearchParams(location.search).get('emp');
  const daPA = G.pa ? G.pa.dados.empreendimento_id : null;
  const existe = (/** @type {any} */ id) => id && emps.some(e => e.id === id);
  G.empId = existe(daPA)
    ? daPA
    : existe(daURL)
      ? daURL
      : existe(guardado)
        ? guardado
        : emps[0]
          ? emps[0].id
          : null;
  montarSelectEmp($('dp-emp'), false);
  await carregarUnidades();
}

// A lista de reservas mostra todos os empreendimentos, e as unidades carregadas
// são só as do que está aberto: sem isto a coluna Unidade saía em branco.
async function numerarReservas() {
  const faltam = G.reservas.map(r => r.unidade_id).filter(id => id && !G.codigos[id]);
  if (!faltam.length) return;
  const un = await A1.buscarPorIds(`${A1.rest('a1_unidades')}?select=id,codigo`, 'id', faltam);
  un.forEach((/** @type {any} */ u) => (G.codigos[u.id] = u.codigo));
}

export function montarSelectEmp(/** @type {any} */ sel, comTodos) {
  if (!sel) return;
  sel.innerHTML =
    (comTodos ? '<option value="">Todos os empreendimentos</option>' : '') +
    G.empreendimentos
      .map(
        e =>
          `<option value="${esc(e.id)}"${!comTodos && e.id === G.empId ? ' selected' : ''}>${esc(e.name)}</option>`
      )
      .join('');
}

export async function carregarUnidades() {
  if (!G.empId) {
    G.unidades = [];
    G.preco = {};
    G.avaliacao = {};
    return;
  }
  const mapas = G.mapas.filter(m => m.empreendimento_id === G.empId);
  const [un, itens] = await Promise.all([
    carregar.unidades(G.empId),
    carregar.itens(mapas.filter(m => m.ativo).map(m => m.id))
  ]);
  // O que mudou desde a última leitura acende na planta por um instante: é o
  // "ao vivo" que a pessoa percebe sem precisar procurar.
  const antes = new Map(G.unidades.map(u => [u.id, u.status + '/' + u.versao]));
  G.mudaram = new Set(
    antes.size
      ? un.filter(u => antes.has(u.id) && antes.get(u.id) !== u.status + '/' + u.versao).map(u => u.id)
      : []
  );
  G.unidades = un;
  G.preco = precosVigentes(mapas, itens);
  G.avaliacao = avaliacoesVigentes(mapas, itens);
  G.atualizadoEm = Date.now();
}

async function trocarEmpreendimento(/** @type {string} */ id) {
  G.empId = id;
  try {
    localStorage.setItem('dp_emp', id);
  } catch {}
  G.unidades = [];
  $('dp-mapa').innerHTML = '<div class="dp-vazio">Carregando…</div>';
  try {
    await carregarUnidades();
  } catch (e) {
    $('dp-mapa').innerHTML = `<div class="dp-vazio">${esc(motivo(/** @type {any} */ (e).message))}</div>`;
    return;
  }
  ['dp-f-bloco', 'dp-f-tipologia'].forEach(i => /** @type {any} */ ($(i).value = ''));
  G.status.clear();
  renderMapa();
}

// ─── Ao vivo ─────────────────────────────────────────────────────────────────
// Não há canal de eventos do banco para esta autenticação; a tela confere a
// cada 20 segundos (e na volta para a aba), e o banco aproveita a chamada para
// vencer as reservas que passaram do prazo.
export function iniciarAoVivo() {
  const tique = async () => {
    if (document.hidden) return;
    try {
      await rpc('a1_disposicao_atualizar', {});
      const [reservas] = await Promise.all([carregar.reservas(), carregarUnidades()]);
      G.reservas = reservas;
      await numerarReservas();
      if (G.vista === 'mapa') {
        renderMapa();
        if (G.fichaId && !G.rs) renderFicha(false);
      }
      if (G.vista === 'reservas') renderReservas();
    } catch {
      // Sem rede: o indicador mostra há quanto tempo foi a última leitura boa.
    }
    relogio();
  };
  G.timer = setInterval(tique, 20000);
  setInterval(relogio, 5000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - G.atualizadoEm > 15000) tique();
  });
  relogio();
}
export function relogio() {
  const el = $('dp-ao-vivo-txt');
  if (!el) return;
  const s = Math.round((Date.now() - G.atualizadoEm) / 1000);
  el.textContent =
    s < 10 ? 'ao vivo · agora' : s < 60 ? `ao vivo · há ${s}s` : `atualizado há ${Math.round(s / 60)} min`;
  $('dp-ao-vivo').classList.toggle('parado', s > 90);
}

export async function atualizarTudo() {
  const [reservas] = await Promise.all([carregar.reservas(), carregarUnidades()]);
  G.reservas = reservas;
  await numerarReservas();
  if (G.vista === 'mapa') {
    renderMapa();
    if (G.fichaId) renderFicha(true);
  } else if (G.vista === 'reservas') renderReservas();
}
