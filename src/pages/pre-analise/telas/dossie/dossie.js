// ─── Pré-análise › Dossiê ────────────────────────────────────────────────
// A janela do processo, as abas e o rodapé de ações.
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { G } from '../../estado.js';
import { corSituacao, nomeEmpr, nomeSituacao } from '../../regras.js';
import { dosChecklist } from './checklist.js';
import { dosCredito } from './credito.js';
import { dosDados } from './dados.js';
import { dosDocumentos } from './documentos.js';
import { dosHistorico } from './historico.js';
import { dosPessoas } from './pessoas.js';
import { conferirPodeVender, dosComercial, montarBotaoVenda } from './venda.js';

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
  const pa = G.lista.find(p => p.id === id);
  if (!pa) return;
  G.atual = pa;
  G.abaDossie = 'dados';
  document
    .querySelectorAll('#dos-tabs .modal-tab')
    .forEach(b => b.classList.toggle('active', b.dataset.dt === 'dados'));
  document.getElementById('modal-dossie').classList.remove('hidden');
  document.getElementById('dos-body').innerHTML = '<div class="spinner" style="margin:2rem auto"></div>';

  const h = { headers: A1.headers() };
  const [part, cred, docs, ev, co, checklistOperacional] = await Promise.all([
    fetch(`${A1.rest('a1_pa_participantes')}?pre_analise_id=eq.${id}&select=*`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_pa_analises_credito')}?pre_analise_id=eq.${id}&order=versao.desc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_pa_documentos')}?pre_analise_id=eq.${id}&order=criado_em.desc`, h)
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_pa_eventos')}?pre_analise_id=eq.${id}&order=criado_em.desc&limit=100`, h)
      .then(r => r.json())
      .catch(() => []),
    // Sem a licenca da Venda nao se pergunta nada a ele.
    G.temComercial
      ? fetch(`${A1.rest('a1_comerciais')}?pre_analise_id=eq.${id}&select=*`, h)
          .then(r => r.json())
          .catch(() => [])
      : Promise.resolve([]),
    fetch(A1.rpc('a1_checklist_listar'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_modulo: 'PRE_ANALISE', p_processo: id })
    })
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
  ]);
  G.atualPart = Array.isArray(part) ? part : [];
  G.atualCred = Array.isArray(cred) ? cred : [];
  G.atualDocs = Array.isArray(docs) ? docs : [];
  G.atualEv = Array.isArray(ev) ? ev : [];
  G.atualCo = (Array.isArray(co) && co[0]) || null;
  G.atualChecklist = Array.isArray(checklistOperacional) ? checklistOperacional : [];

  const faltam = G.atualPart.map(p => p.pessoa_id).filter(pid => pid && !G.pessoas[pid]);
  if (faltam.length) {
    const pes = await fetch(`${A1.rest('a1_pa_pessoas')}?id=in.(${faltam.join(',')})&select=*`, h)
      .then(r => r.json())
      .catch(() => []);
    (Array.isArray(pes) ? pes : []).forEach(p => {
      G.pessoas[p.id] = p;
    });
  }

  const t = G.titulares[id];
  document.getElementById('dos-titulo').textContent = t ? t.nome : 'Pré-análise sem titular';
  document.getElementById('dos-sub').textContent =
    `${nomeEmpr(pa.empreendimento_id)}${pa.unidade ? ' · un. ' + pa.unidade : ''} · código ${pa.codigo || pa.id.slice(0, 8)}`;
  document.getElementById('dos-situacao').innerHTML =
    `<span class="sit" style="background:${esc(corSituacao(pa.situacao_id))}">${esc(nomeSituacao(pa.situacao_id))}</span>`;
  montarRodapeDossie();
  renderDossie();
  // Depois de desenhar: o veredito do banco só muda o botão e a aba Venda, e
  // esperar por ele deixaria o dossiê em branco por uma requisição inteira.
  await conferirPodeVender();
  montarRodapeDossie();
  if (G.abaDossie === 'comercial') renderDossie();
}

export function trocarAbaDossie(aba, el) {
  G.abaDossie = aba;
  document.querySelectorAll('#dos-tabs .modal-tab').forEach(b => b.classList.remove('active'));
  if (el) el.classList.add('active');
  renderDossie();
}

export function renderDossie() {
  const f = {
    dados: dosDados,
    pessoas: dosPessoas,
    credito: dosCredito,
    documentos: dosDocumentos,
    checklist: dosChecklist,
    historico: dosHistorico,
    comercial: dosComercial
  }[G.abaDossie];
  document.getElementById('dos-body').innerHTML = f ? f() : '';
}

// ─── rodapé: ações e transições possíveis ────────────────────────────────────
export function montarRodapeDossie() {
  // A mudança de etapa continua no quadro. O seletor no rodapé foi removido:
  // duas portas para a mesma ação confundiam o fluxo e permitiam tentar mover
  // fora do contexto visual da esteira.
  montarBotaoVenda();
}
