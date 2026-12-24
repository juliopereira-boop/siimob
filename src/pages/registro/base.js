// ─── O que toda tela do Registro usa ─────────────────────────────────────
// Janela, campo, aviso e formatação.
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeModal,
  roteamentoDeAnalistasAtivo,
  toast,
  val
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeModal: el => closeModal(el.dataset.id)
});

// ══════════ VÍNCULOS: empresa correspondente, usuário correspondente, analista ══
// As três colunas são as mesmas dos outros módulos — empresa_id, correspondente_id
// e analista_id — para que um processo possa ser seguido de ponta a ponta pelo
// mesmo vínculo. Aqui eram texto solto (`manager_name`) ou nem existiam.
function selVinculo(id, lista, selecionado, desabilitado) {
  const itens = Array.isArray(lista) ? lista : [];
  // Quem saiu do cadastro continua escolhido: salvar não pode soltar o processo.
  const fora = selecionado && !itens.some(x => x.id === selecionado);
  return (
    `<select id="${id}"${desabilitado ? ' disabled' : ''}>
    <option value="">— não definido —</option>${fora ? `<option value="${esc(selecionado)}" selected>Não está mais no cadastro</option>` : ''}` +
    itens
      .map(
        x => `<option value="${esc(x.id)}"${x.id === selecionado ? ' selected' : ''}>${esc(x.name)}</option>`
      )
      .join('') +
    '</select>'
  );
}
export function idOuNulo(id) {
  const el = document.getElementById(id);
  return (el && el.value) || null;
}

// O Roteamento de Analistas ainda não existe. Quando existir, é AQUI que ele
// passa a responder — e o campo de analista fica bloqueado, porque quem
// escolhe passa a ser a regra, não a pessoa.
// O mesmo interruptor da Pré-análise: o Roteamento de Analistas, quando vier,
// liga G.roteamentoAnalistas. Até lá ninguém liga, e o resultado é o de sempre
// (falso). Antes esta função devolvia false fixo, e o teste só conseguia ligá-la
// trocando a função pelo window, o que um módulo ES não enxerga.
function roteamentoDeAnalistasAtivo() {
  return G.roteamentoAnalistas === true;
}

export function camposDeVinculo(c, prefixo) {
  const roteia = roteamentoDeAnalistasAtivo();
  c = c || {};
  return `<div class="form-group"><label>Empresa correspondente</label>
      ${selVinculo(prefixo + 'empresa', G.empresas, c.empresa_id, false)}</div>
    <div class="form-group"><label>Usuário correspondente</label>
      ${selVinculo(prefixo + 'correspondente', G.ccas, c.correspondente_id, false)}</div>
    <div class="form-group"><label>Analista</label>
      ${selVinculo(prefixo + 'analista', G.analistas, c.analista_id, roteia)}
      ${roteia ? '<div style="font-size:.7rem;color:var(--t3);margin-top:.25rem">definido pelo Roteamento de Analistas</div>' : ''}</div>`;
}

export function populateSelect(id, items, placeholder, selected) {
  const el = document.getElementById(id);
  if (!el) return;
  // Sem valor pedido, fica o que já estava escolhido. A etapa da lista era
  // remontada com '' a cada carga, e a volta para a aba do navegador devolvia a
  // pessoa para "Todas as etapas".
  const manter = selected || el.value;
  el.innerHTML =
    `<option value="">${placeholder}</option>` +
    items.map(v => `<option value="${esc(v)}" ${v === manter ? 'selected' : ''}>${esc(v)}</option>`).join('');
}

export function openModal(id) {
  document.getElementById(id)?.classList.remove('hidden');
}
export function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

export function val(id) {
  const el = document.getElementById(id);
  return el ? el.value : '';
}
export function setField(id, v) {
  const el = document.getElementById(id);
  if (el) el.value = v;
}
export function setEl(id, v) {
  const el = document.getElementById(id);
  if (el) el.textContent = v;
}
export function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleDateString('pt-BR');
}
export function fmtMoney(v) {
  return Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
}
export function toast(msg, type = 'info') {
  const el = document.getElementById('rg-toast');
  const item = document.createElement('div');
  item.className = `toast-item toast-${type}`;
  item.textContent = msg;
  el.appendChild(item);
  setTimeout(() => item.remove(), 3500);
}
