// ─── Repasse › Listagem ──────────────────────────────────────────────────
// /repasse/listagem: a tabela, a seleção em lote e a planilha.
import { acoes } from '../../../shared/ui/acoes.js';
import { campoCsv } from '../../../shared/utils/csv.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { daysSince, fmtBRL, fmtCpf, gravarEmLotes, stageMap, toast } from '../base.js';
import { populateFilterOptions } from '../dados.js';
import { G } from '../estado.js';
import { loadEmpresas } from './cadastros/correspondentes.js';
import { loadEmpreendimentos } from './cadastros/empreendimentos.js';
import { caseRepasseValue, caseUnitValue, renderDashboard } from './dashboard.js';
import { motivoDoArquivar } from './processo/processo.js';
import { _coordenadorDoCorretor } from './processo/vinculos.js';
import { filteredCases, quadroVisivel, renderKanban } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  exportarPlanilha,
  toggleRowSel
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  bulkArquivar: () => bulkArquivar(),
  bulkVincCorr: () => bulkVincCorr(),
  bulkVincEmpr: () => bulkVincEmpr(),
  clearSelection: () => clearSelection(),
  exportarPlanilha: () => exportarPlanilha(),
  toggleDupView: () => toggleDupView(),
  toggleRowSel: el => toggleRowSel(el.dataset.id, el),
  toggleSelectAll: el => toggleSelectAll(el)
});

// ─── List view ────────────────────────────────────────────────────────────────
// ── Seleção e vinculação em lote (listagem) ──────────────────────────────────
function toggleRowSel(id, el) {
  ensureVincLists();
  if (!G.selCases) G.selCases = new Set();
  if (el.checked) G.selCases.add(id);
  else G.selCases.delete(id);
  updateBulkBar();
}
function toggleSelectAll(el) {
  ensureVincLists();
  if (!G.selCases) G.selCases = new Set();
  document.querySelectorAll('#cases-tbody .row-chk').forEach(cb => {
    cb.checked = el.checked;
    if (el.checked) G.selCases.add(cb.value);
    else G.selCases.delete(cb.value);
  });
  updateBulkBar();
}
function clearSelection() {
  G.selCases = new Set();
  document.querySelectorAll('#cases-tbody .row-chk').forEach(cb => (cb.checked = false));
  const ca = document.getElementById('chk-all');
  if (ca) ca.checked = false;
  updateBulkBar();
}
function updateBulkBar() {
  const n = G.selCases ? G.selCases.size : 0;
  const bar = document.getElementById('bulk-bar');
  if (bar) bar.style.display = n ? 'flex' : 'none';
  const bc = document.getElementById('bulk-count');
  if (bc) bc.textContent = `${n} selecionado${n !== 1 ? 's' : ''}`;
}
function populateBulkSelects() {
  const be = document.getElementById('bulk-empr');
  if (be)
    be.innerHTML =
      '<option value="">Vincular empreendimento...</option>' +
      (G.empreendimentos || []).map(d => `<option value="${esc(d.name)}">${esc(d.name)}</option>`).join('');
  const bc = document.getElementById('bulk-corr');
  if (bc)
    bc.innerHTML =
      '<option value="">Vincular correspondente...</option>' +
      (Array.isArray(G.empresas) ? G.empresas : [])
        .filter(e => e.is_active !== false)
        .map(e => `<option value="${esc(e.name)}">${esc(e.name)}</option>`)
        .join('');
  const bcw = document.getElementById('bulk-corr-wrap');
  if (bcw && G.isCorrTenant) bcw.style.display = 'none';
}
async function ensureVincLists() {
  if (!G.emprLoaded) {
    try {
      await loadEmpreendimentos();
    } catch {}
  }
  if (!G.empresasLoaded) {
    try {
      await loadEmpresas();
    } catch {}
  }
  populateBulkSelects();
}
async function bulkPatch(patch) {
  const ids = [...(G.selCases || [])];
  if (!ids.length) return false;
  const { gravados, recusa } = await gravarEmLotes(ids, patch);
  for (const c of G.cases) {
    if (gravados.has(c.id)) Object.assign(c, patch);
  }
  clearSelection();
  renderList();
  renderKanban();
  renderDashboard();
  populateFilterOptions();
  // Antes a recusa sumia aqui, e a tela dizia "vinculado" sem ter gravado nada.
  if (recusa)
    toast(
      gravados.size
        ? `Só ${gravados.size} de ${ids.length} processos foram atualizados. Atualize a página e tente de novo.`
        : 'O banco recusou a alteração. Nada foi mudado.',
      'error'
    );
  return !recusa;
}
async function bulkVincEmpr() {
  const v = document.getElementById('bulk-empr').value;
  if (!v) {
    toast('Escolha um empreendimento', 'error');
    return;
  }
  if (await bulkPatch({ development: v })) toast('Empreendimento vinculado', 'success');
}
async function bulkVincCorr() {
  const v = document.getElementById('bulk-corr').value;
  if (!v) {
    toast('Escolha um correspondente', 'error');
    return;
  }
  if (await bulkPatch({ partner_name: v })) toast('Correspondente vinculado', 'success');
}
function toggleDupView() {
  G.dupOnly = !G.dupOnly;
  const b = document.getElementById('btn-dup');
  if (b) {
    b.classList.toggle('btn-primary', G.dupOnly);
    b.classList.toggle('btn-ghost', !G.dupOnly);
    b.textContent = G.dupOnly ? 'Ver todos' : 'CPFs duplicados';
  }
  clearSelection();
  renderList();
}
async function bulkArquivar() {
  // Era bulkDelete: DELETE em lote, atrás de um confirm de uma linha, sem
  // auditoria e sem volta. O mesmo defeito do "Arquivar", só que em escala —
  // um clique podia destruir dezenas de processos de uma vez.
  const ids = [...(G.selCases || [])];
  if (!ids.length) {
    toast('Selecione ao menos um processo', 'error');
    return;
  }
  if (
    !confirm(
      `Arquivar ${ids.length} processo(s)?\n\n` +
        `Eles saem do quadro e da listagem, mas NÃO SÃO APAGADOS: continuam no banco ` +
        `e podem ser trazidos de volta pelo botão Arquivados (desarquivar).\n\n` +
        `Para apagar de verdade, com registro de quem apagou, use ` +
        `Configurações › Exclusão definitiva — um processo por vez, de propósito.`
    )
  )
    return;
  const { gravados, recusa } = await gravarEmLotes(ids, { archived: true });
  if (!gravados.size) {
    toast(await motivoDoArquivar(recusa && recusa.res), 'error');
    return;
  }
  G.cases = G.cases.filter(c => !gravados.has(c.id));
  clearSelection();
  renderList();
  renderKanban();
  renderDashboard();
  populateFilterOptions();
  if (recusa)
    toast(`Só ${gravados.size} de ${ids.length} foram arquivados. Tente de novo com o restante.`, 'error');
  else toast(`${ids.length} processo(s) arquivado(s).`, 'success');
}

export function renderList() {
  if (!quadroVisivel('listagem')) {
    G._listaSuja = true;
    return;
  }
  G._listaSuja = false;
  const stageF = document.getElementById('tbl-stage-filter')?.value || '';
  const sm = stageMap();
  let filtered = filteredCases().filter(c => !stageF || c.stage_id === stageF);
  if (G.dupOnly) {
    const _n = x => String(x || '').replace(/\D/g, '');
    const _cnt = {};
    for (const c of G.cases) {
      const k = _n(c.client_cpf);
      if (k) _cnt[k] = (_cnt[k] || 0) + 1;
    }
    filtered = filtered
      .filter(c => {
        const k = _n(c.client_cpf);
        return k && _cnt[k] > 1;
      })
      .sort((a, b) => _n(a.client_cpf).localeCompare(_n(b.client_cpf)));
  }
  document.getElementById('tbl-count').textContent =
    `${filtered.length} repasse${filtered.length !== 1 ? 's' : ''}`;
  document.getElementById('cases-tbody').innerHTML =
    filtered
      .map(c => {
        const stage = sm[c.stage_id],
          days = daysSince(c.stage_entered_at);
        const dc = days > 14 ? 'var(--red)' : days > 7 ? 'var(--amber)' : 'var(--t3)';
        const entSt = c.payload?.entrevista_status || 'pendente';
        const pillCls =
          {
            pendente: 'pill-espera',
            agendado: 'pill-analise',
            aprovado: 'pill-aprovado',
            reprovado: 'pill-reprovado'
          }[entSt] || 'pill-espera';
        return `<tr>
      <td style="text-align:center"><input type="checkbox" class="row-chk" value="${c.id}" ${G.selCases && G.selCases.has(c.id) ? 'checked' : ''} data-acao="toggleRowSel" data-id="${esc(c.id)}"></td>
      <td><span class="tbl-name">${esc(c.client_name)}</span>${c.is_new ? '<span class="badge-novo" style="margin-left:.4rem">NOVO</span>' : ''}</td>
      <td><span class="tbl-cpf">${fmtCpf(c.client_cpf || '')}</span></td>
      <td>${esc(c.development || '—')}${c.unit ? ` <span style="color:var(--t3)">Un ${esc(c.unit)}</span>` : ''}</td>
      <td>${stage ? `<span class="tbl-stage-dot" style="background:${cor(stage.color)}"></span>${esc(stage.name)}` : '—'}</td>
      <td>${esc(c.partner_name || '—')}</td>
      <td>${c.contract_value ? fmtBRL(c.contract_value) : '—'}</td>
      <td><span class="status-pill ${pillCls}">${esc(entSt)}</span></td>
      <td><span style="font-size:.7rem;font-family:'DM Mono',monospace;color:${dc}">${days}d</span></td>
      <td><button class="btn btn-ghost btn-xs" data-acao="openCard" data-id="${esc(c.id)}">Abrir</button></td>
    </tr>`;
      })
      .join('') ||
    `<tr><td colspan="10" style="text-align:center;color:var(--t3);padding:2rem">Nenhum repasse encontrado.</td></tr>`;
}
// ─── Relatório em planilha ────────────────────────────────────────────────────
// Exporta exatamente o que os filtros estão mostrando. CSV com ponto e vírgula
// e BOM, que é o que o Excel em português abre direto, sem assistente de
// importação e sem quebrar acentos.
function dataBR(d) {
  if (!d) return '';
  const x = new Date(d);
  return isNaN(x) ? '' : x.toLocaleDateString('pt-BR');
}
function numeroBR(v) {
  const n = Number(v);
  return v === null || v === undefined || v === '' || isNaN(n) ? '' : n.toFixed(2).replace('.', ',');
}

function exportarPlanilha() {
  const linhas = filteredCases();
  if (!linhas.length) {
    toast('Nenhum processo nos filtros atuais para exportar.', 'info');
    return;
  }
  const sm = stageMap();

  const colunas = [
    ['ID', c => c.id],
    ['Cliente', c => c.client_name],
    ['CPF', c => c.client_cpf],
    ['Telefone', c => c.client_phone],
    ['E-mail', c => c.client_email],
    ['Empreendimento', c => c.development],
    ['Bloco', c => c.block],
    ['Unidade', c => c.unit],
    ['Etapa', c => (sm[c.stage_id] || {}).name || c.stage_name],
    ['Dias na etapa', c => daysSince(c.stage_entered_at)],
    ['Regional', c => (c.payload || {}).regional],
    ['Convênio', c => (c.payload || {}).convenio],
    ['Agência', c => (c.payload || {}).agencia],
    ['Coordenador', c => _coordenadorDoCorretor(c.broker_name)],
    ['Modalidade', c => (c.payload || {}).modalidade],
    ['Data da Venda', c => dataBR((c.payload || {}).data_venda)],
    ['Estado', c => (c.payload || {}).estado],
    ['Cidade', c => (c.payload || {}).cidade],
    ['Correspondente', c => c.partner_name],
    ['Usuário Correspondente', c => (c.payload || {}).usuario_correspondente],
    ['Imobiliária', c => c.real_estate_name],
    ['Corretor', c => c.broker_name],
    ['Analista', c => c.manager_name],
    ['Entrevista', c => (c.payload || {}).entrevista_status || 'pendente'],
    ['Valor do contrato', c => numeroBR(caseUnitValue(c))],
    ['Valor de repasse', c => numeroBR(caseRepasseValue(c))],
    ['Data de assinatura', c => dataBR(((c.payload || {}).valores || {}).data_assinatura)],
    ['Previsão de repasse', c => dataBR(((c.payload || {}).valores || {}).data_previsao_repasse)],
    ['Venc. avaliação', c => dataBR(c.evaluation_expiry)],
    ['Criado em', c => dataBR(c.created_at)],
    ['Observações', c => c.observations]
  ];

  const corpo = [
    colunas.map(x => campoCsv(x[0])).join(';'),
    ...linhas.map(c =>
      colunas
        .map(x => {
          try {
            return campoCsv(x[1](c));
          } catch {
            return '';
          }
        })
        .join(';')
    )
  ].join('\r\n');

  const hoje = new Date();
  const carimbo = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
  const blob = new Blob(['\uFEFF' + corpo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `processos-${carimbo}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  const total = G.cases.length;
  toast(
    `Relatório gerado com ${linhas.length} processo(s)` +
      (linhas.length !== total ? ` (de ${total}, conforme os filtros).` : '.'),
    'success'
  );
}
