// ─── Repasse › Carga e filtros ───────────────────────────────────────────
// O que vem do banco ao abrir e as opções dos filtros.
import { A1 } from '../../shared/api/config.js';
import { lerParceiros } from '../../shared/api/parceiros.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { gravarEmLotes } from './base.js';
import { G } from './estado.js';
import { aplicarBotaoNovoRepasse, hasPerm } from './regras.js';
import { avisarCargaIncompleta } from './telas/dashboard.js';
import { pintarContadorFiltros } from './telas/filtros.js';
import { renderList } from './telas/listagem.js';
import {
  _agenciaNames,
  _ativos,
  _convenioNames,
  _coordenadorNames,
  _modalidadeNames,
  _opcoesFiltro
} from './telas/processo/vinculos.js';
import { renderKanban } from './telas/quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  clearFilters
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  clearFilters: () => clearFilters()
});

export function applyPartnerRestrictions() {
  if (G.user.role !== 'partner') return;

  // Ocultar link de configurações
  const cfgLink = document.getElementById('link-config');
  if (cfgLink) cfgLink.style.display = 'none';
  // Ocultar links de workflow (dentro de configurações)
  ['link-wf', 'link-wf-groups'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  // Ocultar tab de Registro (partner nao acessa registro)
  const regGroup = document.getElementById('tab-registro-group');
  if (regGroup) regGroup.style.display = 'none';

  // Reaplicado aqui porque as permissões podem ter mudado durante a carga
  // (o cartão do correspondente fixo, por exemplo, mexe em G.user).
  aplicarBotaoNovoRepasse();

  // Idem: a chave por módulo, não a global aposentada.
  if (!hasPerm('ver_dashboard_repasse')) {
    const dashLink = document.getElementById('link-dashboard');
    if (dashLink) dashLink.style.display = 'none';
  }
}

// ─── Data ─────────────────────────────────────────────────────────────────────
// A leitura separada do uso: a abertura dispara a busca enquanto ainda prepara a
// tela, e loadData() só mexe no estado e no DOM quando tudo está pronto.
export function buscarDados() {
  return Promise.all([
    fetch(`${A1.rest('a1_stages')}?module_key=eq.repasse&order=position.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    A1.buscarTudo(
      `${A1.rest('a1_cases')}?module_key=eq.repasse&archived=eq.${G.verArquivados ? 'true' : 'false'}&order=created_at.desc&select=id,tenant_id,module_key,stage_id,stage_name,stage_entered_at,client_name,client_cpf,client_email,client_phone,development,block,unit,region,contract_value,evaluation_expiry,assigned_user_id,partner_name,broker_name,broker_phone,real_estate_name,manager_name,empresa_id,correspondente_id,analista_id,payload,observations,is_new,new_at,manual_override,archived,created_at,updated_at`
    ).catch(() => ({ linhas: [], total: 0, completo: false, erro: 'falha de rede' })),
    fetch(`${A1.rest('a1_stage_edges')}?select=from_id,to_id`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_config')}?key=in.(regionais,commission,wf_lock_repasse)&select=key,value`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .catch(() => []),
    // OITO consultas a a1_partners viraram UMA. Elas diferiam só pelo `type`, e o
    // navegador abre no máximo seis conexões por servidor: as duas últimas
    // ficavam esperando na fila as outras terminarem, atrasando a tela toda por
    // nada. Uma leitura só, agrupada por tipo aqui embaixo, é o mesmo dado com
    // um sétimo das idas ao servidor — e a1_partners é tabela pequena, de
    // dezenas de linhas, não de dezenas de milhares.
    lerParceiros(
      'type=in.(analista,corretor,convenio,agencia,coordenador,modalidade,imobiliaria,cca)&order=name.asc',
      'id,name,type,is_active,empresa_id,extra'
    ),
    // Empreendimentos e empresas correspondentes fecham os filtros. Imobiliária e
    // correspondente vêm na leitura de parceiros acima — sem elas, cadastro
    // recém-criado não aparecia para filtrar até existir processo usando ele.
    fetch(`${A1.rest('a1_developments')}?select=name&order=name.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_corr_empresas')}?select=name,is_active&order=name.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => [])
  ]);
}
// Quem alterna entre duas abas do navegador voltava para cá várias vezes por
// minuto, e cada volta relia a carteira inteira. Dado de menos de 30 s serve.
export const VOLTA_RECENTE_MS = 30_000;
export let carregadoEm = 0;

export async function loadData(dados = buscarDados()) {
  const [stages, casosRes, edgeRows, cfgRows, parceirosRows, emprRows, empresasRows] = await dados;
  // Leitura recusada não conta: a próxima volta tenta de novo.
  if (casosRes && !casosRes.erro) carregadoEm = Date.now();
  G.stages = stages;
  // buscarTudo devolve as linhas mais o que o banco disse existir. O resto de
  // loadData trabalha com a lista, então ela vira "cases" aqui mesmo.
  const cases = Array.isArray(casosRes && casosRes.linhas)
    ? casosRes.linhas
    : Array.isArray(casosRes)
      ? casosRes
      : [];
  G.cases = cases;
  G.casosTotal = casosRes && casosRes.total != null ? casosRes.total : cases.length;
  G.casosCompleto = !casosRes || casosRes.completo !== false;
  avisarCargaIncompleta(casosRes && casosRes.erro);
  // A leitura única de parceiros, separada por tipo aqui. A ordem por nome veio
  // do banco, então cada fatia já sai ordenada.
  const _parc = Array.isArray(parceirosRows) ? parceirosRows : [];
  const _porTipo = t => _parc.filter(x => x && x.type === t);
  const _analistas = _porTipo('analista');
  if (_analistas.length) G.analistas = _analistas; // popula o filtro de Analista
  G.corretores = _porTipo('corretor');
  G.convenios = _porTipo('convenio');
  G.agencias = _porTipo('agencia');
  G.coordenadores = _porTipo('coordenador');
  G.modalidades = _porTipo('modalidade');
  G.imobsFiltro = _porTipo('imobiliaria');
  G.ccasFiltro = _porTipo('cca');
  G.emprFiltro = Array.isArray(emprRows) ? emprRows : [];
  G.empresasFiltro = Array.isArray(empresasRows) ? empresasRows : [];
  // Garante que TODO processo apareça no pipeline: processos com etapa inválida
  // (stage_id nulo ou apontando para etapa inexistente) são movidos para a etapa
  // inicial. Não-destrutivo: só afeta quem não estava em nenhuma etapa válida.
  {
    const _sm = {};
    for (const s of stages) _sm[s.id] = s;
    const _init = stages.find(s => s.is_initial) || stages[0];
    if (_init) {
      const _orphans = cases.filter(c => !_sm[c.stage_id]);
      for (const c of _orphans) {
        c.stage_id = _init.id;
        c.stage_name = _init.name;
      }
      if (_orphans.length) {
        const _ids = _orphans.map(c => c.id).filter(Boolean);
        gravarEmLotes(_ids, { stage_id: _init.id, stage_name: _init.name });
      }
    }
  }
  G.edges = {};
  for (const e of edgeRows) {
    if (!G.edges[e.from_id]) G.edges[e.from_id] = [];
    G.edges[e.from_id].push(e.to_id);
  }
  // Regionais + comissão vêm juntas de a1_config (uma única request no Promise.all acima).
  const _cfg = {};
  if (Array.isArray(cfgRows)) for (const r of cfgRows) _cfg[r.key] = r.value;
  try {
    const v = JSON.parse(_cfg.regionais || '[]');
    G.regionais = Array.isArray(v) ? v : [];
  } catch {
    G.regionais = [];
  }
  G.wfLock = String(_cfg.wf_lock_repasse) === 'true';
  {
    const _sm = {};
    for (const s of stages) _sm[s.id] = s;
    const _extra = new Set();
    for (const c of cases) {
      const r = (c.payload && c.payload.regional) || _sm[c.stage_id]?.group_key;
      if (r && !G.regionais.includes(r)) _extra.add(r);
    }
    G.groups = [...G.regionais, ..._extra];
  }
  try {
    G.commission = JSON.parse(_cfg.commission || 'null');
  } catch {
    G.commission = null;
  }
  populateFilterOptions();
}

// A reconstrução das opções passa por A1.manterSelecoes: sem isso, toda carga
// (a volta para a aba, o salvar de um processo) devolvia os filtros para o vazio.
export function populateFilterOptions() {
  return A1.manterSelecoes(_populateFilterOptions);
}
function _populateFilterOptions() {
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
  document.getElementById('dl-developments').innerHTML = emprs
    .map(e => `<option value="${esc(e)}">`)
    .join('');
  document.getElementById('dl-partners').innerHTML = partners.map(p => `<option value="${esc(p)}">`).join('');
  const analistaNomes = _opcoesFiltro(
    _ativos(G.analistas),
    G.cases.map(c => c.manager_name)
  );
  document.getElementById('f-empr').innerHTML =
    '<option value="">Empreendimento</option>' +
    emprs.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
  document.getElementById('f-parceiro').innerHTML =
    '<option value="">Correspondente</option>' +
    partners.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
  document.getElementById('f-re').innerHTML =
    '<option value="">Imobiliária</option>' +
    res.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('');
  document.getElementById('f-analista').innerHTML =
    '<option value="">Analista</option>' +
    analistaNomes.map(a => `<option value="${esc(a)}">${esc(a)}</option>`).join('');
  const corretores = _opcoesFiltro(
    _ativos(G.corretores),
    G.cases.map(c => c.broker_name)
  );
  const _fc = document.getElementById('f-corretor');
  if (_fc)
    _fc.innerHTML =
      '<option value="">Corretor</option>' +
      corretores.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  const _fcv = document.getElementById('f-convenio');
  if (_fcv) {
    const conv = [
      ...new Set([..._convenioNames(), ...G.cases.map(c => c.payload && c.payload.convenio).filter(Boolean)])
    ].sort();
    _fcv.innerHTML =
      '<option value="">Convênio</option>' +
      conv.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }
  const _fmo = document.getElementById('f-modalidade');
  if (_fmo) {
    const mods = [
      ...new Set([
        ..._modalidadeNames(),
        ...G.cases.map(c => c.payload && c.payload.modalidade).filter(Boolean)
      ])
    ].sort();
    _fmo.innerHTML =
      '<option value="">Modalidade</option>' +
      mods.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }
  const _fkd = document.getElementById('f-coordenador');
  if (_fkd) {
    const kds = _coordenadorNames().slice().sort();
    _fkd.innerHTML =
      '<option value="">Coordenador</option>' +
      kds.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }
  const _fag = document.getElementById('f-agencia');
  if (_fag) {
    const ags = [
      ...new Set([..._agenciaNames(), ...G.cases.map(c => c.payload && c.payload.agencia).filter(Boolean)])
    ].sort();
    _fag.innerHTML =
      '<option value="">Agência</option>' +
      ags.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  }
  const usuariosCorr = _opcoesFiltro(
    _ativos(G.ccasFiltro),
    G.cases.map(c => c.payload && c.payload.usuario_correspondente)
  );
  const _fu = document.getElementById('f-usuario');
  if (_fu)
    _fu.innerHTML =
      '<option value="">Usuário Correspondente</option>' +
      usuariosCorr.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
  document.getElementById('tbl-stage-filter').innerHTML =
    '<option value="">Todas as etapas</option>' +
    G.stages.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join('');
}

function clearFilters() {
  G.filters = {
    search: '',
    empr: '',
    parceiro: '',
    re: '',
    analista: '',
    corretor: '',
    convenio: '',
    agencia: '',
    coordenador: '',
    modalidade: '',
    entrevista: '',
    usuario: ''
  };
  [
    'f-search',
    'f-empr',
    'f-parceiro',
    'f-re',
    'f-analista',
    'f-corretor',
    'f-convenio',
    'f-agencia',
    'f-coordenador',
    'f-modalidade',
    'f-usuario',
    'f-entrevista'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  renderKanban();
  renderList();
  pintarContadorFiltros();
}
