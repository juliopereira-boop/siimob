// ─── O que toda tela da Disposição usa ───────────────────────────────────
// Permissão, aviso e o que se diz de uma unidade.
import { G } from './estado.js';

export const $ = (/** @type {string} */ id) => document.getElementById(id);
export const ehGestor = () => !!G.user && G.user.role !== 'partner';
export function hasPerm(/** @type {string} */ chave) {
  if (ehGestor()) return true;
  const p = (G.user && G.user.permissions) || {};
  return p.gerente === true || p[chave] === true;
}
export const podeReservar = () => hasPerm('disp_reservar');
export const podeGerir = () => hasPerm('disp_gerir');
export const podeConfigurar = () => hasPerm('disp_configurar');
export const podeVerPainel = () => hasPerm('ver_dashboard_disposicao');
// Reservar pela pré-análise é o novo "Iniciar venda": a mesma permissão.
export const podeReservarPelaPA = () => hasPerm('pa_iniciar_venda');
export const exigePA = () => !!G.config && G.config.origem_reserva === 'PRE_ANALISE';

export function toast(/** @type {string} */ msg, tipo = 'ok') {
  const t = $('dp-toast');
  if (!t) return;
  const el = document.createElement('div');
  el.className = 'dp-toast-i ' + tipo;
  el.textContent = msg;
  t.appendChild(el);
  setTimeout(() => el.remove(), 4200);
}
export const natural = (/** @type {any} */ a, /** @type {any} */ b) =>
  String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true });

// ─── O mapa ──────────────────────────────────────────────────────────────────
export function reservaAtivaDe(/** @type {string} */ unidadeId) {
  return G.reservas.find(r => r.unidade_id === unidadeId && r.status === 'ATIVA') || null;
}

// ─── A ficha ─────────────────────────────────────────────────────────────────
export function unidadePorId(/** @type {string} */ id) {
  return G.unidades.find(u => u.id === id) || null;
}

export function nomeCorretor(/** @type {string|null} */ id) {
  if (!id) return '';
  // Para parceiro, o id do login JÁ é o do cadastro de parceiro.
  if (G.user && G.user.role === 'partner' && G.user.id === id) return G.user.name;
  const c = G.corretores.find(x => x.id === id);
  return c ? c.name : '';
}
export function cpfComMascara(/** @type {any} */ c) {
  const d = String(c || '').replace(/\D/g, '');
  return d.length === 11
    ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`
    : String(c || '');
}
export function nomeTitularPA() {
  const tit = G.pa && (G.pa.dados.pessoas || []).find((/** @type {any} */ p) => p.papel === 'TITULAR');
  return tit ? tit.nome : '';
}

export function cpfMascarado(/** @type {string} */ c) {
  const d = String(c || '').replace(/\D/g, '');
  return d.length === 11 ? `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**` : '';
}
