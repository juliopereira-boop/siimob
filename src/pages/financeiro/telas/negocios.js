// @ts-check
// ─── Financeiro › Negócios ───────────────────────────────────────────────
// /financeiro/negocios: a lista e a ficha.
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { rpc } from '../banco.js';
import {
  abrirModal,
  aviso,
  brl,
  campo,
  data,
  idNeg,
  negocio,
  num,
  opcoes,
  opcoesLista,
  selo,
  seloCom,
  seloLanc,
  tabela
} from '../base.js';
import { G, LIBERACAO, ORIGENS, PAPEIS } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnNovoNegocio: () => formNegocio(null),
  fnEditarNegocio: el => formNegocio(el.dataset.id || null),
  fnAbrirNegocio: el => abrirNegocio(el.dataset.id || ''),
  fnPartMais: () => linhaParticipante({ papel: 'corretor' }),
  fnCancelarNegocio: el => formCancelarNegocio(el.dataset.id || '')
});

export function negocios() {
  const q = G.filtro.busca;
  const l = G.negocios.filter(n => {
    if (!q) return true;
    const parts = G.participantes.filter(p => p.negocio_id === n.id).map(p => p.nome);
    return `${idNeg(n)} ${n.descricao || ''} ${n.cliente_nome || ''} ${n.empreendimento || ''} ${parts.join(' ')}`
      .toLowerCase()
      .includes(q);
  });
  return tabela(
    ['ID', 'Data', 'Origem', 'Negócio', 'Valor', 'Empresa recebe', 'Comissões a pagar', 'Situação', ''],
    l.map(n => {
      const cs = G.comissoes.filter(c => c.negocio_id === n.id && c.status !== 'cancelada');
      const rec = cs.filter(c => c.direcao === 'receber').reduce((s, c) => s + Number(c.valor), 0);
      const pag = cs.filter(c => c.direcao === 'pagar').reduce((s, c) => s + Number(c.valor), 0);
      return `<tr data-id="${esc(n.id)}">
        <td class="lc-mono"><b>${esc(idNeg(n))}</b></td>
        <td>${esc(data(n.data))}</td>
        <td>${esc(ORIGENS[n.origem] || n.origem)}</td>
        <td>${esc(n.descricao || n.cliente_nome || '—')}<small>${esc([n.empreendimento, n.unidade].filter(Boolean).join(' · '))}</small></td>
        <td class="lc-num">${esc(brl(n.valor))}${n.valor_financiado ? `<small>financiado ${esc(brl(n.valor_financiado))}</small>` : ''}</td>
        <td class="lc-num">${esc(brl(rec))}</td>
        <td class="lc-num">${esc(brl(pag))}<small>${esc(String(cs.filter(c => c.direcao === 'pagar').length))} pessoa(s)</small></td>
        <td>${n.status === 'ativo' ? selo('ok', 'Ativo') : selo('off', 'Cancelado')}</td>
        <td class="lc-acoes"><button class="lc-btn lc-btn-p lc-btn-forte" data-acao="fnAbrirNegocio" data-id="${esc(n.id)}">Abrir</button></td></tr>`;
    }),
    'Nenhum negócio ainda.'
  );
}

// ─── Negócio ─────────────────────────────────────────────────────────────────
function abrirNegocio(/** @type {string} */ id) {
  const n = negocio(id);
  if (!n) return;
  const parts = G.participantes.filter(p => p.negocio_id === n.id);
  const cs = G.comissoes.filter(c => c.negocio_id === n.id);
  const ls = G.lancamentos.filter(l => l.negocio_id === n.id);
  const temPago = cs.some(c => Number(c.valor_pago) > 0) || ls.some(l => l.status === 'pago');
  const ativo = n.status === 'ativo';
  abrirModal(
    `Negócio ${idNeg(n)}`,
    `<dl class="lc-ficha">
      <dt>Origem</dt><dd>${esc(ORIGENS[n.origem] || n.origem)}</dd>
      <dt>Negócio</dt><dd>${esc(n.descricao || '—')}${n.cliente_nome ? `<br><small>Cliente: ${esc(n.cliente_nome)}</small>` : ''}</dd>
      <dt>Empreendimento</dt><dd>${esc([n.empreendimento, n.unidade].filter(Boolean).join(' · ') || '—')}</dd>
      <dt>Valor</dt><dd>${esc(brl(n.valor))}${n.valor_financiado ? ` · financiado ${esc(brl(n.valor_financiado))}` : ''}</dd>
      <dt>Data</dt><dd>${esc(data(n.data))}${n.assinado_em ? ` · assinado em ${esc(data(n.assinado_em))}` : ''}</dd>
      <dt>Situação</dt><dd>${ativo ? 'Ativo' : `Cancelado${n.motivo_cancelamento ? `: ${esc(n.motivo_cancelamento)}` : ''}`}</dd>
      <dt>Participantes</dt><dd>${parts.map(p => `${esc(p.nome)} <small>(${esc(PAPEIS[p.papel] || p.papel)})</small>`).join(', ') || '—'}</dd>
    </dl>
    <h3 class="lc-ficha-h">Comissões</h3>${tabela(
      ['Beneficiário', 'Regra', 'Valor', 'Liberação', 'Liberado / pago', 'Situação', ''],
      cs.map(
        c => `<tr><td>${esc(c.beneficiario)}<small>${esc(c.direcao === 'receber' ? 'empresa recebe' : PAPEIS[c.papel] || c.papel)}</small></td>
          <td>${esc(c.regra_nome || '—')}</td><td class="lc-num"><b>${esc(brl(c.valor))}</b></td>
          <td>${esc(LIBERACAO[c.liberacao] || c.liberacao)}</td>
          <td class="lc-num">${esc(brl(c.valor_liberado))}<small>pago ${esc(brl(c.valor_pago))}</small></td><td>${seloCom(c)}</td>
          <td class="lc-acoes">${ativo && c.direcao === 'pagar' && c.status !== 'cancelada' && Number(c.valor_liberado) < Number(c.valor) ? `<button class="lc-btn lc-btn-p" data-acao="fnLiberar" data-id="${esc(c.id)}">Liberar agora</button>` : ''}</td></tr>`
      ),
      G.regras.length ? 'Nenhuma regra se aplica a este negócio.' : 'Sem regras de comissão cadastradas.'
    )}
    <h3 class="lc-ficha-h">Lançamentos</h3>${tabela(
      ['Vencimento', 'Descrição', 'Valor', 'Situação'],
      ls.map(
        l => `<tr><td>${esc(data(l.vencimento))}</td><td>${esc(l.descricao)}<small>${l.tipo === 'receber' ? 'a receber' : 'a pagar'}</small></td>
          <td class="lc-num">${esc(brl(l.valor))}</td><td>${seloLanc(l)}</td></tr>`
      ),
      'Nenhum lançamento.'
    )}
    ${
      ativo
        ? `<div class="lc-ficha-acoes">
        ${temPago ? '' : `<button type="button" class="lc-btn lc-btn-p" data-acao="fnEditarNegocio" data-id="${esc(n.id)}">Editar valores e participantes</button>`}
        ${temPago ? '' : `<button type="button" class="lc-btn lc-btn-p" data-acao="fnRecalcular" data-id="${esc(n.id)}">Recalcular comissões</button>`}
        <button type="button" class="lc-btn lc-btn-p lc-perigo" data-acao="fnCancelarNegocio" data-id="${esc(n.id)}">Cancelar negócio</button>
      </div>${temPago ? '<p class="lc-dica">Este negócio já tem pagamento: para mudar valores, estorne as baixas antes.</p>' : ''}`
        : ''
    }`,
    null
  );
}

function formNegocio(/** @type {string|null} */ id) {
  const n = negocio(id) || { data: hojeISO(), valor: '' };
  const parts = id ? G.participantes.filter(p => p.negocio_id === id) : [];
  abrirModal(
    id ? `Editar ${idNeg(n)}` : 'Negócio à mão',
    `<div class="lc-form">
      <label class="lc-largo">Descrição *<input id="fn-desc" maxlength="200" value="${esc(n.descricao || '')}" placeholder="Ex.: Venda apto 302 · Residencial Sol"></label>
      <label>Cliente<input id="fn-cli" maxlength="160" value="${esc(n.cliente_nome || '')}"></label>
      <label>Empreendimento<input id="fn-emp" maxlength="160" value="${esc(n.empreendimento || '')}"></label>
      <label>Unidade<input id="fn-uni" maxlength="60" value="${esc(n.unidade || '')}"></label>
      <label>Valor do negócio (R$) *<input id="fn-valor" inputmode="decimal" value="${esc(n.valor ?? '')}"></label>
      <label>Valor financiado (R$)<input id="fn-fin" inputmode="decimal" value="${esc(n.valor_financiado ?? '')}"></label>
      <label>Data<input id="fn-data" type="date" value="${esc(n.data || hojeISO())}"></label>
      <fieldset class="lc-largo"><legend>Participantes (quem pode receber comissão)</legend>
        <div id="fn-parts"></div>
        <button type="button" class="lc-btn lc-btn-p" data-acao="fnPartMais">+ Participante</button>
        <p class="lc-dica">Escolha a pessoa cadastrada (ela verá a comissão em "Minhas comissões") ou digite um nome livre.</p>
      </fieldset>
      <p class="lc-largo lc-dica">Ao salvar, as comissões são calculadas pelas regras.</p>
    </div>`,
    async () => {
      const valor = num(campo('fn-valor'));
      const fin = campo('fn-fin') ? num(campo('fn-fin')) : null;
      if (campo('fn-desc').length < 2) throw new Error('Informe a descrição.');
      if (!Number.isFinite(valor) || valor < 0) throw new Error('Informe o valor do negócio.');
      if (fin != null && (!Number.isFinite(fin) || fin < 0)) throw new Error('Valor financiado inválido.');
      const participantes = [...document.querySelectorAll('#fn-parts .fn-part')]
        .map(l => {
          const q = (/** @type {string} */ s) =>
            /** @type {HTMLInputElement} */ (l.querySelector(s)).value.trim();
          return { papel: q('.fp-papel'), partner_id: q('.fp-parceiro') || null, nome: q('.fp-nome') };
        })
        .filter(p => p.partner_id || p.nome);
      const r = await rpc('a1_fin_salvar_negocio', {
        p_id: id,
        p_dados: {
          descricao: campo('fn-desc'),
          cliente_nome: campo('fn-cli'),
          empreendimento: campo('fn-emp'),
          unidade: campo('fn-uni'),
          valor,
          valor_financiado: fin,
          data: campo('fn-data')
        },
        p_participantes: participantes
      });
      aviso(`Negócio salvo. ${r.comissoes} comissão(ões) calculada(s).`);
    }
  );
  parts.forEach(p => linhaParticipante(p));
  if (!parts.length) linhaParticipante({ papel: 'corretor' });
}
function linhaParticipante(/** @type {any} */ p) {
  const caixa = document.getElementById('fn-parts');
  if (!caixa) return;
  const div = document.createElement('div');
  div.className = 'fn-part';
  div.innerHTML = `<select class="fp-papel" aria-label="Papel">${opcoes(Object.fromEntries(Object.entries(PAPEIS).filter(([k]) => k !== 'empresa')), p.papel || 'corretor')}</select>
    <select class="fp-parceiro" aria-label="Pessoa cadastrada">${opcoesLista(G.parceiros, p.partner_id || null, '— pessoa cadastrada —')}</select>
    <input class="fp-nome" maxlength="160" placeholder="ou nome livre" value="${esc(p.partner_id ? '' : p.nome || '')}" aria-label="Nome livre">
    <button type="button" class="lc-btn lc-btn-p" data-acao="fnPartMenos" aria-label="Remover participante">×</button>`;
  caixa.appendChild(div);
}

function formCancelarNegocio(/** @type {string} */ id) {
  const n = negocio(id);
  if (!n) return;
  abrirModal(
    `Cancelar ${idNeg(n)}`,
    `<div class="lc-form"><label class="lc-largo">Motivo *<input id="fn-motivo" maxlength="300" placeholder="Ex.: distrato, venda desfeita"></label>
      <p class="lc-largo lc-dica">Comissões e contas em aberto deste negócio são canceladas. O que já foi pago continua registrado.</p></div>`,
    async () => {
      const r = await rpc('a1_fin_cancelar_negocio', { p_negocio: n.id, p_motivo: campo('fn-motivo') });
      aviso(
        r.comissoes_pagas
          ? `Negócio cancelado. ${r.comissoes_pagas} comissão(ões) já paga(s) ficaram registradas.`
          : 'Negócio cancelado.'
      );
    },
    'Cancelar negócio'
  );
}
