// ─── Repasse › Novo repasse ──────────────────────────────────────────────
// O cadastro à mão.
import { A1 } from '../../../shared/api/config.js';
import { COLUNAS_IMOBILIARIA, lerParceiros } from '../../../shared/api/parceiros.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { closeModal, motivoDoErro, selOpts, toast, v } from '../base.js';
import { populateFilterOptions } from '../dados.js';
import { G } from '../estado.js';
import { podeCriarRepasse } from '../regras.js';
import { loadAnalistas } from './cadastros/analistas.js';
import { loadEmpresas, loadPartners } from './cadastros/correspondentes.js';
import { loadEmpreendimentos } from './cadastros/empreendimentos.js';
import { renderDashboard } from './dashboard.js';
import { brToNum } from './importar-pdf.js';
import { renderList } from './listagem.js';
import { gravarPayload } from './processo/fluxo.js';
import {
  _agenciaNames,
  _convenioNames,
  _coordenadorNames,
  _corretorNames,
  _modalidadeNames,
  avisoCoordenador,
  idDoVinculo
} from './processo/vinculos.js';
import { renderKanban } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  createCase,
  onNovoRepasseEmpresaChange,
  openNewCase
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  createCase: () => createCase(),
  onBlocoChange: () => onBlocoChange(),
  onEmprChange: () => onEmprChange(),
  onNovoRepasseEmpresaChange: () => onNovoRepasseEmpresaChange(),
  openNewCase: () => openNewCase(),
  setEnt: (el, ev) => setEnt(el.dataset.id, el.dataset.status, ev)
});

// ─── New case ─────────────────────────────────────────────────────────────────
export async function openNewCase() {
  // O atalho pelo console, ou o clique num botão que ainda não foi escondido.
  // A tela recusa aqui para não abrir um formulário que o banco vai rejeitar
  // depois de a pessoa preencher tudo.
  if (!podeCriarRepasse()) {
    toast('Você não tem permissão para criar repasses', 'error');
    return;
  }
  // reset form
  ['n-name', 'n-cpf', 'n-phone', 'n-email', 'n-value', 'n-broker', 'n-obs'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('n-eval').value = '';
  document.getElementById('n-block').innerHTML =
    '<option value="">Selecione primeiro o empreendimento</option>';
  document.getElementById('n-block').disabled = true;
  document.getElementById('n-unit').innerHTML = '<option value="">Selecione primeiro o bloco</option>';
  document.getElementById('n-unit').disabled = true;

  // stage select
  const stageSel = document.getElementById('n-stage');
  const initials = G.stages.filter(s => s.is_initial);
  stageSel.innerHTML =
    '<option value="">Selecione</option>' +
    (initials.length ? initials : G.stages)
      .map(s => `<option value="${s.id}">${esc(s.name)}</option>`)
      .join('');
  const regSel = document.getElementById('n-regional');
  if (regSel)
    regSel.innerHTML =
      '<option value="">— Sem regional —</option>' +
      G.groups.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('');

  // empreendimentos
  if (!G.emprLoaded) await loadEmpreendimentos();
  const devSel = document.getElementById('n-development');
  devSel.innerHTML =
    '<option value="">Selecione o empreendimento...</option>' +
    G.empreendimentos.map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');

  const isCCA = G.user.role === 'partner' && G.user.type === 'cca';

  // correspondentes (empresas)
  if (!G.empresasLoaded) await loadEmpresas();
  const partnerSel = document.getElementById('n-partner');
  // O VALOR passa a ser o id; o nome continua sendo o rótulo. Vincular por
  // texto foi o que fez três analistas da S T sumirem da própria carteira
  // quando o nome no cadastro não batia com o gravado no processo.
  partnerSel.innerHTML =
    '<option value="">Selecione...</option>' +
    G.empresas
      .filter(e => e.is_active)
      .map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`)
      .join('');
  if (isCCA && G.user.empresa_name) {
    // O seletor tem o ID no value. Atribuir o NOME deixava o seletor vazio em
    // silêncio, e o correspondente criava processo sem a própria empresa.
    const minha = G.empresas.find(e => e.name === G.user.empresa_name);
    partnerSel.value = minha ? minha.id : '';
    partnerSel.disabled = true;
  } else {
    partnerSel.disabled = false;
  }

  // imobiliárias — carrega de a1_partners type=imobiliaria
  const imobs = await lerParceiros('type=eq.imobiliaria&order=name.asc', COLUNAS_IMOBILIARIA);
  // Guarda em G.imobs, e não só numa variável local: o filtro de corretor por
  // imobiliária precisa do id, e o seletor só carrega o nome. Sem isto o filtro
  // simplesmente não acontecia no formulário de processo novo — e não acontecer
  // em silêncio é o pior jeito de falhar.
  if (Array.isArray(imobs) && (!Array.isArray(G.imobs) || !G.imobs.length)) G.imobs = imobs;
  document.getElementById('n-re').innerHTML =
    '<option value="">Selecione...</option>' +
    imobs.map(i => `<option value="${esc(i.name)}">${esc(i.name)}</option>`).join('');

  // analistas e usuarios correspondentes — filtrados por empresa selecionada
  if (!G.analistasLoaded) await loadAnalistas();
  if (!G.partnersLoaded) await loadPartners();
  {
    const us = document.getElementById('n-usuario');
    if (us)
      us.innerHTML =
        '<option value="">Selecione...</option>' +
        (Array.isArray(G.partners) ? G.partners : [])
          .map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
          .join('');
  }
  // se CCA: empresa já fixada, filtra imediatamente; caso contrário deixa vazio até selecionar empresa
  if (isCCA && G.user.empresa_name) {
    await onNovoRepasseEmpresaChange();
  } else {
    // sem empresa selecionada: lista todos os analistas ativos (comportamento anterior)
    const managerSel = document.getElementById('n-manager');
    managerSel.innerHTML =
      '<option value="">Selecione...</option>' +
      G.analistas
        .filter(a => a.is_active !== false)
        .map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`)
        .join('');
    managerSel.disabled = false;
  }

  const coordSel = document.getElementById('n-coordenador');
  if (coordSel) coordSel.innerHTML = selOpts(_coordenadorNames(), '');
  const brokerSel = document.getElementById('n-broker');
  if (brokerSel) brokerSel.innerHTML = selOpts(_corretorNames(), '');
  avisoCoordenador('n');
  const convSel = document.getElementById('n-convenio');
  if (convSel) convSel.innerHTML = selOpts(_convenioNames(), '');
  const agSel = document.getElementById('n-agencia');
  if (agSel) agSel.innerHTML = selOpts(_agenciaNames(), '');
  const moSel = document.getElementById('n-modalidade');
  if (moSel) moSel.innerHTML = selOpts(_modalidadeNames(), '');
  const _ne = document.getElementById('n-estado'),
    _nc = document.getElementById('n-cidade');
  if (_ne) _ne.value = '';
  if (_nc) _nc.value = '';
  const _ndv = document.getElementById('n-data-venda');
  if (_ndv) _ndv.value = '';

  document.getElementById('modal-new-bg').classList.remove('hidden');
}

async function onNovoRepasseEmpresaChange() {
  const partnerSel = document.getElementById('n-partner');
  const managerSel = document.getElementById('n-manager');
  const selecionado = partnerSel.value;

  // garante que G.empresas é um array (nunca deixa o select quebrado)
  const empresas = Array.isArray(G.empresas) ? G.empresas : [];
  // Desde que os vínculos passaram a ser por id (11/09), o seletor de empresa
  // entrega o ID. Esta função ficou procurando pelo NOME e montando a lista de
  // analistas com o NOME no value — e o banco recusava a criação com
  // "invalid input syntax for type uuid: <nome da analista>". Quem escolhia a
  // empresa antes da analista não conseguia criar repasse (THE CRED, 02/10).
  // O nome segue aceito aqui só para não quebrar quem ainda chegar com ele.
  const empresa = empresas.find(e => e.id === selecionado) || empresas.find(e => e.name === selecionado);
  const opcoesAnalistas = lista =>
    '<option value="">Selecione...</option>' +
    lista.map(a => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');

  if (!empresa) {
    // sem empresa: mostra todos os analistas ativos
    managerSel.innerHTML = opcoesAnalistas((G.analistas || []).filter(a => a.is_active !== false));
    managerSel.disabled = false;
    return;
  }

  try {
    const res = await fetch(
      `${A1.rest('a1_partners')}?type=eq.analista&empresa_id=eq.${empresa.id}&is_active=eq.true&select=id,name&order=name.asc`,
      { headers: A1.headers() }
    );
    const analistas = res.ok ? await res.json().catch(() => []) : [];
    const lista = Array.isArray(analistas) ? analistas : [];
    // se nenhum analista vinculado à empresa ainda, exibe todos como fallback
    const fallback = !lista.length ? (G.analistas || []).filter(a => a.is_active !== false) : lista;
    managerSel.innerHTML = opcoesAnalistas(fallback);
  } catch {
    // qualquer erro: mantém lista completa
    managerSel.innerHTML = opcoesAnalistas((G.analistas || []).filter(a => a.is_active !== false));
  }
  managerSel.disabled = false;
}

export function onEmprChange() {
  const devId = document.getElementById('n-development').value;
  const dev = G.empreendimentos.find(d => d.id === devId);
  const blockSel = document.getElementById('n-block');
  const unitSel = document.getElementById('n-unit');

  // Estado e cidade não se digitam aqui: são os do empreendimento. Preenche
  // antes de qualquer saída da função, senão empreendimento sem unidades
  // ficaria sem localidade.
  const estEl = document.getElementById('n-estado');
  const cidEl = document.getElementById('n-cidade');
  if (estEl) estEl.value = (dev && dev.estado) || '';
  if (cidEl) cidEl.value = (dev && dev.cidade) || '';

  unitSel.innerHTML = '<option value="">Selecione primeiro o bloco</option>';
  unitSel.disabled = true;

  if (!dev || !Array.isArray(dev.units) || !dev.units.length) {
    blockSel.innerHTML = '<option value="">Nenhum bloco cadastrado</option>';
    blockSel.disabled = true;
    return;
  }
  const blocks = [...new Set(dev.units.map(u => u.split('-')[0]))].sort();
  blockSel.innerHTML =
    '<option value="">Selecione o bloco...</option>' +
    blocks.map(b => `<option value="${esc(b)}">${esc(b)}</option>`).join('');
  blockSel.disabled = false;
}

function onBlocoChange() {
  const devId = document.getElementById('n-development').value;
  const block = document.getElementById('n-block').value;
  const dev = G.empreendimentos.find(d => d.id === devId);
  const unitSel = document.getElementById('n-unit');

  if (!dev || !block) {
    unitSel.innerHTML = '<option value="">Selecione primeiro o bloco</option>';
    unitSel.disabled = true;
    return;
  }
  const units = (dev.units || []).filter(u => u.startsWith(block + '-')).sort();
  unitSel.innerHTML =
    '<option value="">Selecione a unidade...</option>' +
    units.map(u => `<option value="${esc(u)}">${esc(u)}</option>`).join('');
  unitSel.disabled = false;
}

async function createCase() {
  // Conferido de novo na gravação: entre abrir o formulário e salvar, o gestor
  // pode ter tirado o acesso — e o caminho até aqui não passa necessariamente
  // por openNewCase().
  if (!podeCriarRepasse()) {
    toast('Você não tem permissão para criar repasses', 'error');
    return;
  }
  const name = v('n-name');
  if (!name) {
    toast('Informe o nome do cliente', 'error');
    return;
  }
  const devSel = document.getElementById('n-development');
  const dev = G.empreendimentos.find(d => d.id === devSel.value);
  const block = document.getElementById('n-block').value;
  const unit = document.getElementById('n-unit').value;
  // Os seletores agora valem por id; o NOME continua sendo gravado junto,
  // porque filtros, relatórios e a visibilidade do Repasse ainda casam por
  // texto. Guardar os dois é o que permite migrar sem parar ninguém.
  const nomeDe = (lista, id) => ((Array.isArray(lista) ? lista : []).find(x => x.id === id) || {}).name || '';
  const empresaId = G.isCorrTenant
    ? ''
    : idDoVinculo((document.getElementById('n-partner') || {}).value, G.empresas);
  const usuarioId = idDoVinculo((document.getElementById('n-usuario') || {}).value, G.partners);
  const analistaId = idDoVinculo((document.getElementById('n-manager') || {}).value, G.analistas);
  const partner = G.isCorrTenant ? G.fixedCorr || '' : nomeDe(G.empresas, empresaId);
  const re = document.getElementById('n-re').value;
  const manager = nomeDe(G.analistas, analistaId);
  const stageId = document.getElementById('n-stage').value;
  const stage = G.stages.find(s => s.id === stageId);
  const body = {
    tenant_id: G.user.tenant_id,
    module_key: 'repasse',
    client_name: name,
    client_cpf: v('n-cpf'),
    client_phone: v('n-phone'),
    client_email: v('n-email'),
    development: dev?.name || '',
    block,
    unit,
    contract_value: brToNum(v('n-value')),
    partner_name: partner,
    real_estate_name: re,
    broker_name: v('n-broker'),
    manager_name: manager,
    evaluation_expiry: v('n-eval') || null,
    observations: v('n-obs'),
    stage_id: stageId || null,
    stage_name: stage?.name || null,
    is_new: true,
    empresa_id: empresaId || null,
    correspondente_id: usuarioId || null,
    analista_id: analistaId || null,
    payload: {
      regional: v('n-regional') || '',
      usuario_correspondente: nomeDe(G.partners, usuarioId),
      convenio: v('n-convenio') || '',
      agencia: v('n-agencia') || '',
      modalidade: v('n-modalidade') || '',
      data_venda: v('n-data-venda') || '',
      estado: v('n-estado') || '',
      cidade: v('n-cidade') || ''
    }
  };
  try {
    const res = await fetch(A1.rest('a1_cases'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(body)
    });
    // "Erro ao criar repasse" escondia o motivo, e o motivo era o que resolvia.
    if (!res.ok) {
      toast(await motivoDoErro(res), 'error');
      return;
    }
    const data = await res.json().catch(() => null);
    const created = Array.isArray(data) ? data[0] : null;
    if (created?.id) {
      G.cases.unshift(created);
      if (stageId)
        fetch(A1.rest('a1_stage_history'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({
            tenant_id: G.user.tenant_id,
            case_id: created.id,
            stage_id: stageId,
            stage_name: stage?.name,
            entered_at: new Date().toISOString()
          })
        });
      toast('Repasse criado', 'success');
      closeModal('modal-new-bg');
      renderKanban();
      renderList();
      renderDashboard();
      populateFilterOptions();
    } else {
      toast('Erro ao criar repasse', 'error');
    }
  } catch (e) {
    toast('Erro ao criar repasse', 'error');
  }
}

async function setEnt(caseId, status, e) {
  e.stopPropagation();
  const c = G.cases.find(x => x.id === caseId);
  const payload = await gravarPayload(caseId, { entrevista_status: status });
  if (!payload) return;
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: caseId,
      type: 'interview',
      description: `Status entrevista: ${status}`,
      actor_name: G.user.name
    })
  });
  renderKanban();
  renderDashboard();
  toast(`Entrevista: ${status}`, 'success');
}
