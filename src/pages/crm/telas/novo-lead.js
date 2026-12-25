// ─── Leads › Novo lead ───────────────────────────────────────────────────
// A janela de cadastro.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { closeModal, toast, val } from '../base.js';
import { populateFilters, souCorretor } from '../dados.js';
import { G } from '../estado.js';
import { pipeKeys, pipeLabel, pipeStages } from '../funis.js';
import { cadAtivos, getCad } from './cadastros.js';
import { renderFunil } from './quadro.js';
import { campoDeTags, tagsMarcadas } from './tags.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  alternarMaisLead,
  createLead,
  openNewLead
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  alternarMaisLead: () => alternarMaisLead(),
  createLead: () => createLead(),
  fillPipeStages: () => fillPipeStages('n-pipe', 'n-stage'),
  openNewLead: () => openNewLead()
});

// IDs ficam no payload para não duplicarmos nomes como relacionamento. As
// colunas textuais continuam sendo preenchidas porque relatórios e registros
// antigos ainda as consomem. Ao abrir um legado sem ID, tentamos casar pelo
// nome; se o cadastro já não existir, mostramos a opção histórica sem permitir
// que o usuário invente outra por digitação livre.
export function crmRefs(l) {
  return (l && l.payload && l.payload.crm_refs) || {};
}
function crmAtivos(lista) {
  return (lista || [])
    .map((x, i) =>
      x && x.name && x.active !== false ? { ...x, _crmValor: String(x.id || `cadastro-legado:${i}`) } : null
    )
    .filter(Boolean);
}
function crmAcharId(lista, id, nome) {
  if (id && (lista || []).some(x => x._crmValor === String(id))) return String(id);
  const alvo = String(nome || '')
    .trim()
    .toLocaleLowerCase('pt-BR');
  const achado = (lista || []).find(
    x =>
      String(x.name || '')
        .trim()
        .toLocaleLowerCase('pt-BR') === alvo
  );
  return achado ? achado._crmValor : nome ? `legacy:${nome}` : '';
}
export function crmOpcoes(lista, selecionado, legado, vazio) {
  const itens = crmAtivos(lista);
  const valor = crmAcharId(itens, selecionado, legado);
  const historico = valor.startsWith('legacy:')
    ? `<option value="${esc(valor)}" selected>${esc(legado)} (cadastro antigo)</option>`
    : '';
  return (
    `<option value="">${esc(vazio || '— selecione —')}</option>${historico}` +
    itens
      .map(
        x =>
          `<option value="${esc(x._crmValor)}" ${x._crmValor === valor ? 'selected' : ''}>${esc(x.name)}</option>`
      )
      .join('')
  );
}
export function crmEscolha(id, lista, legado) {
  const valor = val(id);
  if (!valor) return { id: null, name: '' };
  if (valor.startsWith('legacy:')) return { id: null, name: valor.slice(7) || legado || '' };
  const item = crmAtivos(lista).find(x => x._crmValor === valor);
  return { id: item ? item.id : null, name: item ? item.name : legado || '' };
}
// As finalidades cadastradas pelo gestor; sem lista, as de sempre. O valor que o
// lead já tem continua na lista mesmo que tenha saído do cadastro: sem ele,
// salvar a qualificação apagaria a resposta.
export function opcoesDeFinalidade(atual) {
  const cad = cadAtivos('finalidades').map(x => String(x.name));
  const nomes = cad.length ? cad : ['Compra', 'Locação', 'Investimento'];
  if (atual && !nomes.includes(atual)) nomes.push(atual);
  return (
    '<option value="">—</option>' +
    nomes.map(n => `<option value="${esc(n)}"${n === atual ? ' selected' : ''}>${esc(n)}</option>`).join('')
  );
}
function crmPreencherNovo() {
  document.getElementById('n-finalidade').innerHTML = opcoesDeFinalidade('');
  document.getElementById('n-tags-lugar').innerHTML = campoDeTags('n-tags', null);
  const origem = document.getElementById('n-source');
  const corretor = document.getElementById('n-broker');
  const imob = document.getElementById('n-imob');
  if (origem) origem.innerHTML = crmOpcoes(getCad('origens'), null, '', '— selecione —');
  if (corretor)
    corretor.innerHTML = crmOpcoes(
      G.corretores,
      souCorretor() ? G.user.id : null,
      souCorretor() ? G.user.name : '',
      '— sem corretor —'
    );
  if (imob)
    imob.innerHTML = crmOpcoes(
      G.imobiliarias,
      souCorretor() ? G.minhaImobiliariaId : null,
      souCorretor() ? G.minhaImobiliaria : '',
      '— sem imobiliária —'
    );
}

// ─── New lead ────────────────────────────────────────────────────────────────
function openNewLead() {
  const ehCorretor = souCorretor();
  [
    'n-name',
    'n-phone',
    'n-email',
    'n-source',
    'n-broker',
    'n-bairro',
    'n-dorms',
    'n-vagas',
    'n-preco-min',
    'n-preco-max',
    'n-value',
    'n-obs'
  ].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  ['n-finalidade', 'n-tipo'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('n-fgts').checked = false;
  document.getElementById('n-permuta').checked = false;
  const ps = document.getElementById('n-pipe');
  ps.innerHTML = pipeKeys()
    .map(k => `<option value="${k}">${esc(pipeLabel(k))}</option>`)
    .join('');
  ps.value = G.pipe;
  fillPipeStages('n-pipe', 'n-stage');
  crmPreencherNovo();
  // O corretor ve o proprio nome, preenchido e travado: e informacao, nao
  // escolha. Campo editavel que o banco vai recusar e pior que campo travado —
  // a pessoa digita, salva e leva um erro que nao explica nada.
  const broker = document.getElementById('n-broker');
  if (broker) {
    broker.value = ehCorretor ? String(G.user.id) : '';
    broker.disabled = ehCorretor;
  }
  const imob = document.getElementById('n-imob');
  if (imob) {
    imob.value = ehCorretor ? String(G.minhaImobiliariaId || '') : '';
    imob.disabled = ehCorretor;
  }
  const imobWrap = document.getElementById('n-imob-wrap');
  // Corretor sem imobiliaria cadastrada nao ganha campo vazio: campo em branco
  // que ele nao pode preencher parece cadastro pela metade.
  if (imobWrap) imobWrap.style.display = ehCorretor && !G.minhaImobiliaria ? 'none' : '';
  // A gaveta volta fechada a cada abertura: o caminho curto e o padrao, e quem
  // precisa do longo pede. Pipeline e etapa inicial ja vem escolhidos — sao a
  // primeira do cliente —, entao salvar so com o nome funciona.
  const ex = document.getElementById('n-extra');
  if (ex) ex.hidden = true;
  const bt = document.getElementById('n-mais');
  if (bt) bt.style.display = '';
  const dica = document.getElementById('n-dica');
  if (dica) dica.textContent = 'Nome basta para salvar.';
  document.getElementById('modal-new').classList.remove('hidden');
  const nome = document.getElementById('n-name');
  if (nome) setTimeout(() => nome.focus(), 60);
}
// O bloco extra abre e NAO fecha de volta: quem clicou quer preencher, e uma
// gaveta que se fecha sozinha ao clicar de novo apaga o que a pessoa digitou da
// vista sem apagar do formulario — o pior dos dois mundos.
function alternarMaisLead() {
  const ex = document.getElementById('n-extra');
  const bt = document.getElementById('n-mais');
  if (!ex) return;
  ex.hidden = false;
  if (bt) bt.style.display = 'none';
  const dica = document.getElementById('n-dica');
  if (dica) dica.textContent = 'Preencha só o que você já tem. O resto entra depois, pelo lead.';
  const p = document.getElementById('n-source');
  if (p) p.focus();
}

function fillPipeStages(pipeSelId, stageSelId) {
  const pk = document.getElementById(pipeSelId).value;
  const sts = pipeStages(pk);
  const initials = sts.filter(s => s.is_initial);
  document.getElementById(stageSelId).innerHTML = (initials.length ? initials : sts)
    .map(s => `<option value="${s.id}">${esc(s.name)}</option>`)
    .join('');
}
function qualFromForm(p) {
  return {
    finalidade: val(p + 'finalidade'),
    tipo: val(p + 'tipo'),
    dorms: val(p + 'dorms'),
    vagas: val(p + 'vagas'),
    bairro: val(p + 'bairro'),
    preco_min: val(p + 'preco-min'),
    preco_max: val(p + 'preco-max'),
    fgts: document.getElementById(p + 'fgts').checked,
    permuta: document.getElementById(p + 'permuta').checked
  };
}
async function createLead() {
  const name = val('n-name');
  if (!name) {
    toast('Informe o nome do lead', 'error');
    return;
  }
  const stageId = document.getElementById('n-stage').value;
  const st = G.stages.find(s => s.id === stageId);
  const origem = crmEscolha('n-source', getCad('origens'), ''),
    corretor = crmEscolha('n-broker', G.corretores, ''),
    imob = crmEscolha('n-imob', G.imobiliarias, '');
  if (souCorretor()) {
    corretor.id = G.user.id;
    corretor.name = G.user.name;
    imob.id = G.minhaImobiliariaId || null;
    imob.name = G.minhaImobiliaria || '';
  }
  const tags = tagsMarcadas('n-tags');
  const body = {
    tenant_id: G.user.tenant_id,
    module_key: 'crm',
    client_name: name,
    client_phone: val('n-phone'),
    client_email: val('n-email'),
    development: val('n-bairro') ? val('n-bairro') : '',
    partner_name: origem.name,
    // O corretor NAO escolhe: o lead nasce dele. O gestor escolhe, e o campo
    // fica em branco quando ele nao quiser vincular ninguem ainda.
    broker_name: corretor.name,
    real_estate_name: imob.name,
    contract_value: parseFloat(val('n-value')) || null,
    observations: val('n-obs'),
    stage_id: stageId || null,
    stage_name: st ? st.name : null,
    is_new: true,
    payload: {
      qual: qualFromForm('n-'),
      crm_refs: { origem_id: origem.id, corretor_id: corretor.id, imobiliaria_id: imob.id },
      ...(tags && tags.length ? { tags } : {})
    }
  };
  const res = await fetch(A1.rest('a1_cases'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(body)
  });
  const data = await res.json().catch(() => null);
  const created = Array.isArray(data) ? data[0] : null;
  if (created && created.id) {
    G.leads.unshift(created);
    if (stageId)
      fetch(A1.rest('a1_stage_history'), {
        method: 'POST',
        headers: A1.headers(),
        body: JSON.stringify({
          tenant_id: G.user.tenant_id,
          case_id: created.id,
          stage_id: stageId,
          stage_name: st ? st.name : null,
          entered_at: new Date().toISOString()
        })
      }).catch(() => {});
    closeModal('modal-new');
    populateFilters();
    renderFunil();
    toast('Lead criado', 'success');
  } else toast('Erro ao criar lead', 'error');
}
