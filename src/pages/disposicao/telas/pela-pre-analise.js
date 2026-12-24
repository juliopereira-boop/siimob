// ─── Disposição › Reserva que vem da pré-análise ─────────────────────────
// A faixa do topo e a volta para o dossiê.
import { motivo, preAnalise, rpc } from '../../../modules/disposicao/dados.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $, podeGerir, podeReservar, toast, unidadePorId } from '../base.js';
import { atualizarTudo } from '../dados.js';
import { G } from '../estado.js';
import { abrirFicha } from './ficha.js';
import { iniciarReserva } from './reserva/reserva.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirVendaDaReserva: (el, ev) => {
    ev.stopPropagation();
    abrirVendaDaReserva(el.dataset.id);
  },
  sairDaPA: () => sairDaPA()
});

// ─── A reserva que vem da pré-análise ────────────────────────────────────────
// A pré-análise aprovada manda a pessoa para cá com ?pa=. A tela lê o que a
// reserva aproveita (titular, cônjuge, corretor, unidade de interesse, crédito),
// abre o empreendimento dela e, se a unidade de interesse está disponível, já
// abre a reserva nela.
export async function lerPreAnaliseDaURL() {
  const id = new URLSearchParams(location.search).get('pa');
  if (!id) return;
  const d = await preAnalise.dados(id);
  if (d && d.id) G.pa = { id: d.id, dados: d };
  else G.paErro = motivo(d && d.erro);
}

export function renderFaixaPA() {
  const f = $('dp-pa-faixa');
  if (!f) return;
  if (!G.pa && !G.paErro) {
    f.hidden = true;
    return;
  }
  if (!G.pa) {
    f.className = 'dp-pa-faixa alerta';
    f.innerHTML = `<div class="dp-pa-ic" aria-hidden="true">!</div>
      <div class="dp-pa-txt"><b>Não deu para usar a pré-análise</b><span>${esc(G.paErro)}</span></div>
      <button class="dp-link" data-acao="sairDaPA">fechar</button>`;
    f.hidden = false;
    return;
  }
  const d = G.pa.dados;
  const tit = (d.pessoas || []).find((/** @type {any} */ p) => p.papel === 'TITULAR');
  const un = d.unidade_id ? unidadePorId(d.unidade_id) : null;
  const dica = d.motivo
    ? motivo(d.motivo)
    : un && un.status === 'disponivel'
      ? `Unidade de interesse: ${un.codigo}. A reserva já está aberta nela; para outra unidade, clique na planta.`
      : d.unidade
        ? `A unidade de interesse (${d.unidade}) não está disponível. Escolha outra na planta.`
        : 'Escolha a unidade na planta: a reserva abre com os dados do cliente e o crédito aprovado.';
  f.className = 'dp-pa-faixa' + (d.motivo ? ' alerta' : '');
  f.innerHTML = `<div class="dp-pa-ic" aria-hidden="true">PA</div>
    <div class="dp-pa-txt"><b>Reserva da pré-análise ${esc(d.codigo || '')}${tit ? ` · ${esc(tit.nome)}` : ''}</b>
      <span>${esc(dica)}</span></div>
    <button class="dp-link" data-acao="sairDaPA">não usar esta pré-análise</button>`;
  f.hidden = false;
}

export function sairDaPA() {
  G.pa = null;
  G.paErro = '';
  const q = new URLSearchParams(location.search);
  q.delete('pa');
  history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q.toString() : ''));
  renderFaixaPA();
}

export function abrirReservaDaPA() {
  if (!G.pa || G.pa.dados.motivo || !podeReservar()) return;
  const u = G.pa.dados.unidade_id ? unidadePorId(G.pa.dados.unidade_id) : null;
  if (!u || u.status !== 'disponivel' || !G.preco[u.id]) return;
  abrirFicha(u.id);
  iniciarReserva(u.id);
}

// A reserva que ficou sem venda (feita antes de a Venda ter situação inicial,
// ou antes de o cliente ganhar a Venda) ganha a venda aqui.
export function podeAbrirVenda(/** @type {any} */ rs) {
  if (!rs || rs.status !== 'ATIVA' || rs.comercial_id || G.temComercial !== true) return false;
  if (podeGerir()) return true;
  return podeReservar() && G.user.role === 'partner' && rs.corretor_id === G.user.id;
}
async function abrirVendaDaReserva(/** @type {string} */ id) {
  const r = await rpc('a1_reserva_abrir_venda', { p_reserva: id });
  if (!r.ok) {
    toast(motivo(r.erro), 'erro');
    return;
  }
  toast('Venda aberta na esteira de Vendas.');
  await atualizarTudo();
}
