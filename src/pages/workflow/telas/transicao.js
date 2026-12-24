// ─── Editor de Workflow › A transição ────────────────────────────────────
// A seta que carrega a regra.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { toast } from '../base.js';
import { definirEdges, edges, stages } from '../estado.js';
import { WF_ACOES, WF_ACOES_SEM_EFEITO, WF_REQUISITOS, drv } from '../modulos.js';
import { drawEdges } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  abrirTransicao,
  apagarTransicao,
  pintarModo
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  apagarTransicao: () => apagarTransicao(),
  fecharTransicao: () => fecharTransicao(),
  pintarModo: () => pintarModo(),
  salvarTransicao: () => salvarTransicao()
});

// ─── Transição: a seta que carrega a regra ───────────────────────────────────
let transicaoAberta = null;

export function abrirTransicao(id) {
  const t = edges.find(e => e.id === id);
  if (!t) return;
  transicaoAberta = t;
  const tipo = drv().tipo;
  const nome = i => {
    const n = stages.find(x => x.id === i);
    return n ? n.name : '—';
  };

  document.getElementById('tr-de-para').innerHTML =
    `<strong>${esc(nome(t.from_id))}</strong> &rarr; <strong>${esc(nome(t.to_id))}</strong>`;
  // Ação gravada que o sistema não executa: aparece marcada como sem efeito, em
  // vez de sumir (o seletor mostraria "nenhuma", que não é o que está salvo).
  const opcoes = [...(WF_ACOES[tipo] || [])];
  if (t.acao && !opcoes.some(([v]) => v === t.acao))
    opcoes.push([t.acao, `${WF_ACOES_SEM_EFEITO[t.acao] || t.acao} (sem efeito)`]);
  document.getElementById('tr-acao').innerHTML = opcoes
    .map(([v, r]) => `<option value="${esc(v)}"${(t.acao || '') === v ? ' selected' : ''}>${esc(r)}</option>`)
    .join('');
  document.getElementById('tr-modo').value = t.acao_modo || 'CONFIRMAR';
  document.getElementById('tr-requisitos').innerHTML = (WF_REQUISITOS[tipo] || [])
    .map(
      ([k, r]) => `<label class="toggle-row" style="cursor:pointer">
        <span class="toggle-label">${esc(r)}</span>
        <input type="checkbox" data-req="${esc(k)}" ${(t.requisitos || {})[k] ? 'checked' : ''}
               style="width:16px;height:16px;accent-color:#6366f1;cursor:pointer">
      </label>`
    )
    .join('');
  document.getElementById('tr-papeis').value = (t.papeis || []).join(', ');
  document.getElementById('tr-err').style.display = 'none';
  pintarModo();
  document.getElementById('edit-panel').classList.remove('open');
  document.getElementById('tr-panel').classList.add('open');
}

// Modo só faz sentido com ação escolhida: "automático" sem ação nenhuma é um
// estado que confunde quem lê a esteira depois.
function pintarModo() {
  const acao = document.getElementById('tr-acao').value;
  const semEfeito = !!acao && !(WF_ACOES[drv().tipo] || []).some(([v]) => v === acao);
  document.getElementById('tr-modo').disabled = !acao || semEfeito;
  document.getElementById('tr-sem-efeito').style.display = semEfeito ? '' : 'none';
}

export function fecharTransicao() {
  transicaoAberta = null;
  document.getElementById('tr-panel').classList.remove('open');
}

async function salvarTransicao() {
  if (!transicaoAberta) return;
  const acao = document.getElementById('tr-acao').value || null;
  const requisitos = {};
  document.querySelectorAll('#tr-requisitos input[data-req]').forEach(c => {
    if (c.checked) requisitos[c.dataset.req] = true;
  });
  const papeis = document
    .getElementById('tr-papeis')
    .value.split(',')
    .map(x => x.trim().toLowerCase())
    .filter(Boolean);
  const corpo = {
    acao,
    acao_modo: acao ? document.getElementById('tr-modo').value : 'CONFIRMAR',
    requisitos,
    papeis
  };

  const res = await fetch(`${A1.rest(drv().tabelaLigacao)}?id=eq.${transicaoAberta.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    const err = document.getElementById('tr-err');
    err.textContent = 'Não foi possível salvar. Confira se você é gestor deste cliente.';
    err.style.display = 'block';
    return;
  }
  Object.assign(transicaoAberta, corpo, { acao: acao || '' });
  fecharTransicao();
  drawEdges();
  toast('Transição salva', 'success');
}

async function apagarTransicao() {
  if (!transicaoAberta) return;
  if (!confirm('Remover esta transição? A esteira deixa de permitir esse caminho.')) return;
  const res = await fetch(`${A1.rest(drv().tabelaLigacao)}?id=eq.${transicaoAberta.id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (!res.ok) {
    toast('Não foi possível remover.', 'error');
    return;
  }
  definirEdges(edges.filter(e => e.id !== transicaoAberta.id));
  fecharTransicao();
  drawEdges();
  toast('Transição removida', 'success');
}

export function epErro(msg) {
  const e = document.getElementById('ep-err');
  e.textContent = msg;
  e.style.display = 'block';
}
