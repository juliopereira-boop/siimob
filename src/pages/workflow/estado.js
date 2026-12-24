// ─── O estado do editor ──────────────────────────────────────────────────
// As etapas, as setas e o que está sendo arrastado.

// ─── Constants ────────────────────────────────────────────────────────────────
export const NODE_W = 215;
export const PORT_Y = 50; // y offset from node top to port center
export const COLORS = [
  '#6366f1',
  '#7c3aed',
  '#ec4899',
  '#ef4444',
  '#f59e0b',
  '#0E8C7F',
  '#06b6d4',
  '#3b82f6',
  '#8b5cf6',
  '#f97316',
  '#84cc16',
  '#6b7280',
  '#14b8a6',
  '#e11d48',
  '#0ea5e9',
  '#a855f7'
];

// ─── State ────────────────────────────────────────────────────────────────────
export let stages = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirStages(valor) {
  stages = valor;
}
export let edges = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirEdges(valor) {
  edges = valor;
}
export let counts = {}; // stage_id -> card count
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirCounts(valor) {
  counts = valor;
}
export let MODULE = 'repasse';
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirModule(valor) {
  MODULE = valor;
}
// O funil de Leads aberto no quadro (group_key). Só Leads tem mais de um: nos
// outros módulos fica nulo e o quadro mostra todas as etapas.
export let FUNIL = null;
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirFunil(valor) {
  FUNIL = valor;
}
export let drag = null; // { stageId, ox, oy, startX, startY }
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirDrag(valor) {
  drag = valor;
}
export let conn = null; // { fromId } — connecting mode
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirConn(valor) {
  conn = valor;
}
export let mouseCanvas = { x: 0, y: 0 };
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirMouseCanvas(valor) {
  mouseCanvas = valor;
}
export let selected = null; // stage id being edited
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirSelected(valor) {
  selected = valor;
}
export let editingStage = null;
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirEditingStage(valor) {
  editingStage = valor;
}
export let WF_USER = null; // current logged-in user (holds tenant_id)
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirWfUser(valor) {
  WF_USER = valor;
}
