// ─── Repasse › Andamento ─────────────────────────────────────────────────
// /repasse/andamento: o quadro por etapa.
import {
  a1DocsAvisoFaltando,
  a1DocsFaltando,
  a1DocsObrigatorios
} from '../../../modules/documentos/documentos.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc, fmtCpf } from '../../../shared/utils/texto.js';
import { fmtBRL, fmtBRLShort, fmtDT, fmtDate, motivoDoErro, stageMap, toast } from '../base.js';
import { G, VISTA } from '../estado.js';
import {
  _souDaEquipe,
  avisoBloqueio,
  hasPerm,
  isMeuProcesso,
  motivoDeNaoEditar,
  nivelNaEtapa,
  podeEditarProcesso,
  podeMover,
  temVisaoCompleta,
  usaPermissaoPorEtapa
} from '../regras.js';
import { caseIsFinal, caseRepasseValue, caseUnitValue, renderDashboard } from './dashboard.js';
import { renderList } from './listagem.js';
import { fetchDocTypes } from './processo/documentos.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  filteredCases,
  moveCard,
  selectGroup
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  onColScroll: el => onColScroll(el),
  onDragOver: (el, ev) => onDragOver(ev, el),
  onDragStart: (el, ev) => onDragStart(ev, el),
  onDrop: (el, ev) => onDrop(ev, el),
  selectGroup: el => selectGroup(el.dataset.k)
});

// Só o que está à vista é desenhado. O Andamento desenhava também a Listagem
// escondida (todas as linhas, em toda carga e em toda tecla da busca), e o
// Dashboard desenhava as duas. O que fica escondido é marcado e desenhado na
// hora em que aparece (switchView / switchTab).
export function quadroVisivel(/** @type {'andamento'|'listagem'} */ qual) {
  if (VISTA === 'dashboard' && G.activeTab !== 'repasse') return false;
  return (G.currentView === 'listagem' ? 'listagem' : 'andamento') === qual;
}
export function redesenharSeSujo() {
  if (G._kanbanSujo && quadroVisivel('andamento')) renderKanban();
  if (G._listaSuja && quadroVisivel('listagem')) renderList();
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────
export function renderPipeline() {
  renderRegionalTabs();
  renderKanban();
}

function renderRegionalTabs() {
  const tabs = [{ key: '__all__', label: 'Todos' }, ...G.groups.map(g => ({ key: g, label: g }))];
  document.getElementById('regional-tabs').innerHTML = tabs
    .map(
      t =>
        `<div class="reg-tab ${G.currentGroup === t.key ? 'active' : ''}" data-acao="selectGroup" data-k="${esc(t.key)}">${esc(t.label)}</div>`
    )
    .join('');
}

function selectGroup(k) {
  G.currentGroup = k;
  renderRegionalTabs();
  renderKanban();
}

export function filteredCases() {
  const {
    search,
    empr,
    parceiro,
    re,
    analista,
    corretor,
    convenio,
    agencia,
    coordenador,
    modalidade,
    entrevista,
    usuario
  } = G.filters;
  const sm = stageMap(),
    isPartner = G.user.role === 'partner' && !(G.user.permissions && G.user.permissions.gerente);
  return G.cases.filter(c => {
    if (isPartner) {
      // filtra pelos processos da empresa da CCA
      if (G.user.empresa_name && c.partner_name !== G.user.empresa_name) return false;
      // filtra por analista permitido
      if (!hasPerm('ver_todos_analistas')) {
        const allowed = G.user.permissions?.analistas_permitidos || [];
        if (!allowed.length || !allowed.includes(c.manager_name)) return false;
      }
      // Sem visão completa, só as próprias operações.
      if (!temVisaoCompleta() && !isMeuProcesso(c)) return false;
      // Corretor restrito a etapas: só enxerga onde tem ao menos "ver".
      if (!nivelNaEtapa(c.stage_id)) return false;
    }
    const stage = sm[c.stage_id];
    const _reg = (c.payload && c.payload.regional) || stage?.group_key || '';
    if (G.currentGroup !== '__all__' && _reg !== G.currentGroup) return false;
    // Sem acento, CPF com ou sem pontuação, palavras em qualquer ordem: A1.casaBusca.
    if (search && !A1.casaBusca([c.client_name, c.client_cpf, c.development, c.partner_name], search))
      return false;
    if (empr && c.development !== empr) return false;
    if (parceiro && c.partner_name !== parceiro) return false;
    if (re && c.real_estate_name !== re) return false;
    if (analista && c.manager_name !== analista) return false;
    if (corretor && c.broker_name !== corretor) return false;
    if (convenio && (c.payload && c.payload.convenio) !== convenio) return false;
    if (agencia && (c.payload && c.payload.agencia) !== agencia) return false;
    if (coordenador && !_souDaEquipe(c, coordenador)) return false;
    if (modalidade && (c.payload && c.payload.modalidade) !== modalidade) return false;
    if (usuario && (c.payload?.usuario_correspondente || '') !== usuario) return false;
    // Sem status gravado é Pendente, como o cartão mostra.
    if (entrevista && (c.payload?.entrevista_status || 'pendente') !== entrevista) return false;
    return true;
  });
}

export function renderKanban() {
  const board = document.getElementById('kanban-board');
  const filtered = filteredCases();
  if (!quadroVisivel('andamento')) {
    G._kanbanSujo = true;
    const fc0 = filtered.length;
    const fcEl = document.getElementById('filter-count');
    if (fcEl) fcEl.textContent = fc0 !== G.cases.length ? `${fc0} de ${G.cases.length} registros` : '';
    return;
  }
  G._kanbanSujo = false;
  // Regional agora é atributo do processo: todas as etapas aparecem; só os cartões são filtrados por regional.
  const vis = G.stages;

  if (!vis.length) {
    board.innerHTML = `<div style="color:var(--t3);font-size:.8rem;padding:1rem">Nenhuma etapa configurada. <a href="/${G.slug}/workflow/repasse" style="color:var(--violet)">Editar workflow</a></div>`;
    return;
  }
  const byStage = {};
  for (const s of vis) byStage[s.id] = [];
  for (const c of filtered) if (byStage[c.stage_id] !== undefined) byStage[c.stage_id].push(c);

  // Guarda a lista completa por etapa e desenha só o primeiro lote. O resto
  // entra conforme a pessoa rola aquela coluna — antes, uma etapa com centenas
  // de processos criava todos os cartões de uma vez e travava a página.
  G._kanban = byStage;
  board.innerHTML = vis
    .map(s => {
      const lista = byStage[s.id] || [];
      const primeiros = lista.slice(0, K_LOTE);
      return `
    <div class="k-col">
      <div class="k-col-header" style="background:${cor(s.color)}">
        <span>${esc(s.name)}</span>
        <span class="k-col-count">${lista.length}</span>
      </div>
      <div class="k-col-fin">
        <span>VGV <b style="color:var(--blue)">${fmtBRLShort(lista.reduce((a, c) => a + caseUnitValue(c), 0))}</b></span>
        <span>Repasse <b style="color:var(--green)">${fmtBRLShort(lista.reduce((a, c) => a + caseRepasseValue(c), 0))}</b></span>
      </div>
      <div class="k-col-body" data-stage-id="${s.id}" data-render="${primeiros.length}"
           data-acao-scroll="onColScroll"
           data-acao-dragover="onDragOver" data-acao-drop="onDrop" data-acao-dragleave="saiuDaColuna">
        ${primeiros.map(c => renderCard(c, s)).join('')}
        ${lista.length > primeiros.length ? `<div class="k-col-more">role para ver mais ${lista.length - primeiros.length}</div>` : ''}
      </div>
    </div>`;
    })
    .join('');

  const fc = filtered.length;
  document.getElementById('filter-count').textContent =
    fc !== G.cases.length ? `${fc} de ${G.cases.length} registros` : '';
}

export function stageDays(c) {
  const dt = c.stage_entered_at || c.created_at;
  if (!dt) return 0;
  const a = new Date(dt),
    b = new Date();
  const d1 = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const d2 = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

function renderCard(c, stage) {
  // Etapa final não alarma. O cartão marcava vermelho aos 14 dias em QUALQUER
  // etapa, inclusive nas de fim: um processo concluído há um mês aparecia com a
  // mesma tarja de quem está travado. Concluído não é atrasado — e é isso que o
  // is_final da etapa existe para dizer.
  const days = stageDays(c),
    dc = caseIsFinal(c) ? '' : days > 14 ? 'alert' : days > 7 ? 'warn' : '';
  const ent = c.payload?.entrevista_status || 'pendente';
  const since = c.stage_entered_at || c.created_at;
  return `<div class="k-card" style="border-left-color:${cor(stage.color)}"
    draggable="true" data-id="${c.id}"
    data-acao-dragstart="onDragStart" data-acao-dragend="soltouCartao"
    data-acao="openCard">
    <div class="kc-top">
      <div class="kc-name">${esc(c.client_name)}</div>
      <div class="kc-badges">
        ${c.observations ? `<span class="kc-obs" data-acao="pararPropagacao" title="Observação"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span class="obs-tooltip"><b>OBSERVAÇÃO</b>${esc(c.observations)}</span></span>` : ''}
        ${c.is_new ? '<span class="badge-novo">NOVO</span>' : ''}
        <span class="badge-days ${dc}" title="Desde ${fmtDT(since)}">${days}d na etapa</span>
      </div>
    </div>
    ${c.client_cpf ? `<div class="kc-cpf" data-acao="copyCpf" data-cpf="${esc(c.client_cpf)}">${esc(fmtCpf(c.client_cpf))}</div>` : ''}
    <div class="kc-prop">
      ${c.development ? `<span class="empr">${esc(c.development)}</span>` : ''}
      ${c.block || c.unit ? ` <span style="color:var(--t3);font-size:.68rem">· ${c.block ? 'Bl ' + esc(c.block) : ''}${c.block && c.unit ? ' ' : ''}${c.unit ? 'Un ' + esc(c.unit) : ''}</span>` : ''}
    </div>
    <div class="kc-chips">
      ${c.partner_name ? `<span class="chip chip-partner">${esc(c.partner_name)}</span>` : ''}
      ${c.manager_name ? `<span class="chip chip-manager">${esc(c.manager_name)}</span>` : ''}
      ${c.real_estate_name ? `<span class="chip chip-re">${esc(c.real_estate_name)}</span>` : ''}
      ${c.contract_value ? `<span class="chip chip-value">${fmtBRL(c.contract_value)}</span>` : ''}
    </div>
    <div class="kc-situacao">
      <span class="kc-sit-dot" style="background:${cor(stage.color)}"></span>
      <div style="flex:1;min-width:0"><div class="kc-sit-name">${esc(stage.name)}</div><div class="kc-sit-since">desde ${fmtDT(since)}</div></div>
    </div>
    <div class="kc-entrevista" data-acao="pararPropagacao">
      <div style="font-size:.58rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--t3);width:100%;margin-bottom:.15rem">Status da entrevista</div>
      ${['pendente', 'agendado', 'aprovado', 'reprovado']
        .map(
          st => `
        <button class="ent-btn ent-${st}${ent === st ? ' active' : ''}"
          data-acao="${st === 'agendado' ? 'openAgendamento' : 'setEnt'}" data-id="${esc(c.id)}" data-status="${st}">
          ${st[0].toUpperCase() + st.slice(1)}
        </button>`
        )
        .join('')}
    </div>
    <div class="kc-footer">
      <span class="kc-date">${fmtDate(c.created_at)}</span>
      <div class="kc-actions">
        <button class="kc-action-btn" title="Mover etapa" data-acao="openFluxo" data-case-id="${esc(c.id)}" data-stage-id="${esc(stage.id)}">Mover</button>
        <button class="kc-action-btn" title="Gerenciar" data-acao="openCard" data-id="${esc(c.id)}">Gerenciar</button>
      </div>
    </div>
  </div>`;
}

// Quantos cartões por vez em cada coluna.
const K_LOTE = 15;

// Chega perto do fim da coluna? Desenha o próximo lote daquela etapa.
function onColScroll(el) {
  const sid = el.dataset.stageId;
  const lista = (G._kanban && G._kanban[sid]) || [];
  const jaFeitos = parseInt(el.dataset.render || '0', 10);
  if (jaFeitos >= lista.length) return;
  if (el.scrollTop + el.clientHeight < el.scrollHeight - 120) return;

  const stage = G.stages.find(s => s.id === sid);
  if (!stage) return;
  const proximos = lista.slice(jaFeitos, jaFeitos + K_LOTE);
  const aviso = el.querySelector('.k-col-more');
  if (aviso) aviso.remove();
  el.insertAdjacentHTML('beforeend', proximos.map(c => renderCard(c, stage)).join(''));
  const total = jaFeitos + proximos.length;
  el.dataset.render = String(total);
  if (total < lista.length) {
    el.insertAdjacentHTML(
      'beforeend',
      `<div class="k-col-more">role para ver mais ${lista.length - total}</div>`
    );
  }
}

// ─── Drag & Drop ──────────────────────────────────────────────────────────────
function onDragStart(e, el) {
  el.classList.add('dragging');
  G.dragCard = el.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
}
function onDragOver(e, col) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  col.classList.add('drag-over');
}
function onDrop(e, col) {
  e.preventDefault();
  col.classList.remove('drag-over');
  if (G.dragCard) {
    moveCard(G.dragCard, col.dataset.stageId);
    G.dragCard = null;
  }
}

// ─── Documento obrigatório ────────────────────────────────────────────────────
//
// O gestor marca o tipo em Configurações › Tipos de documento; a partir daí o
// processo não avança sem ele. Quem TRANCA é o banco
// (trg_a1_cases_guarda_documento); daqui sai o aviso que diz O QUE falta, que é
// o que o gestor precisa para resolver.
//
// Só avança-a-frente é conferido — a mesma regra do gatilho. Voltar de etapa
// continua livre: corrigir engano não pode depender de anexar documento que
// ainda não existe.
function avancaNoWorkflow(deId, paraId) {
  const a = G.stages.find(s => s.id === deId),
    b = G.stages.find(s => s.id === paraId);
  if (!a || !b || a.position == null || b.position == null) return false;
  return b.position > a.position;
}

// Os documentos NÃO vêm na listagem (a coluna é pesada e ficou fora do select
// de propósito). Busca só quando existe tipo obrigatório — cliente que não usa
// o recurso não paga nenhuma requisição a mais.
export async function docsObrigatoriosFaltando(caseId, deId, paraId) {
  if (!avancaNoWorkflow(deId, paraId)) return [];
  await fetchDocTypes();
  if (!a1DocsObrigatorios(G.docTypes, 'repasse').length) return [];
  let docs = null;
  const _c = G.cases.find(c => c.id === caseId);
  if (_c && Array.isArray(_c.documents)) docs = _c.documents;
  if (docs === null) {
    docs = await fetch(`${A1.rest('a1_cases')}?id=eq.${caseId}&select=documents`, { headers: A1.headers() })
      .then(r => r.json())
      .then(a => (a && a[0] ? a[0].documents : null))
      .catch(() => null);
    // Não deu para perguntar: não inventa falta. O gatilho do banco continua
    // sendo a trava de verdade, e a mensagem dele chega traduzida logo abaixo.
    if (!Array.isArray(docs)) return [];
  }
  return a1DocsFaltando(
    G.docTypes,
    'repasse',
    docs.map(d => d && d.type)
  );
}

export async function moveCard(caseId, stageId) {
  const stage = G.stages.find(s => s.id === stageId);
  if (!stage) return;
  const _caso = G.cases.find(c => c.id === caseId) || {};
  const _atual = _caso.stage_id;
  if (!podeMover(_atual, stageId)) {
    avisoBloqueio(_atual);
    return;
  }
  if (!podeEditarProcesso(_caso)) {
    toast(motivoDeNaoEditar(_caso, 'mover processos'), 'error');
    return;
  }
  // Vale para todo cadastro feito com o modelo de permissão por etapa
  // (corretor e analista). Quem foi cadastrado antes não tem a chave e segue
  // como antes, sem essa exigência.
  if (usaPermissaoPorEtapa() && !hasPerm('alterar_etapa')) {
    toast('Você não tem permissão para alterar a etapa.', 'error');
    return;
  }
  if (nivelNaEtapa(_atual) !== 'editar') {
    toast('Nesta etapa você só pode visualizar. Peça ao gestor a permissão de editar aqui.', 'error');
    return;
  }
  const _falta = await docsObrigatoriosFaltando(caseId, _atual, stageId);
  if (_falta.length) {
    toast(a1DocsAvisoFaltando(_falta), 'error');
    return;
  }
  const _res = await fetch(`${A1.rest('a1_cases')}?id=eq.${caseId}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({
      stage_id: stageId,
      stage_name: stage.name,
      stage_entered_at: new Date().toISOString()
    })
  });
  // Antes daqui a tela movia o cartão sem olhar a resposta: o banco podia
  // recusar e o gestor via o processo na etapa nova até recarregar a página.
  if (!_res.ok) {
    toast(await motivoDoErro(_res), 'error');
    return;
  }
  // O cartão já mudou no banco: a tela não espera o registro no histórico, que é
  // mais uma ida ao servidor.
  Promise.all([
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: caseId,
        type: 'stage_change',
        description: `Movido para: ${stage.name}`,
        actor_name: G.user.name
      })
    }),
    fetch(A1.rest('a1_stage_history'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: caseId,
        stage_id: stageId,
        stage_name: stage.name,
        entered_at: new Date().toISOString()
      })
    })
  ]).catch(() => {});
  const idx = G.cases.findIndex(c => c.id === caseId);
  if (idx > -1) {
    G.cases[idx].stage_id = stageId;
    G.cases[idx].stage_name = stage.name;
    G.cases[idx].stage_entered_at = new Date().toISOString();
  }
  renderKanban();
  renderDashboard();
  toast(`Movido para "${stage.name}"`, 'success');
}
