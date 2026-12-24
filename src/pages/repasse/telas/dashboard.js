// ─── Repasse › Dashboard ─────────────────────────────────────────────────
// /repasse
import { a1PainelComercial, a1PainelPreAnalise } from '../../../modules/paineis/paineis.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import {
  A1_ORDEM_PAINEIS,
  a1DashboardsDoCliente,
  a1PodeVerDashboardModulo
} from '../../../shared/ui/modulo-shell.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { brNum, daysSince, fmtBRL, setT, stageMap } from '../base.js';
import { G, PAINEL_DO_REPASSE } from '../estado.js';
import { _souDaEquipe, etapasDoUsuario, isMeuProcesso, nivelNaEtapa, temVisaoCompleta } from '../regras.js';
import { renderAgendaCalendar } from './agenda.js';
import { pintarContadorFiltros } from './filtros.js';
import {
  _agenciaNames,
  _ativos,
  _convenioNames,
  _coordenadorDoCorretor,
  _coordenadorNames,
  _modalidadeNames,
  _opcoesFiltro
} from './processo/vinculos.js';
import { stageDays } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  clearDashFilters,
  dashCases,
  renderDashboard
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  applyDashFilter: () => applyDashFilter(),
  clearDashFilters: () => clearDashFilters(),
  trocarPainel: el => trocarPainel(el.dataset.qual)
});

// ─── Seletor de painel do Dashboard ──────────────────────────────────────────
// O Dashboard sempre foi o do Repasse. Quando o cliente passa a ter mais de um
// módulo, ele precisa escolher qual painel está olhando.
//
// A ordem NÃO é a da barra de abas: aqui segue a jornada do negócio — a pessoa
// é pré-analisada, depois negocia, depois o repasse anda. A constante vem de
// src/shared/ui/modulo-shell.js para não haver duas listas discordando.
//
// Com um módulo só, o seletor não aparece. É o caso de todos os clientes de
// hoje, e é proposital: um seletor de uma opção só é ruído, e o Dashboard
// continua exatamente o que sempre foi.
const PAINEL_ROTULO = { PRE_ANALISE: 'Pré-análise', COMERCIAL: 'Venda', repasse: 'Repasse' };
const PAINEL_CHAVE_MEM = 'a1_painel_dash';

export async function montarSeletorPainel() {
  const caixa = document.getElementById('seletor-painel');
  const botoes = document.getElementById('seletor-painel-botoes');
  if (!caixa || !botoes || typeof A1_ORDEM_PAINEIS === 'undefined') return;

  // Licença e permissão são duas barreiras diferentes. A anterior só escondia
  // botões; esta lista é a fonte única para o seletor e para trocarPainel().
  const licencas = await a1DashboardsDoCliente();
  const disponiveis = A1_ORDEM_PAINEIS.filter(m => a1PodeVerDashboardModulo(G.user, m, licencas));
  G.dashboardsPermitidos = disponiveis;
  G.permiteDashboard = disponiveis.length > 0;

  if (!disponiveis.length) {
    caixa.style.display = 'none';
    document.getElementById('painel-repasse')?.style &&
      (document.getElementById('painel-repasse').style.display = 'none');
    const modulo = document.getElementById('painel-modulo');
    if (modulo) {
      modulo.style.display = '';
      modulo.innerHTML =
        '<div class="empty-state">Seu perfil não tem acesso a nenhum dashboard licenciado.</div>';
    }
    return;
  }

  if (PAINEL_DO_REPASSE) {
    caixa.style.display = 'none';
    if (disponiveis.includes('repasse')) {
      trocarPainel('repasse');
      return;
    }
    const rep = document.getElementById('painel-repasse');
    if (rep) rep.style.display = 'none';
    const modulo = document.getElementById('painel-modulo');
    if (modulo) {
      modulo.style.display = '';
      modulo.innerHTML = '<div class="empty-state">Seu perfil não tem acesso ao dashboard do Repasse.</div>';
    }
    return;
  }

  let escolhido = new URLSearchParams(location.search).get('painel') || 'repasse';
  try {
    const g = sessionStorage.getItem(PAINEL_CHAVE_MEM);
    if (!new URLSearchParams(location.search).get('painel') && g && disponiveis.includes(g)) escolhido = g;
  } catch {}
  if (!disponiveis.includes(escolhido)) escolhido = disponiveis[0];

  if (disponiveis.length < 2) {
    caixa.style.display = 'none';
    trocarPainel(escolhido);
    return;
  }

  botoes.innerHTML = disponiveis
    .map(
      m =>
        `<button type="button" data-painel="${esc(m)}" data-acao="trocarPainel" data-qual="${esc(m)}"
       style="border:none;background:none;padding:.45rem .95rem;font-size:.78rem;font-weight:700;color:var(--t3);cursor:pointer;font-family:inherit">${esc(PAINEL_ROTULO[m] || m)}</button>`
    )
    .join('');
  caixa.style.display = '';
  trocarPainel(escolhido);
}

function trocarPainel(qual) {
  if (!Array.isArray(G.dashboardsPermitidos) || !G.dashboardsPermitidos.includes(qual)) return;
  try {
    sessionStorage.setItem(PAINEL_CHAVE_MEM, qual);
  } catch {}
  document.querySelectorAll('#seletor-painel-botoes button').forEach(b => {
    const on = b.dataset.painel === qual;
    b.style.background = on ? 'var(--violet, #0E8C7F)' : 'none';
    b.style.color = on ? '#fff' : 'var(--t3)';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  const repasse = document.getElementById('painel-repasse');
  const modulo = document.getElementById('painel-modulo');
  if (!repasse || !modulo) return;
  if (qual === 'repasse') {
    repasse.style.display = '';
    modulo.style.display = 'none';
    modulo.innerHTML = '';
    return;
  }
  repasse.style.display = 'none';
  modulo.style.display = '';
  if (qual === 'PRE_ANALISE') a1PainelPreAnalise(modulo);
  if (qual === 'COMERCIAL') a1PainelComercial(modulo);
}

// ─── Dashboard filters ────────────────────────────────────────────────────────
function dashCases() {
  const {
    regional,
    empr,
    parceiro,
    re,
    analista,
    corretor,
    convenio,
    agencia,
    coordenador,
    modalidade,
    search
  } = G.dashFilters;
  const sm = stageMap();
  const _etDash = etapasDoUsuario();
  return G.cases.filter(c => {
    // O painel segue o mesmo recorte do quadro: parceiro vê a própria empresa,
    // e sem visão completa vê apenas as próprias operações.
    if (G.user.role === 'partner') {
      if (G.user.empresa_name && c.partner_name !== G.user.empresa_name) return false;
    }
    if (!temVisaoCompleta() && !isMeuProcesso(c)) return false;
    if (_etDash && !nivelNaEtapa(c.stage_id)) return false;
    if (regional) {
      const _r = (c.payload && c.payload.regional) || sm[c.stage_id]?.group_key || '';
      if (_r !== regional) return false;
    }
    if (empr && c.development !== empr) return false;
    if (parceiro && c.partner_name !== parceiro) return false;
    if (re && c.real_estate_name !== re) return false;
    if (analista && c.manager_name !== analista) return false;
    if (corretor && c.broker_name !== corretor) return false;
    if (convenio && (c.payload && c.payload.convenio) !== convenio) return false;
    if (agencia && (c.payload && c.payload.agencia) !== agencia) return false;
    if (coordenador && !_souDaEquipe(c, coordenador)) return false;
    if (modalidade && (c.payload && c.payload.modalidade) !== modalidade) return false;
    if (search && !A1.casaBusca([c.client_name, c.client_cpf, c.development], search)) return false;
    return true;
  });
}

// A reconstrução das opções passa por A1.manterSelecoes: sem isso, toda carga
// (a volta para a aba, o salvar de um processo) devolvia os filtros para o vazio.
function populateDashFilters() {
  return A1.manterSelecoes(_populateDashFilters);
}
function _populateDashFilters() {
  const emprs = _opcoesFiltro(
    (G.emprFiltro || []).map(e => e.name),
    G.cases.map(c => c.development)
  );
  const partners = _opcoesFiltro(
    _ativos(G.empresasFiltro),
    G.cases.map(c => c.partner_name)
  );
  const res = _opcoesFiltro(
    _ativos(G.imobsFiltro),
    G.cases.map(c => c.real_estate_name)
  );
  const df = G.dashFilters;
  const sel = (id, placeholder, opts, cur) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.innerHTML =
      `<option value="">${placeholder}</option>` +
      opts.map(o => `<option value="${esc(o)}"${o === cur ? ' selected' : ''}>${esc(o)}</option>`).join('');
  };
  const analistas = _opcoesFiltro(
    _ativos(G.analistas),
    G.cases.map(c => c.manager_name)
  );
  sel('df-regional', 'Todas as regionais', G.groups, df.regional);
  sel('df-empr', 'Empreendimento', emprs, df.empr);
  sel('df-parceiro', 'Correspondente', partners, df.parceiro);
  sel('df-re', 'Imobiliária', res, df.re);
  sel('df-analista', 'Analista', analistas, df.analista);
  sel(
    'df-corretor',
    'Corretor',
    _opcoesFiltro(
      _ativos(G.corretores),
      G.cases.map(c => c.broker_name)
    ),
    df.corretor
  );
  sel(
    'df-convenio',
    'Convênio',
    [
      ...new Set([..._convenioNames(), ...G.cases.map(c => c.payload && c.payload.convenio).filter(Boolean)])
    ].sort(),
    df.convenio
  );
  sel(
    'df-agencia',
    'Agência',
    [
      ...new Set([..._agenciaNames(), ...G.cases.map(c => c.payload && c.payload.agencia).filter(Boolean)])
    ].sort(),
    df.agencia
  );
  sel('df-coordenador', 'Coordenador', _coordenadorNames().slice().sort(), df.coordenador);
  sel(
    'df-modalidade',
    'Modalidade',
    [
      ...new Set([
        ..._modalidadeNames(),
        ...G.cases.map(c => c.payload && c.payload.modalidade).filter(Boolean)
      ])
    ].sort(),
    df.modalidade
  );
  const srch = document.getElementById('df-search');
  if (srch) srch.value = df.search;
}

function applyDashFilter() {
  G.dashFilters.regional = document.getElementById('df-regional')?.value || '';
  G.dashFilters.empr = document.getElementById('df-empr')?.value || '';
  G.dashFilters.parceiro = document.getElementById('df-parceiro')?.value || '';
  G.dashFilters.re = document.getElementById('df-re')?.value || '';
  G.dashFilters.analista = document.getElementById('df-analista')?.value || '';
  G.dashFilters.corretor = document.getElementById('df-corretor')?.value || '';
  G.dashFilters.convenio = document.getElementById('df-convenio')?.value || '';
  G.dashFilters.agencia = document.getElementById('df-agencia')?.value || '';
  G.dashFilters.coordenador = document.getElementById('df-coordenador')?.value || '';
  G.dashFilters.modalidade = document.getElementById('df-modalidade')?.value || '';
  pintarContadorFiltros();
  G.dashFilters.search = document.getElementById('df-search')?.value || '';
  renderDashboard();
}

function clearDashFilters() {
  G.dashFilters = {
    regional: '',
    empr: '',
    parceiro: '',
    re: '',
    analista: '',
    corretor: '',
    convenio: '',
    agencia: '',
    coordenador: '',
    modalidade: '',
    search: ''
  };
  [
    'df-regional',
    'df-empr',
    'df-parceiro',
    'df-re',
    'df-analista',
    'df-corretor',
    'df-convenio',
    'df-agencia',
    'df-coordenador',
    'df-modalidade',
    'df-search'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderDashboard();
  pintarContadorFiltros();
}
export function caseUnitValue(c) {
  const vr = c.payload && c.payload.valores;
  return brNum(vr && vr.valor_previsto) || Number(c.contract_value) || 0 || brNum(vr && vr.valor_contrato);
}
export function caseRepasseValue(c) {
  const vr = c.payload && c.payload.valores;
  if (vr) {
    const t = brNum(vr.valor_divida) + brNum(vr.valor_subsidio) + brNum(vr.valor_fgts);
    if (t > 0) return t;
  }
  return caseUnitValue(c);
}
export function caseIsFinal(c) {
  return !!(stageMap()[c.stage_id] && stageMap()[c.stage_id].is_final);
}
function caseIsSigned(c) {
  return !!(c.payload && c.payload.valores && c.payload.valores.data_assinatura) || caseIsFinal(c);
}
function caseSignDate(c) {
  return (
    (c.payload && c.payload.valores && c.payload.valores.data_assinatura) ||
    (caseIsFinal(c) ? c.stage_entered_at : null)
  );
}
function inThisMonth(d) {
  if (!d) return false;
  const x = new Date(d);
  if (isNaN(x)) return false;
  const n = new Date();
  return x.getMonth() === n.getMonth() && x.getFullYear() === n.getFullYear();
}
function commissionFor(base) {
  const cm = G.commission;
  if (!cm) return 0;
  if (cm.type === 'FIXED') return Number(cm.fixed_value) || 0;
  if (cm.type === 'PERCENTAGE') return (Number(base) || 0) * ((Number(cm.percentage_value) || 0) / 100);
  return 0;
}

// ─── Dashboard ────────────────────────────────────────────────────────────────
export function renderDashboard() {
  populateDashFilters();
  const cases = dashCases();
  const sm = stageMap();

  // ── Top 5 KPIs ──
  const nonFinal = cases.filter(c => !sm[c.stage_id]?.is_final);
  const final = cases.filter(c => sm[c.stage_id]?.is_final);
  const atrasados = nonFinal.filter(c => daysSince(c.stage_entered_at) > 30);
  const semParceiro = cases.filter(c => !c.partner_name && !sm[c.stage_id]?.is_final);

  setT('kpi-total', cases.length);
  setT('kpi-andamento', nonFinal.length);
  setT('kpi-concluidos', final.length);
  setT('kpi-atrasados', atrasados.length);
  // Cliente do tipo correspondente é ele mesmo o correspondente de todo processo,
  // então "sem correspondente" nunca acusaria nada. Nesse caso o KPI passa a
  // medir o que de fato falta vincular: o corretor.
  if (G.isCorrTenant) {
    const semCorretor = cases.filter(c => !c.broker_name && !sm[c.stage_id]?.is_final);
    setT('kpi-sem-parceiro', semCorretor.length);
    setT('kpi-sem-parceiro-lbl', 'Sem Corretor');
    setT('kpi-sem-parceiro-sub', 'sem corretor vinculado');
  } else {
    setT('kpi-sem-parceiro', semParceiro.length);
  }

  // ── Secondary KPIs ──
  const taxa = cases.length ? Math.round((final.length / cases.length) * 100) : 0;
  setT('kpi2-taxa', taxa + '%');

  const g = calcularGargalo(nonFinal, sm);
  if (g) {
    setT('kpi2-gargalo', g.processos);
    setT('kpi2-gargalo-sub', `${g.nome} · ${g.mediaDias}d parados`);
  } else {
    setT('kpi2-gargalo', '—');
    setT('kpi2-gargalo-sub', 'sem dados');
  }

  // Tempo médio = do início à conclusão, medido sobre os processos que chegaram
  // a uma etapa marcada como FINAL no workflow (stage_entered_at é o momento em
  // que entraram nela). Sem nenhum concluído ainda, não há o que medir.
  const _dur = final.map(c => {
    const ini = new Date(c.created_at).getTime();
    const fim = new Date(c.stage_entered_at || c.created_at).getTime();
    return fim > ini ? (fim - ini) / 86400000 : 0;
  });
  if (_dur.length) {
    setT('kpi2-tempo', Math.round(_dur.reduce((a, b) => a + b, 0) / _dur.length) + 'd');
    setT('kpi2-tempo-sub', `média de ${_dur.length} processo(s) concluído(s)`);
  } else {
    setT('kpi2-tempo', '—');
    setT('kpi2-tempo-sub', 'nenhum processo concluído ainda');
  }

  const oldest = nonFinal
    .slice()
    .sort((a, b) => new Date(a.stage_entered_at) - new Date(b.stage_entered_at))[0];
  if (oldest) {
    setT('kpi2-antigo', oldest.client_name.split(' ')[0]);
    setT('kpi2-antigo-sub', `${sm[oldest.stage_id]?.name || '—'} · ${daysSince(oldest.stage_entered_at)}d`);
  } else {
    setT('kpi2-antigo', '—');
    setT('kpi2-antigo-sub', 'sem casos ativos');
  }

  // ── Métricas financeiras (mês atual) ──
  const vgvAssinado = cases
    .filter(c => caseIsSigned(c) && inThisMonth(caseSignDate(c)))
    .reduce((s, c) => s + caseUnitValue(c), 0);
  const vgvNao = cases
    .filter(c => !caseIsSigned(c) && inThisMonth(c.created_at))
    .reduce((s, c) => s + caseUnitValue(c), 0);
  const prevRepasse = cases
    .filter(c => inThisMonth(c.payload && c.payload.valores && c.payload.valores.data_previsao_repasse))
    .reduce((s, c) => s + caseRepasseValue(c), 0);
  let comissao = 0;
  for (const c of cases) {
    const dPrev = c.payload && c.payload.valores && c.payload.valores.data_previsao_repasse;
    const concluido = caseIsFinal(c) && inThisMonth(dPrev || c.stage_entered_at);
    const previsto = !caseIsFinal(c) && inThisMonth(dPrev);
    if (concluido || previsto) comissao += commissionFor(caseRepasseValue(c));
  }
  setT('fin-vgv-assinado', fmtBRL(vgvAssinado));
  setT('fin-vgv-nao', fmtBRL(vgvNao));
  setT('fin-repasse', fmtBRL(prevRepasse));
  setT('fin-comissao', fmtBRL(comissao));

  const cutoff48 = Date.now() - 48 * 3600 * 1000;
  // "Novos" = processos parados na etapa marcada como INICIAL no workflow.
  // Se nenhuma etapa estiver marcada, cai para os criados nas ultimas 48h e o
  // rotulo avisa, para o gestor perceber que falta marcar a etapa inicial.
  const _iniIds = new Set(G.stages.filter(s => s.is_initial).map(s => s.id));
  if (_iniIds.size) {
    setT('kpi2-novos', cases.filter(c => _iniIds.has(c.stage_id)).length);
    setT('kpi2-novos-sub', 'na etapa inicial');
  } else {
    setT('kpi2-novos', cases.filter(c => new Date(c.created_at).getTime() > cutoff48).length);
    setT('kpi2-novos-sub', 'últimas 48h — marque a etapa inicial no workflow');
  }

  // ── Donut chart ──
  renderDonutChart(cases, sm);

  // ── Funil detail ──
  renderFunilDetail(cases, g && g.id);

  // ── Distribution panels ──
  renderDistList('empr-dist-list', cases.map(c => c.development).filter(Boolean), '#0E8C7F');
  renderDistList('parceiro-dist-list', cases.map(c => c.partner_name).filter(Boolean), '#3F6F9E');
  renderDistList('re-dist-list', cases.map(c => c.real_estate_name).filter(Boolean), '#0B7568');
  renderDistList(
    'coord-dist-list',
    cases.map(c => _coordenadorDoCorretor(c.broker_name)).filter(Boolean),
    '#a21caf'
  );
  renderDistList(
    'modalidade-dist-list',
    cases.map(c => c.payload && c.payload.modalidade).filter(Boolean),
    '#e11d48'
  );
  renderGargalo(nonFinal, sm);
  renderTempoEtapas(cases);
  renderAgendaCalendar();
}

// Quantos dias, em média, cada processo levou da venda até chegar na etapa em
// que está hoje. Só entra quem tem data de venda preenchida — e o rodapé diz
// quantos ficaram de fora, senão uma média baseada em três processos passaria
// por verdade geral.
function renderTempoEtapas(cases) {
  const el = document.getElementById('tempo-etapa-list');
  const sub = document.getElementById('tempo-etapa-sub');
  if (!el) return;
  const hoje = new Date();
  const porEtapa = {};
  let comData = 0,
    semData = 0;

  for (const c of cases) {
    const venda = _dataVenda(c);
    if (!venda) {
      semData++;
      continue;
    }
    comData++;
    // A referência é quando o processo entrou na etapa atual; se não houver,
    // usa hoje — para quem está parado, o número cresce, que é o que interessa.
    const marco = c.stage_entered_at ? new Date(c.stage_entered_at) : hoje;
    const dias = Math.round((marco - venda) / 86400000);
    if (!isFinite(dias) || dias < 0) continue;
    const et = c.stage_id || 'sem-etapa';
    (porEtapa[et] = porEtapa[et] || []).push(dias);
  }

  const ordem = etapasOrdenadas();
  const linhas = ordem
    .filter(s => porEtapa[s.id] && porEtapa[s.id].length)
    .map(s => {
      const v = porEtapa[s.id];
      const media = Math.round(v.reduce((a, b) => a + b, 0) / v.length);
      return { nome: s.name, cor: s.color || '#0E8C7F', media, n: v.length };
    });

  if (sub) {
    sub.textContent = comData
      ? `Média de dias entre a data da venda e a chegada na etapa. ${comData} processo${comData !== 1 ? 's' : ''} com data preenchida${semData ? `; ${semData} sem data ficaram de fora` : ''}.`
      : 'Nenhum processo tem Data da Venda preenchida ainda — preencha no cadastro para esta visão funcionar.';
  }
  if (!linhas.length) {
    el.innerHTML = '<span style="color:var(--t3);font-size:.77rem">Sem dados para calcular.</span>';
    return;
  }

  const maior = Math.max(...linhas.map(l => l.media)) || 1;
  el.innerHTML = linhas
    .map(
      (l, i) => `
    <div class="dist-row">
      <div class="dist-num">${i + 1}</div>
      <div class="dist-name" title="${esc(l.nome)}">${esc(l.nome)} <span style="color:var(--t3);font-weight:400">(${l.n})</span></div>
      <div class="dist-bar-wrap"><div class="dist-bar" style="width:${Math.round((l.media / maior) * 100)}%;background:${esc(l.cor)}"></div></div>
      <div class="dist-val">${l.media}d</div>
    </div>`
    )
    .join('');
}

// Data da venda, aceitando o que o usuário digitou e o que veio da importação.
function _dataVenda(c) {
  const bruto = c && c.payload && c.payload.data_venda;
  if (!bruto) return null;
  const d = new Date(String(bruto).length <= 10 ? bruto + 'T12:00:00' : bruto);
  return isNaN(d) ? null : d;
}

// Etapas na ordem do workflow; as sem posição vão para o fim.
function etapasOrdenadas() {
  return (Array.isArray(G.stages) ? G.stages : [])
    .slice()
    .sort((a, b) => (a.position ?? 999) - (b.position ?? 999));
}

function renderDonutChart(cases, sm) {
  const el = document.getElementById('donut-wrap');
  const total = cases.length;
  if (!total || !G.stages.length) {
    el.innerHTML = `<span style="color:var(--t3);font-size:.78rem">Sem dados para exibir</span>`;
    return;
  }
  const counts = {};
  for (const c of cases) counts[c.stage_id] = (counts[c.stage_id] || 0) + 1;
  const R = 46,
    cx = 56,
    cy = 56,
    sw = 14;
  const circ = 2 * Math.PI * R;
  let cumLen = 0;
  const segs = G.stages
    .filter(s => counts[s.id])
    .map(s => {
      const n = counts[s.id];
      const arcLen = (n / total) * circ;
      const seg = { s, n, arcLen, offset: circ - cumLen };
      cumLen += arcLen;
      return seg;
    });
  const svgArcs = segs
    .map(
      a =>
        `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${cor(a.s.color)}" stroke-width="${sw}"
      stroke-dasharray="${a.arcLen.toFixed(2)} ${(circ - a.arcLen).toFixed(2)}"
      stroke-dashoffset="${a.offset.toFixed(2)}"
      transform="rotate(-90 ${cx} ${cy})"/>`
    )
    .join('');
  const legendItems = segs
    .slice(0, 9)
    .map(a => {
      const pct = Math.round((a.n / total) * 100);
      return `<div class="donut-leg-row">
      <div class="donut-leg-dot" style="background:${cor(a.s.color)}"></div>
      <div class="donut-leg-name" title="${esc(a.s.name)}">${esc(a.s.name)}</div>
      <div class="donut-leg-val">${a.n}</div>
      <div class="donut-leg-pct">${pct}%</div>
    </div>`;
    })
    .join('');
  el.innerHTML = `
    <div class="donut-svg-wrap" style="width:112px;height:112px;flex-shrink:0">
      <svg width="112" height="112" viewBox="0 0 112 112">
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#F1F5F9" stroke-width="${sw}"/>
        ${svgArcs}
      </svg>
      <div class="donut-center">
        <div class="donut-total-val">${total}</div>
        <div class="donut-total-lbl">total</div>
      </div>
    </div>
    <div class="donut-legend">${legendItems}</div>`;
}

// O selo GARGALO marca a mesma etapa do quadro "Maior Gargalo": a que soma mais
// dias de espera. Marcava a que tinha mais processos, e as duas discordavam.
function renderFunilDetail(cases, gargaloId) {
  const el = document.getElementById('funil-detail-list');
  if (!G.stages.length) {
    el.innerHTML = `<span style="color:var(--t3);font-size:.77rem">Nenhuma etapa configurada. <a href="/${G.slug}/workflow/repasse" style="color:var(--violet)">Editar workflow</a></span>`;
    return;
  }
  const total = cases.length;
  const counts = {},
    sumDays = {};
  for (const c of cases) {
    counts[c.stage_id] = (counts[c.stage_id] || 0) + 1;
    sumDays[c.stage_id] = (sumDays[c.stage_id] || 0) + daysSince(c.stage_entered_at);
  }
  const maxN = Math.max(1, ...G.stages.map(s => counts[s.id] || 0));
  el.innerHTML = G.stages
    .map(s => {
      const n = counts[s.id] || 0;
      const pct = total ? Math.round((n / total) * 100) : 0;
      const avgD = n ? Math.round(sumDays[s.id] / n) : 0;
      const isGargalo = !s.is_final && s.id === gargaloId && n > 0;
      const isPendente = s.is_pending && n > 0 && !isGargalo;
      return `<div class="funil-row2">
      <div class="funil-name-cell">
        <div class="funil-stage-dot2" style="background:${cor(s.color)}"></div>
        <div class="funil-stage-name2" title="${esc(s.name)}">${esc(s.name)}</div>
      </div>
      <div class="funil-bar-wrap"><div class="funil-bar" style="width:${Math.round((n / maxN) * 100)}%;background:${cor(s.color)}"></div></div>
      <div class="funil-count2">${n}</div>
      <div class="funil-pct2">${pct}%</div>
      <div class="funil-time2">
        ${n ? `<span>${avgD}d</span>` : ''}
        ${isGargalo ? '<span class="badge-gargalo">Gargalo</span>' : ''}
        ${isPendente ? '<span class="badge-pendente2">Pendente</span>' : ''}
      </div>
    </div>`;
    })
    .join('');
}

function renderDistList(elId, items, color) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!items.length) {
    el.innerHTML = '<span style="color:var(--t3);font-size:.77rem">Sem dados</span>';
    return;
  }
  const counts = {};
  for (const x of items) counts[x] = (counts[x] || 0) + 1;
  const sorted = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);
  const maxN = sorted[0][1];
  el.innerHTML = sorted
    .map(
      ([name, n], i) => `
    <div class="dist-row">
      <div class="dist-num">${i + 1}</div>
      <div class="dist-name" title="${esc(name)}">${esc(name)}</div>
      <div class="dist-bar-wrap"><div class="dist-bar" style="width:${Math.round((n / maxN) * 100)}%;background:${color}"></div></div>
      <div class="dist-val">${n}</div>
    </div>`
    )
    .join('');
}

// Quando a leitura não trouxe tudo, é obrigação dizer. Um painel com número
// errado e cara de certo é pior do que um painel que assume a falha.
export function avisarCargaIncompleta(motivo) {
  const id = 'aviso-carga-incompleta';
  let el = document.getElementById(id);
  if (G.casosCompleto) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = document.createElement('div');
    el.id = id;
    el.style.cssText =
      'position:fixed;left:50%;transform:translateX(-50%);top:.6rem;z-index:9000;' +
      'background:#FEF2F2;border:1px solid #FECACA;color:#991B1B;padding:.6rem .95rem;' +
      'border-radius:8px;font-size:.8rem;font-weight:600;box-shadow:0 4px 14px rgba(0,0,0,.12);max-width:92vw';
    document.body.appendChild(el);
  }
  el.textContent =
    `Atenção: carreguei ${G.cases.length} de ${G.casosTotal} processos` +
    (motivo ? ` (${motivo})` : '') +
    '. Os números desta tela estão incompletos — recarregue a página.';
}

// ─── Onde o funil realmente trava ────────────────────────────────────────────
// Contar processos por etapa não acha gargalo: a etapa inicial quase sempre é a
// mais cheia só porque tudo passa por ela, e some do radar a etapa com cinco
// processos parados há dois meses — que é onde o dinheiro está preso.
//
// O que trava é processo PARADO. Então a medida é quantidade × tempo: a soma
// dos dias que os processos estão esperando naquela etapa (dias-espera). Uma
// etapa com 40 processos de 1 dia soma 40; outra com 5 processos de 60 dias
// soma 300 — e é essa a que precisa de gente.
function calcularGargalo(processos, mapaEtapas) {
  const porEtapa = {};
  for (const c of processos) {
    const id = c.stage_id;
    if (!id) continue;
    const e = porEtapa[id] || (porEtapa[id] = { dias: [], soma: 0 });
    const d = stageDays(c);
    e.dias.push(d);
    e.soma += d;
  }
  const linhas = Object.entries(porEtapa).map(([id, e]) => ({
    id,
    nome: (mapaEtapas[id] && mapaEtapas[id].name) || '—',
    processos: e.dias.length,
    mediaDias: Math.round(e.soma / e.dias.length),
    maiorDias: Math.max(...e.dias),
    diasEspera: e.soma
  }));
  if (!linhas.length) return null;
  // Empate em dias-espera desempata pelo que está parado há mais tempo.
  linhas.sort((a, b) => b.diasEspera - a.diasEspera || b.maiorDias - a.maiorDias);
  return linhas[0];
}

// A mesma conta, para todas as etapas, alimentando o painel.
function gargaloPorEtapa(processos, mapaEtapas) {
  const porEtapa = {};
  for (const c of processos) {
    const id = c.stage_id;
    if (!id) continue;
    const e = porEtapa[id] || (porEtapa[id] = { dias: [], soma: 0 });
    const d = stageDays(c);
    e.dias.push(d);
    e.soma += d;
  }
  return Object.entries(porEtapa)
    .map(([id, e]) => ({
      id,
      nome: (mapaEtapas[id] && mapaEtapas[id].name) || '—',
      cor: (mapaEtapas[id] && mapaEtapas[id].color) || '#0E8C7F',
      processos: e.dias.length,
      mediaDias: Math.round(e.soma / e.dias.length),
      maiorDias: Math.max(...e.dias),
      diasEspera: e.soma
    }))
    .sort((a, b) => b.diasEspera - a.diasEspera);
}

function renderGargalo(processos, mapaEtapas) {
  const el = document.getElementById('gargalo-list');
  if (!el) return;
  const linhas = gargaloPorEtapa(processos, mapaEtapas);
  if (!linhas.length) {
    el.innerHTML = '<span style="color:var(--t3);font-size:.77rem">Sem processos em andamento.</span>';
    return;
  }
  const maior = linhas[0].diasEspera || 1;
  el.innerHTML = linhas
    .map(
      (l, i) => `
    <div class="dist-row">
      <div class="dist-num">${i + 1}</div>
      <div class="dist-name" title="${esc(l.nome)}">${esc(l.nome)}
        <span style="color:var(--t3);font-weight:400">${l.processos} proc. · média ${l.mediaDias}d · pior ${l.maiorDias}d</span>
      </div>
      <div class="dist-bar-wrap"><div class="dist-bar" style="width:${Math.round((l.diasEspera / maior) * 100)}%;background:${esc(l.cor)}"></div></div>
      <div class="dist-val">${l.diasEspera}</div>
    </div>`
    )
    .join('');
}
