// ─── Disposição › Reserva › 2. Fluxo de pagamento ────────────────────────
import { PERIODICIDADE, brl, dataBR, paraNumero, vencimentos } from '../../../../modules/disposicao/dados.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { $ } from '../../base.js';
import { G } from '../../estado.js';
import { mostrarErroRs } from './reserva.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  rsTirarLinha: el => {
    lerFluxo();
    G.rs.fluxo.splice(Number(el.dataset.i), 1);
    renderPassoFluxo();
  },
  rsLinhaMudou: () => {
    lerFluxo();
    renderPassoFluxo();
  },
  rsCompletar: el => completarLinha(Number(el.dataset.i)),
  rsCronograma: () => {
    G.rs.cronograma = !G.rs.cronograma;
    lerFluxo();
    renderPassoFluxo();
  }
});

// ── Passo 2: fluxo ──
export function parametroDe(/** @type {string} */ id) {
  return G.parametros.find(p => p.id === id) || null;
}
export function totalFluxo() {
  return G.rs.fluxo.reduce(
    (/** @type {number} */ s, /** @type {any} */ l) =>
      s + (Number(l.valor) || 0) * (Number(l.quantidade) || 0),
    0
  );
}
const centavos = (/** @type {number} */ n) => Math.round(n * 100) / 100;

export function renderPassoFluxo() {
  const rs = G.rs;
  const total = centavos(totalFluxo());
  const dif = centavos(rs.preco - total);
  const fecha = Math.abs(dif) < 0.01;
  const exige = !G.config || G.config.exige_fluxo_fechado !== false;
  const proprio = rs.fluxo
    .filter((/** @type {any} */ l) => (parametroDe(l.parametro_id) || {}).quem_paga === 'CLIENTE')
    .reduce(
      (/** @type {number} */ s, /** @type {any} */ l) =>
        s + (Number(l.valor) || 0) * (Number(l.quantidade) || 0),
      0
    );
  const cores = ['#0E8C7F', '#3F6F9E', '#C87E12', '#6B4FA8', '#B8433A', '#12665C', '#345C84', '#9A6008'];
  $('dp-rs-corpo').innerHTML = `
    <div class="dp-fluxo-topo">
      <div><span>Valor da unidade</span><b>${brl(rs.preco)}</b></div>
      <div><span>Soma do fluxo</span><b>${brl(total)}</b></div>
      <div class="${fecha ? 'ok' : 'falta'}"><span>${fecha ? 'Fechado' : dif > 0 ? 'Falta' : 'Passou'}</span><b>${fecha ? '✓' : brl(Math.abs(dif))}</b></div>
      <div><span>Recurso próprio</span><b>${brl(proprio)}</b></div>
    </div>
    ${
      rs.pa_id && rs.paSemParametro && rs.paSemParametro.length
        ? `<div class="dp-aviso dp-aviso-a">A pré-análise aprovou ${rs.paSemParametro
            .map((/** @type {any} */ x) => `${esc(x.rotulo)} de ${brl(x.valor)}`)
            .join(
              ' e '
            )}, mas este cliente não tem parâmetro de pagamento dessa série. Lance o valor por outro
            parâmetro, ou cadastre-o em Configurações › Parâmetros de pagamento.</div>`
        : ''
    }
    <div class="dp-fluxo-barra" aria-hidden="true">${rs.fluxo
      .map((/** @type {any} */ l, /** @type {number} */ i) => {
        const v = (Number(l.valor) || 0) * (Number(l.quantidade) || 0);
        return v > 0 ? `<i style="flex:${v};background:${cores[i % cores.length]}"></i>` : '';
      })
      .join('')}${dif > 0.01 ? `<i class="vazio" style="flex:${dif}"></i>` : ''}</div>
    <table class="dp-fluxo">
      <thead><tr><th>Parâmetro</th><th class="n">Parcelas</th><th class="n">Valor da parcela</th><th>1º vencimento</th><th class="n">Total</th><th></th></tr></thead>
      <tbody>${rs.fluxo
        .map((/** @type {any} */ l, /** @type {number} */ i) => {
          const p = parametroDe(l.parametro_id);
          const unica = p && p.parcelas_max <= 1;
          const tot = (Number(l.valor) || 0) * (Number(l.quantidade) || 0);
          return `<tr>
            <td><i class="dp-cor" style="background:${cores[i % cores.length]}"></i>
              <select id="fx-${i}-par" data-acao-change="rsLinhaMudou" aria-label="Parâmetro">${G.parametros
                .map(
                  x =>
                    `<option value="${esc(x.id)}"${x.id === l.parametro_id ? ' selected' : ''}>${esc(x.nome)}</option>`
                )
                .join('')}</select>
              ${p ? `<small>${esc(PERIODICIDADE(p.periodicidade_meses))}${p.parcelas_max > 1 ? ` · ${p.parcelas_min} a ${p.parcelas_max}` : ''}${p.valor_minimo ? ` · mín. ${brl(p.valor_minimo)}` : ''}</small>` : ''}</td>
            <td class="n"><input id="fx-${i}-qtd" type="number" min="${p ? p.parcelas_min : 1}" max="${p ? p.parcelas_max : 1}"
              value="${esc(l.quantidade)}" ${unica ? 'disabled' : ''} data-acao-change="rsLinhaMudou" aria-label="Parcelas"></td>
            <td class="n"><input id="fx-${i}-val" inputmode="decimal" value="${l.valor != null && isFinite(Number(l.valor)) ? esc(Number(l.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : ''}"
              placeholder="0,00" data-acao-change="rsLinhaMudou" aria-label="Valor da parcela"></td>
            <td>${p && p.exige_vencimento ? `<input id="fx-${i}-venc" type="date" value="${esc(l.primeiro_vencimento || '')}" data-acao-change="rsLinhaMudou" aria-label="Primeiro vencimento">` : '<span class="dp-mudo">no repasse</span>'}</td>
            <td class="n"><b>${brl(tot)}</b>${!fecha ? `<button class="dp-link" data-acao="rsCompletar" data-i="${i}" title="Ajusta esta linha para o fluxo fechar">ajustar</button>` : ''}</td>
            <td>${rs.fluxo.length > 1 ? `<button class="dp-x dp-x-p" data-acao="rsTirarLinha" data-i="${i}" aria-label="Tirar linha">×</button>` : ''}</td>
          </tr>`;
        })
        .join('')}</tbody>
    </table>
    <div class="dp-fluxo-pe">
      <button class="dp-link" data-acao="rsAddLinha">+ Adicionar parcela</button>
      <button class="dp-link" data-acao="rsCronograma">${rs.cronograma ? 'Esconder' : 'Ver'} o cronograma</button>
    </div>
    ${rs.cronograma ? htmlCronograma() : ''}
    ${!fecha && exige ? '<p class="dp-mudo dp-p">A reserva só passa com o fluxo fechado no valor da unidade.</p>' : ''}`;
  $('dp-rs-pe').innerHTML =
    `<button class="dp-btn dp-btn-g" data-acao="rsPasso" data-passo="1">← Cliente</button>
    <button class="dp-btn dp-btn-p" data-acao="rsPasso" data-passo="3">Conferir →</button>`;
}

function htmlCronograma() {
  const datas = [];
  for (const l of G.rs.fluxo) {
    const p = parametroDe(l.parametro_id);
    if (!p) continue;
    if (!p.exige_vencimento || !l.primeiro_vencimento) {
      datas.push({ d: '', nome: p.nome, v: (Number(l.valor) || 0) * (Number(l.quantidade) || 1) });
      continue;
    }
    vencimentos(l.primeiro_vencimento, Number(l.quantidade) || 1, p.periodicidade_meses).forEach(
      (d, i, arr) =>
        datas.push({
          d,
          nome: arr.length > 1 ? `${p.nome} ${i + 1}/${arr.length}` : p.nome,
          v: Number(l.valor) || 0
        })
    );
  }
  datas.sort((a, b) => (a.d || '9999').localeCompare(b.d || '9999'));
  const mostra = datas.slice(0, 120);
  return `<div class="dp-crono"><table class="dp-tabela dp-tabela-p"><thead><tr><th>Vencimento</th><th>Parcela</th><th class="n">Valor</th></tr></thead>
    <tbody>${mostra.map(x => `<tr><td>${x.d ? dataBR(x.d) : 'no repasse'}</td><td>${esc(x.nome)}</td><td class="n">${brl(x.v)}</td></tr>`).join('')}</tbody></table>
    ${datas.length > mostra.length ? `<p class="dp-mudo dp-p">… e mais ${datas.length - mostra.length} parcelas.</p>` : ''}</div>`;
}

export function lerFluxo() {
  if (!G.rs || !$('fx-0-par')) return;
  G.rs.fluxo = G.rs.fluxo.map((/** @type {any} */ l, /** @type {number} */ i) => {
    const par = /** @type {any} */ ($(`fx-${i}-par`))?.value || l.parametro_id;
    const p = parametroDe(par);
    let qtd = Number(/** @type {any} */ ($(`fx-${i}-qtd`))?.value) || 1;
    if (p) qtd = Math.min(Math.max(qtd, p.parcelas_min), p.parcelas_max);
    return {
      parametro_id: par,
      quantidade: qtd,
      valor: paraNumero(/** @type {any} */ ($(`fx-${i}-val`))?.value),
      primeiro_vencimento: /** @type {any} */ ($(`fx-${i}-venc`))?.value || ''
    };
  });
}

function completarLinha(/** @type {number} */ i) {
  lerFluxo();
  const l = G.rs.fluxo[i];
  const outros = totalFluxo() - (Number(l.valor) || 0) * (Number(l.quantidade) || 0);
  const resto = centavos(G.rs.preco - outros);
  if (resto <= 0) {
    mostrarErroRs('As outras parcelas já passam do valor da unidade. Reduza alguma antes.');
    return;
  }
  // Divide pela quantidade e joga o arredondamento para a conta: centavo que
  // sobra de 100.000 em 3 vezes é o motivo do "falta R$ 0,01".
  const q = Number(l.quantidade) || 1;
  l.valor = Math.floor((resto / q) * 100) / 100;
  if (Math.abs(centavos(l.valor * q) - resto) >= 0.01 && q > 1) {
    mostrarErroRs(
      `${brl(resto)} não divide igual em ${q} parcelas; ajustei para ${brl(l.valor)} cada. Feche o centavo no ato ou no sinal.`
    );
  } else $('dp-rs-erro').hidden = true;
  renderPassoFluxo();
}

export function validarFluxo() {
  const rs = G.rs;
  if (!rs.fluxo.length) return 'Monte o fluxo de pagamento.';
  for (const l of rs.fluxo) {
    const p = parametroDe(l.parametro_id);
    if (!p) return 'Escolha o parâmetro de cada parcela.';
    if (!(Number(l.valor) > 0)) return `Informe o valor de ${p.nome}.`;
    if (p.valor_minimo && Number(l.valor) < Number(p.valor_minimo))
      return `${p.nome}: a parcela mínima é ${brl(p.valor_minimo)}.`;
    if (l.quantidade < p.parcelas_min || l.quantidade > p.parcelas_max)
      return `${p.nome}: de ${p.parcelas_min} a ${p.parcelas_max} parcelas.`;
    if (p.exige_vencimento && !l.primeiro_vencimento) return `${p.nome}: informe o primeiro vencimento.`;
  }
  const exige = !G.config || G.config.exige_fluxo_fechado !== false;
  if (exige && Math.abs(centavos(rs.preco - totalFluxo())) >= 0.01)
    return `A soma do fluxo (${brl(totalFluxo())}) precisa fechar no valor da unidade (${brl(rs.preco)}).`;
  return '';
}
