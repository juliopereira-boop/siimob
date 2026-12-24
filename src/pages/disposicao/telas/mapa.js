// ─── Disposição › Mapa ───────────────────────────────────────────────────
// /disposicao: a planta por bloco, a lista e os filtros.
import {
  ORDEM_STATUS,
  STATUS,
  brl,
  brlCurto,
  motivo,
  num,
  prazo,
  rotuloPavimento,
  rpc
} from '../../../modules/disposicao/dados.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $, natural, podeConfigurar, reservaAtivaDe, toast } from '../base.js';
import { carregarUnidades, relogio } from '../dados.js';
import { G } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  filtrar: () => renderMapa(),
  filtrarStatus: el => filtrarStatus(el.dataset.status),
  modoVer: el => modoVer(el.dataset.modo),
  gerarFichas: () => gerarFichas()
});

// ─── Filtros ─────────────────────────────────────────────────────────────────
function filtrarStatus(/** @type {string} */ s) {
  if (G.status.has(s)) G.status.delete(s);
  else G.status.add(s);
  renderMapa();
}
function modoVer(/** @type {string} */ m) {
  G.modo = m === 'lista' ? 'lista' : 'planta';
  $('dp-modo-planta').classList.toggle('on', G.modo === 'planta');
  $('dp-modo-lista').classList.toggle('on', G.modo === 'lista');
  renderMapa();
}
function passaNoFiltro(/** @type {any} */ u) {
  const busca = A1.normalBusca(/** @type {any} */ ($('dp-busca')).value || '');
  const bloco = /** @type {any} */ ($('dp-f-bloco')).value;
  const tip = /** @type {any} */ ($('dp-f-tipologia')).value;
  const vagas = /** @type {any} */ ($('dp-f-vagas')).value;
  if (G.status.size && !G.status.has(u.status)) return false;
  if (bloco && (u.bloco || '') !== bloco) return false;
  if (tip && (u.tipologia || '') !== tip) return false;
  if (vagas !== '') {
    const v = Number(u.vagas || 0);
    if (vagas === '2' ? v < 2 : v !== Number(vagas)) return false;
  }
  if (busca && !A1.casaBusca([u.codigo, u.tipologia, u.bloco, u.numero, u.descricao], busca)) return false;
  return true;
}

export function renderMapa() {
  relogio();
  const box = $('dp-mapa');
  if (!G.empreendimentos.length) {
    box.innerHTML = `<div class="dp-vazio"><b>Nenhum empreendimento cadastrado</b><p>Cadastre em Configurações › Empreendimentos.</p></div>`;
    $('dp-resumo').innerHTML = '';
    return;
  }
  renderResumo();
  preencherFiltros();
  if (!G.unidades.length) {
    const emp = G.empreendimentos.find(e => e.id === G.empId);
    const textos = emp && Array.isArray(emp.units) ? emp.units.length : 0;
    box.innerHTML = `<div class="dp-vazio"><b>Este empreendimento ainda não tem fichas de unidade</b>
      <p>${
        textos
          ? `O cadastro tem ${textos} unidade(s) em lista. Gere as fichas para cada uma ganhar situação, preço e histórico.`
          : 'Cadastre as unidades em Configurações › Unidades.'
      }</p>
      ${textos && podeConfigurar() ? '<button class="dp-btn dp-btn-p" data-acao="gerarFichas">Gerar as fichas agora</button>' : ''}</div>`;
    return;
  }
  box.innerHTML = G.modo === 'lista' ? htmlLista() : htmlPlanta();
  G.mudaram.clear();
}

function renderResumo() {
  const conta = Object.fromEntries(ORDEM_STATUS.map(s => [s, 0]));
  let vgvDisp = 0,
    vgvVend = 0,
    vgvTotal = 0;
  G.unidades.forEach(u => {
    conta[u.status] = (conta[u.status] || 0) + 1;
    const p = G.preco[u.id] || 0;
    vgvTotal += p;
    if (u.status === 'disponivel') vgvDisp += p;
    if (u.status === 'vendido') vgvVend += p;
  });
  const total = G.unidades.length || 1;
  const emp = G.empreendimentos.find(e => e.id === G.empId) || {};
  const blocos = new Set(G.unidades.map(u => u.bloco || '')).size;
  const local = [emp.cidade, emp.estado].filter(Boolean).join('/');
  const pct = vgvTotal ? Math.round((vgvVend / vgvTotal) * 100) : null;
  $('dp-resumo').innerHTML = `
    <div>
      <div class="dp-resumo-nome">${conta.disponivel} de ${G.unidades.length} unidade${G.unidades.length === 1 ? '' : 's'} disponíve${conta.disponivel === 1 ? 'l' : 'is'}</div>
      <div class="dp-resumo-sub">${[emp.name, local, blocos > 1 ? `${blocos} blocos` : '']
        .filter(Boolean)
        .map(x => esc(x))
        .join(' · ')}</div>
    </div>
    ${pct != null ? `<div class="dp-resumo-num"><b>${pct}%</b><span>do VGV vendido</span></div>` : '<div></div>'}
    <div class="dp-barra" role="img" aria-label="${esc(ORDEM_STATUS.map(s => `${conta[s]} ${STATUS[s].plural}`).join(', '))}">
      ${ORDEM_STATUS.map(s => (conta[s] ? `<i class="${s === 'bloqueado' ? 'hach' : ''}" style="flex:${conta[s]};background:${STATUS[s].cor}"></i>` : '')).join('')}
    </div>
    <div class="dp-chips">
      ${ORDEM_STATUS.map(
        s => `<button class="dp-chip${G.status.has(s) ? ' on' : ''}" data-acao="filtrarStatus" data-status="${s}"
          style="--c:${STATUS[s].cor};--f:${STATUS[s].fundo};--t:${STATUS[s].texto}" aria-pressed="${G.status.has(s)}">
          <i></i><b>${conta[s]}</b> ${STATUS[s].plural}<small>${Math.round((conta[s] / total) * 100)}%</small></button>`
      ).join('')}
      <div class="dp-vgv"><span>Estoque à venda</span><b>${brl(vgvDisp)}</b></div>
      <div class="dp-vgv"><span>Vendido</span><b>${brl(vgvVend)}</b></div>
    </div>`;
}

function preencherFiltros() {
  const sel = (/** @type {string} */ id, /** @type {string[]} */ vals, /** @type {string} */ todos) => {
    const el = /** @type {any} */ ($(id));
    const atual = el.value;
    el.innerHTML =
      `<option value="">${todos}</option>` +
      vals.map(v => `<option value="${esc(v)}"${v === atual ? ' selected' : ''}>${esc(v)}</option>`).join('');
  };
  const unicos = (/** @type {(u:any)=>any} */ f) =>
    [...new Set(G.unidades.map(f).filter(Boolean))].sort(natural);
  sel(
    'dp-f-bloco',
    unicos(u => u.bloco),
    'Todos os blocos'
  );
  sel(
    'dp-f-tipologia',
    unicos(u => u.tipologia),
    'Todas as tipologias'
  );
}

function htmlCelula(/** @type {any} */ u) {
  const st = STATUS[u.status] || STATUS.disponivel;
  const p = G.preco[u.id];
  const rs = u.status === 'reservado' ? reservaAtivaDe(u.id) : null;
  const linha2 = [u.tipologia, u.area_privativa ? num(u.area_privativa, 1) + ' m²' : '']
    .filter(Boolean)
    .join(' · ');
  const dica = [
    `${u.codigo}: ${st.rotulo}`,
    u.tipologia,
    u.area_privativa ? `${num(u.area_privativa)} m² privativos` : '',
    u.vagas != null ? `${u.vagas} vaga(s)` : '',
    p ? brl(p) : 'sem preço',
    rs && rs.expira_em ? prazo(rs.expira_em) : '',
    u.status === 'bloqueado' && u.status_motivo ? `Motivo: ${u.status_motivo}` : ''
  ]
    .filter(Boolean)
    .join('\n');
  const fora = !passaNoFiltro(u);
  const icone =
    u.status === 'bloqueado'
      ? '<svg class="un-ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>'
      : u.status === 'vendido'
        ? '<svg class="un-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>'
        : u.status === 'reservado'
          ? '<svg class="un-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>'
          : '';
  return `<button class="un un-${esc(u.status)}${fora ? ' fora' : ''}${G.mudaram.has(u.id) ? ' mudou' : ''}${G.fichaId === u.id ? ' sel' : ''}"
      data-acao="abrirUnidade" data-id="${esc(u.id)}" title="${esc(dica)}"
      aria-label="${esc(`Unidade ${u.codigo}, ${st.rotulo}${p ? ', ' + brl(p) : ''}`)}">
      <span class="un-num">${icone}${esc(u.numero || u.codigo)}</span>
      ${linha2 ? `<span class="un-l2">${esc(linha2)}</span>` : ''}
      <span class="un-preco">${
        u.status === 'reservado' && rs && rs.expira_em
          ? esc(prazo(rs.expira_em))
          : u.status === 'vendido'
            ? 'Vendida'
            : p
              ? esc(brlCurto(p))
              : '<em>sem preço</em>'
      }</span>
    </button>`;
}

function htmlPlanta() {
  const porBloco = new Map();
  G.unidades.forEach(u => {
    const b = u.bloco || '';
    if (!porBloco.has(b)) porBloco.set(b, []);
    porBloco.get(b).push(u);
  });
  const blocos = [...porBloco.keys()].sort(natural);
  return blocos
    .map(b => {
      const lista = porBloco.get(b);
      const conta = Object.fromEntries(
        ORDEM_STATUS.map(s => [s, lista.filter((/** @type {any} */ u) => u.status === s).length])
      );
      const temPav = lista.some((/** @type {any} */ u) => u.pavimento != null);
      let corpo;
      if (temPav) {
        const pavs = [...new Set(lista.map((/** @type {any} */ u) => u.pavimento))].sort(
          (/** @type {any} */ a, /** @type {any} */ c) => (c ?? -1) - (a ?? -1)
        );
        const finais = [...new Set(lista.map((/** @type {any} */ u) => u.numero || u.codigo))].sort(natural);
        const pos = new Map(
          lista.map((/** @type {any} */ u) => [`${u.pavimento}|${u.numero || u.codigo}`, u])
        );
        corpo = `<div class="dp-predio" style="--cols:${finais.length}">
          <div class="dp-teto" style="width:calc(${finais.length} * 111px - 7px)"></div>
          ${pavs
            .map(
              p => `<div class="dp-andar"><span class="dp-andar-rot">${esc(rotuloPavimento(p))}</span>
                ${finais.map(f => (pos.has(`${p}|${f}`) ? htmlCelula(pos.get(`${p}|${f}`)) : '<span class="un-vazia"></span>')).join('')}
              </div>`
            )
            .join('')}
          <div class="dp-chao" style="width:calc(${finais.length} * 111px - 7px)"></div>
        </div>`;
      } else {
        corpo = `<div class="dp-lotes">${lista
          .slice()
          .sort((/** @type {any} */ a, /** @type {any} */ c) =>
            natural(a.numero || a.codigo, c.numero || c.codigo)
          )
          .map(htmlCelula)
          .join('')}</div>`;
      }
      const disp = conta.disponivel;
      const andares = temPav ? new Set(lista.map((/** @type {any} */ u) => u.pavimento)).size : 0;
      return `<article class="dp-bloco">
        <header class="dp-bloco-cab">
          <div><div class="dp-bloco-nome">${b ? esc(b) : 'Unidades'}</div>
            <div class="dp-bloco-sub">${andares ? `${andares} pavimento(s) · ` : ''}${lista.length} unidade(s) · <b>${disp}</b> disponíve${disp === 1 ? 'l' : 'is'}</div></div>
          <div class="dp-mini" aria-hidden="true">${ORDEM_STATUS.map(s => (conta[s] ? `<i class="${s === 'bloqueado' ? 'hach' : ''}" style="flex:${conta[s]};background:${STATUS[s].cor}"></i>` : '')).join('')}</div>
        </header>
        <div class="dp-bloco-corpo">${corpo}</div>
      </article>`;
    })
    .join('');
}

function htmlLista() {
  const linhas = G.unidades
    .filter(passaNoFiltro)
    .sort(
      (a, b) =>
        natural(a.bloco, b.bloco) || (a.pavimento ?? 0) - (b.pavimento ?? 0) || natural(a.numero, b.numero)
    );
  if (!linhas.length) return '<div class="dp-vazio">Nenhuma unidade com esses filtros.</div>';
  return `<div class="dp-tabela-wrap"><table class="dp-tabela">
    <thead><tr><th>Unidade</th><th>Bloco</th><th>Pavimento</th><th>Tipologia</th><th class="n">Área priv.</th>
      <th class="n">Vagas</th><th class="n">Preço</th><th>Situação</th></tr></thead>
    <tbody>${linhas
      .map(u => {
        const st = STATUS[u.status] || STATUS.disponivel;
        return `<tr data-acao="abrirUnidade" data-id="${esc(u.id)}" class="${G.mudaram.has(u.id) ? 'mudou' : ''}">
          <td><b>${esc(u.codigo)}</b></td><td>${esc(u.bloco || '—')}</td><td>${esc(rotuloPavimento(u.pavimento))}</td>
          <td>${esc(u.tipologia || '—')}</td><td class="n">${u.area_privativa ? num(u.area_privativa) + ' m²' : '—'}</td>
          <td class="n">${u.vagas ?? '—'}</td><td class="n">${G.preco[u.id] ? brl(G.preco[u.id]) : '—'}</td>
          <td><span class="dp-selo" style="--c:${st.cor};--f:${st.fundo};--t:${st.texto}">${st.rotulo}</span></td></tr>`;
      })
      .join('')}</tbody></table></div>`;
}

async function gerarFichas() {
  const r = await rpc('a1_unidades_materializar', { p_empreendimento: G.empId });
  if (!r.ok) {
    toast(motivo(r.erro), 'erro');
    return;
  }
  toast(`${r.criadas || 0} ficha(s) criada(s).`);
  await carregarUnidades();
  renderMapa();
}
