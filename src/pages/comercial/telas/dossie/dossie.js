// ─── Venda › Dossiê ──────────────────────────────────────────────────────
// A janela da venda, as abas e o rodapé de ações.
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';
import { G } from '../../estado.js';
import { corSituacao, nivelNaSituacao, nomeEmpr, nomeSituacao, perm, tituloDe } from '../../regras.js';
import { dosChecklist } from './checklist.js';
import { carregarAssinaturas, dosContrato } from './contrato.js';
import { dosDocumentos } from './documentos.js';
import { dosHistorico, dosOrigem, dosRepasse } from './origem-e-repasse.js';
import { conferirProposta, dosProposta, renderCondicoesProposta } from './proposta.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  abrirDossie,
  renderDossie,
  trocarAbaDossie
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirDossie: el => abrirDossie(el.dataset.id),
  trocarAbaDossie: el => trocarAbaDossie(el.dataset.aba, el)
});

// ══════════ DOSSIÊ ══════════
export async function abrirDossie(id) {
  let co = G.lista.find(c => c.id === id);
  if (!co) {
    const r = await fetch(`${A1.rest('a1_comerciais')}?id=eq.${id}&select=*`, { headers: A1.headers() })
      .then(x => x.json())
      .catch(() => []);
    co = (Array.isArray(r) && r[0]) || null;
    if (!co) {
      toast('Negócio não encontrado ou fora da sua carteira.', 'error');
      return;
    }
  }
  G.atual = co;
  G.abaDossie = 'proposta';
  G.condicoesProposta = null;
  document
    .querySelectorAll('#dos-tabs .modal-tab')
    .forEach(b => b.classList.toggle('active', b.dataset.dt === 'proposta'));
  document.getElementById('modal-dossie').classList.remove('hidden');
  document.getElementById('dos-body').innerHTML = '<div class="spinner" style="margin:2rem auto"></div>';

  const h = { headers: A1.headers() };
  const [ct, docs, ev, checklistOperacional] = await Promise.all([
    fetch(`${A1.rest('a1_co_contratos')}?comercial_id=eq.${id}&order=versao.desc`, h)
      .then(r => r.json())
      .catch(() => []),
    co.pre_analise_id
      ? fetch(`${A1.rest('a1_pa_documentos')}?pre_analise_id=eq.${co.pre_analise_id}&order=criado_em.desc`, h)
          .then(r => r.json())
          .catch(() => [])
      : Promise.resolve([]),
    fetch(`${A1.rest('a1_co_eventos')}?comercial_id=eq.${id}&order=criado_em.desc&limit=100`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(A1.rpc('a1_checklist_listar'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_modulo: 'COMERCIAL', p_processo: id })
    })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
  ]);
  G.atualContratos = Array.isArray(ct) ? ct : [];
  G.atualAssinaturas = [];
  carregarAssinaturas(id);
  G.atualDocs = Array.isArray(docs) ? docs : [];
  G.atualEv = Array.isArray(ev) ? ev : [];
  G.atualChecklist = Array.isArray(checklistOperacional) ? checklistOperacional : [];

  document.getElementById('dos-titulo').textContent = tituloDe(co);
  document.getElementById('dos-sub').textContent =
    `${nomeEmpr(co.empreendimento_id)}${co.unidade ? ' · un. ' + co.unidade : ''} · código ${co.codigo || co.id.slice(0, 8)}`;
  document.getElementById('dos-situacao').innerHTML =
    `<span class="sit" style="background:${esc(corSituacao(co.situacao_id))}">${esc(nomeSituacao(co.situacao_id))}</span>`;
  montarRodape();
  renderDossie();
}

function trocarAbaDossie(aba, el) {
  G.abaDossie = aba;
  document.querySelectorAll('#dos-tabs .modal-tab').forEach(b => b.classList.remove('active'));
  if (el) el.classList.add('active');
  renderDossie();
}

export function renderDossie() {
  const f = {
    proposta: dosProposta,
    origem: dosOrigem,
    contrato: dosContrato,
    documentos: dosDocumentos,
    checklist: dosChecklist,
    historico: dosHistorico,
    repasse: dosRepasse
  }[G.abaDossie];
  document.getElementById('dos-body').innerHTML = f ? f() : '';
  // A conferência dos recursos próprios tem de aparecer ao ABRIR a proposta já
  // salva, não só quando alguém digita. Ligada só ao oninput, ela ficava
  // invisível justamente para quem abre o negócio para conferir.
  if (G.abaDossie === 'proposta') {
    renderCondicoesProposta();
    conferirProposta();
  }
}

export function podeMoverComercial(co) {
  return !!co && perm('co_mover') && nivelNaSituacao(co.situacao_id) === 'editar';
}
export function montarRodape() {
  const co = G.atual;
  const acoes = document.getElementById('dos-acoes');
  acoes.innerHTML = co.repasse_case_id
    ? '<span class="sub">Repasse já criado.</span>'
    : podeMoverComercial(co)
      ? '<span class="sub">A criação de Repasse ocorre pelo selo VENDIDO da esteira.</span>'
      : '';
}
