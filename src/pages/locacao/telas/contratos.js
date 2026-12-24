// @ts-check
// ─── Locação › Contratos ─────────────────────────────────────────────────
// /locacao/contratos: a lista, a ficha, o reajuste e o encerramento.
import {
  $,
  G,
  GARANTIA,
  ST_CONTRATO,
  abrirModal,
  aviso,
  brl,
  campo,
  contrato,
  data,
  dias,
  fimContrato,
  gravar,
  idContrato,
  imovel,
  mes,
  nomeImovel,
  num,
  opcoes,
  opcoesPessoas,
  pessoa,
  rpc,
  selo,
  somaMeses,
  tabela
} from '../../../modules/locacao/base.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { INDICE_NOME } from '../estado.js';
import { somaDias } from './cobrancas.js';
import { lancamentosDoContrato } from './lancamentos.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  lcNovoContrato: () => formContrato(null),
  lcEditarContrato: el => formContrato(el.dataset.id || null),
  lcGarantia: () => mostrarGarantia(),
  lcEncargoMais: () => linhaEncargo({ descricao: '', valor: '', destino: 'terceiro' }),
  lcEncerrar: el => formEncerrar(el.dataset.id || ''),
  lcRescisaoCalc: () => calcularRescisao(),
  lcAbrirContrato: el => abrirContrato(el.dataset.id || ''),
  lcRenovar: el => formRenovar(el.dataset.id || ''),
  lcReajustar: el => formReajuste(el.dataset.id || '')
});

export function contratos() {
  const q = G.filtro.busca;
  const l = G.contratos.filter(c => {
    if (!q) return true;
    const t =
      `${idContrato(c)} ${(pessoa(c.inquilino_id) || {}).nome || ''} ${nomeImovel(imovel(c.imovel_id))} ${c.codigo || ''}`.toLowerCase();
    return t.includes(q);
  });
  return tabela(
    ['ID', 'Imóvel', 'Inquilino', 'Aluguel', 'Vence dia', 'Vigência', 'Garantia', 'Situação', ''],
    l.map(c => {
      const st = c.status;
      const doc = `<button class="lc-btn lc-btn-p" data-acao="lcDocumento" data-id="${esc(c.id)}">Documento</button>`;
      const acoesC =
        st === 'rascunho'
          ? `<button class="lc-btn lc-btn-p" data-acao="lcEditarContrato" data-id="${esc(c.id)}">Editar</button>
             ${doc}
             <button class="lc-btn lc-btn-p lc-btn-forte" data-acao="lcAtivar" data-id="${esc(c.id)}">Ativar</button>`
          : `${doc}
             <button class="lc-btn lc-btn-p lc-btn-forte" data-acao="lcAbrirContrato" data-id="${esc(c.id)}">Abrir</button>`;
      const reaj =
        st === 'ativo' && reajusteDoMes(c) === 'pendente' ? ` ${selo('alerta', 'Reajuste do mês')}` : '';
      return `<tr data-id="${esc(c.id)}">
        <td class="lc-mono"><b>${esc(idContrato(c))}</b>${c.codigo ? `<small>ref. ${esc(c.codigo)}</small>` : ''}</td>
        <td>${esc(nomeImovel(imovel(c.imovel_id)))}</td>
        <td>${esc((pessoa(c.inquilino_id) || {}).nome || '—')}</td>
        <td class="lc-num">${esc(brl(c.valor_aluguel))}</td>
        <td>${esc(String(c.dia_vencimento))}</td>
        <td>${esc(data(c.data_inicio))} a ${esc(data(fimContrato(c)))}<small>${esc(String(c.prazo_meses))} meses</small></td>
        <td>${esc(GARANTIA[c.garantia_tipo] || c.garantia_tipo)}${c.garantia_tipo === 'fiador' ? `<small>${esc((pessoa(c.fiador_id) || {}).nome || '')}</small>` : ''}</td>
        <td>${selo(st === 'ativo' ? 'ok' : st === 'rascunho' ? 'info' : 'off', ST_CONTRATO[st] || st)}${reaj}</td>
        <td class="lc-acoes">${acoesC}</td></tr>`;
    }),
    'Nenhum contrato. Cadastre pessoas e imóveis e crie o primeiro contrato.'
  );
}

function formContrato(/** @type {string|null} */ id) {
  const c = contrato(id) || {
    finalidade: 'residencial',
    prazo_meses: 30,
    dia_vencimento: 10,
    indice_reajuste: 'IGPM',
    garantia_tipo: 'nenhuma',
    multa_atraso_pct: 10,
    juros_mes_pct: 1,
    multa_rescisao_alugueis: 3,
    taxa_adm_pct: 10,
    repasse_dias: 5,
    encargos: [],
    reajuste_auto: true,
    data_inicio: hojeISO()
  };
  const livres = G.imoveis.filter(
    i => i.situacao !== 'inativo' && (i.situacao !== 'alugado' || i.id === c.imovel_id)
  );
  abrirModal(
    id ? 'Editar contrato (rascunho)' : 'Novo contrato',
    `<div class="lc-form">
      <label class="lc-largo">Imóvel *<select id="lk-imovel">${'<option value="">— selecione —</option>' + livres.map(i => `<option value="${esc(i.id)}"${i.id === c.imovel_id ? ' selected' : ''}>${esc(nomeImovel(i))}</option>`).join('')}</select></label>
      <label class="lc-largo">Inquilino *<select id="lk-inquilino">${opcoesPessoas('inquilino', c.inquilino_id || null)}</select></label>
      <label>ID<input value="${esc(id ? idContrato(c) : 'gerado ao salvar')}" disabled></label>
      <label>Finalidade<select id="lk-fin">${opcoes({ residencial: 'Residencial', comercial: 'Comercial' }, c.finalidade)}</select></label>
      <label>Início *<input id="lk-inicio" type="date" value="${esc(c.data_inicio || '')}"></label>
      <label>Prazo (meses) *<input id="lk-prazo" type="number" min="1" max="600" value="${esc(c.prazo_meses)}"></label>
      <label>Dia do vencimento *<input id="lk-dia" type="number" min="1" max="28" value="${esc(c.dia_vencimento)}"></label>
      <label>Aluguel (R$) *<input id="lk-aluguel" inputmode="decimal" value="${esc(c.valor_aluguel ?? '')}"></label>
      <label>Índice de reajuste<select id="lk-indice">${opcoes({ IGPM: 'IGP-M', IPCA: 'IPCA', INPC: 'INPC', NENHUM: 'Sem reajuste' }, c.indice_reajuste)}</select></label>
      <label>Mês do reajuste<input id="lk-mesreaj" type="number" min="1" max="12" value="${esc(c.mes_reajuste ?? '')}" placeholder="aniversário"></label>
      <label class="lc-check"><input type="checkbox" id="lk-auto"${c.reajuste_auto !== false ? ' checked' : ''}> Reajustar sozinho no mês do reajuste, pelo índice do Banco Central</label>
      <fieldset class="lc-largo"><legend>Garantia (uma só, Lei 8.245 art. 37)</legend>
        <div class="lc-form">
          <label>Tipo<select id="lk-gtipo" data-acao-change="lcGarantia">${opcoes(GARANTIA, c.garantia_tipo)}</select></label>
          <label id="lk-gvalor-w">Valor (R$)<input id="lk-gvalor" inputmode="decimal" value="${esc(c.garantia_valor ?? '')}"></label>
          <label id="lk-fiador-w">Fiador<select id="lk-fiador">${opcoesPessoas('fiador', c.fiador_id || null)}</select></label>
          <label class="lc-largo" id="lk-gdet-w">Detalhes (seguradora, apólice, vigência...)<input id="lk-gdet" maxlength="500" value="${esc(c.garantia_detalhe || '')}"></label>
        </div>
        <p class="lc-dica" id="lk-gdica"></p>
      </fieldset>
      <label>Multa por atraso (%)<input id="lk-multa" inputmode="decimal" value="${esc(c.multa_atraso_pct)}"></label>
      <label>Juros ao mês (%)<input id="lk-juros" inputmode="decimal" value="${esc(c.juros_mes_pct)}"></label>
      <label>Multa rescisória (aluguéis)<input id="lk-mresc" inputmode="decimal" value="${esc(c.multa_rescisao_alugueis)}"></label>
      <label>Taxa de administração (%)<input id="lk-taxa" inputmode="decimal" value="${esc(c.taxa_adm_pct)}"></label>
      <label>Repasse (dias após o pagamento)<input id="lk-rdias" type="number" min="0" max="60" value="${esc(c.repasse_dias)}"></label>
      <fieldset class="lc-largo"><legend>Encargos mensais cobrados junto (condomínio, IPTU...)</legend>
        <div id="lk-encargos"></div>
        <button type="button" class="lc-btn lc-btn-p" data-acao="lcEncargoMais">+ Encargo</button>
        <p class="lc-dica">"Repassar ao proprietário" entra no repasse sem taxa de administração. "Pago a terceiro" (ex.: condomínio pago pela imobiliária) fica fora do repasse.</p>
      </fieldset>
      <label class="lc-largo">Observações<textarea id="lk-obs" maxlength="4000" rows="2">${esc(c.observacoes || '')}</textarea></label>
    </div>`,
    async () => {
      const aluguel = num(campo('lk-aluguel'));
      const prazo = Number(campo('lk-prazo'));
      const dia = Number(campo('lk-dia'));
      const g = campo('lk-gtipo');
      const gvalor = campo('lk-gvalor') ? num(campo('lk-gvalor')) : null;
      if (!campo('lk-imovel') || !campo('lk-inquilino') || !campo('lk-inicio'))
        throw new Error('Escolha o imóvel, o inquilino e o início.');
      if (!Number.isFinite(aluguel) || aluguel <= 0) throw new Error('Informe o aluguel.');
      if (!Number.isInteger(prazo) || prazo < 1 || prazo > 600) throw new Error('Prazo de 1 a 600 meses.');
      if (!Number.isInteger(dia) || dia < 1 || dia > 28) throw new Error('Dia do vencimento de 1 a 28.');
      if (g === 'fiador' && !campo('lk-fiador')) throw new Error('Escolha o fiador.');
      if (g === 'caucao' && (gvalor == null || !Number.isFinite(gvalor) || gvalor > aluguel * 3))
        throw new Error('Caução: informe o valor, de até 3 aluguéis (Lei 8.245, art. 38).');
      if (campo('lk-fiador') && campo('lk-fiador') === campo('lk-inquilino'))
        throw new Error('O fiador não pode ser o inquilino.');
      const pct = (/** @type {string} */ k, /** @type {number} */ max) => {
        const x = num(campo(k));
        if (!Number.isFinite(x) || x < 0 || x > max) throw new Error('Confira multa, juros, taxa e prazos.');
        return x;
      };
      const encargos = [...document.querySelectorAll('#lk-encargos .lc-encargo')].map(l => ({
        descricao: /** @type {HTMLInputElement} */ (l.querySelector('.le-desc')).value.trim(),
        valor: num(/** @type {HTMLInputElement} */ (l.querySelector('.le-valor')).value),
        destino: /** @type {HTMLSelectElement} */ (l.querySelector('select')).value
      }));
      if (encargos.some(e => !e.descricao || !Number.isFinite(e.valor) || e.valor <= 0))
        throw new Error('Cada encargo precisa de descrição e valor.');
      const mesReaj = campo('lk-mesreaj')
        ? Number(campo('lk-mesreaj'))
        : Number(campo('lk-inicio').slice(5, 7));
      await gravar(
        'a1_lc_contratos',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id, criado_por: (A1.user || {}).id || null }),
          imovel_id: campo('lk-imovel'),
          inquilino_id: campo('lk-inquilino'),
          finalidade: campo('lk-fin'),
          data_inicio: campo('lk-inicio'),
          prazo_meses: prazo,
          dia_vencimento: dia,
          valor_aluguel: aluguel,
          indice_reajuste: campo('lk-indice'),
          mes_reajuste: mesReaj >= 1 && mesReaj <= 12 ? mesReaj : null,
          reajuste_auto: /** @type {HTMLInputElement} */ ($('lk-auto')).checked,
          garantia_tipo: g,
          garantia_valor: ['caucao', 'seguro_fianca', 'cessao_cotas'].includes(g) ? gvalor : null,
          fiador_id: g === 'fiador' ? campo('lk-fiador') : null,
          garantia_detalhe: g === 'nenhuma' ? null : campo('lk-gdet') || null,
          multa_atraso_pct: pct('lk-multa', 20),
          juros_mes_pct: pct('lk-juros', 10),
          multa_rescisao_alugueis: pct('lk-mresc', 12),
          taxa_adm_pct: pct('lk-taxa', 100),
          repasse_dias: Math.round(pct('lk-rdias', 60)),
          encargos,
          observacoes: campo('lk-obs') || null,
          atualizado_em: new Date().toISOString()
        },
        id
      );
      aviso(id ? 'Contrato salvo.' : 'Contrato criado como rascunho. Confira e clique em Ativar.');
    }
  );
  (c.encargos || []).forEach((/** @type {any} */ e) => linhaEncargo(e));
  mostrarGarantia();
}
function linhaEncargo(/** @type {any} */ e) {
  const caixa = document.getElementById('lk-encargos');
  if (!caixa) return;
  const div = document.createElement('div');
  div.className = 'lc-encargo';
  div.innerHTML = `<input class="le-desc" maxlength="80" placeholder="Descrição (ex.: Condomínio)" value="${esc(e.descricao || '')}" aria-label="Descrição do encargo">
    <input class="le-valor" inputmode="decimal" placeholder="Valor" value="${esc(e.valor ?? '')}" aria-label="Valor do encargo">
    <select aria-label="Destino">${opcoes({ terceiro: 'Pago a terceiro', proprietario: 'Repassar ao proprietário' }, e.destino === 'proprietario' ? 'proprietario' : 'terceiro')}</select>
    <button type="button" class="lc-btn lc-btn-p" data-acao="lcEncargoMenos" aria-label="Remover encargo">×</button>`;
  caixa.appendChild(div);
}
function mostrarGarantia() {
  const t = /** @type {HTMLSelectElement|null} */ (document.getElementById('lk-gtipo'));
  if (!t) return;
  const g = t.value;
  $('lk-gvalor-w').hidden = !['caucao', 'seguro_fianca', 'cessao_cotas'].includes(g);
  $('lk-fiador-w').hidden = g !== 'fiador';
  $('lk-gdet-w').hidden = g === 'nenhuma';
  $('lk-gdica').textContent =
    g === 'caucao'
      ? 'Caução em dinheiro: até 3 aluguéis, depositada em poupança; o rendimento é do inquilino (art. 38).'
      : g === 'fiador'
        ? 'Se o contrato virar prazo indeterminado, o fiador pode se exonerar e responde por mais 120 dias (art. 40, X).'
        : g === 'seguro_fianca'
          ? 'O seguro deve cobrir todas as obrigações do inquilino (art. 41). Informe seguradora e apólice nos detalhes.'
          : '';
}

// ─── Reajuste, renovação, encerramento e a ficha do contrato (fase 2) ───────
const primeiroDoMes = () => hojeISO().slice(0, 7) + '-01';
/** 'pendente' | 'aplicado' | null para o reajuste do mês corrente (mesma regra do banco). */
export function reajusteDoMes(/** @type {any} */ c) {
  if (c.status !== 'ativo' || c.indice_reajuste === 'NENHUM') return null;
  const m = Number(c.mes_reajuste) || Number(String(c.data_inicio).slice(5, 7));
  const atual = primeiroDoMes();
  if (Number(atual.slice(5, 7)) !== m) return null;
  if (somaMeses(String(c.data_inicio).slice(0, 7) + '-01', 12) > atual || atual >= fimContrato(c))
    return null;
  return G.aditivos.some(a => a.contrato_id === c.id && a.tipo === 'reajuste' && a.referencia === atual)
    ? 'aplicado'
    : 'pendente';
}
export function indicesResumo() {
  const ult = ['IGPM', 'IPCA', 'INPC']
    .map(k => {
      const m = G.indices
        .filter(x => x.indice === k)
        .sort((a, b) => String(b.mes).localeCompare(String(a.mes)))[0];
      return m ? `${INDICE_NOME[k]} até ${mes(m.mes)}` : null;
    })
    .filter(Boolean);
  return ult.length
    ? `Índices do Banco Central: ${esc(ult.join(' · '))}. Atualizam sozinhos a cada 6 horas.`
    : 'Índices do Banco Central ainda não carregados: atualizam sozinhos a cada 6 horas.';
}
const previaTexto = (/** @type {any} */ c, /** @type {any} */ p) => {
  if (!p || !p.devido) return 'Sem reajuste devido agora.';
  const quando = `Reajuste de ${mes(p.devido)}`;
  if (p.aplicado) return `${quando} já aplicado.`;
  if (p.percentual == null)
    return `${quando} devido: o ${INDICE_NOME[c.indice_reajuste]} acumulado ainda não foi publicado. Dá para aplicar informando o percentual.`;
  const pct = Number(p.acumulado).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
  return `${quando}: ${INDICE_NOME[c.indice_reajuste]} acumulado de ${pct}% (12 meses até ${mes(p.referencia_ate)})${
    Number(p.acumulado) < 0 ? ', negativo: o aluguel é mantido' : ''
  }. ${brl(p.valor_antes)} → ${brl(p.valor_depois)}.`;
};

export function abrirContrato(/** @type {string} */ id) {
  const c = contrato(id);
  if (!c) return;
  const ativo = c.status === 'ativo';
  const fechado = c.status === 'encerrado' || c.status === 'rescindido';
  const b = (/** @type {string} */ acao, /** @type {string} */ rot, extra = '', cls = '') =>
    `<button type="button" class="lc-btn lc-btn-p ${cls}" data-acao="${acao}" data-id="${esc(c.id)}" ${extra}>${esc(rot)}</button>`;
  const historico = G.aditivos
    .filter(a => a.contrato_id === c.id)
    .map(a => {
      const txt =
        a.tipo === 'reajuste'
          ? `Reajuste ${a.origem === 'automatico' ? 'automático' : 'manual'} de ${mes(a.referencia)}: ${Number(a.percentual).toLocaleString('pt-BR', { maximumFractionDigits: 4 })}% · ${brl(a.valor_antes)} → ${brl(a.valor_depois)}`
          : a.tipo === 'renovacao'
            ? `Renovação: prazo ${a.prazo_antes} → ${a.prazo_depois} meses · ${brl(a.valor_antes)} → ${brl(a.valor_depois)}`
            : `Rescisão em ${data(a.data)}: multa ${brl((a.detalhe || {}).multa_cobrada)}${Number((a.detalhe || {}).proporcional_cobrado) ? ` + proporcional ${brl(a.detalhe.proporcional_cobrado)}` : ''}`;
      return `<li><span>${esc(txt)}${a.observacao ? `<small>${esc(a.observacao)}</small>` : ''}</span><small>${esc(data(a.criado_em))}</small></li>`;
    });
  const vist = G.vistorias
    .filter(v => v.contrato_id === c.id)
    .map(
      v =>
        `<li><span>Vistoria ${esc({ entrada: 'de entrada', saida: 'de saída', periodica: 'periódica' }[v.tipo] || v.tipo)} · ${esc(data(v.data))}</span><button type="button" class="lc-btn lc-btn-p" data-acao="lcVistAbrir" data-id="${esc(v.id)}">${v.status === 'concluida' ? 'Ver laudo' : 'Editar'}</button></li>`
    );
  abrirModal(
    `Contrato ${idContrato(c)}`,
    `<dl class="lc-ficha">
      <dt>Imóvel</dt><dd>${esc(nomeImovel(imovel(c.imovel_id)))}</dd>
      <dt>Inquilino</dt><dd>${esc((pessoa(c.inquilino_id) || {}).nome || '—')}</dd>
      <dt>Aluguel</dt><dd>${esc(brl(c.valor_aluguel))} · vence dia ${esc(String(c.dia_vencimento))}</dd>
      <dt>Vigência</dt><dd>${esc(data(c.data_inicio))} a ${esc(data(fimContrato(c)))} (${esc(String(c.prazo_meses))} meses)</dd>
      <dt>Garantia</dt><dd>${esc(GARANTIA[c.garantia_tipo] || c.garantia_tipo)}</dd>
      <dt>Reajuste</dt><dd>${esc(INDICE_NOME[c.indice_reajuste])}${c.indice_reajuste !== 'NENHUM' ? ` · ${c.reajuste_auto ? 'automático' : 'manual'}` : ''}</dd>
      <dt>Situação</dt><dd>${esc(ST_CONTRATO[c.status] || c.status)}${c.encerrado_em ? ` em ${esc(data(c.encerrado_em))}` : ''}</dd>
    </dl>
    ${ativo ? `<div class="lc-previa" id="lc-reaj-box" data-id="${esc(c.id)}"><span>Consultando o reajuste…</span></div>` : ''}
    <div class="lc-ficha-acoes">
      ${b('lcDocumento', 'Documento do contrato')}
      ${ativo ? b('lcGerarDoContrato', `Gerar cobrança ${mes(G.filtro.competencia)}`) : ''}
      ${ativo ? b('lcLancar', 'Lançar despesa') : ''}
      ${ativo && c.indice_reajuste !== 'NENHUM' ? b('lcReajustar', 'Reajuste') : ''}
      ${ativo ? b('lcRenovar', 'Renovar') : ''}
      ${b('lcVistNova', ativo ? 'Vistoria de entrada' : 'Vistoria de saída', `data-imovel="${esc(c.imovel_id)}" data-contrato="${esc(c.id)}" data-tipo="${ativo ? 'entrada' : 'saida'}"`)}
      ${fechado ? b('lcDocumento', 'Termo de entrega de chaves', 'data-tipo="entrega_chaves"') : ''}
      ${ativo ? b('lcEncerrar', 'Encerrar ou rescindir', '', 'lc-perigo') : ''}
    </div>
    ${ativo || G.lancamentos.some(x => x.contrato_id === c.id && !x.repasse_id) ? lancamentosDoContrato(c.id) : ''}
    <h3 class="lc-ficha-h">Histórico</h3>${historico.length ? `<ul class="lc-lista">${historico.join('')}</ul>` : '<p class="lc-dica">Sem reajustes, renovações ou rescisão ainda.</p>'}
    <h3 class="lc-ficha-h">Vistorias</h3>${vist.length ? `<ul class="lc-lista">${vist.join('')}</ul>` : '<p class="lc-dica">Nenhuma vistoria deste contrato.</p>'}`,
    null
  );
  if (ativo)
    rpc('a1_lc_reajuste_previa', { p_contrato: c.id })
      .then(p => {
        const box = document.getElementById('lc-reaj-box');
        if (box && box.dataset.id === c.id) box.innerHTML = `<span>${esc(previaTexto(c, p))}</span>`;
      })
      .catch(() => {
        const box = document.getElementById('lc-reaj-box');
        if (box) box.innerHTML = '<span>Não foi possível consultar o reajuste agora.</span>';
      });
}

function formReajuste(/** @type {string} */ id) {
  const c = contrato(id);
  if (!c) return;
  abrirModal(
    `Reajuste · ${idContrato(c)}`,
    `<div class="lc-form">
      <div class="lc-largo lc-previa" id="lc-reaj-box" data-id="${esc(c.id)}"><span>Consultando o índice…</span></div>
      <label>Percentual (%)<input id="lr-pct" inputmode="decimal" placeholder="usar o índice"></label>
      <p class="lc-largo lc-dica">Deixe em branco para aplicar o índice acumulado (variação negativa mantém o aluguel). Informe outro valor só se foi negociado. Fica registrado no histórico do contrato.</p>
    </div>`,
    async () => {
      const t = campo('lr-pct');
      const pct = t ? num(t) : null;
      if (t && !Number.isFinite(pct)) throw new Error('Percentual inválido.');
      const r = await rpc('a1_lc_aplicar_reajuste', { p_contrato: c.id, p_percentual: pct });
      aviso(`Aluguel reajustado: ${brl(r.valor_antes)} → ${brl(r.valor_depois)}.`);
    },
    'Aplicar reajuste'
  );
  rpc('a1_lc_reajuste_previa', { p_contrato: c.id })
    .then(p => {
      const box = document.getElementById('lc-reaj-box');
      if (box && box.dataset.id === c.id) box.innerHTML = `<span>${esc(previaTexto(c, p))}</span>`;
    })
    .catch(() => {});
}

function formRenovar(/** @type {string} */ id) {
  const c = contrato(id);
  if (!c) return;
  abrirModal(
    `Renovar · ${idContrato(c)}`,
    `<div class="lc-form">
      <p class="lc-largo">Termina hoje em <b>${esc(data(fimContrato(c)))}</b> · aluguel ${esc(brl(c.valor_aluguel))}</p>
      <label>Acrescentar (meses) *<input id="lw-meses" type="number" min="1" max="120" value="12"></label>
      <label>Novo aluguel (R$)<input id="lw-valor" inputmode="decimal" placeholder="manter"></label>
      <label class="lc-largo">Observação<input id="lw-obs" maxlength="1000" placeholder="Ex.: aditivo assinado em ..."></label>
    </div>`,
    async () => {
      const meses = Number(campo('lw-meses'));
      const v = campo('lw-valor') ? num(campo('lw-valor')) : null;
      if (!Number.isInteger(meses) || meses < 1 || meses > 120) throw new Error('De 1 a 120 meses.');
      if (v != null && (!Number.isFinite(v) || v <= 0)) throw new Error('Novo aluguel inválido.');
      const r = await rpc('a1_lc_renovar_contrato', {
        p_contrato: c.id,
        p_meses: meses,
        p_novo_valor: v,
        p_observacao: campo('lw-obs') || null
      });
      aviso(`Contrato renovado: ${r.prazo_meses} meses no total.`);
    },
    'Renovar'
  );
}

function formEncerrar(/** @type {string} */ id) {
  const c = contrato(id);
  if (!c) return;
  const hoje = hojeISO();
  const fim = fimContrato(c);
  abrirModal(
    `Encerrar ${idContrato(c)}`,
    `<div class="lc-form" id="le-box" data-id="${esc(c.id)}">
      <label>Motivo<select id="le-motivo" data-acao-change="lcRescisaoCalc">${opcoes({ encerrado: 'Fim do contrato / acordo sem multa', rescindido: 'Rescisão antecipada' }, dias(hoje, fim) > 0 ? 'rescindido' : 'encerrado')}</select></label>
      <label>Data da saída<input type="date" id="le-data" value="${esc(hoje)}" data-acao-change="lcRescisaoCalc"></label>
      <p class="lc-largo lc-dica">Termina em ${esc(data(fim))}. Ao encerrar, o imóvel volta para Disponível e as cobranças em aberto dos meses seguintes são canceladas.</p>
      <fieldset class="lc-largo" id="le-resc"><legend>Rescisão (Lei 8.245, art. 4º)</legend>
        <div class="lc-form">
          <p class="lc-largo lc-dica" id="le-calc">Calculando…</p>
          <label>Multa rescisória (R$)<input id="le-multa" inputmode="decimal"></label>
          <label>Vencimento da cobrança<input type="date" id="le-venc"></label>
          <label class="lc-check lc-largo"><input type="checkbox" id="le-prop" checked> <span id="le-prop-txt">Cobrar o aluguel proporcional dos dias do mês</span></label>
        </div>
        <p class="lc-dica">Multa e proporcional vão numa cobrança avulsa, que segue para baixa e repasse. Multa zero quando o inquilino é transferido pelo empregador (art. 4º, parágrafo único).</p>
      </fieldset>
    </div>`,
    async () => {
      const dt = campo('le-data');
      if (!dt) throw new Error('Informe a data.');
      if (campo('le-motivo') === 'encerrado') {
        await rpc('a1_lc_encerrar_contrato', { p_contrato: c.id, p_data: dt, p_motivo: 'encerrado' });
        aviso('Contrato encerrado.');
        return;
      }
      const m = campo('le-multa') ? num(campo('le-multa')) : null;
      if (m != null && (!Number.isFinite(m) || m < 0)) throw new Error('Multa inválida.');
      const r = await rpc('a1_lc_rescindir_contrato', {
        p_contrato: c.id,
        p_data: dt,
        p_multa: m,
        p_proporcional: /** @type {HTMLInputElement} */ ($('le-prop')).checked,
        p_vencimento: campo('le-venc') || null
      });
      aviso(
        r.cobranca_id
          ? `Contrato rescindido. Cobrança avulsa de ${brl(Number(r.multa) + Number(r.proporcional))} criada.`
          : 'Contrato rescindido, sem cobrança.'
      );
    },
    'Encerrar'
  );
  calcularRescisao();
}
async function calcularRescisao() {
  const box = document.getElementById('le-box');
  if (!box) return;
  const resc = campo('le-motivo') === 'rescindido';
  $('le-resc').hidden = !resc;
  if (!resc) return;
  const dt = campo('le-data');
  if (!dt) return;
  /** @type {HTMLInputElement} */ ($('le-venc')).value = somaDias(dt, 10);
  try {
    const r = await rpc('a1_lc_rescisao_calculo', { p_contrato: box.dataset.id, p_data: dt });
    if (campo('le-data') !== dt) return;
    $('le-calc').textContent =
      `Faltam ${r.meses_restantes} de ${r.prazo} meses: ${brl(r.multa)} de multa proporcional.` +
      (Number(r.proporcional) ? '' : ' A cobrança mensal deste mês já existe: sem proporcional.');
    /** @type {HTMLInputElement} */ ($('le-multa')).value = String(r.multa);
    $('le-prop-txt').textContent = Number(r.proporcional)
      ? `Cobrar o aluguel proporcional: ${r.dias} dia(s), ${brl(r.proporcional)}`
      : 'Sem aluguel proporcional (a cobrança do mês já existe)';
  } catch (e) {
    $('le-calc').textContent = /** @type {Error} */ (e).message;
  }
}
