// ─── Leads › Ficha do lead ───────────────────────────────────────────────
// Dados, qualificação, proposta, tarefa e histórico.
import { mensagensDeWhatsApp } from '../../../modules/leads/mensagens-padrao.js';
import { lerPrazos } from '../../../modules/leads/prazo.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { a1AtorHistorico } from '../../../shared/ui/modulo-shell.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { podeMoverNoWorkflow } from '../../../shared/utils/trava-do-workflow.js';
import { closeModal, fmtBRL, fmtDT, fmtDate, toast, val } from '../base.js';
import { aplicarPrazos, populateFilters, redesenharAoVivo, souCorretor } from '../dados.js';
import { G, INTERACTIONS } from '../estado.js';
import { ehEtapaPerdido, etapaComSelo, leadPipe, pipeLabel, pipeStages, stageMap } from '../funis.js';
import { getCad } from './cadastros.js';
import { crmEscolha, crmOpcoes, crmRefs, opcoesDeFinalidade } from './novo-lead.js';
import { leadScore, leadTemp, moveLead, quandoVisita, renderFunil, taskState } from './quadro.js';
import { pedirNoSelo } from './selo-da-etapa.js';
import { campoDeTags, tagsMarcadas } from './tags.js';
import { refreshTaskBadge } from './tarefas.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openLead,
  saveLead,
  saveTask,
  switchLeadTab
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  addInteraction: () => addInteraction(),
  archiveLead: () => archiveLead(),
  changeLeadStage: () => changeLeadStage(),
  clearTask: () => clearTask(),
  corretorEscolhido: el => corretorEscolhido(el.id.split('-')[0]),
  criarPreAnaliseDoLead: () => criarPreAnaliseDoLead(),
  openLead: el => openLead(el.dataset.id),
  saveProposta: () => saveProposta(),
  saveTask: () => saveTask(),
  switchLeadTab: el => switchLeadTab(el.dataset.t, el),
  unarchiveLead: () => unarchiveLead(),
  usarMensagemPadrao: el => usarMensagemPadrao(el.value),
  waLead: () => falarPeloWhatsApp(G.editingData),
  waTo: el => falarPeloWhatsApp(leadDoBotao(el)),
  waToSemAbrir: (el, ev) => {
    ev.stopPropagation();
    falarPeloWhatsApp(leadDoBotao(el));
  }
});

// ─── WhatsApp click-to-chat ─────────────────────────────────────────────────────
function waTo(phone, id, texto = '') {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) {
    toast('Sem telefone', 'error');
    return;
  }
  const num = digits.length <= 11 ? '55' + digits : digits;
  window.open(
    `https://wa.me/${num}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`,
    '_blank',
    'noopener'
  );
  if (id)
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: id,
        type: 'interaction',
        description: '[WhatsApp] conversa iniciada',
        actor_name: G.user.name
      })
    })
      .then(() => contatoFeito(id))
      .catch(() => {});
}
// O contato parou o relógio no banco: tira o prazo do cartão sem esperar a volta.
async function contatoFeito(id) {
  if (G.prazos[id]) aplicarPrazos(await lerPrazos());
}
const leadDoBotao = (/** @type {HTMLElement} */ el) => G.leads.find(x => String(x.id) === el.dataset.id);
// O botão do cartão, da listagem, das tarefas e da ficha: o mesmo caminho nos quatro.
function falarPeloWhatsApp(l) {
  if (!l) return;
  const id = l.id;
  // Sem telefone ou sem mensagem cadastrada, é o caminho de sempre: direto.
  if (!(l.client_phone || '').replace(/\D/g, '') || !mensagensDeWhatsApp(getCad('modelos_msg')).length) {
    waTo(l.client_phone, id);
    return;
  }
  pedirNoSelo({
    titulo: 'Falar pelo WhatsApp',
    sub: l.client_name || 'Lead',
    botao: 'Abrir WhatsApp',
    corpo: `<div class="fgrid">
        <div class="fg full"><label>Mensagem padrão</label><select id="wa-modelo" data-acao-change="usarMensagemPadrao"><option value="">Sem mensagem pronta</option>${mensagensDeWhatsApp(
          getCad('modelos_msg')
        )
          .map((m, i) => `<option value="${i}">${esc(m.name)}</option>`)
          .join('')}</select></div>
        <div class="fg full"><label>Mensagem</label><textarea id="wa-texto" rows="5" placeholder="Escolha uma mensagem padrão ou escreva aqui. Em branco, o WhatsApp abre sem texto."></textarea></div>
      </div>`,
    // Aberto dentro do clique: depois de uma espera, o navegador bloquearia a aba.
    confirmar: async () => {
      waTo(l.client_phone, id, val('wa-texto'));
      return { ok: true };
    }
  });
}
function usarMensagemPadrao(i) {
  const m = i === '' ? null : mensagensDeWhatsApp(getCad('modelos_msg'))[Number(i)];
  /** @type {HTMLTextAreaElement} */ (document.getElementById('wa-texto')).value = m ? m.corpo : '';
}

// ─── Manage lead ───────────────────────────────────────────────────────────────
export function openLead(id) {
  const l = G.leads.find(x => x.id === id);
  if (!l) return;
  G.editingId = id;
  G.editingData = { ...l, payload: { ...(l.payload || {}) } };
  document.getElementById('ml-title').textContent = l.client_name || 'Lead';
  const sc = leadScore(l);
  document.getElementById('ml-sub').textContent =
    `${pipeLabel(leadPipe(l))} · Score ${sc}/100 (${leadTemp(sc).k})`;
  pintarEtapas(l);
  document.querySelectorAll('#modal-lead .modal-tab').forEach(t => t.classList.remove('active'));
  document.querySelector('#modal-lead .modal-tab[data-mt="dados"]').classList.add('active');
  G.activeMt = 'dados';
  renderLeadDados();
  pintarBotaoPreAnalise(l);
  // Um lead arquivado abre com o botão de VOLTAR, não com o de guardar de novo.
  const arquivado = !!(l.payload && l.payload.archived);
  document.getElementById('ml-arquivar').style.display = arquivado ? 'none' : '';
  document.getElementById('ml-desarquivar').style.display = arquivado ? '' : 'none';
  document.getElementById('modal-lead').classList.remove('hidden');
}

// As etapas do funil do lead. Com o workflow bloqueado, só a etapa atual e as que
// têm seta saindo dela: oferecer o resto seria oferecer o que vai ser recusado.
function pintarEtapas(l) {
  document.getElementById('ml-stage').innerHTML = pipeStages(leadPipe(l))
    .filter(s => podeMoverNoWorkflow(G.trava, l.stage_id, s.id))
    .map(s => `<option value="${s.id}" ${s.id === l.stage_id ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');
}

// Com a etapa "Iniciar pré-análise" no funil, o botão só libera nela; sem ela,
// libera em qualquer etapa (o comportamento de sempre dos funis sem selo).
function etapaDaPreAnalise(l) {
  return etapaComSelo(leadPipe(l), 'PRE_ANALISE');
}
function pintarBotaoPreAnalise(l) {
  const bp = /** @type {HTMLButtonElement|null} */ (document.getElementById('ml-pre'));
  if (!bp) return;
  bp.style.display = G.temPreAnalise ? '' : 'none';
  const alvo = etapaDaPreAnalise(l);
  const libera = !alvo || l.stage_id === alvo.id;
  bp.disabled = !libera;
  bp.title = libera
    ? 'Abrir uma pré-análise já com os dados deste lead'
    : `A pré-análise começa na etapa "${alvo.name}". Mova o lead para lá.`;
}
// O lead vira pre-analise pelo assistente da PROPRIA Pre-analise, levando o que
// ja se sabe no endereco. Criar a linha daqui exigiria repetir aqui as regras
// de permissao, a regra-mae de criacao avulsa e a escolha da situacao inicial —
// tres coisas que aquela tela ja faz, e que divergiriam no primeiro ajuste.
function criarPreAnaliseDoLead() {
  const l = G.editingData || G.leads.find(x => x.id === G.editingId);
  if (!l) return;
  const alvo = etapaDaPreAnalise(l);
  if (alvo && l.stage_id !== alvo.id) {
    toast(`A pré-análise começa na etapa "${alvo.name}".`, 'error');
    return;
  }
  const q = new URLSearchParams({ lead: l.id, nome: l.client_name || '' });
  const refs = crmRefs(l);
  if (l.client_phone) q.set('tel', l.client_phone);
  if (l.client_email) q.set('email', l.client_email);
  if (l.client_cpf) q.set('cpf', l.client_cpf);
  if (l.unit) q.set('unidade', l.unit);
  if (refs.corretor_id) q.set('corretor', refs.corretor_id);
  if (refs.imobiliaria_id) q.set('imobiliaria', refs.imobiliaria_id);
  location.href = `/${G.slug}/pre-analise?${q.toString()}`;
}

function switchLeadTab(t, el) {
  document.querySelectorAll('#modal-lead .modal-tab').forEach(x => x.classList.remove('active'));
  el.classList.add('active');
  G.activeMt = t;
  if (t === 'dados') renderLeadDados();
  else if (t === 'qual') renderLeadQual();
  else if (t === 'prop') renderLeadProp();
  else if (t === 'tarefa') renderLeadTask();
  else renderLeadHist();
}

function renderLeadDados() {
  const l = G.editingData || {};
  const refs = crmRefs(l);
  // O que os selos registraram: a próxima visita e, no perdido, o motivo.
  const visita = G.visitas[l.id];
  const perda = l.payload && l.payload.perda;
  const notas = [
    visita ? `Próxima visita: <b>${esc(quandoVisita(visita))}</b>` : '',
    perda && ehEtapaPerdido(stageMap()[l.stage_id])
      ? `Perdido: <b>${esc([perda.motivo, perda.obs].filter(Boolean).join(' · ') || 'sem motivo')}</b>`
      : ''
  ].filter(Boolean);
  document.getElementById('ml-body').innerHTML = `
    ${notas.length ? `<div class="ml-notas">${notas.map(n => `<div>${n}</div>`).join('')}</div>` : ''}
    <div class="fgrid">
      <div class="fg full"><label>Nome</label><input id="e-name" value="${esc(l.client_name || '')}"></div>
      <div class="fg"><label>Telefone / WhatsApp</label><input id="e-phone" value="${esc(l.client_phone || '')}"></div>
      <div class="fg"><label>E-mail</label><input id="e-email" value="${esc(l.client_email || '')}"></div>
      <div class="fg"><label>Origem / Campanha</label><select id="e-source">${crmOpcoes(getCad('origens'), refs.origem_id, l.partner_name || '', '— selecione —')}</select></div>
      <div class="fg"><label>Corretor responsável</label>
        <select id="e-broker" data-acao-change="corretorEscolhido" ${souCorretor() ? 'disabled title="O lead é seu. Só um gestor pode transferi-lo."' : ''}>${crmOpcoes(G.corretores, refs.corretor_id, l.broker_name || '', '— sem corretor —')}</select></div>
      <div class="fg"><label>Imobiliária</label>
        <select id="e-imob" ${souCorretor() ? 'disabled title="Vem do seu cadastro. Quem altera é o gestor."' : ''}>${crmOpcoes(G.imobiliarias, refs.imobiliaria_id, l.real_estate_name || '', '— sem imobiliária —')}</select></div>
      <div class="fg full"><label>Interesse (empreendimento/imóvel)</label><input id="e-interest" value="${esc(l.development || '')}"></div>
      <div class="fg"><label>Valor do negócio (R$)</label><input id="e-value" type="number" step="0.01" value="${esc(l.contract_value || '')}"></div>
      ${campoDeTags('e-tags', l)}
      <div class="fg full"><label>Observações</label><textarea id="e-obs" rows="3">${esc(l.observations || '')}</textarea></div>
    </div>`;
}
// A imobiliária acompanha o corretor, como no assistente da Pré-análise: quem tem
// uma vinculada no cadastro leva o lead para ela. Sem vínculo, fica a que estava.
// Vale para a ficha (e-) e para a janela Novo lead (n-).
function corretorEscolhido(/** @type {string} */ pre) {
  const sc = /** @type {HTMLSelectElement} */ (document.getElementById(`${pre}-broker`));
  const si = /** @type {HTMLSelectElement} */ (document.getElementById(`${pre}-imob`));
  const c = G.corretores.find(x => String(x.id) === sc.value);
  const v = c && c.extra && c.extra.imobiliaria_id;
  if (v && !si.disabled && [...si.options].some(o => o.value === String(v))) si.value = String(v);
}
function renderLeadQual() {
  const q = (G.editingData && G.editingData.payload && G.editingData.payload.qual) || {};
  document.getElementById('ml-body').innerHTML = `
    <div class="fgrid">
      <div class="fg"><label>Finalidade</label><select id="q-finalidade">${opcoesDeFinalidade(q.finalidade)}</select></div>
      <div class="fg"><label>Tipologia</label><select id="q-tipo"><option value="">—</option>${['Apartamento', 'Casa', 'Cobertura', 'Terreno', 'Comercial/Sala', 'Galpão', 'Rural'].map(o => `<option ${q.tipo === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="fg"><label>Dormitórios</label><input id="q-dorms" type="number" min="0" value="${esc(q.dorms || '')}"></div>
      <div class="fg"><label>Vagas</label><input id="q-vagas" type="number" min="0" value="${esc(q.vagas || '')}"></div>
      <div class="fg full"><label>Bairro / Região</label><input id="q-bairro" value="${esc(q.bairro || '')}"></div>
      <div class="fg"><label>Preço mín (R$)</label><input id="q-preco-min" type="number" step="1000" value="${esc(q.preco_min || '')}"></div>
      <div class="fg"><label>Preço máx (R$)</label><input id="q-preco-max" type="number" step="1000" value="${esc(q.preco_max || '')}"></div>
      <div class="fg"><label>&nbsp;</label><label class="chk"><input type="checkbox" id="q-fgts" ${q.fgts ? 'checked' : ''}> Possui FGTS</label></div>
      <div class="fg"><label>&nbsp;</label><label class="chk"><input type="checkbox" id="q-permuta" ${q.permuta ? 'checked' : ''}> Imóvel p/ permuta</label></div>
    </div>
    <div style="font-size:.72rem;color:var(--t3);margin-top:.75rem">O Lead Score é calculado automaticamente a partir do preenchimento destes campos.</div>`;
}
function renderLeadProp() {
  const p = (G.editingData && G.editingData.payload && G.editingData.payload.proposta) || {};
  document.getElementById('ml-body').innerHTML = `
    <div class="fgrid">
      <div class="fg"><label>Valor ofertado (R$)</label><input id="p-valor" type="number" step="0.01" value="${esc(p.valor || '')}"></div>
      <div class="fg"><label>Forma de pagamento</label><select id="p-forma"><option value="">—</option>${['À vista', 'Financiamento', 'FGTS + Financiamento', 'Permuta', 'Misto'].map(o => `<option ${p.forma === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="fg"><label>Validade da proposta</label><input id="p-validade" type="date" value="${esc(p.validade || '')}"></div>
      <div class="fg"><label>Status</label><select id="p-status"><option value="">—</option>${['Enviada', 'Em análise', 'Aceita', 'Recusada', 'Contraproposta'].map(o => `<option ${p.status === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
      <div class="fg full"><label>Observações da proposta</label><textarea id="p-obs" rows="2">${esc(p.obs || '')}</textarea></div>
    </div>
    <div style="margin-top:1rem"><button class="btn btn-primary btn-sm" data-acao="saveProposta">Registrar proposta</button></div>
    ${p.at ? `<div style="font-size:.7rem;color:var(--t3);margin-top:.5rem">Última atualização: ${fmtDT(p.at)}</div>` : ''}`;
}
function renderLeadTask() {
  const t = taskState(G.editingData || {}) || {};
  document.getElementById('ml-body').innerHTML = `
    <div class="fgrid">
      <div class="fg full"><label>Próxima ação / follow-up</label><input id="t-desc" value="${esc(t.desc || '')}" placeholder="Ex: ligar para confirmar visita"></div>
      <div class="fg"><label>Data</label><input id="t-date" type="date" value="${esc(t.date || '')}"></div>
    </div>
    <div style="margin-top:1rem;display:flex;gap:.5rem"><button class="btn btn-primary btn-sm" data-acao="saveTask">Salvar tarefa</button>${t.date ? `<button class="btn btn-ghost btn-sm" data-acao="clearTask">Concluir/Remover</button>` : ''}</div>`;
}
async function renderLeadHist() {
  const body = document.getElementById('ml-body');
  body.innerHTML = `
    <div style="display:flex;gap:.5rem;align-items:flex-end;margin-bottom:1rem;flex-wrap:wrap">
      <div class="fg" style="flex:0 0 130px"><label>Tipo</label><select id="i-type">${Object.entries(
        INTERACTIONS
      )
        .map(([k, v]) => `<option value="${k}">${v}</option>`)
        .join('')}</select></div>
      <div class="fg" style="flex:1;min-width:180px"><label>Descrição</label><input id="i-desc" placeholder="Ex: liguei, cliente pediu retorno sexta"></div>
      <button class="btn btn-primary btn-sm" data-acao="addInteraction">Registrar</button>
    </div>
    <div class="sec-title">Histórico</div><div id="i-list"><div class="spinner" style="margin:1rem auto"></div></div>`;
  loadInteractions();
}
async function loadInteractions() {
  const cid = G.editingId;
  const [stages, evts] = await Promise.all([
    fetch(`${A1.rest('a1_stage_history')}?case_id=eq.${cid}&order=entered_at.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    fetch(`${A1.rest('a1_events')}?case_id=eq.${cid}&order=created_at.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => [])
  ]);
  const items = [];
  const l = G.editingData || {};
  if (l.created_at && !(Array.isArray(evts) && evts.some(ev => ev.type === 'created')))
    items.push({
      ts: l.created_at,
      icon: '+',
      desc: '<b>Lead cadastrado</b>',
      meta: l.partner_name ? `origem: ${esc(l.partner_name)}` : ''
    });
  (Array.isArray(stages) ? stages : []).forEach(h =>
    items.push({
      ts: h.entered_at,
      icon: '⇢',
      desc: `Entrou em <b>${esc(h.stage_name || '')}</b>`,
      meta: esc(a1AtorHistorico(h))
    })
  );
  (Array.isArray(evts) ? evts : []).forEach(ev => {
    if (ev.type === 'stage_change') return;
    items.push({
      ts: ev.created_at,
      icon: '•',
      desc: esc(ev.description || ''),
      meta: esc(a1AtorHistorico(ev))
    });
  });
  if (!items.length) {
    document.getElementById('i-list').innerHTML =
      '<div style="color:var(--t3);font-size:.78rem">Sem interações ainda.</div>';
    return;
  }
  items.sort((a, b) => new Date(b.ts) - new Date(a.ts));
  document.getElementById('i-list').innerHTML =
    '<div class="timeline">' +
    items
      .map(
        it =>
          `<div class="tl-item"><div class="tl-dot">${it.icon}</div><div><div class="tl-desc">${it.desc}</div><div class="tl-meta">${fmtDT(it.ts)}${it.meta ? ' · ' + it.meta : ''}</div></div></div>`
      )
      .join('') +
    '</div>';
}
async function addInteraction() {
  const type = document.getElementById('i-type').value;
  const desc = val('i-desc');
  if (!desc) {
    toast('Descreva a interação', 'error');
    return;
  }
  const res = await fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: G.editingId,
      type: 'interaction',
      description: `[${INTERACTIONS[type]}] ${desc}`,
      actor_name: G.user.name
    })
  }).catch(() => null);
  // O banco recusava esta gravação e a tela dizia "registrada": o texto sumia do
  // campo e não ficava em lugar nenhum.
  if (!res || !res.ok) {
    toast('Não foi possível registrar a interação. Tente de novo.', 'error');
    return;
  }
  document.getElementById('i-desc').value = '';
  loadInteractions();
  toast('Interação registrada', 'success');
  contatoFeito(G.editingId);
}

async function patchLead(patch, eventDesc) {
  const id = G.editingId;
  if (!id) return false;
  const res = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(patch)
  });
  if (!res.ok) {
    toast('Erro ao salvar', 'error');
    return false;
  }
  const idx = G.leads.findIndex(l => l.id === id);
  if (idx > -1) G.leads[idx] = { ...G.leads[idx], ...patch };
  if (patch.payload) G.editingData.payload = patch.payload;
  if (eventDesc)
    fetch(A1.rest('a1_events'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        case_id: id,
        type: 'edit',
        description: eventDesc,
        actor_name: G.user.name
      })
    }).catch(() => {});
  return true;
}
export async function saveLead() {
  if (!document.getElementById('e-name')) {
    toast('Abra a aba Dados para salvar o cadastro', 'info');
    return;
  }
  const refsAtuais = crmRefs(G.editingData),
    origem = crmEscolha('e-source', getCad('origens'), G.editingData.partner_name),
    corretor = crmEscolha('e-broker', G.corretores, G.editingData.broker_name),
    imob = crmEscolha('e-imob', G.imobiliarias, G.editingData.real_estate_name);
  if (souCorretor()) {
    corretor.id = refsAtuais.corretor_id || G.user.id;
    corretor.name = G.user.name;
    imob.id = refsAtuais.imobiliaria_id || G.minhaImobiliariaId || null;
    imob.name = G.editingData.real_estate_name || G.minhaImobiliaria || '';
  }
  const tags = tagsMarcadas('e-tags');
  const payload = {
    ...(G.editingData.payload || {}),
    crm_refs: { ...refsAtuais, origem_id: origem.id, corretor_id: corretor.id, imobiliaria_id: imob.id },
    ...(tags ? { tags } : {})
  };
  const patch = {
    client_name: val('e-name'),
    client_phone: val('e-phone'),
    client_email: val('e-email'),
    partner_name: origem.name,
    // O corretor nao desvincula nem transfere: manda o proprio nome, sempre. O
    // banco tambem recusaria outro valor — aqui e para ele nao levar um erro
    // por ter mexido num campo que a tela deixou editavel por descuido.
    broker_name: corretor.name,
    real_estate_name: imob.name,
    development: val('e-interest'),
    contract_value: parseFloat(val('e-value')) || null,
    observations: val('e-obs'),
    payload
  };
  if (await patchLead(patch, 'Cadastro do lead atualizado')) {
    closeModal('modal-lead');
    populateFilters();
    renderFunil();
    toast('Lead salvo', 'success');
  }
}
export async function saveQual() {
  const q = {
    finalidade: val('q-finalidade'),
    tipo: val('q-tipo'),
    dorms: val('q-dorms'),
    vagas: val('q-vagas'),
    bairro: val('q-bairro'),
    preco_min: val('q-preco-min'),
    preco_max: val('q-preco-max'),
    fgts: document.getElementById('q-fgts').checked,
    permuta: document.getElementById('q-permuta').checked
  };
  const payload = { ...(G.editingData.payload || {}), qual: q };
  if (await patchLead({ payload }, 'Qualificação atualizada')) {
    renderFunil();
    toast('Qualificação salva', 'success');
    const sc = leadScore({ ...G.editingData, payload });
    document.getElementById('ml-sub').textContent =
      `${pipeLabel(leadPipe(G.editingData))} · Score ${sc}/100 (${leadTemp(sc).k})`;
  }
}
export async function saveProposta() {
  const p = {
    valor: val('p-valor'),
    forma: val('p-forma'),
    validade: val('p-validade'),
    status: val('p-status'),
    obs: val('p-obs'),
    at: new Date().toISOString()
  };
  const payload = { ...(G.editingData.payload || {}), proposta: p };
  if (
    await patchLead(
      { payload },
      `Proposta registrada: ${p.valor ? fmtBRL(p.valor) : ''} ${p.forma || ''}`.trim()
    )
  ) {
    renderFunil();
    toast('Proposta registrada', 'success');
  }
}
export async function saveTask() {
  const t = { desc: val('t-desc'), date: val('t-date') };
  if (!t.date) {
    toast('Informe a data da tarefa', 'error');
    return;
  }
  const atual = taskState(G.editingData || {});
  const agendaBody = {
    tenant_id: G.user.tenant_id,
    dono: G.user.id,
    tipo: 'tarefa',
    titulo: t.desc || `Tarefa — ${G.editingData.client_name || 'Lead'}`,
    descricao: `Lead: ${G.editingData.client_name || ''}`,
    data: t.date,
    caso_id: G.editingId,
    concluido_em: null
  };
  let agendaId = atual && atual.id;
  let resposta;
  if (agendaId) {
    resposta = await fetch(`${A1.rest('a1_agenda')}?id=eq.${agendaId}`, {
      method: 'PATCH',
      headers: A1.returnHeaders(),
      body: JSON.stringify(agendaBody)
    });
  } else {
    resposta = await fetch(A1.rest('a1_agenda'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(agendaBody)
    });
  }
  const gravada = await resposta.json().catch(() => []);
  if (!resposta.ok) {
    toast('Não foi possível salvar a tarefa na Agenda', 'error');
    return;
  }
  agendaId = (gravada[0] && gravada[0].id) || agendaId;
  if (agendaId) G.agendaTasks[G.editingId] = { ...agendaBody, id: agendaId };
  const payload = { ...(G.editingData.payload || {}), task: { ...t, agenda_id: agendaId || null } };
  if (await patchLead({ payload }, `Tarefa: ${t.desc || ''} (${fmtDate(t.date)})`)) {
    renderFunil();
    refreshTaskBadge();
    toast('Tarefa salva', 'success');
    switchLeadTab('tarefa', document.querySelector('#modal-lead .modal-tab[data-mt="tarefa"]'));
  }
}
async function clearTask() {
  const atual = taskState(G.editingData || {});
  if (atual && atual.id) {
    const r = await fetch(`${A1.rest('a1_agenda')}?id=eq.${atual.id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ concluido_em: new Date().toISOString() })
    });
    if (!r.ok) {
      toast('Não foi possível concluir a tarefa na Agenda', 'error');
      return;
    }
    delete G.agendaTasks[G.editingId];
  }
  const payload = { ...(G.editingData.payload || {}) };
  delete payload.task;
  if (await patchLead({ payload }, 'Tarefa concluída/removida')) {
    renderFunil();
    refreshTaskBadge();
    toast('Tarefa concluída', 'info');
    switchLeadTab('tarefa', document.querySelector('#modal-lead .modal-tab[data-mt="tarefa"]'));
  }
}
async function changeLeadStage() {
  const sel = /** @type {HTMLSelectElement} */ (document.getElementById('ml-stage'));
  const id = G.editingId;
  await moveLead(id, sel.value);
  const l = G.leads.find(x => x.id === id);
  if (!l || G.editingId !== id) return;
  // Cancelou a visita ou o motivo: o seletor volta para onde o lead está. Com o
  // workflow bloqueado, os destinos mudam junto com a etapa.
  pintarEtapas(l);
  G.editingData.stage_id = l.stage_id;
  G.editingData.stage_name = l.stage_name;
  if (l.payload && l.payload.perda)
    G.editingData.payload = { ...(G.editingData.payload || {}), perda: l.payload.perda };
  pintarBotaoPreAnalise(l);
  if (G.activeMt === 'hist') loadInteractions();
}
async function archiveLead() {
  const id = G.editingId;
  if (!id || !confirm('Arquivar este lead?')) return;
  const payload = { ...(G.editingData.payload || {}), archived: true };
  if (await patchLead({ payload }, 'Lead arquivado')) {
    closeModal('modal-lead');
    redesenharAoVivo();
    refreshTaskBadge();
    toast('Lead arquivado. Pode ser trazido de volta em Listagem › Arquivados.', 'info');
  }
}
async function unarchiveLead() {
  if (!G.editingId) return;
  const payload = { ...(G.editingData.payload || {}), archived: false };
  if (await patchLead({ payload }, 'Lead desarquivado')) {
    closeModal('modal-lead');
    redesenharAoVivo();
    refreshTaskBadge();
    toast('Desarquivado. Voltou para o quadro.', 'success');
  }
}
