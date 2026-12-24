// @ts-check
// ─── Locação › Imóveis ───────────────────────────────────────────────────
// /locacao/imoveis
import {
  $,
  G,
  SIT_IMOVEL,
  TIPO_IMOVEL,
  abrirModal,
  aviso,
  brl,
  campo,
  gravar,
  idImovel,
  imovel,
  motivo,
  nomeImovel,
  num,
  opcoes,
  opcoesPessoas,
  pessoa,
  selo,
  tabela
} from '../../../modules/locacao/base.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcNovoImovel: () => formImovel(null),
  lcEditarImovel: el => formImovel(el.dataset.id || null),
  lcDonoMais: () => linhaDono(null, ''),
  lcDonoMenos: el => {
    el.closest('.lc-dono')?.remove();
    somaDonos();
  },
  lcDonoSoma: () => somaDonos()
});

export function imoveis() {
  const q = G.filtro.busca;
  const l = G.imoveis.filter(
    i =>
      !q ||
      nomeImovel(i).toLowerCase().includes(q) ||
      String(i.cidade || '')
        .toLowerCase()
        .includes(q)
  );
  return tabela(
    ['Imóvel', 'Tipo', 'Proprietários', 'Aluguel pedido', 'Situação', ''],
    l.map(i => {
      const donos = G.donos.filter(d => d.imovel_id === i.id);
      const soma = donos.reduce((s, d) => s + Number(d.percentual), 0);
      return `<tr data-id="${esc(i.id)}">
        <td>${esc(nomeImovel(i))}<small>${esc([i.cidade, i.uf].filter(Boolean).join(' / '))}${i.codigo ? ` · ref. ${esc(i.codigo)}` : ''}</small></td>
        <td>${esc(TIPO_IMOVEL[i.tipo] || i.tipo)}<small>${esc(i.finalidade === 'comercial' ? 'Comercial' : 'Residencial')}</small></td>
        <td>${donos.map(d => `${esc((pessoa(d.pessoa_id) || {}).nome || '—')} ${esc(String(Number(d.percentual)))}%`).join('<br>') || '—'}${donos.length && soma !== 100 ? `<small class="lc-erro-txt">soma ${esc(String(soma))}%: precisa ser 100%</small>` : ''}</td>
        <td class="lc-num">${i.valor_aluguel ? esc(brl(i.valor_aluguel)) : '—'}</td>
        <td>${selo(i.situacao === 'alugado' ? 'ok' : i.situacao === 'disponivel' ? 'info' : 'off', SIT_IMOVEL[i.situacao] || i.situacao)}</td>
        <td class="lc-acoes"><button class="lc-btn lc-btn-p" data-acao="lcEditarImovel" data-id="${esc(i.id)}">Editar</button></td></tr>`;
    }),
    'Nenhum imóvel cadastrado.'
  );
}

function formImovel(/** @type {string|null} */ id) {
  const i = imovel(id) || { tipo: 'apartamento', finalidade: 'residencial', situacao: 'disponivel' };
  const donos = G.donos.filter(d => d.imovel_id === id);
  abrirModal(
    id ? 'Editar imóvel' : 'Novo imóvel',
    `<div class="lc-form">
      <label>ID<input value="${esc(id ? idImovel(i) : 'gerado ao salvar')}" disabled></label>
      <label>Tipo<select id="li-tipo">${opcoes(TIPO_IMOVEL, i.tipo)}</select></label>
      <label>Finalidade<select id="li-fin">${opcoes({ residencial: 'Residencial', comercial: 'Comercial' }, i.finalidade)}</select></label>
      <label>Situação<select id="li-sit"${i.situacao === 'alugado' ? ' disabled' : ''}>${opcoes(i.situacao === 'alugado' ? SIT_IMOVEL : { disponivel: 'Disponível', manutencao: 'Em manutenção', inativo: 'Inativo' }, i.situacao)}</select></label>
      <label class="lc-largo">Logradouro *<input id="li-logr" maxlength="200" value="${esc(i.logradouro || '')}"></label>
      <label>Número<input id="li-num" maxlength="20" value="${esc(i.numero || '')}"></label>
      <label>Complemento<input id="li-compl" maxlength="80" value="${esc(i.complemento || '')}"></label>
      <label>Bairro<input id="li-bairro" maxlength="80" value="${esc(i.bairro || '')}"></label>
      <label>Cidade<input id="li-cidade" maxlength="80" value="${esc(i.cidade || '')}"></label>
      <label>UF<input id="li-uf" maxlength="2" value="${esc(i.uf || '')}"></label>
      <label>CEP<input id="li-cep" maxlength="9" value="${esc(i.cep || '')}"></label>
      <label>Área (m²)<input id="li-area" inputmode="decimal" value="${esc(i.area_m2 ?? '')}"></label>
      <label>Quartos<input id="li-quartos" type="number" min="0" max="99" value="${esc(i.quartos ?? '')}"></label>
      <label>Vagas<input id="li-vagas" type="number" min="0" max="99" value="${esc(i.vagas ?? '')}"></label>
      <label>Aluguel pedido (R$)<input id="li-aluguel" inputmode="decimal" value="${esc(i.valor_aluguel ?? '')}"></label>
      <label>Condomínio (R$/mês)<input id="li-cond" inputmode="decimal" value="${esc(i.valor_condominio ?? '')}"></label>
      <label>IPTU (R$/mês)<input id="li-iptu" inputmode="decimal" value="${esc(i.valor_iptu ?? '')}"></label>
      <fieldset class="lc-largo"><legend>Proprietários e a parte de cada um</legend>
        <div id="li-donos"></div>
        <div class="lc-donos-pe"><button type="button" class="lc-btn lc-btn-p" data-acao="lcDonoMais">+ Proprietário</button>
          <span id="li-soma" class="lc-soma"></span></div>
        <p class="lc-dica">Cadastre o proprietário antes em Pessoas, com o papel "Proprietário". As partes precisam somar 100% para ativar um contrato.</p>
      </fieldset>
      <label class="lc-largo">Observações<textarea id="li-obs" maxlength="2000" rows="2">${esc(i.observacoes || '')}</textarea></label>
    </div>`,
    async () => {
      const logr = campo('li-logr');
      if (logr.length < 2) throw new Error('Informe o logradouro.');
      const n = (/** @type {string} */ k) => {
        const v = campo(k);
        if (!v) return null;
        const x = num(v);
        if (!Number.isFinite(x) || x < 0) throw new Error('Confira os valores numéricos.');
        return x;
      };
      const linhas = [...document.querySelectorAll('#li-donos .lc-dono')].map(l => ({
        pessoa_id: /** @type {HTMLSelectElement} */ (l.querySelector('select')).value,
        percentual: num(/** @type {HTMLInputElement} */ (l.querySelector('input')).value)
      }));
      if (
        linhas.some(
          l => !l.pessoa_id || !Number.isFinite(l.percentual) || l.percentual <= 0 || l.percentual > 100
        )
      )
        throw new Error('Escolha cada proprietário e a parte dele (de 0,01% a 100%).');
      if (new Set(linhas.map(l => l.pessoa_id)).size !== linhas.length)
        throw new Error('Um proprietário aparece duas vezes.');
      const uf = campo('li-uf').toUpperCase();
      if (uf && !/^[A-Z]{2}$/.test(uf)) throw new Error('UF com 2 letras.');
      const cep = campo('li-cep').replace(/\D/g, '');
      if (cep && cep.length !== 8) throw new Error('CEP com 8 dígitos.');
      const sitEl = /** @type {HTMLSelectElement} */ ($('li-sit'));
      const salvo = await gravar(
        'a1_lc_imoveis',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id }),
          tipo: campo('li-tipo'),
          finalidade: campo('li-fin'),
          ...(sitEl.disabled ? {} : { situacao: sitEl.value }),
          logradouro: logr,
          numero: campo('li-num') || null,
          complemento: campo('li-compl') || null,
          bairro: campo('li-bairro') || null,
          cidade: campo('li-cidade') || null,
          uf: uf || null,
          cep: cep || null,
          area_m2: n('li-area'),
          quartos: n('li-quartos'),
          vagas: n('li-vagas'),
          valor_aluguel: n('li-aluguel'),
          valor_condominio: n('li-cond'),
          valor_iptu: n('li-iptu'),
          observacoes: campo('li-obs') || null,
          atualizado_em: new Date().toISOString()
        },
        id
      );
      // Donos: grava (upsert) a lista nova ANTES de apagar quem saiu. Se a
      // gravação falhar, os donos de antes continuam lá.
      const imovelId = salvo.id;
      const tenant = salvo.tenant_id;
      if (linhas.length) {
        const ins = await fetch(`${A1.rest('a1_lc_imovel_donos')}?on_conflict=imovel_id,pessoa_id`, {
          method: 'POST',
          headers: A1.headers({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify(linhas.map(l => ({ ...l, imovel_id: imovelId, tenant_id: tenant })))
        });
        if (!ins.ok) throw new Error(await motivo(ins));
      }
      const ficam = linhas.map(l => l.pessoa_id).join(',');
      const del = await fetch(
        `${A1.rest('a1_lc_imovel_donos')}?imovel_id=eq.${encodeURIComponent(imovelId)}` +
          (ficam ? `&pessoa_id=not.in.(${ficam})` : ''),
        { method: 'DELETE', headers: A1.headers() }
      );
      if (!del.ok) throw new Error(await motivo(del));
      aviso('Imóvel salvo.');
    }
  );
  donos.forEach(d => linhaDono(d.pessoa_id, String(Number(d.percentual))));
  if (!donos.length) linhaDono(null, '100');
  somaDonos();
}
function linhaDono(/** @type {string|null} */ pessoaId, /** @type {string} */ pct) {
  const caixa = document.getElementById('li-donos');
  if (!caixa) return;
  const div = document.createElement('div');
  div.className = 'lc-dono';
  div.innerHTML = `<select aria-label="Proprietário" data-acao-change="lcDonoSoma">${opcoesPessoas('proprietario', pessoaId)}</select>
    <input inputmode="decimal" aria-label="Parte (%)" value="${esc(pct)}" data-acao-input="lcDonoSoma"><span>%</span>
    <button type="button" class="lc-btn lc-btn-p" data-acao="lcDonoMenos" aria-label="Remover proprietário">×</button>`;
  caixa.appendChild(div);
  somaDonos();
}
function somaDonos() {
  const el = document.getElementById('li-soma');
  if (!el) return;
  const soma = [...document.querySelectorAll('#li-donos .lc-dono input')].reduce(
    (s, i) => s + (num(/** @type {HTMLInputElement} */ (i).value) || 0),
    0
  );
  el.textContent = `Soma: ${soma.toLocaleString('pt-BR')}%`;
  el.classList.toggle('lc-erro-txt', Math.abs(soma - 100) > 0.001);
}
