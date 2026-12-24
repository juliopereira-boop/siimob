// ─── Disposição › Reserva › 3. Conferir ──────────────────────────────────
import { brl, dataBR, motivo, prazo, rpc } from '../../../../modules/disposicao/dados.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { $ } from '../../base.js';
import { atualizarTudo } from '../../dados.js';
import { G } from '../../estado.js';
import { sairDaPA } from '../pela-pre-analise.js';
import { comConjuge } from './cliente.js';
import { parametroDe, totalFluxo } from './fluxo.js';
import { mostrarErroRs } from './reserva.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  rsConfirmar: () => confirmarReserva()
});

// ── Passo 3: conferir ──
export function renderPassoConferir() {
  const rs = G.rs;
  const c = rs.cliente;
  const horas = G.config ? G.config.reserva_horas : 48;
  const pessoas = [
    { papel: 'Titular', ...c.titular },
    ...(comConjuge(c.titular.estado_civil) && c.conjuge && c.conjuge.nome
      ? [{ papel: c.titular.estado_civil === 'União estável' ? 'Companheiro(a)' : 'Cônjuge', ...c.conjuge }]
      : []),
    ...c.associados.map((/** @type {any} */ a) => ({ papel: a.parentesco || 'Associado', ...a }))
  ];
  const renda = pessoas.reduce((s, p) => s + (Number(p.renda) || 0), 0);
  $('dp-rs-corpo').innerHTML = `
    <div class="dp-conf">
      <div class="dp-conf-bloco">
        <div class="dp-rs-sec">Unidade</div>
        <div class="dp-conf-un">${esc(rs.un.codigo)}<small>${esc(rs.un.tipologia || '')}</small></div>
        <div class="dp-conf-l"><span>Valor</span><b>${brl(rs.preco)}</b></div>
        <div class="dp-conf-l"><span>Prazo da reserva</span><b>${horas ? `${horas} horas` : 'não vence'}</b></div>
      </div>
      <div class="dp-conf-bloco">
        <div class="dp-rs-sec">Compradores</div>
        ${pessoas.map(p => `<div class="dp-conf-l"><span>${esc(p.papel)}</span><b>${esc(p.nome)} · ${esc(p.cpf)}</b></div>`).join('')}
        <div class="dp-conf-l"><span>Renda somada</span><b>${brl(renda)}</b></div>
      </div>
    </div>
    <div class="dp-rs-sec">Fluxo</div>
    <table class="dp-tabela dp-tabela-p"><tbody>${rs.fluxo
      .map((/** @type {any} */ l) => {
        const p = parametroDe(l.parametro_id) || {};
        return `<tr><td>${esc(p.nome)}</td><td class="n">${l.quantidade}× ${brl(l.valor)}</td>
          <td>${l.primeiro_vencimento ? 'a partir de ' + dataBR(l.primeiro_vencimento) : ''}</td><td class="n"><b>${brl(l.valor * l.quantidade)}</b></td></tr>`;
      })
      .join(
        ''
      )}<tr class="dp-tot"><td colspan="3">Total</td><td class="n">${brl(totalFluxo())}</td></tr></tbody></table>
    <label class="dp-f"><span>Observação</span><textarea id="rs-obs" rows="2" placeholder="Opcional">${esc(rs.observacao)}</textarea></label>`;
  $('dp-rs-pe').innerHTML =
    `<button class="dp-btn dp-btn-g" data-acao="rsPasso" data-passo="2">← Fluxo</button>
    <button class="dp-btn dp-btn-p" id="rs-ok" data-acao="rsConfirmar">Reservar unidade</button>`;
}

async function confirmarReserva() {
  const rs = G.rs;
  if (!rs || rs.feito) return;
  rs.observacao = /** @type {any} */ ($('rs-obs'))?.value || '';
  const btn = /** @type {any} */ ($('rs-ok'));
  btn.disabled = true;
  btn.textContent = 'Reservando…';
  const c = rs.cliente;
  // CPF vai só com dígitos: é como a venda e a busca por CPF comparam. A
  // máscara é da tela, não do dado.
  const limpo = (/** @type {any} */ x) => (x ? { ...x, cpf: String(x.cpf || '').replace(/\D/g, '') } : x);
  const cliente = {
    titular: limpo(c.titular),
    conjuge: comConjuge(c.titular.estado_civil) ? limpo(c.conjuge) : null,
    associados: (c.associados || []).map(limpo)
  };
  const r = await rpc('a1_unidade_reservar', {
    p_unidade: rs.un.id,
    p_cliente: cliente,
    p_fluxo: rs.fluxo.map((/** @type {any} */ l) => ({
      parametro_id: l.parametro_id,
      quantidade: l.quantidade,
      valor: l.valor,
      primeiro_vencimento: l.primeiro_vencimento || null
    })),
    p_versao_esperada: rs.versao,
    p_corretor: rs.corretor_id || null,
    p_observacao: rs.observacao || null,
    p_pre_analise: rs.pa_id || null
  });
  if (!r.ok) {
    btn.disabled = false;
    btn.textContent = 'Reservar unidade';
    mostrarErroRs(motivo(r.erro));
    // Quem perdeu a corrida precisa ver a planta como ela está agora.
    if (/unidade_|versao/.test(String(r.erro))) atualizarTudo();
    return;
  }
  rs.feito = r;
  // A pré-análise foi usada: a faixa sai e o endereço deixa de apontar para ela.
  if (rs.pa_id && G.pa && G.pa.id === rs.pa_id) sairDaPA();
  if (G.paLista) G.paLista = G.paLista.filter(x => x.id !== rs.pa_id);
  $('dp-rs-erro').hidden = true;
  document.querySelectorAll('#dp-passos li').forEach(li => (li.className = 'feito'));
  $('dp-rs-corpo').innerHTML = `<div class="dp-sucesso">
      <div class="dp-sucesso-ic">✓</div>
      <h3>Unidade ${esc(rs.un.codigo)} reservada</h3>
      <p>Reserva <b>${esc(r.codigo || '')}</b>${r.expira_em ? ` · ${esc(prazo(r.expira_em))}` : ''}.</p>
      <p>${
        r.comercial_id
          ? 'A venda já está na esteira de Vendas, com o cliente e o fluxo como proposta.'
          : G.temComercial === false
            ? 'Esta conta não tem a Venda: a reserva segura a unidade até virar venda por fora.'
            : ''
      }</p>
    </div>`;
  $('dp-rs-pe').innerHTML = `<span></span><div class="dp-pe-d">
      ${r.comercial_id ? `<button class="dp-btn dp-btn-g" data-acao="rsAbrirVenda" data-id="${esc(r.comercial_id)}">Abrir a venda</button>` : ''}
      <button class="dp-btn dp-btn-p" data-acao="fecharReserva">Voltar ao mapa</button></div>`;
  await atualizarTudo();
}
