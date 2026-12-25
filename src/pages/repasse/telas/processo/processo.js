// ─── Repasse › Processo ──────────────────────────────────────────────────
// A janela do processo: dados, histórico, eventos e arquivamento.
import { a1DocsAvisoFaltando } from '../../../../modules/documentos/documentos.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { a1AtorHistorico } from '../../../../shared/ui/modulo-shell.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { closeModal, fmtDT, motivoDoErro, selOpts, selOptsId, toast, v } from '../../base.js';
import { loadData, populateFilterOptions } from '../../dados.js';
import { G } from '../../estado.js';
import {
  avisoBloqueio,
  hasPerm,
  motivoDeNaoEditar,
  nivelNaEtapa,
  papelLegivel,
  podeEditarConferindo,
  podeLiberarEdicao,
  podeMover
} from '../../regras.js';
import { loadAnalistas } from '../cadastros/analistas.js';
import { loadEmpresas, loadPartners } from '../cadastros/correspondentes.js';
import { loadImobs } from '../cadastros/imobiliarias.js';
import { renderDashboard } from '../dashboard.js';
import { brToNum } from '../importar-pdf.js';
import { renderList } from '../listagem.js';
import { docsObrigatoriosFaltando, renderKanban } from '../quadro.js';
import { renderModalDocs } from './documentos.js';
import { completarProcesso } from './fluxo.js';
import { linkCompradorAba, renderModalLink } from './link-do-comprador.js';
import { renderModalValores, saveValores } from './valores.js';
import {
  _agenciaNames,
  _convenioNames,
  _coordenadorDoCorretor,
  _coordenadorNames,
  _corretoresParaFormulario,
  _imobNames,
  _modalidadeNames,
  avisoCoordenador
} from './vinculos.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  archiveCase,
  openCard,
  saveCase,
  switchModalTab
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  addComment: () => addComment(),
  archiveCase: () => archiveCase(),
  openCard: el => openCard(el.dataset.id),
  saveCase: () => saveCase(),
  switchModalTab: el => switchModalTab(el.dataset.tab, el),
  toggleArquivados: () => toggleArquivados(),
  unarchiveCase: () => unarchiveCase()
});

// A paleta (Ctrl+K) leva ao processo por ?abrir=<id>.
export function abrirDoEndereco() {
  const id = new URLSearchParams(location.search).get('abrir');
  if (!id) return;
  if (G.cases.some(c => c.id === id)) openCard(id);
  else toast('Processo não encontrado neste quadro (pode estar arquivado ou fora do seu acesso).', 'error');
}

// ─── Card modal ───────────────────────────────────────────────────────────────
export async function openCard(id) {
  const c = G.cases.find(x => x.id === id);
  if (!c) return;
  G.editingCaseId = id;
  G.editingCaseData = { ...c, payload: { ...(c.payload || {}) } };
  // Um cartão arquivado abre com o botão de VOLTAR, não com o de guardar de novo.
  const bArq = document.getElementById('mc-arquivar');
  const bDes = document.getElementById('mc-desarquivar');
  if (bArq) bArq.style.display = c.archived ? 'none' : '';
  if (bDes) bDes.style.display = c.archived ? '' : 'none';
  // A lista não carrega mais os anexos antigos (base64 dentro da tabela) nem o
  // payload completo — eram megabytes em toda abertura de página. Aqui, ao abrir
  // UM processo, busca o que falta. Também é o que protege a gravação: sem o
  // payload inteiro em mãos, salvar apagaria as chaves que não vieram.
  await completarProcesso(id);
  if (c.is_new) {
    fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ is_new: false })
    });
    c.is_new = false;
  }
  const _lock = document.getElementById('mc-lock');
  if (_lock) {
    if (await podeEditarConferindo(c)) {
      _lock.style.display = 'none';
      _lock.innerHTML = '';
    } else {
      // A tarja diz o MOTIVO. "Processo de outro usuário" mandava o gestor
      // procurar dono onde não havia, quando o problema era a permissão.
      const dono = [c.broker_name, c.manager_name, c.payload && c.payload.usuario_correspondente].find(
        Boolean
      );
      const motivo = !hasPerm('editar_repasses')
        ? 'Seu acesso não inclui <b>Editar processos</b>. Peça ao gestor.'
        : nivelNaEtapa(c.stage_id) !== 'editar'
          ? 'Nesta etapa o seu acesso é só de leitura. Peça ao gestor.'
          : dono
            ? `Processo de <b>${esc(dono)}</b>.`
            : 'Processo <b>sem responsável definido</b>.';
      _lock.style.display = '';
      _lock.innerHTML =
        `${motivo} Você está apenas visualizando. ` +
        `<span style="opacity:.75">Seu acesso: <b>${esc(papelLegivel())}</b>.</span>` +
        (podeLiberarEdicao(c)
          ? ` <button class="btn btn-ghost btn-sm" style="margin-left:.4rem" data-acao="liberarEdicao" data-id="${esc(c.id)}">Liberar edição</button>`
          : '');
    }
  }
  document.getElementById('mc-title').textContent = c.client_name;
  document.getElementById('mc-sub').textContent = [
    c.development,
    c.block && `Bl ${c.block}`,
    c.unit && `Un ${c.unit}`
  ]
    .filter(Boolean)
    .join(' · ');
  document.getElementById('mc-stage-sel').innerHTML = G.stages
    .map(s => `<option value="${s.id}" ${s.id === c.stage_id ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');
  linkCompradorAba(c);
  document.querySelectorAll('#modal-card-bg .modal-tab').forEach(t => t.classList.remove('active'));
  document.querySelector('#modal-card-bg .modal-tab[data-mtab="det"]').classList.add('active');
  if (!G.empresasLoaded) {
    try {
      await loadEmpresas();
    } catch {}
  }
  if (!G.imobsLoaded) {
    try {
      await loadImobs();
    } catch {}
  }
  if (!G.partnersLoaded) {
    try {
      await loadPartners();
    } catch {}
  }
  if (!G.analistasLoaded) {
    try {
      await loadAnalistas();
    } catch {}
  }
  renderModalDet();
  document.getElementById('modal-card-bg').classList.remove('hidden');
}

function switchModalTab(tab, el) {
  document.querySelectorAll('#modal-card-bg .modal-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  if (tab === 'det') renderModalDet();
  else if (tab === 'hist') renderModalHist();
  else if (tab === 'evts') renderModalEvts();
  else if (tab === 'valores') renderModalValores();
  else if (tab === 'docs') renderModalDocs();
  else if (tab === 'link') renderModalLink();
}

function renderModalDet() {
  const c = G.editingCaseData || {},
    p = c.payload || {};
  document.getElementById('mc-body').innerHTML = `
    <div class="form-section-title">Dados do cliente</div>
    <div class="form-grid">
      <div class="form-group full"><label>Nome</label><input id="e-name" value="${esc(c.client_name || '')}"></div>
      <div class="form-group"><label>CPF</label><input id="e-cpf" value="${esc(c.client_cpf || '')}"></div>
      <div class="form-group"><label>Telefone</label><input id="e-phone" value="${esc(c.client_phone || '')}"></div>
      <div class="form-group"><label>E-mail</label><input id="e-email" value="${esc(c.client_email || '')}"></div>
    </div>
    <div class="form-section-title">Imóvel</div>
    <div class="form-grid">
      <div class="form-group full"><label>Empreendimento</label><input id="e-development" value="${esc(c.development || '')}" list="dl-developments"></div>
      <div class="form-group"><label>Bloco</label><input id="e-block" value="${esc(c.block || '')}"></div>
      <div class="form-group"><label>Unidade</label><input id="e-unit" value="${esc(c.unit || '')}"></div>
      <div class="form-group"><label>Valor (R$)</label><input id="e-value" type="text" inputmode="decimal" data-acao-input="maskValor" data-acao-blur="blurValor" value="${c.contract_value != null && c.contract_value !== '' ? Number(c.contract_value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : ''}"></div>
      <div class="form-group"><label>Venc. Avaliação</label><input id="e-eval" type="date" value="${c.evaluation_expiry || ''}"></div>
    </div>
    <div class="form-section-title">Parceiro e equipe</div>
    <div class="form-grid">
      ${G.isCorrTenant ? `<div class="form-group"><label>Correspondente</label><input value="${esc(G.fixedCorr || c.partner_name || '')}" disabled></div>` : `<div class="form-group"><label>Correspondente</label><select id="e-partner">${selOptsId(G.empresas, c.empresa_id, c.partner_name)}</select></div>`}
      <div class="form-group"><label>Imobiliária</label><select id="e-re" data-acao-change="aoTrocarImobiliaria" data-pre="e">${selOpts(_imobNames(), c.real_estate_name)}</select></div>
      <div class="form-group"><label>Usuário Correspondente</label><select id="e-usuario">${selOptsId(G.partners, c.correspondente_id, p.usuario_correspondente)}</select></div>
      <div class="form-group"><label>Analista</label><select id="e-manager">${selOptsId(G.analistas, c.analista_id, c.manager_name)}</select></div>
      <div class="form-group"><label>Coordenador</label><select id="e-coordenador" data-acao-change="aoTrocarCoordenador" data-pre="e">${selOpts(_coordenadorNames(), _coordenadorDoCorretor(c.broker_name))}</select></div>
      <div class="form-group"><label>Corretor</label>
        <select id="e-broker" data-acao-change="aoTrocarCorretor" data-pre="e">${selOpts(_corretoresParaFormulario(_coordenadorDoCorretor(c.broker_name), c.real_estate_name), c.broker_name)}</select>
        <div id="e-coord-obs" style="display:none;font-size:.7rem;color:#9A6008;margin-top:.25rem"></div>
      </div>
      <div class="form-group"><label>Convênio</label><select id="e-convenio">${selOpts(_convenioNames(), p.convenio || '')}</select></div>
      <div class="form-group"><label>Agência</label><select id="e-agencia">${selOpts(_agenciaNames(), p.agencia || '')}</select></div>
      <div class="form-group"><label>Modalidade do imóvel</label><select id="e-modalidade">${selOpts(_modalidadeNames(), p.modalidade || '')}</select></div>
      <div class="form-group"><label>Data da Venda</label><input id="e-data-venda" type="date" value="${esc((p.data_venda || '').slice(0, 10))}"></div>
      <div class="form-group"><label>Estado</label><input id="e-estado" class="campo-auto" readonly tabindex="-1" value="${esc(p.estado || '')}" placeholder="Vem do empreendimento"></div>
      <div class="form-group"><label>Cidade</label><input id="e-cidade" class="campo-auto" readonly tabindex="-1" value="${esc(p.cidade || '')}" placeholder="Vem do empreendimento"></div>
      <div class="form-group"><label>Fone Corretor</label><input id="e-broker-phone" value="${esc(c.broker_phone || '')}"></div>
    </div>
    <div class="form-section-title">Entrevista</div>
    <div class="form-grid">
      <div class="form-group"><label>Status</label>
        <select id="e-ent-status">
          ${['pendente', 'agendado', 'aprovado', 'reprovado'].map(s => `<option value="${s}" ${(p.entrevista_status || 'pendente') === s ? 'selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
        </select>
      </div>
      <div class="form-group"><label>Data/hora</label><input id="e-ent-date" type="datetime-local" value="${esc(String(p.agendamento_data || p.entrevista_data || '').slice(0, 16))}"></div>
    </div>
    <div class="form-section-title">Observações</div>
    <div class="form-group full"><textarea id="e-obs" rows="4">${esc(c.observations || '')}</textarea></div>`;
  avisoCoordenador('e');
}

function renderModalHist() {
  const body = document.getElementById('mc-body');
  body.innerHTML = '<div class="spinner" style="margin:1.5rem auto;display:block"></div>';
  const cid = G.editingCaseId;
  Promise.all([
    fetch(`${A1.rest('a1_stage_history')}?case_id=eq.${cid}&order=entered_at.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_events')}?case_id=eq.${cid}&order=created_at.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => [])
  ])
    .then(([stages, evts]) => {
      const items = [];
      const c = G.editingCaseData || {};
      // Cadastro do cliente (data e hora)
      if (c.created_at && !(Array.isArray(evts) && evts.some(ev => ev.type === 'created')))
        items.push({
          ts: c.created_at,
          cls: 'created',
          icon: '+',
          desc: '<b>Cliente cadastrado no sistema</b>',
          meta: c.manager_name ? `por ${esc(c.manager_name)}` : ''
        });
      // Movimentacoes de etapa
      (Array.isArray(stages) ? stages : []).forEach(h =>
        items.push({
          ts: h.entered_at,
          cls: 'stage',
          icon: 'E',
          desc: `Entrou na etapa <b>${esc(h.stage_name || '')}</b>`,
          meta: [h.exited_at ? `saiu em ${fmtDT(h.exited_at)}` : 'etapa atual', esc(a1AtorHistorico(h))]
            .filter(Boolean)
            .join(' · ')
        })
      );
      // Demais eventos (status, comentarios, edicoes, documentos) — stage_change ja coberto acima
      const evCls = {
        comment: 'comment',
        edit: 'edit',
        document: 'edit',
        interview: 'created',
        agendamento: 'created'
      };
      const evIcon = { comment: 'C', edit: 'E', document: 'D', interview: 'S', agendamento: 'A' };
      (Array.isArray(evts) ? evts : []).forEach(ev => {
        if (ev.type === 'stage_change') return;
        items.push({
          ts: ev.created_at,
          cls: evCls[ev.type] || 'comment',
          icon: evIcon[ev.type] || 'C',
          desc: esc(ev.description || ''),
          meta: esc(a1AtorHistorico(ev))
        });
      });
      if (!items.length) {
        body.innerHTML = '<span style="color:var(--t3);font-size:.78rem">Sem histórico.</span>';
        return;
      }
      items.sort((a, b) => new Date(b.ts) - new Date(a.ts));
      body.innerHTML =
        '<div class="timeline">' +
        items
          .map(
            it => `
        <div class="tl-item">
          <div class="tl-dot ${it.cls}">${it.icon}</div>
          <div class="tl-content">
            <div class="tl-desc">${it.desc}</div>
            <div class="tl-meta">${fmtDT(it.ts)}${it.meta ? ' &middot; ' + it.meta : ''}</div>
          </div>
        </div>`
          )
          .join('') +
        '</div>';
    })
    .catch(() => {
      body.innerHTML = '<span style="color:var(--red);font-size:.78rem">Erro ao carregar.</span>';
    });
}

function renderModalEvts() {
  const body = document.getElementById('mc-body');
  body.innerHTML = '<div class="spinner" style="margin:1.5rem auto;display:block"></div>';
  const commentBox = `<div style="margin-top:1rem;display:flex;gap:.45rem">
    <input id="new-comment" placeholder="Adicionar comentário..." style="flex:1;padding:.42rem .65rem;border:1px solid var(--border);border-radius:7px;font-size:.78rem">
    <button class="btn btn-primary btn-sm" data-acao="addComment">Enviar</button></div>`;
  const icons = { stage_change: 'M', comment: 'C', edit: 'E', document: 'D' };
  const cls = { stage_change: 'stage', comment: 'comment', edit: 'edit', document: 'edit' };
  fetch(`${A1.rest('a1_events')}?case_id=eq.${G.editingCaseId}&order=created_at.desc`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .then(evts => {
      if (!evts.length) {
        body.innerHTML = '<span style="color:var(--t3);font-size:.78rem">Sem eventos.</span>' + commentBox;
        return;
      }
      body.innerHTML =
        '<div class="timeline">' +
        evts
          .map(
            ev => `
        <div class="tl-item">
          <div class="tl-dot ${cls[ev.type] || 'comment'}">${icons[ev.type] || 'C'}</div>
          <div class="tl-content">
            <div class="tl-desc">${esc(ev.description || '')}</div>
            <div class="tl-meta">${esc(a1AtorHistorico(ev))} &middot; ${fmtDT(ev.created_at)}</div>
          </div>
        </div>`
          )
          .join('') +
        '</div>' +
        commentBox;
    })
    .catch(() => {
      body.innerHTML = '<span style="color:var(--red)">Erro.</span>' + commentBox;
    });
}

async function saveCase() {
  const id = G.editingCaseId;
  if (!id) return;
  if (document.getElementById('vr-previsto')) {
    saveValores();
    return;
  }
  if (!document.getElementById('e-name')) {
    toast('Abra a aba "Dados" para salvar o cadastro', 'info');
    return;
  }
  if (!(await podeEditarConferindo(G.editingCaseData))) {
    toast(motivoDeNaoEditar(G.editingCaseData), 'error');
    return;
  }
  const stageId = document.getElementById('mc-stage-sel').value;
  const stage = G.stages.find(s => s.id === stageId);
  const oldStage = G.editingCaseData.stage_id;
  if (stageId !== oldStage && !podeMover(oldStage, stageId)) {
    avisoBloqueio(oldStage);
    return;
  }
  if (stageId !== oldStage) {
    // Antes de gravar: o histórico de etapa é escrito logo abaixo, e uma
    // recusa do banco depois disso deixaria uma linha de histórico de um
    // movimento que não aconteceu.
    const _falta = await docsObrigatoriosFaltando(id, oldStage, stageId);
    if (_falta.length) {
      toast(a1DocsAvisoFaltando(_falta), 'error');
      return;
    }
  }
  const _entDate = document.getElementById('e-ent-date')?.value || null;
  const payload = {
    ...(G.editingCaseData.payload || {}),
    entrevista_status: document.getElementById('e-ent-status')?.value,
    agendamento_data: _entDate,
    entrevista_data: _entDate,
    usuario_correspondente:
      _nomeVinc(G.partners, v('e-usuario')) || (G.editingCaseData.payload || {}).usuario_correspondente || '',
    convenio: v('e-convenio') || '',
    agencia: v('e-agencia') || '',
    modalidade: v('e-modalidade') || '',
    data_venda: v('e-data-venda') || ''
  };
  const patch = {
    client_name: v('e-name'),
    client_cpf: v('e-cpf'),
    client_phone: v('e-phone'),
    client_email: v('e-email'),
    development: v('e-development'),
    block: v('e-block'),
    unit: v('e-unit'),
    contract_value: brToNum(v('e-value')),
    evaluation_expiry: v('e-eval') || null,
    partner_name: G.isCorrTenant
      ? G.fixedCorr || ''
      : _nomeVinc(G.empresas, v('e-partner')) || G.editingCaseData.partner_name || '',
    real_estate_name: v('e-re'),
    broker_name: v('e-broker'),
    broker_phone: v('e-broker-phone'),
    manager_name: _nomeVinc(G.analistas, v('e-manager')) || G.editingCaseData.manager_name || '',
    observations: v('e-obs'),
    stage_id: stageId,
    stage_name: stage?.name || G.editingCaseData.stage_name,
    payload,
    // Os três vínculos por id, ao lado dos nomes que já iam. Ver createCase:
    // o texto continua indo porque filtros e visibilidade ainda casam por nome.
    // Para o correspondente a empresa é fixa e não há seletor: não se grava o vazio.
    ...(G.isCorrTenant ? {} : { empresa_id: v('e-partner') || null }),
    correspondente_id: v('e-usuario') || null,
    analista_id: v('e-manager') || null
  };
  const mudouEtapa = stageId !== oldStage;
  if (mudouEtapa) patch.stage_entered_at = new Date().toISOString();
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(patch)
  });
  if (res.ok) {
    const idx = G.cases.findIndex(c => c.id === id);
    if (idx > -1) G.cases[idx] = { ...G.cases[idx], ...patch };
    // O histórico só depois de o banco aceitar o processo. Antes era gravado
    // junto: recusada a mudança (documento faltando, etapa com aprovação), a linha
    // do tempo contava uma movimentação que não aconteceu.
    if (mudouEtapa) {
      Promise.all([
        fetch(A1.rest('a1_stage_history'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            case_id: id,
            stage_id: stageId,
            stage_name: stage?.name,
            entered_at: new Date().toISOString()
          })
        }),
        fetch(A1.rest('a1_events'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            case_id: id,
            type: 'stage_change',
            description: `Movido para: ${stage?.name}`,
            actor_name: G.user.name
          })
        })
      ]).catch(() => {});
    }
    const _oldEnt = G.editingCaseData.payload?.entrevista_status || 'pendente';
    const _newEnt = document.getElementById('e-ent-status')?.value;
    if (_newEnt && _newEnt !== _oldEnt) {
      fetch(A1.rest('a1_events'), {
        method: 'POST',
        headers: A1.headers(),
        body: JSON.stringify({
          tenant_id: G.user.tenant_id,
          case_id: id,
          type: 'interview',
          description: `Status entrevista: ${_newEnt}`,
          actor_name: G.user.name
        })
      }).catch(() => {});
    }
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: id,
        type: 'edit',
        description: `Cadastro atualizado`,
        actor_name: G.user.name
      })
    }).catch(() => {});
    toast('Salvo com sucesso', 'success');
    closeModal('modal-card-bg');
    renderKanban();
    renderList();
    renderDashboard();
    populateFilterOptions();
  } else toast(await motivoDoErro(res), 'error');
}

async function unarchiveCase() {
  const id = G.editingCaseId;
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ archived: false })
  }).catch(() => null);
  if (!res || !res.ok) {
    toast(await motivoDoArquivar(res), 'error');
    return;
  }
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      type: 'unarchived',
      description: 'Processo desarquivado',
      actor_name: G.user.name
    })
  }).catch(() => {});
  G.cases = G.cases.filter(c => c.id !== id);
  closeModal('modal-card-bg');
  renderKanban();
  renderList();
  renderDashboard();
  toast('Desarquivado. Voltou para o quadro.', 'success');
}

// Alterna entre os ativos e os guardados. Recarrega do servidor em vez de
// filtrar o que já está em memória: o quadro só trouxe uma das duas metades.
async function toggleArquivados() {
  G.verArquivados = !G.verArquivados;
  const b = document.getElementById('btn-arquivados');
  if (b) {
    b.textContent = G.verArquivados ? 'Ver ativos' : 'Arquivados';
    b.classList.toggle('btn-primary', G.verArquivados);
    b.classList.toggle('btn-ghost', !G.verArquivados);
  }
  await loadData();
  renderKanban();
  renderList();
  renderDashboard();
}

function _nomeVinc(lista, id) {
  if (!id) return '';
  return ((Array.isArray(lista) ? lista : []).find(x => x.id === id) || {}).name || '';
}

async function archiveCase() {
  // ARQUIVAR ARQUIVA. Esta função mandava DELETE: o cartão era destruído, sem
  // auditoria e sem volta, e a tela dizia "Arquivado" — quem clicava achava que
  // tinha guardado. Era quase certamente a origem do "não consigo excluir
  // cartão": conseguia, e não voltava.
  //
  // Apagar de verdade agora tem um lugar só, com ficha na tela e auditoria:
  // Configurações › Exclusão definitiva, pelo código do cartão.
  if (
    !confirm(
      'Arquivar este repasse?\n\nO cartão sai do quadro e da listagem, mas NÃO É APAGADO: continua no banco e você pode trazê-lo de volta pelo botão Arquivados (desarquivar) a qualquer momento.\n\nPara apagar de verdade, com registro de quem apagou, use Configurações › Exclusão definitiva.'
    )
  )
    return;
  const id = G.editingCaseId;
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ archived: true })
  }).catch(() => null);
  // Sem conferir a resposta, a recusa do banco virava "Arquivado" na tela e o
  // cartão reaparecia na próxima carga, sem ninguém ligar uma coisa à outra.
  if (!res || !res.ok) {
    toast(await motivoDoArquivar(res), 'error');
    return;
  }
  // A trilha vai depois do sucesso: evento de algo que não aconteceu é pior
  // que evento nenhum.
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      type: 'archived',
      description: 'Processo arquivado',
      actor_name: G.user.name
    })
  }).catch(() => {});
  G.cases = G.cases.filter(c => c.id !== id);
  closeModal('modal-card-bg');
  renderKanban();
  renderList();
  renderDashboard();
  toast('Arquivado. Pode ser trazido de volta pelo filtro de arquivados.', 'success');
}

// A coluna `archived` nasce por SQL que o dono roda à mão. Entre publicar a tela
// e rodar o arquivo existe uma janela, e nela o erro é exatamente este — dizer
// qual arquivo resolve poupa a investigação inteira.
export async function motivoDoArquivar(res) {
  if (!res) return 'Sem resposta do servidor. O processo continua no quadro.';
  let m = '';
  try {
    const j = await res.json();
    m = (j && (j.message || j.hint || j.details)) || '';
  } catch {}
  if (/archived/.test(m) && /column|coluna/i.test(m))
    return (
      'O banco deste cliente ainda não tem a coluna `archived`. ' +
      'Rode sql/2026-09-11_registro_arquivar.sql no Supabase — até lá, arquivar não funciona.'
    );
  if (res.status === 401 || res.status === 403 || /row-level security|permission denied/i.test(m))
    return 'O banco recusou o arquivamento para o seu acesso. Fale com o gestor.';
  return m || 'Não foi possível arquivar. O processo continua no quadro.';
}

async function addComment() {
  const input = document.getElementById('new-comment');
  const text = input?.value?.trim();
  if (!text) return;
  const res = await fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: G.editingCaseId,
      type: 'comment',
      description: text,
      actor_name: G.user.name
    })
  }).catch(() => null);
  // O texto só sai do campo quando o banco aceitou: antes, recusado, ele sumia
  // e a tela dizia que tinha entrado.
  if (!res || !res.ok) {
    toast('O comentário não foi gravado. Tente de novo.', 'error');
    return;
  }
  input.value = '';
  toast('Comentário adicionado', 'success');
  renderModalEvts();
}
