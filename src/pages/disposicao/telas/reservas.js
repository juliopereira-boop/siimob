// ─── Disposição › Reservas ───────────────────────────────────────────────
// /disposicao/reservas
import { STATUS_RESERVA, brl, dataHoraBR, prazo } from '../../../modules/disposicao/dados.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $, cpfMascarado, ehGestor, hasPerm, nomeCorretor } from '../base.js';
import { G } from '../estado.js';
import { podeAbrirVenda } from './pela-pre-analise.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  filtrarReservas: el => filtrarReservas(el.dataset.status)
});

// ─── Reservas ────────────────────────────────────────────────────────────────
function filtrarReservas(/** @type {string} */ st) {
  G.rsFiltro = st;
  document
    .querySelectorAll('#dp-rs-filtro button')
    .forEach(b => b.classList.toggle('on', /** @type {any} */ (b).dataset.status === st));
  renderReservas();
}

export function renderReservas() {
  const filtro = G.rsFiltro ? G.rsFiltro.split(',') : null;
  const lista = G.reservas.filter(r => !filtro || filtro.includes(r.status));
  const ativas = G.reservas.filter(r => r.status === 'ATIVA');
  const vencendo = ativas.filter(
    r => r.expira_em && new Date(r.expira_em).getTime() - Date.now() < 24 * 36e5
  );
  $('dp-reservas-sub').textContent =
    `${ativas.length} ativa(s)` +
    (vencendo.length ? ` · ${vencendo.length} vence(m) nas próximas 24h` : '') +
    (ehGestor() || hasPerm('disp_ver_reservas') ? '' : ' · você vê só as suas');
  const emp = (/** @type {string} */ id) => (G.empreendimentos.find(e => e.id === id) || {}).name || '';
  const un = (/** @type {string} */ id) => G.unidades.find(u => u.id === id);
  if (!lista.length) {
    $('dp-reservas').innerHTML = '<div class="dp-vazio">Nenhuma reserva nesta situação.</div>';
    return;
  }
  $('dp-reservas').innerHTML = `<table class="dp-tabela">
    <thead><tr><th>Reserva</th><th>Unidade</th><th>Cliente</th><th>Corretor</th><th class="n">Valor</th><th>Situação</th><th>Prazo</th><th>Venda</th></tr></thead>
    <tbody>${lista
      .map(r => {
        const t = (r.cliente && r.cliente.titular) || {};
        const u = un(r.unidade_id);
        const vence = r.status === 'ATIVA' && r.expira_em ? prazo(r.expira_em) : '';
        const urgente =
          r.status === 'ATIVA' && r.expira_em && new Date(r.expira_em).getTime() - Date.now() < 24 * 36e5;
        return `<tr data-acao="abrirUnidadeDaReserva" data-id="${esc(r.unidade_id)}" data-emp="${esc(r.empreendimento_id)}">
          <td><b>${esc(r.codigo)}</b><small>${esc(dataHoraBR(r.criado_em))}</small></td>
          <td>${esc(u ? u.codigo : '')}<small>${esc(emp(r.empreendimento_id))}</small></td>
          <td>${esc(t.nome || '—')}<small>${esc(cpfMascarado(t.cpf))}</small></td>
          <td>${esc(nomeCorretor(r.corretor_id) || r.criado_por_nome || '—')}</td>
          <td class="n">${brl(r.valor_unidade)}</td>
          <td><span class="dp-rs-st dp-rs-${esc(r.status)}">${esc(/** @type {any} */ (STATUS_RESERVA)[r.status] || r.status)}</span>
            ${r.motivo ? `<small>${esc(r.motivo)}</small>` : ''}</td>
          <td class="${urgente ? 'dp-urgente' : ''}">${esc(vence || '—')}</td>
          <td>${
            r.comercial_id
              ? `<button class="dp-link" data-acao="rsAbrirVenda" data-id="${esc(r.comercial_id)}">abrir →</button>`
              : podeAbrirVenda(r)
                ? `<button class="dp-link dp-link-a" data-acao="abrirVendaDaReserva" data-id="${esc(r.id)}">criar a venda</button>`
                : r.status === 'ATIVA' && G.temComercial === true
                  ? '<span class="dp-mudo">sem venda</span>'
                  : '—'
          }</td>
        </tr>`;
      })
      .join('')}</tbody></table>`;
}
