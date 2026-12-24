// ─── Editor de Workflow › A etapa ────────────────────────────────────────
// Criar, editar, selar e excluir.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { getSelectedColor, selectColor, toast } from '../base.js';
import { load } from '../dados.js';
import {
  COLORS,
  MODULE,
  WF_USER,
  definirEdges,
  definirEditingStage,
  definirSelected,
  definirStages,
  edges,
  editingStage,
  stages
} from '../estado.js';
import { grupoDaEtapaNova, etapasDoQuadro } from '../funil.js';
import { WF_FLAGS, WF_SELOS, WF_SELOS_LEADS, drv, ehEsteira, temSeloLeads } from '../modulos.js';
import { render } from './quadro.js';
import { epErro, fecharTransicao } from './transicao.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openEdit,
  openNewStage
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  ajudaSeloLeads: () => ajudaSeloLeads(),
  closeEditPanel: () => closeEditPanel(),
  deleteStage: () => deleteStage(),
  openEdit: el => openEdit(el.dataset.stageId),
  openNewStage: () => openNewStage(),
  saveStage: () => saveStage()
});

// ─── Stage CRUD ───────────────────────────────────────────────────────────────
// Mostra os campos que existem no módulo aberto, e esconde os que não existem.
// Repasse tem etapa inicial/final/pendente; a esteira tem classificação e SLA.
// Mostrar os dois conjuntos ao mesmo tempo faria o gestor preencher campo que
// o banco ignora.
function pintarCamposDoModulo() {
  const esteira = ehEsteira();
  document.getElementById('ep-esteira').style.display = esteira ? '' : 'none';
  document.getElementById('ep-propriedades').style.display = esteira ? 'none' : '';
  const blocoSelo = document.getElementById('ep-selo-crm');
  if (blocoSelo) {
    blocoSelo.style.display = temSeloLeads() ? '' : 'none';
    const selL = /** @type {HTMLSelectElement} */ (document.getElementById('ep-selo-lead'));
    if (selL && !selL.options.length)
      selL.innerHTML = WF_SELOS_LEADS.map(([v, r]) => `<option value="${esc(v)}">${esc(r)}</option>`).join(
        ''
      );
  }
  if (esteira) {
    const sel = document.getElementById('ep-flag');
    const selo = document.getElementById('ep-selo');
    const atual = sel.value,
      seloAtual = selo.value;
    sel.innerHTML = (WF_FLAGS[drv().tipo] || [])
      .map(([v, r]) => `<option value="${esc(v)}">${esc(r)}</option>`)
      .join('');
    selo.innerHTML = (WF_SELOS[drv().tipo] || [])
      .map(([v, r]) => `<option value="${esc(v)}">${esc(r)}</option>`)
      .join('');
    sel.value = atual;
    selo.value = seloAtual;
  }
}

function openNewStage() {
  definirEditingStage(null);
  fecharTransicao();
  pintarCamposDoModulo();
  document.getElementById('ep-flag').value = '';
  document.getElementById('ep-selo').value = '';
  pintarSeloLeads('');
  document.getElementById('ep-sla').value = '';
  document.getElementById('ep-name').value = '';
  document.getElementById('ep-group').value = grupoDaEtapaNova();
  document.getElementById('ep-position').value = stages.length;
  document.getElementById('ep-initial').checked = false;
  document.getElementById('ep-final').checked = false;
  document.getElementById('ep-pending').checked = false;
  selectColor(COLORS[stages.length % COLORS.length]);
  document.getElementById('ep-err').style.display = 'none';
  document.getElementById('edit-panel').classList.add('open');
}

function openEdit(stageId) {
  definirEditingStage(stages.find(s => s.id === stageId));
  if (!editingStage) return;
  definirSelected(stageId);
  render();
  fecharTransicao();
  pintarCamposDoModulo();
  document.getElementById('ep-flag').value = editingStage.flag || '';
  document.getElementById('ep-selo').value = editingStage.selo || '';
  pintarSeloLeads(editingStage.selo || '');
  document.getElementById('ep-sla').value = editingStage.sla_horas == null ? '' : editingStage.sla_horas;
  document.getElementById('ep-name').value = editingStage.name;
  document.getElementById('ep-group').value = editingStage.group_key || '';
  document.getElementById('ep-position').value = editingStage.position;
  document.getElementById('ep-initial').checked = !!editingStage.is_initial;
  document.getElementById('ep-final').checked = !!editingStage.is_final;
  document.getElementById('ep-pending').checked = !!editingStage.is_pending;
  selectColor(editingStage.color || '#6366f1');
  document.getElementById('ep-err').style.display = 'none';
  document.getElementById('edit-panel').classList.add('open');
}

export function closeEditPanel() {
  document.getElementById('edit-panel').classList.remove('open');
  definirSelected(null);
  definirEditingStage(null);
  render();
}

function pintarSeloLeads(/** @type {string} */ valor) {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('ep-selo-lead'));
  if (!sel) return;
  sel.value = valor;
  ajudaSeloLeads();
}
function ajudaSeloLeads() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById('ep-selo-lead'));
  const aj = document.getElementById('ep-selo-lead-ajuda');
  if (!sel || !aj) return;
  const item = WF_SELOS_LEADS.find(([v]) => v === sel.value);
  aj.textContent = item ? item[2] : '';
}

// O selo de Leads vai pela função do banco, nunca no PATCH: pôr o selo aqui
// tira o mesmo selo da outra etapa do funil, e as duas mudanças têm de ser uma.
async function definirSeloDeLeads(stageId, selo) {
  const res = await fetch(A1.rpc('a1_crm_definir_selo'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_stage: stageId, p_selo: selo || null })
  });
  if (res.ok) return true;
  const erro = await res.json().catch(() => ({}));
  epErro(
    erro.message && /sem_permissao/.test(erro.message)
      ? 'A etapa foi salva, mas só o gestor (ou quem tem a permissão de gerente) define o selo.'
      : 'A etapa foi salva, mas não foi possível gravar o selo.'
  );
  return false;
}

async function definirSeloDaEtapa(stageId, selo) {
  if (!ehEsteira()) return true;
  const res = await fetch(A1.rpc('a1_workflow_definir_selo'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_module_key: MODULE, p_stage_id: stageId, p_selo: selo || null })
  });
  if (res.ok) return true;
  const erro = await res.json().catch(() => ({}));
  epErro(
    erro.message && /sem_permissao/.test(erro.message)
      ? 'Você não tem permissão para alterar selos deste workflow.'
      : 'A etapa foi preservada, mas não foi possível transferir o selo. Aplique a migration de integridade do workflow e tente novamente.'
  );
  return false;
}

async function saveStage() {
  const name = document.getElementById('ep-name').value.trim();
  const color = getSelectedColor();
  const group = document.getElementById('ep-group').value.trim() || null;
  const position = parseInt(document.getElementById('ep-position').value) || 0;
  const is_initial = document.getElementById('ep-initial').checked;
  const is_final = document.getElementById('ep-final').checked;
  const is_pending = document.getElementById('ep-pending').checked;

  if (!name) {
    document.getElementById('ep-err').textContent = 'Informe o nome da etapa.';
    document.getElementById('ep-err').style.display = 'block';
    return;
  }

  const d = drv();
  const flag = ehEsteira() ? document.getElementById('ep-flag').value || null : null;
  const selo = ehEsteira() ? document.getElementById('ep-selo').value || null : null;
  const campoSeloLeads = /** @type {HTMLSelectElement|null} */ (document.getElementById('ep-selo-lead'));
  const seloLeads = temSeloLeads() && campoSeloLeads ? campoSeloLeads.value : '';
  const slaCampo = document.getElementById('ep-sla');
  const sla = ehEsteira() ? (slaCampo.value === '' ? null : parseInt(slaCampo.value, 10)) : null;
  const payload = d.doFormulario({
    nome: name,
    cor: color,
    ordem: position,
    grupo: group,
    inicial: is_initial,
    final: is_final,
    pendente: is_pending,
    flag,
    selo,
    sla,
    ativa: true
  });
  // O selo não viaja no PATCH comum. Remover/mover precisa ser uma operação
  // atômica no banco, porque dois PATCHes deixariam uma janela com duplicidade
  // ou poderiam manter o valor antigo quando o campo viesse vazio.
  if (ehEsteira()) delete payload.selo;

  if (editingStage) {
    const res = await fetch(`${A1.rest(d.tabelaNo)}?id=eq.${editingStage.id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      epErro('Não foi possível salvar. Confira se você é gestor deste cliente.');
      return;
    }
    if (ehEsteira() && !(await definirSeloDaEtapa(editingStage.id, selo))) return;
    if (
      temSeloLeads() &&
      seloLeads !== (editingStage.selo || '') &&
      !(await definirSeloDeLeads(editingStage.id, seloLeads))
    )
      return;
    Object.assign(editingStage, {
      name,
      color,
      position,
      group_key: group,
      is_initial,
      is_final,
      is_pending,
      flag: flag || '',
      selo: selo || '',
      sla_horas: sla
    });
    toast('Etapa atualizada', 'success');
  } else {
    const extra = ehEsteira() ? {} : { module_key: MODULE };
    const res = await fetch(A1.rest(d.tabelaNo), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify({
        ...payload,
        ...extra,
        tenant_id: WF_USER.tenant_id,
        pos_x: 60 + (etapasDoQuadro().length % 4) * 270,
        pos_y: 80 + Math.floor(etapasDoQuadro().length / 4) * 200
      })
    });
    if (!res.ok) {
      epErro('Não foi possível criar. Confira se você é gestor deste cliente.');
      return;
    }
    const [criada] = await res.json();
    if (ehEsteira() && !(await definirSeloDaEtapa(criada.id, selo))) return;
    if (temSeloLeads() && seloLeads && !(await definirSeloDeLeads(criada.id, seloLeads))) {
      stages.push(criada);
      render();
      return;
    }
    stages.push(
      ehEsteira()
        ? {
            id: criada.id,
            name,
            color,
            position,
            pos_x: criada.pos_x,
            pos_y: criada.pos_y,
            is_initial,
            is_final,
            is_pending,
            flag: flag || '',
            selo: selo || '',
            sla_horas: sla,
            ativo: true
          }
        : criada
    );
    toast('Etapa criada', 'success');
  }

  closeEditPanel();
  // Refaz a leitura em vez de confiar só no objeto local: ao transferir um
  // selo, a outra etapa também mudou dentro da mesma transação.
  await load();
}

async function deleteStage() {
  if (!editingStage) return;
  if (
    !confirm(
      `Excluir a etapa "${editingStage.name}"? As ligações dela saem junto. Se algum processo está ou já passou por esta etapa, a exclusão é recusada e nada muda.`
    )
  )
    return;
  const resDel = await fetch(`${A1.rest(drv().tabelaNo)}?id=eq.${editingStage.id}`, {
    method: 'DELETE',
    // Com a política do banco, apagar sem permissão volta sucesso com zero
    // linhas: pede a linha de volta para não anunciar o que não aconteceu.
    headers: A1.returnHeaders()
  });
  const resposta = await resDel.json().catch(() => null);
  if (!resDel.ok) {
    // 23503: há processo (ou histórico de processo) apontando para a etapa. O
    // banco faz bem em recusar: apagar deixaria a história com um buraco.
    epErro(
      resposta && resposta.code === '23503'
        ? 'Esta etapa não pode ser excluída: algum processo está nela ou já passou por ela. Mover os processos não resolve, porque o histórico continua usando a etapa. Mude o nome dela ou leve para o fim.'
        : 'Não foi possível excluir. Se algum processo está ou já passou por esta etapa, ela não pode ser excluída.'
    );
    return;
  }
  if (!Array.isArray(resposta) || !resposta.length) {
    epErro('Nada foi excluído: a etapa não existe mais ou você não tem permissão para excluí-la.');
    return;
  }
  definirStages(stages.filter(s => s.id !== editingStage.id));
  definirEdges(edges.filter(e => e.from_id !== editingStage.id && e.to_id !== editingStage.id));
  closeEditPanel();
  render();
  toast('Etapa excluída', 'error');
}
