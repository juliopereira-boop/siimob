// ─── Leads › Funis e etapas ──────────────────────────────────────────────
// Qual funil, quais etapas e o selo de cada uma.
import { acoes } from '../../shared/ui/acoes.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';
import { isGanhoNome } from './telas/dashboard.js';
import { renderFunil } from './telas/quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  onPipeChange: () => onPipeChange()
});

export const DEFAULT_PIPELINES = {
  vendas: {
    label: 'Vendas — Imóveis Prontos',
    stages: [
      { name: 'Lead Recebido', is_initial: true, color: '#6366f1' },
      { name: 'Contato Estabelecido', color: '#0ea5e9' },
      { name: 'Imóveis Selecionados', color: '#06b6d4' },
      { name: 'Visita Agendada', color: '#f59e0b', selo: 'AGENDAMENTO' },
      { name: 'Visita Realizada', color: '#f97316' },
      { name: 'Proposta', color: '#8b5cf6' },
      { name: 'Negociação', color: '#ec4899' },
      { name: 'Análise de Crédito / Jurídico', color: '#a855f7', selo: 'PRE_ANALISE' },
      { name: 'Contrato Assinado — Ganho', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  },
  lancamentos: {
    label: 'Vendas — Lançamentos',
    stages: [
      { name: 'Lead de Campanha', is_initial: true, color: '#6366f1' },
      { name: 'Agendamento Stand', color: '#0ea5e9', selo: 'AGENDAMENTO' },
      { name: 'Apresentação Decorado', color: '#f59e0b' },
      { name: 'Documentação', color: '#8b5cf6', selo: 'PRE_ANALISE' },
      { name: 'Escolha de Unidade', color: '#ec4899' },
      { name: 'CCV Assinado — Ganho', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  },
  locacao: {
    label: 'Locação',
    stages: [
      { name: 'Lead de Locação', is_initial: true, color: '#6366f1' },
      { name: 'Visita', color: '#f59e0b', selo: 'AGENDAMENTO' },
      { name: 'Análise de Garantia', color: '#8b5cf6' },
      { name: 'Confecção do Contrato', color: '#a855f7' },
      { name: 'Assinado — Ativo', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  }
};
export const PIPE_ORDER = ['vendas', 'lancamentos', 'locacao'];
export const PROP_STAGE_RE = /proposta|documenta|garantia/i;

// ─── Selos do funil ──────────────────────────────────────────────────────────
// AGENDAMENTO  entrar na etapa pede a visita (vai para a agenda)
// PRE_ANALISE  só nesta etapa o lead vira pré-análise
// GANHO        fim positivo, qualquer que seja o nome da etapa
// PERDIDO      fim negativo: pede o motivo da perda
// Um selo por funil; quem põe é o editor de Workflow (a1_crm_definir_selo).
export const SELO_ROTULO = {
  AGENDAMENTO: 'Visita',
  PRE_ANALISE: 'Pré-análise',
  EM_ATENDIMENTO: 'Em atendimento',
  GANHO: 'Ganho',
  PERDIDO: 'Perdido'
};
export function etapaComSelo(pk, selo) {
  return pipeStages(pk).find(s => s.selo === selo) || null;
}
export function ehEtapaGanho(st) {
  if (!st) return false;
  return etapaComSelo(pipeOf(st), 'GANHO') ? st.selo === 'GANHO' : !!st.is_final && isGanhoNome(st.name);
}
export function ehEtapaPerdido(st) {
  if (!st) return false;
  return etapaComSelo(pipeOf(st), 'PERDIDO')
    ? st.selo === 'PERDIDO'
    : !!st.is_final && /perdid|descart|sem interesse/i.test(st.name || '');
}

export function stageMap() {
  return Object.fromEntries(G.stages.map(s => [s.id, s]));
}
function pipeOf(stage) {
  return (stage && stage.group_key) || 'geral';
}
export function pipeKeys() {
  const seen = [];
  G.stages.forEach(s => {
    const k = pipeOf(s);
    if (!seen.includes(k)) seen.push(k);
  });
  return seen;
}
export function pipeLabel(k) {
  return (DEFAULT_PIPELINES[k] && DEFAULT_PIPELINES[k].label) || (k === 'geral' ? 'Funil' : k);
}
export function pipeStages(k) {
  return G.stages.filter(s => pipeOf(s) === k);
}
export function leadPipe(l) {
  const s = stageMap()[l.stage_id];
  return pipeOf(s);
}

export function populatePipeSelector() {
  const sel = document.getElementById('pipe-sel');
  sel.innerHTML = pipeKeys()
    .map(k => `<option value="${k}" ${k === G.pipe ? 'selected' : ''}>${esc(pipeLabel(k))}</option>`)
    .join('');
}
function onPipeChange() {
  G.pipe = document.getElementById('pipe-sel').value;
  renderFunil();
}
