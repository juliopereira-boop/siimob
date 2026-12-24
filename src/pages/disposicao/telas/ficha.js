// ─── Disposição › Ficha da unidade ───────────────────────────────────────
// E as perguntas do gestor (bloquear, liberar, cancelar).
import {
  STATUS,
  brl,
  carregar,
  dataHoraBR,
  motivo,
  num,
  prazo,
  rotuloPavimento,
  rpc
} from '../../../modules/disposicao/dados.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import {
  $,
  exigePA,
  nomeCorretor,
  nomeTitularPA,
  podeGerir,
  podeReservar,
  podeReservarPelaPA,
  reservaAtivaDe,
  toast,
  unidadePorId
} from '../base.js';
import { atualizarTudo } from '../dados.js';
import { G } from '../estado.js';
import { podeAbrirVenda } from './pela-pre-analise.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirUnidade: el => abrirFicha(el.dataset.id),
  fecharFicha: () => fecharFicha(),
  fecharFichaPeloFundo: (el, ev) => {
    if (ev.target === el) fecharFicha();
  },
  perguntar: el => perguntar(el.dataset.tipo, el.dataset.id),
  fecharPergunta: () => fecharPergunta(),
  confirmarPergunta: () => confirmarPergunta(),
  abrirUnidadeDaReserva: el => abrirUnidadeDeOutroEmp(el.dataset.id, el.dataset.emp)
});

async function abrirUnidadeDeOutroEmp(/** @type {string} */ id, /** @type {string} */ emp) {
  if (emp && emp !== G.empId) {
    location.href = `/${encodeURIComponent(G.slug)}/disposicao?emp=${encodeURIComponent(emp)}&unidade=${encodeURIComponent(id)}`;
    return;
  }
  location.href = `/${encodeURIComponent(G.slug)}/disposicao?unidade=${encodeURIComponent(id)}`;
}

function marcarNaPlanta(/** @type {string|null} */ id) {
  document.querySelectorAll('.un.sel').forEach(el => el.classList.remove('sel'));
  if (id) document.querySelector(`.un[data-id="${CSS.escape(id)}"]`)?.classList.add('sel');
}
export function abrirFicha(/** @type {string} */ id) {
  if (!unidadePorId(id)) return;
  G.fichaId = id;
  marcarNaPlanta(id);
  $('dp-gaveta-fundo').hidden = false;
  document.body.classList.add('sem-rolagem');
  renderFicha(true);
}
function fecharFicha() {
  G.fichaId = null;
  marcarNaPlanta(null);
  $('dp-gaveta-fundo').hidden = true;
  document.body.classList.remove('sem-rolagem');
}

function linhaFicha(/** @type {string} */ rot, /** @type {any} */ val) {
  return val == null || val === ''
    ? ''
    : `<div class="dp-campo"><span>${esc(rot)}</span><b>${esc(val)}</b></div>`;
}

export async function renderFicha(/** @type {boolean} */ comHistorico) {
  const u = unidadePorId(/** @type {string} */ (G.fichaId));
  if (!u) return fecharFicha();
  const st = STATUS[u.status] || STATUS.disponivel;
  const emp = G.empreendimentos.find(e => e.id === u.empreendimento_id);
  const p = G.preco[u.id];
  const rs = reservaAtivaDe(u.id);
  const precoM2 = p && u.area_privativa ? p / Number(u.area_privativa) : null;
  const vaga = [u.vagas != null ? `${u.vagas}` : '', u.vaga_tipo, u.vaga_identificacao]
    .filter(Boolean)
    .join(' · ');
  const btn = (/** @type {string} */ tipo, /** @type {string} */ rot, cls = 'dp-btn-g') =>
    `<button class="dp-btn ${cls}" data-acao="perguntar" data-tipo="${tipo}" data-id="${esc(u.id)}">${rot}</button>`;
  const aval = G.avaliacao[u.id];
  // Na regra "só pela pré-análise", reservar exige a Pré-análise e a permissão
  // de Iniciar venda. Sem as duas, o botão dá lugar à explicação.
  const barraPA =
    exigePA() && (G.temPreAnalise === false || !podeReservarPelaPA())
      ? G.temPreAnalise === false
        ? 'Nesta conta a reserva começa pela pré-análise, e a Pré-análise não está liberada.'
        : 'Nesta conta a reserva começa por uma pré-análise aprovada, e o seu cadastro não tem a permissão "Iniciar venda".'
      : '';
  const acoesHtml = [
    u.status === 'disponivel' && podeReservar() && !barraPA
      ? `<button class="dp-btn dp-btn-p dp-btn-l" data-acao="iniciarReserva" data-id="${esc(u.id)}"${p ? '' : ' disabled title="A unidade não tem preço no mapa de preço"'}>${
          G.pa && !G.pa.dados.motivo
            ? 'Reservar para ' + esc(nomeTitularPA() || 'o cliente da pré-análise')
            : 'Reservar esta unidade'
        }</button>`
      : '',
    u.status === 'disponivel' && podeReservar() && barraPA
      ? `<div class="dp-aviso">${esc(barraPA)}</div>`
      : '',
    podeGerir() && u.status === 'disponivel' ? btn('bloquear', 'Bloquear') : '',
    podeGerir() && u.status === 'disponivel' ? btn('vender', 'Marcar como vendida') : '',
    podeGerir() && u.status === 'bloqueado' ? btn('desbloquear', 'Desbloquear', 'dp-btn-p') : '',
    podeGerir() && u.status === 'reservado' ? btn('vender', 'Marcar como vendida') : '',
    podeGerir() && u.status === 'vendido' ? btn('distrato', 'Registrar distrato', 'dp-btn-r') : '',
    rs && podeCancelar(rs) ? btn('cancelar', 'Cancelar reserva', 'dp-btn-r') : '',
    rs && podeGerir() ? btn('prorrogar', 'Prorrogar') : ''
  ]
    .filter(Boolean)
    .join('');

  $('dp-gaveta').innerHTML = `
    <header class="dp-ficha-cab" style="--c:${st.cor};--f:${st.fundo};--t:${st.texto}">
      <div>
        <div class="dp-ficha-emp">${esc(emp ? emp.name : '')}${u.bloco ? ' · ' + esc(u.bloco) : ''}${u.pavimento != null ? ' · ' + esc(rotuloPavimento(u.pavimento)) : ''}</div>
        <h2 class="dp-ficha-tit" id="dp-ficha-titulo">${esc(u.codigo)}</h2>
        <span class="dp-selo">${st.rotulo}</span>${u.status === 'bloqueado' && u.bloqueado_ate ? `<span class="dp-ficha-ate">até ${esc(dataHoraBR(u.bloqueado_ate))}</span>` : ''}
      </div>
      <button class="dp-x" data-acao="fecharFicha" aria-label="Fechar">×</button>
    </header>
    <div class="dp-ficha-preco">
      <div><span>Valor de tabela</span><b>${p ? brl(p) : 'Sem preço no mapa'}</b></div>
      ${precoM2 ? `<div><span>Preço por m²</span><b>${brl(precoM2)}</b></div>` : ''}
      ${aval ? `<div><span>Avaliação</span><b>${brl(aval)}</b></div>` : ''}
    </div>
    ${u.status_motivo ? `<div class="dp-aviso">${esc(u.status === 'bloqueado' ? 'Bloqueada: ' : '')}${esc(u.status_motivo)}</div>` : ''}
    ${
      rs
        ? `<div class="dp-ficha-rs">
            <div class="dp-ficha-rs-tit">Reserva ${esc(rs.codigo)}</div>
            <div class="dp-ficha-rs-l"><span>Cliente</span><b>${esc((rs.cliente && rs.cliente.titular && rs.cliente.titular.nome) || '—')}</b></div>
            <div class="dp-ficha-rs-l"><span>Corretor</span><b>${esc(nomeCorretor(rs.corretor_id) || rs.criado_por_nome || '—')}</b></div>
            <div class="dp-ficha-rs-l"><span>Prazo</span><b>${rs.expira_em ? esc(prazo(rs.expira_em)) : 'sem vencimento'}</b></div>
            <div class="dp-ficha-rs-l"><span>Fluxo</span><b>${brl(rs.valor_fluxo)}</b></div>
            ${rs.pre_analise_id ? '<div class="dp-ficha-rs-l"><span>Origem</span><b>pré-análise aprovada</b></div>' : ''}
            ${
              rs.comercial_id
                ? `<button class="dp-link" data-acao="rsAbrirVenda" data-id="${esc(rs.comercial_id)}">Abrir a venda →</button>`
                : G.temComercial === true
                  ? `<div class="dp-aviso dp-aviso-a">Esta reserva ainda não tem venda na esteira de Vendas.</div>
                     ${podeAbrirVenda(rs) ? `<button class="dp-btn dp-btn-p" data-acao="abrirVendaDaReserva" data-id="${esc(rs.id)}">Abrir a venda agora</button>` : ''}`
                  : ''
            }
          </div>`
        : u.status === 'reservado'
          ? '<div class="dp-aviso">Reservada por outra pessoa. Os dados do cliente ficam com quem reservou e com o gestor.</div>'
          : ''
    }
    <div class="dp-ficha-acoes">${acoesHtml || '<span class="dp-mudo">Nenhuma ação disponível para o seu cadastro.</span>'}</div>
    <div class="dp-ficha-sec">Ficha</div>
    <div class="dp-campos">
      ${linhaFicha('Tipologia', u.tipologia)}
      ${linhaFicha('Área privativa', u.area_privativa != null ? num(u.area_privativa) + ' m²' : '')}
      ${linhaFicha('Área comum', u.area_comum != null ? num(u.area_comum) + ' m²' : '')}
      ${linhaFicha('Área total', u.area_total != null ? num(u.area_total) + ' m²' : '')}
      ${linhaFicha('Área de terreno', u.area_terreno != null ? num(u.area_terreno) + ' m²' : '')}
      ${linhaFicha('Fração ideal', u.fracao_ideal != null ? num(u.fracao_ideal, 8) : '')}
      ${linhaFicha('Quartos', u.quartos)}${linhaFicha('Suítes', u.suites)}${linhaFicha('Banheiros', u.banheiros)}
      ${linhaFicha('Vagas', vaga)}${linhaFicha('Depósito', u.deposito)}
      ${linhaFicha('Posição solar', u.posicao_solar)}${linhaFicha('Posição', u.posicao)}${linhaFicha('Vista', u.vista)}
      ${linhaFicha('Etapa', u.etapa)}${linhaFicha('Final', u.final)}${linhaFicha('Matrícula', u.matricula)}
    </div>
    ${u.descricao ? `<p class="dp-ficha-desc">${esc(u.descricao)}</p>` : ''}
    ${u.observacoes ? `<p class="dp-ficha-desc dp-mudo">${esc(u.observacoes)}</p>` : ''}
    <div class="dp-ficha-sec">Histórico</div>
    <ol class="dp-hist" id="dp-hist">${comHistorico ? '<li class="dp-mudo">carregando…</li>' : G.fichaHist || ''}</ol>`;

  if (comHistorico) {
    try {
      const ev = await carregar.eventos(u.id);
      G.fichaHist = ev.length ? ev.map(htmlEvento).join('') : '<li class="dp-mudo">Sem registros.</li>';
    } catch (e) {
      G.fichaHist = `<li class="dp-mudo">${esc(motivo(/** @type {any} */ (e).message))}</li>`;
    }
    const h = $('dp-hist');
    if (h && G.fichaId === u.id) h.innerHTML = G.fichaHist;
  }
}

const ROT_CAMPO = {
  codigo: 'código',
  area_privativa: 'área privativa',
  area_comum: 'área comum',
  area_total: 'área total',
  fracao_ideal: 'fração ideal',
  vaga_tipo: 'tipo de vaga',
  vaga_identificacao: 'vaga',
  posicao_solar: 'posição solar',
  observacoes: 'observações',
  descricao: 'descrição'
};
function htmlEvento(/** @type {any} */ e) {
  const d = e.detalhe || {};
  let txt = '';
  if (e.evento === 'CRIADA') txt = 'Ficha criada';
  else if (e.evento === 'EXCLUIDA') txt = 'Ficha excluída';
  else if (e.evento === 'STATUS')
    txt =
      `${(STATUS[e.de] || {}).rotulo || e.de || '—'} → <b>${(STATUS[e.para] || {}).rotulo || e.para}</b>` +
      (d.reserva_codigo ? ` · reserva ${esc(d.reserva_codigo)}` : '') +
      (d.cliente ? ` · ${esc(d.cliente)}` : '') +
      (d.distrato ? ' · distrato' : '') +
      (d.origem === 'venda' ? ' · pela venda' : '') +
      (d.motivo ? ` · “${esc(d.motivo)}”` : '');
  else if (e.evento === 'PRECO')
    txt = `Preço ${e.de ? brl(e.de) + ' → ' : ''}<b>${e.para ? brl(e.para) : 'removido'}</b>`;
  else if (e.evento === 'EDITADA')
    txt =
      'Ficha editada: ' +
      Object.keys(d.campos || {})
        .map(k => esc(/** @type {any} */ (ROT_CAMPO)[k] || k))
        .join(', ');
  else if (e.evento === 'RESERVA_PRORROGADA')
    txt = `Reserva ${esc(d.reserva_codigo || '')} prorrogada em ${esc(d.horas)}h`;
  else txt = esc(e.evento);
  return `<li><span class="dp-hist-q">${esc(dataHoraBR(e.criado_em))} · ${esc(e.ator_nome || 'sistema')}</span>${txt}</li>`;
}
function podeCancelar(/** @type {any} */ rs) {
  if (podeGerir()) return true;
  const propria = G.config ? G.config.corretor_cancela_propria !== false : true;
  return (
    propria && podeReservar() && !!rs.corretor_id && G.user.role === 'partner' && rs.corretor_id === G.user.id
  );
}

// ─── Perguntas do gestor ─────────────────────────────────────────────────────
const PERGUNTAS = {
  bloquear: {
    titulo: 'Bloquear unidade',
    corpo: () => `<p>A unidade sai de venda até alguém desbloquear, ou até a data, se você informar uma.</p>
      <label class="dp-f"><span>Motivo *</span><textarea id="pg-motivo" rows="3" placeholder="Ex.: reservada para a obra, permuta, aguardando avaliação"></textarea></label>
      <label class="dp-f"><span>Liberar automaticamente em</span><input type="datetime-local" id="pg-ate"></label>`
  },
  desbloquear: {
    titulo: 'Desbloquear unidade',
    corpo: () => '<p>A unidade volta a ficar disponível para reserva.</p>'
  },
  vender: {
    titulo: 'Marcar como vendida',
    corpo:
      () => `<p>Use para a venda feita fora do sistema. Quando a venda nasce de uma reserva, ela mesma marca a unidade como vendida ao chegar na situação com o selo Vendido.</p>
      <label class="dp-f"><span>Observação</span><textarea id="pg-motivo" rows="2"></textarea></label>`
  },
  distrato: {
    titulo: 'Registrar distrato',
    corpo: () => `<p>A unidade volta a ficar disponível, e o distrato fica no histórico com o motivo.</p>
      <label class="dp-f"><span>Motivo *</span><textarea id="pg-motivo" rows="3"></textarea></label>`
  },
  cancelar: {
    titulo: 'Cancelar reserva',
    corpo:
      () => `<p>A unidade volta a ficar disponível. A venda aberta pela reserva, se houver, continua aberta, mas sem unidade garantida.</p>
      <label class="dp-f"><span>Motivo *</span><textarea id="pg-motivo" rows="3" placeholder="Ex.: cliente desistiu"></textarea></label>`
  },
  prorrogar: {
    titulo: 'Prorrogar reserva',
    corpo: () => `<label class="dp-f"><span>Mais quanto tempo</span><select id="pg-horas">
        <option value="24">24 horas</option><option value="48" selected>48 horas</option>
        <option value="72">72 horas</option><option value="168">7 dias</option></select></label>`
  }
};

function perguntar(/** @type {string} */ tipo, /** @type {string} */ unidadeId) {
  const def = /** @type {any} */ (PERGUNTAS)[tipo];
  if (!def) return;
  G.pergunta = { tipo, unidadeId };
  $('dp-pg-titulo').textContent = def.titulo;
  $('dp-pg-corpo').innerHTML = def.corpo();
  $('dp-pg-erro').hidden = true;
  $('dp-pergunta').hidden = false;
  /** @type {any} */ (document.querySelector('#dp-pg-corpo textarea, #dp-pg-corpo select'))?.focus();
}
function fecharPergunta() {
  G.pergunta = null;
  $('dp-pergunta').hidden = true;
}

async function confirmarPergunta() {
  const q = G.pergunta;
  if (!q) return;
  const u = unidadePorId(q.unidadeId);
  const motivoTxt = /** @type {any} */ ($('pg-motivo')?.value || '').trim();
  const rs = u ? reservaAtivaDe(u.id) : null;
  // O banco recusa sem motivo (motivo_obrigatorio); perguntar antes poupa a
  // ida e volta e diz o que falta no lugar certo.
  if (!motivoTxt && ['bloquear', 'distrato', 'cancelar'].includes(q.tipo)) {
    const e = $('dp-pg-erro');
    e.textContent = 'Informe o motivo.';
    e.hidden = false;
    return;
  }
  let r;
  const btn = /** @type {any} */ ($('dp-pg-ok'));
  btn.disabled = true;
  try {
    if (q.tipo === 'cancelar') {
      r = await rpc('a1_reserva_cancelar', { p_reserva: rs && rs.id, p_motivo: motivoTxt });
    } else if (q.tipo === 'prorrogar') {
      r = await rpc('a1_reserva_prorrogar', {
        p_reserva: rs && rs.id,
        p_horas: Number(/** @type {any} */ ($('pg-horas')).value)
      });
    } else {
      const para = {
        bloquear: 'bloqueado',
        desbloquear: 'disponivel',
        vender: 'vendido',
        distrato: 'disponivel'
      }[/** @type {'bloquear'} */ (q.tipo)];
      const ate = /** @type {any} */ ($('pg-ate'))?.value;
      r = await rpc('a1_unidade_definir_status', {
        p_unidade: q.unidadeId,
        p_status: para,
        p_motivo: motivoTxt || null,
        p_versao_esperada: u ? u.versao : null,
        p_bloqueado_ate: ate ? new Date(ate).toISOString() : null
      });
    }
  } finally {
    btn.disabled = false;
  }
  if (!r || !r.ok) {
    const e = $('dp-pg-erro');
    e.textContent = motivo(r && r.erro);
    e.hidden = false;
    return;
  }
  fecharPergunta();
  toast('Feito. A unidade e o histórico foram atualizados.');
  await atualizarTudo();
}
