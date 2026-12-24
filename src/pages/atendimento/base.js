// ─── O que toda tela da Central usa ──────────────────────────────────────
// Formatação, canal, aviso e os erros do banco em português.
import { acoes } from '../../shared/ui/acoes.js';
import { canalDoLead, seloCanal } from '../../shared/ui/canal-origem.js';
import { esc } from '../../shared/utils/texto.js';
import { atualizar } from './ao-vivo.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atArquivo: () => $('at-arquivo').click()
});

export const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

// ─── Formatação ──────────────────────────────────────────────────────────────
export const ICONE_CANAL = {
  whatsapp:
    '<svg viewBox="0 0 24 24" width="11" height="11" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm5.4 13.9c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.8s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.4c-.1.2-.3.3-.1.6.2.3.8 1.3 1.6 2.1 1.1 1 2 1.3 2.3 1.4.3.2.5.1.6 0l.9-1c.2-.3.4-.2.7-.1l2 .9c.3.2.5.2.6.4.1.1.1.7-.2 1.4z"/></svg>'
};
const CORES = ['#0e8c7f', '#3f6f9e', '#b5651d', '#7c4dff', '#c2185b', '#2e7d32', '#00838f', '#6d4c41'];
function corDo(/** @type {string} */ s) {
  let h = 0;
  for (const ch of String(s || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CORES[h % CORES.length];
}
function iniciais(/** @type {string} */ nome) {
  const p = String(nome || '?')
    .replace(/[^\p{L}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase();
}
export function quandoCurto(/** @type {string} */ iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const s = (Date.now() - d.getTime()) / 1000;
  if (s < 60) return 'Agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString())
    return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const ontem = new Date(hoje.getTime() - 86400000);
  if (d.toDateString() === ontem.toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
}
export const hora = (/** @type {string} */ iso) =>
  iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
export const dia = (/** @type {string} */ iso) => {
  const d = new Date(iso);
  const hoje = new Date();
  if (d.toDateString() === hoje.toDateString()) return 'Hoje';
  if (d.toDateString() === new Date(hoje.getTime() - 86400000).toDateString()) return 'Ontem';
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
};
export const soDigitos = (/** @type {string} */ t) => String(t || '').replace(/\D/g, '');

// O canal vem do lead (a Meta diz se foi Instagram ou Facebook); sem o lead
// carregado, vale o canal da conversa.
export function canalDe(/** @type {any} */ c, /** @type {any} */ l) {
  if ((l && l.payload && l.payload.integracao) || !c.canal || c.canal === 'manual') return canalDoLead(l);
  return canalDoLead({ payload: { integracao: { origem: c.canal } } });
}

export function avatar(/** @type {any} */ c, /** @type {any} */ l, tam = 46) {
  const nome = (l && l.client_name) || 'Lead';
  return `<span class="at-av" style="--av:${corDo(nome)};width:${tam}px;height:${tam}px">${esc(iniciais(nome))}
    <i class="at-av-canal">${seloCanal(canalDe(c, l), 18)}</i></span>`;
}

// ─── Dados do lead e ações ───────────────────────────────────────────────────
export function respostasDo(/** @type {any} */ l) {
  const dados = (l.payload && l.payload.integracao && l.payload.integracao.dados) || {};
  return Array.isArray(dados.respostas) ? dados.respostas.filter(r => r && r.pergunta) : [];
}

// ─── Erros do banco em português ─────────────────────────────────────────────
const ERROS = /** @type {Record<string,string>} */ ({
  sem_permissao: 'Você não pode fazer isso nesta conversa. Leads da fila só o gestor atende.',
  modulo_desabilitado: 'A Central de atendimento não está liberada para esta empresa.',
  roleta_vazia:
    'A roleta está vazia: escolha os corretores em Configurações › Leads › Roleta de distribuição.',
  versao_desatualizada:
    'Outra pessoa mexeu nesta conversa agora. A tela foi atualizada; confira e tente de novo.',
  ja_finalizada: 'Esta conversa já foi finalizada por outra pessoa.',
  corretor_indisponivel: 'O corretor selecionado não está disponível.',
  elia_nao_configurada: 'Ative a ELIA para o WhatsApp e salve um fluxo em Configurações › ELIA.',
  elia_canal_invalido: 'Não foi possível mudar o atendimento desta conversa.',
  elia_whatsapp_desconectado: 'Conecte o WhatsApp da empresa antes de ativar a ELIA.',
  elia_ativa: 'Retome a conversa com a equipe antes de editar a qualificação.',
  nome_invalido: 'Informe um nome válido para o lead.',
  email_invalido: 'Confira o e-mail informado.',
  cpf_invalido: 'Informe um CPF com 11 dígitos.',
  telefone_invalido: 'Informe um telefone com DDD.',
  sem_etapa_perdido: 'O funil deste lead não tem etapa com o selo Perdido. Marque uma no Editor de Workflow.',
  motivo_obrigatorio: 'Conte por que o lead foi desqualificado.',
  conversa_encerrada: 'Esta conversa está encerrada.',
  mensagem_invalida: 'A mensagem está vazia ou passou de 4.000 caracteres.',
  conversa_nao_encontrada: 'Conversa não encontrada.',
  sem_prazo_aberto: 'O contato com este lead já estava registrado.'
});
export async function motivo(/** @type {Response} */ r) {
  const t = await r.text().catch(() => '');
  const chave = Object.keys(ERROS).find(k => t.includes(k));
  if (chave === 'versao_desatualizada') atualizar();
  return chave ? ERROS[chave] : 'Não foi possível concluir agora. Confira a conexão e tente de novo.';
}

export function aviso(/** @type {string} */ msg, tipo = 'ok') {
  const d = document.createElement('div');
  d.className = `at-toast at-toast-${tipo}`;
  d.textContent = msg;
  $('at-toasts').appendChild(d);
  setTimeout(() => d.remove(), 4200);
}
