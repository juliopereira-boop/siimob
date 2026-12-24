import { A1 } from '../../shared/api/config.js';
import { cor, esc } from '../../shared/utils/texto.js';
import { lerParceiros } from '../../shared/api/parceiros.js';
import { campoCsv } from '../../shared/utils/csv.js';
import { hojeISO } from '../../shared/utils/datas.js';
import { chipPrazo, duracao, envelhecerChips, lerPrazos } from '../../modules/leads/prazo.js';
import { a1HasModule, a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { a1AtorHistorico, a1MontarShell, a1ShellVista, a1Svg } from '../../shared/ui/modulo-shell.js';
import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { expor, exporVariavel } from '../../shared/utils/expor.js';
import { acoes } from '../../shared/ui/acoes.js';
import { criarRota } from '../../shared/ui/rota.js';
import { emLotes } from '../../shared/ui/quadro-em-lotes.js';
import { seloCanalDoLead } from '../../shared/ui/canal-origem.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  alternarMaisLead,
  closeCfgView,
  closeModal,
  createLead,
  openCfgView,
  openLead,
  openNewLead,
  saveLead,
  saveTask,
  switchLeadTab,
  switchTab,
  toast,
  val
});
exporVariavel('G', () => G);

// O que cada data-acao do HTML faz. Ver src/shared/ui/acoes.js.
acoes({
  addInteraction: () => addInteraction(),
  addStage: () => addStage(),
  alternarMaisLead: () => alternarMaisLead(),
  archiveLead: () => archiveLead(),
  cadCancelar: () => {
    document.getElementById('cad-editor').innerHTML = '';
  },
  cadDel: el => cadDel(el.dataset.id),
  cadEdit: el => cadEdit(el.dataset.id ?? null),
  cadSave: el => cadSave(el.dataset.id),
  cadToggle: el => cadToggle(el.dataset.id),
  changeLeadStage: () => changeLeadStage(),
  seloCancelar: () => fecharSelo(null),
  seloConfirmar: () => seloConfirmar(),
  clearTask: () => clearTask(),
  closeCfgView: () => closeCfgView(),
  closeModal: el => closeModal(el.dataset.id),
  createLead: () => createLead(),
  criarPreAnaliseDoLead: () => criarPreAnaliseDoLead(),
  dashPeriodo: el => dashPeriodo(Number(el.dataset.d)),
  dDrop: (el, ev) => dDrop(ev, el),
  deleteStage: el => deleteStage(el.dataset.id),
  dOver: (el, ev) => dOver(ev, el),
  dStart: (el, ev) => dStart(ev, el),
  exportarLeads: () => exportarLeads(),
  fillPipeStages: () => fillPipeStages('n-pipe', 'n-stage'),
  mostrarVista: el => {
    switchTab(el.dataset.vista);
    ROTA.ir(VISTA_ENDERECO[el.dataset.vista] || '');
  },
  moveStage: el => moveStage(el.dataset.pk, Number(el.dataset.idx), Number(el.dataset.dir)),
  onPipeChange: () => onPipeChange(),
  openLead: el => openLead(el.dataset.id),
  openNewLead: () => openNewLead(),
  ordenarLista: el => ordenarLista(el.dataset.col),
  renderFunil: () => renderFunil(),
  renderLista: () => renderLista(),
  renderStageList: () => renderStageList(),
  saiuDaColuna: el => el.classList.remove('drag-over'),
  saveLeadRouter: () => saveLeadRouter(),
  saveProposta: () => saveProposta(),
  saveTask: () => saveTask(),
  soltouCartao: el => {
    el.classList.remove('dragging');
    dragId = null;
    if (redesenhoPendente) setTimeout(redesenharAoVivo, 0);
  },
  switchLeadTab: el => switchLeadTab(el.dataset.t, el),
  updateStage: el =>
    updateStage(el.dataset.id, el.dataset.field, el.type === 'checkbox' ? el.checked : el.value),
  waLead: () => waLead(),
  waTo: el => waTo(el.dataset.phone, el.dataset.id),
  waToSemAbrir: (el, ev) => {
    ev.stopPropagation();
    waTo(el.dataset.phone, el.dataset.id);
  }
});
const G = {
  user: null,
  slug: null,
  stages: [],
  leads: [],
  editingId: null,
  editingData: null,
  activeMt: 'dados',
  pipe: null,
  cad: {},
  cadCur: null,
  // A próxima visita de cada lead (selo Agendamento), para o chip do cartão.
  visitas: {},
  // Prazo do primeiro atendimento em aberto, por lead (só com a Central).
  prazos: {},
  corretores: [],
  imobiliarias: [],
  agendaTasks: {}
};

const DEFAULT_PIPELINES = {
  vendas: {
    label: 'Vendas — Imóveis Prontos',
    stages: [
      { name: 'Lead Recebido', is_initial: true, color: '#6366f1' },
      { name: 'Contato Estabelecido', color: '#0ea5e9' },
      { name: 'Imóveis Selecionados', color: '#06b6d4' },
      { name: 'Visita Agendada', color: '#f59e0b', selo: 'AGENDAMENTO' },
      { name: 'Visita Realizada', color: '#f97316' },
      { name: 'Proposta', color: '#8b5cf6' },
      { name: 'Negociação', color: '#ec4899' },
      { name: 'Análise de Crédito / Jurídico', color: '#a855f7', selo: 'PRE_ANALISE' },
      { name: 'Contrato Assinado — Ganho', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  },
  lancamentos: {
    label: 'Vendas — Lançamentos',
    stages: [
      { name: 'Lead de Campanha', is_initial: true, color: '#6366f1' },
      { name: 'Agendamento Stand', color: '#0ea5e9', selo: 'AGENDAMENTO' },
      { name: 'Apresentação Decorado', color: '#f59e0b' },
      { name: 'Documentação', color: '#8b5cf6', selo: 'PRE_ANALISE' },
      { name: 'Escolha de Unidade', color: '#ec4899' },
      { name: 'CCV Assinado — Ganho', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  },
  locacao: {
    label: 'Locação',
    stages: [
      { name: 'Lead de Locação', is_initial: true, color: '#6366f1' },
      { name: 'Visita', color: '#f59e0b', selo: 'AGENDAMENTO' },
      { name: 'Análise de Garantia', color: '#8b5cf6' },
      { name: 'Confecção do Contrato', color: '#a855f7' },
      { name: 'Assinado — Ativo', is_final: true, color: '#22c55e', selo: 'GANHO' },
      { name: 'Perdido', is_final: true, color: '#ef4444', selo: 'PERDIDO' }
    ]
  }
};
const PIPE_ORDER = ['vendas', 'lancamentos', 'locacao'];
const INTERACTIONS = {
  call: 'Ligação',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  visit: 'Visita',
  note: 'Anotação'
};
const PROP_STAGE_RE = /proposta|documenta|garantia/i;

async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  try {
    await a1RequireModule('crm');
  } catch {
    return;
  }
  G.slug = A1.slug;
  // Licença conferida: tudo que a tela lê sai agora, numa onda só. Eram até seis
  // esperas em fila (minha imobiliária, imobiliárias, corretores, etapas...), cada
  // uma com ~130 ms só de viagem, antes do primeiro cartão.
  const _dados = buscarDados();
  const _cadastros = carregarCadastros();
  // O casco e a barra de modulos vem de src/shared/ui/modulo-shell.js. As quatro vistas
  // de Leads sao abas DESTA pagina — trocam de div, nao de endereco —, entao
  // vao na sub-barra como acao e nao como link.
  // A vista vem do endereco, e nao de um estado so na memoria: assim o link do
  // casco, o botao voltar do navegador e um link colado no WhatsApp abrem todos
  // a mesma tela. Era o que faltava para Leads ter as tres vistas de verdade.
  const _v =
    { listagem: 'lista', dashboard: 'dash' }[ROTA.inicial('vista')] ||
    (new URLSearchParams(location.search).get('tab') === 'dash' ? 'dash' : 'funil');
  const temCentral = (await a1HasModule('ATENDIMENTO').catch(() => null)) === true;
  G.temCentral = temCentral;
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'crm',
    sub: [
      // As mesmas tres vistas de todo modulo do sistema. "Tarefas" saiu: o dono
      // pediu a gestao de tarefa no calendario, e uma aba que so listava o que
      // o quadro ja mostra era uma terceira leitura do mesmo dado. As
      // configuracoes de Leads foram para Configuracoes, com o resto do
      // sistema — "tudo que for configuracao vai estar em um unico lugar".
      // A Central de atendimento é outro módulo (ATENDIMENTO): sem a licença o
      // link não pode nem existir no DOM.
      ...(temCentral
        ? [{ rot: 'Central de atendimento', href: `/${encodeURIComponent(A1.slug || '')}/atendimento` }]
        : []),
      { rot: 'Andamento', chave: 'funil', ativo: _v === 'funil', acao: 'mostrarVista' },
      { rot: 'Listagem', chave: 'lista', ativo: _v === 'lista', acao: 'mostrarVista' },
      { rot: 'Dashboard', chave: 'dash', ativo: _v === 'dash', acao: 'mostrarVista' }
    ],
    acoes: '<button class="sb-btn sb-btn-forte sb-btn-p" data-acao="openNewLead">+ Novo lead</button>'
  });
  // A licenca da Pre-analise decide se o caminho lead -> pre-analise existe.
  // Sem ela, o botao prometeria uma tela que o RLS recusa.
  G.temPreAnalise = await a1HasModule('PRE_ANALISE')
    .then(r => r === true)
    .catch(() => false);
  await _cadastros;
  a1StartHeartbeat('crm');
  // Entrando pela Listagem ou pelo Dashboard, o quadro nem chega a ser montado.
  if (_v !== 'funil') document.getElementById('tab-funil').style.display = 'none';
  const _prazos = temCentral ? lerPrazos() : null;
  await loadData(_dados);
  if (_v !== 'funil') switchTab(_v);
  if (_prazos) aplicarPrazos(await _prazos, false);
  // A paleta (Ctrl+K) leva ao lead por ?abrir=<id>.
  const _abrir = new URLSearchParams(location.search).get('abrir');
  if (_abrir) openLead(_abrir);
  ligarAoVivo();
}

// ─── Ao vivo: lead novo aparece sem recarregar a página ──────────────────────
//
// A cada 20 s (e ao voltar para a aba) pergunta só pelos leads criados depois
// do último conhecido. O RLS decide o que cada um vê, como na carga normal.
// Quem chega entra no topo, o funil é redesenhado, o cartão pisca e um aviso
// diz quem chegou. Arrastando um cartão, o redesenho espera o fim do arraste.
// A margem de 5 minutos cobre relógio e gravação fora de ordem; o id evita
// repetir quem já está na tela.
const AO_VIVO_MS = 20000;
let ultimoLead = '1970-01-01T00:00:00Z';
let redesenhoPendente = false;
const novosAoVivo = new Set();

function marcarUltimoLead() {
  for (const l of G.leads) if (l && l.created_at && l.created_at > ultimoLead) ultimoLead = l.created_at;
}

async function buscarLeadsNovos() {
  if (document.hidden) return;
  const desde = new Date(new Date(ultimoLead).getTime() - 5 * 60000).toISOString();
  let chegaram;
  try {
    const r = await fetch(
      `${A1.rest('a1_cases')}?module_key=eq.crm&created_at=gte.${encodeURIComponent(desde)}&order=created_at.desc&limit=50&select=${COLUNAS_LEAD}`,
      { headers: A1.headers() }
    );
    if (!r.ok) return;
    chegaram = await r.json();
  } catch {
    return;
  }
  const conhecidos = new Set(G.leads.map(l => l.id));
  const novos = (Array.isArray(chegaram) ? chegaram : []).filter(l => l && l.id && !conhecidos.has(l.id));
  if (!novos.length) return;
  G.leads = [...novos, ...G.leads];
  marcarUltimoLead();
  for (const l of novos) {
    novosAoVivo.add(l.id);
    setTimeout(() => novosAoVivo.delete(l.id), 8000);
  }
  redesenharAoVivo();
  const um = novos[0];
  toast(
    novos.length === 1
      ? `Novo lead: ${um.client_name || 'Sem nome'}${um.partner_name ? ` · ${um.partner_name}` : ''}`
      : `${novos.length} leads novos chegaram`,
    'success'
  );
}

// ─── Prazo do primeiro atendimento (só com a Central) ────────────────────────
//
// O cartão mostra quanto falta para o corretor falar com o lead. Quando o prazo
// vence, o banco passa o lead para outro: quem recebeu precisa vê-lo aparecer
// (a busca ao vivo só pega lead recém-criado, e este é antigo) e quem perdeu
// precisa vê-lo sair.
async function aplicarPrazos(lidos, avisar = true) {
  if (!lidos) return;
  const antes = Object.values(G.prazos);
  const agora = Object.fromEntries(lidos.map(d => [d.case_id, d]));
  const marca = l =>
    l
      .map(d => d.case_id + d.prazo_em + d.estado)
      .sort()
      .join();
  const mudou = marca(antes) !== marca(lidos);
  G.prazos = agora;
  if (!mudou) return;
  DASH.lido = {};
  if (G.user.role === 'partner') {
    const naTela = new Set(G.leads.map(l => l.id));
    const faltam = lidos.filter(d => !naTela.has(d.case_id)).map(d => d.case_id);
    const sairam = antes.filter(d => !agora[d.case_id] && naTela.has(d.case_id)).map(d => d.case_id);
    const conferir = [...faltam, ...sairam];
    if (conferir.length) {
      // Lido com um fetch só, e não por buscarPorIds: ela devolve menos linhas
      // quando falha, e aqui "não veio" quer dizer "não é mais seu".
      const vieram = await fetch(
        `${A1.rest('a1_cases')}?id=in.(${conferir.slice(0, 100).join(',')})&select=${COLUNAS_LEAD}`,
        { headers: A1.headers() }
      )
        .then(r => (r.ok ? r.json() : null))
        .catch(() => null);
      if (Array.isArray(vieram)) {
        const meus = new Set(vieram.map(l => l.id));
        const perdidos = sairam.slice(0, 100).filter(id => !meus.has(id));
        const novos = vieram.filter(l => faltam.includes(l.id));
        G.leads = [...novos, ...G.leads.filter(l => !perdidos.includes(l.id))];
        if (avisar && novos.length)
          toast(
            novos.length === 1
              ? `Novo lead para você: ${novos[0].client_name || 'Sem nome'}`
              : `${novos.length} leads novos para você`,
            'success'
          );
      }
    }
  }
  redesenharAoVivo();
}

function redesenharAoVivo() {
  if (dragId) {
    redesenhoPendente = true;
    return;
  }
  redesenhoPendente = false;
  renderFunil();
  if (estaVisivel('tab-lista')) renderLista();
  if (estaVisivel('tab-dash')) renderDash();
}

function ligarAoVivo() {
  setInterval(buscarLeadsNovos, AO_VIVO_MS);
  if (G.temCentral)
    setInterval(async () => {
      if (document.hidden) return;
      await aplicarPrazos(await lerPrazos());
      envelhecerChips(Object.values(G.prazos));
    }, AO_VIVO_MS);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) buscarLeadsNovos();
  });
}

// As colunas que a tela usa (ver o comentário em loadData). A busca ao vivo
// pede exatamente as mesmas.
const COLUNAS_LEAD =
  'id,tenant_id,module_key,stage_id,stage_name,stage_entered_at,client_name,client_cpf,client_email,client_phone,development,unit,contract_value,partner_name,broker_name,real_estate_name,payload,observations,archived,created_at,updated_at';

// Imobiliárias e corretores dos seletores, e a imobiliária de quem está logado.
async function carregarCadastros() {
  [G.imobiliarias, G.corretores] = await Promise.all([
    lerParceiros('type=eq.imobiliaria&order=name.asc', 'id,name'),
    lerParceiros('type=eq.corretor&is_active=is.true&approved=is.true&order=name.asc', 'id,name,extra'),
    carregarMinhaImobiliaria()
  ]);
}

function buscarDados() {
  // stages, leads e cadastros (origens/corretores) são independentes — busca tudo em paralelo
  return Promise.all([
    // null = não consegui ler. É diferente de "não há etapa": sem a distinção, uma
    // falha de rede semeava um SEGUNDO funil por cima do que já existe.
    fetch(`${A1.rest('a1_stages')}?module_key=eq.crm&order=position.asc`, { headers: A1.headers() })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null),
    // `select=` explicito e A1.buscarTudo nao sao zelo: sem o select, o
    // PostgREST manda TODAS as colunas, e a1_cases guarda PDF em base64
    // (attachment_pdf, attachment_doc2, legacy_docs) — um processo com dois
    // anexos vira megabytes de JSON que a tela nem usa. E sem buscarTudo o
    // corte em 1.000 acontece EM SILENCIO: a tela mostra mil e diz que sao
    // todos, que e o pior jeito de errar um numero.
    A1.buscarTudo(`${A1.rest('a1_cases')}?module_key=eq.crm&order=created_at.desc&select=${COLUNAS_LEAD}`)
      .then(r => r.linhas || [])
      .catch(() => []),
    A1.buscarTudo(
      `${A1.rest('a1_agenda')}?tipo=eq.tarefa&caso_id=not.is.null&concluido_em=is.null&select=id,caso_id,titulo,descricao,data,hora_inicio,concluido_em&order=id.asc`
    )
      .then(r => r.linhas || [])
      .catch(() => []),
    loadCad('origens'),
    carregarVisitas()
  ]);
}

// Quem pode mexer no desenho do funil: o gestor e o parceiro com 'gerente'. Para
// os demais o banco recusa a gravação de etapa, então a tela nem tenta.
function podeSemearFunil() {
  return G.user.role !== 'partner' || !!(G.user.permissions && G.user.permissions.gerente);
}

async function loadData(dados = buscarDados()) {
  const [stagesRaw, leads, agenda] = await dados;
  let stages = stagesRaw;
  if (Array.isArray(stages) && !stages.length && podeSemearFunil()) stages = await seedPipelines();
  if (!Array.isArray(stages)) stages = [];
  G.stages = stages || [];
  G.leads = Array.isArray(leads) ? leads : [];
  marcarUltimoLead();
  G.agendaTasks = Object.fromEntries(
    (Array.isArray(agenda) ? agenda : []).filter(x => x.caso_id).map(x => [x.caso_id, x])
  );
  if (!G.pipe) G.pipe = pipeKeys()[0] || 'vendas';
  populateFilters();
  populatePipeSelector();
  renderFunil();
  refreshTaskBadge();
}

async function seedPipelines() {
  const rows = [];
  let pos = 0;
  PIPE_ORDER.forEach(pk => {
    DEFAULT_PIPELINES[pk].stages.forEach(s => {
      rows.push({
        tenant_id: G.user.tenant_id,
        module_key: 'crm',
        group_key: pk,
        name: s.name,
        color: s.color,
        position: pos++,
        is_initial: !!s.is_initial,
        is_final: !!s.is_final,
        selo: s.selo || null
      });
    });
  });
  const gravar = linhas =>
    fetch(A1.rest('a1_stages'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(linhas)
    })
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
  // Os selos são de 2026-11-03. Num banco que ainda não tem a coluna, o funil
  // nasce sem eles em vez de não nascer.
  let created = await gravar(rows);
  if (!Array.isArray(created)) created = await gravar(rows.map(({ selo: _selo, ...r }) => r));
  return Array.isArray(created) ? created.sort((a, b) => a.position - b.position) : [];
}

// As visitas que vêm pela frente, por lead. A agenda só mostra a cada um o que é
// dele (ou para ele): é o mesmo recorte aqui.
async function carregarVisitas() {
  const linhas = await A1.buscarTudo(
    `${A1.rest('a1_agenda')}?tipo=eq.visita&lead_id=not.is.null&concluido_em=is.null&data=gte.${hojeISO()}&select=id,lead_id,data,hora_inicio&order=data.asc,hora_inicio.asc`
  )
    .then(r => r.linhas || [])
    .catch(() => []);
  G.visitas = {};
  (Array.isArray(linhas) ? linhas : []).forEach(v => {
    if (v && v.lead_id && !G.visitas[v.lead_id]) G.visitas[v.lead_id] = v;
  });
}

// ─── Selos do funil ──────────────────────────────────────────────────────────
// AGENDAMENTO  entrar na etapa pede a visita (vai para a agenda)
// PRE_ANALISE  só nesta etapa o lead vira pré-análise
// GANHO        fim positivo, qualquer que seja o nome da etapa
// PERDIDO      fim negativo: pede o motivo da perda
// Um selo por funil; quem põe é o editor de Workflow (a1_crm_definir_selo).
const SELO_ROTULO = {
  AGENDAMENTO: 'Visita',
  PRE_ANALISE: 'Pré-análise',
  EM_ATENDIMENTO: 'Em atendimento',
  GANHO: 'Ganho',
  PERDIDO: 'Perdido'
};
function etapaComSelo(pk, selo) {
  return pipeStages(pk).find(s => s.selo === selo) || null;
}
function ehEtapaGanho(st) {
  if (!st) return false;
  return etapaComSelo(pipeOf(st), 'GANHO') ? st.selo === 'GANHO' : !!st.is_final && isGanhoNome(st.name);
}
function ehEtapaPerdido(st) {
  if (!st) return false;
  return etapaComSelo(pipeOf(st), 'PERDIDO')
    ? st.selo === 'PERDIDO'
    : !!st.is_final && /perdid|descart|sem interesse/i.test(st.name || '');
}

function stageMap() {
  return Object.fromEntries(G.stages.map(s => [s.id, s]));
}
function pipeOf(stage) {
  return (stage && stage.group_key) || 'geral';
}
function pipeKeys() {
  const seen = [];
  G.stages.forEach(s => {
    const k = pipeOf(s);
    if (!seen.includes(k)) seen.push(k);
  });
  return seen;
}
function pipeLabel(k) {
  return (DEFAULT_PIPELINES[k] && DEFAULT_PIPELINES[k].label) || (k === 'geral' ? 'Funil' : k);
}
function pipeStages(k) {
  return G.stages.filter(s => pipeOf(s) === k);
}
function leadPipe(l) {
  const s = stageMap()[l.stage_id];
  return pipeOf(s);
}

function populatePipeSelector() {
  const sel = document.getElementById('pipe-sel');
  sel.innerHTML = pipeKeys()
    .map(k => `<option value="${k}" ${k === G.pipe ? 'selected' : ''}>${esc(pipeLabel(k))}</option>`)
    .join('');
}
function onPipeChange() {
  G.pipe = document.getElementById('pipe-sel').value;
  renderFunil();
}

// ─── Lead scoring / temperatura ───────────────────────────────────────────────
/* ── O DONO DO LEAD ────────────────────────────────────────────────────────
   Regra do dono, dita assim: "se um corretor criar um lead, esse lead tem que
   ser automaticamente vinculado a ele, e ele nao pode desvincular o lead dele,
   fica vinculado o corretor e a imobiliaria". O gestor tem o poder — ele
   escolhe na criacao e transfere depois.

   Isto aqui e a TELA. Quem impede de verdade e o banco: a politica
   a1_cases_crm_scope_update exige, no `with check`, que a linha resultante
   continue com o nome de quem esta editando. Esconder o campo e conveniencia;
   se fosse so isso, um PATCH pelo console passaria por cima.                */

function souCorretor() {
  return G.user?.role === 'partner' && G.user?.type === 'corretor';
}

// A imobiliaria do corretor mora em a1_partners.extra.imobiliaria_id, gravada
// pelo gestor em Configuracoes. Ela viaja junto com o lead porque a comissao e
// da imobiliaria, nao so da pessoa — e um lead sem ela obriga alguem a
// descobrir depois de quem era.
async function carregarMinhaImobiliaria() {
  if (!souCorretor()) return;
  try {
    const eu = await fetch(`${A1.rest('a1_partners')}?id=eq.${G.user.id}&select=extra`, {
      headers: A1.headers()
    }).then(r => (r.ok ? r.json() : []));
    const idImob = eu && eu[0] && eu[0].extra && eu[0].extra.imobiliaria_id;
    if (!idImob) return;
    const im = await fetch(`${A1.rest('a1_partners')}?id=eq.${idImob}&select=id,name`, {
      headers: A1.headers()
    }).then(r => (r.ok ? r.json() : []));
    G.minhaImobiliaria = (im && im[0] && im[0].name) || '';
    G.minhaImobiliariaId = (im && im[0] && im[0].id) || null;
  } catch {
    /* sem vinculo cadastrado, o lead nasce so com o corretor */
  }
}

function leadScore(l) {
  let s = 0;
  const q = (l.payload && l.payload.qual) || {};
  if (l.client_phone) s += 15;
  if (l.client_email) s += 10;
  if (l.development) s += 8;
  if (q.finalidade) s += 8;
  if (q.tipo) s += 6;
  if (q.bairro) s += 8;
  if (q.preco_max || q.preco_min) s += 10;
  if (q.fgts) s += 10;
  if (q.permuta) s += 4;
  if (l.contract_value) s += 10;
  if (l.broker_name) s += 5;
  if (l.payload && l.payload.proposta) s += 6;
  return Math.min(100, s);
}
function leadTemp(s) {
  return s >= 70
    ? { k: 'Quente', c: '#ef4444' }
    : s >= 40
      ? { k: 'Morno', c: '#f59e0b' }
      : { k: 'Frio', c: '#0ea5e9' };
}

// ─── Funil ────────────────────────────────────────────────────────────────────
function filteredLeads() {
  const q = (document.getElementById('lead-search').value || '').toLowerCase();
  const src = document.getElementById('lead-src-filter').value || '';
  return G.leads.filter(l => {
    if (l.payload && l.payload.archived) return false;
    if (leadPipe(l) !== G.pipe) return false;
    if (src && (l.partner_name || '') !== src) return false;
    if (q) {
      const hay =
        `${l.client_name || ''} ${l.client_phone || ''} ${l.client_email || ''} ${l.development || ''} ${(l.payload && l.payload.qual && l.payload.qual.bairro) || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function taskState(l) {
  const ag = G.agendaTasks[l.id];
  const legado = l.payload && l.payload.task;
  const t = ag ? { id: ag.id, date: ag.data, desc: ag.titulo || ag.descricao || '' } : legado;
  if (!t || !t.date) return null;
  // Quando uma tarefa já foi vinculada à Agenda, a Agenda é a fonte de
  // verdade. Se ela foi concluída/excluída por lá, não ressuscitamos a cópia
  // antiga do payload do Lead.
  if (!ag && legado && legado.agenda_id) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const d = new Date(t.date + 'T00:00:00');
  return {
    id: t.id || t.agenda_id || null,
    over: d < today,
    today: d.getTime() === today.getTime(),
    date: t.date,
    desc: t.desc || ''
  };
}

const estaVisivel = id => {
  const n = document.getElementById(id);
  return !!n && n.style.display !== 'none';
};

// O quadro só é desenhado com a aba dele à vista: na Listagem e no Dashboard,
// montar milhares de cartões escondidos travava a tela por nada. Quem volta para
// o Andamento passa por switchTab, que desenha com o que houver de mais novo.
function renderFunil() {
  if (!estaVisivel('tab-funil')) return;
  const board = document.getElementById('kanban');
  const sts = pipeStages(G.pipe);
  if (!sts.length) {
    board.innerHTML =
      '<div style="color:var(--t3);padding:1rem">Nenhuma etapa neste pipeline. Configure em Configurações → Funil.</div>';
    return;
  }
  const leads = filteredLeads();
  const byStage = {};
  sts.forEach(s => (byStage[s.id] = []));
  leads.forEach(l => {
    if (byStage[l.stage_id] !== undefined) byStage[l.stage_id].push(l);
  });
  board.innerHTML = sts
    .map(s => {
      const list = byStage[s.id] || [];
      const val = list.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
      return `<div class="k-col">
      <div class="k-col-header" style="background:${cor(s.color)}"><span>${esc(s.name)}${s.selo && SELO_ROTULO[s.selo] ? `<span class="k-col-selo">${esc(SELO_ROTULO[s.selo])}</span>` : ''}</span><span class="k-col-count">${list.length}</span></div>
      <div class="k-col-fin"><span>Valor</span><b>${fmtBRL(val)}</b></div>
      <div class="k-col-body" data-stage="${s.id}" data-acao-dragover="dOver" data-acao-drop="dDrop" data-acao-dragleave="saiuDaColuna">
        ${emLotes('crm:' + s.id, list, leadCard)}
      </div></div>`;
    })
    .join('');
  document.getElementById('lead-count').textContent = `${leads.length} lead${leads.length !== 1 ? 's' : ''}`;
}

function quandoVisita(v) {
  const [, m, d] = String(v.data).slice(0, 10).split('-');
  return `${d}/${m}` + (v.hora_inicio ? ' ' + String(v.hora_inicio).slice(0, 5) : '');
}
function chipVisita(l) {
  const v = G.visitas[l.id];
  if (!v || !v.data) return '';
  return `<span class="chip visita" title="Visita agendada">Visita ${esc(quandoVisita(v))}</span>`;
}

function leadCard(l) {
  const sm = stageMap()[l.stage_id];
  const sc = leadScore(l);
  const tp = leadTemp(sc);
  const ts = taskState(l);
  const phone = (l.client_phone || '').replace(/\D/g, '');
  return `<div class="lead-card${novosAoVivo.has(l.id) ? ' lead-novo' : ''}" draggable="true" data-id="${l.id}" style="border-left-color:${cor(sm && sm.color, '#6B827D')}"
    data-acao-dragstart="dStart" data-acao-dragend="soltouCartao" data-acao="openLead">
    <div class="lead-top"><div class="lead-name">${seloCanalDoLead(l, 18)}<span>${esc(l.client_name || 'Sem nome')}</span></div><span class="temp" style="background:${tp.c}" title="Score ${sc}/100">${tp.k} ${sc}</span></div>
    ${l.client_phone ? `<div class="lead-line">📞 ${esc(l.client_phone)}</div>` : ''}
    ${l.development ? `<div class="lead-line">🏠 ${esc(l.development)}</div>` : ''}
    <div class="lead-chips">
      ${chipPrazo(G.prazos[l.id])}
      ${l.partner_name ? `<span class="chip src">${esc(l.partner_name)}</span>` : ''}
      ${l.broker_name ? `<span class="chip">${esc(l.broker_name)}</span>` : ''}
      ${l.contract_value ? `<span class="chip val">${fmtBRL(l.contract_value)}</span>` : ''}
      ${ts ? `<span class="chip task ${ts.over ? 'over' : ''}" title="${esc(ts.desc)}">⏰ ${ts.over ? 'atrasada' : fmtDate(ts.date)}</span>` : ''}
      ${chipVisita(l)}
    </div>
    <div class="lead-foot"><span class="date">${fmtDate(l.created_at)}</span>
      <div style="display:flex;gap:.3rem">
        ${phone ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waToSemAbrir" data-phone="${esc(phone)}" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button>` : ''}
        <button class="mini-btn">Gerenciar</button>
      </div>
    </div></div>`;
}

// ─── Drag & drop ───────────────────────────────────────────────────────────────
let dragId = null;
function dStart(e, el) {
  dragId = el.dataset.id;
  el.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
}
function dOver(e, col) {
  e.preventDefault();
  col.classList.add('drag-over');
}
function dDrop(e, el) {
  e.preventDefault();
  el.classList.remove('drag-over');
  if (dragId) moveLead(dragId, el.dataset.stage);
}

// Devolve true se o lead mudou de etapa. Etapa com selo pergunta antes: a
// visita (Agendamento) ou o motivo (Perdido). Cancelar deixa o lead onde está.
async function moveLead(id, stageId) {
  const l = G.leads.find(x => x.id === id);
  const st = G.stages.find(s => s.id === stageId);
  if (!l || !st || l.stage_id === stageId) return false;
  if (st.selo === 'AGENDAMENTO' && !(await pedirVisita(l, st))) {
    renderFunil();
    return false;
  }
  let perda = null;
  if (st.selo === 'PERDIDO') {
    perda = await pedirMotivoPerda(l, st);
    if (!perda) {
      renderFunil();
      return false;
    }
  }
  const prev = stageMap()[l.stage_id];
  const antes = {
    stage_id: l.stage_id,
    stage_name: l.stage_name,
    stage_entered_at: l.stage_entered_at,
    payload: l.payload
  };
  l.stage_id = stageId;
  l.stage_name = st.name;
  l.stage_entered_at = new Date().toISOString();
  /** @type {Record<string, any>} */
  const corpo = { stage_id: stageId, stage_name: st.name, stage_entered_at: l.stage_entered_at };
  if (perda) {
    l.payload = { ...(l.payload || {}), perda };
    corpo.payload = l.payload;
  }
  renderFunil();
  const gravou = await fetch(`${A1.rest('a1_cases')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  }).catch(() => null);
  // Mudança recusada não entra no histórico (a linha do tempo contaria uma
  // movimentação que não aconteceu), e o cartão volta para onde o lead está.
  if (!gravou || !gravou.ok) {
    Object.assign(l, antes);
    renderFunil();
    toast('O banco recusou a mudança de etapa. O lead continua onde estava.', 'error');
    return false;
  }
  fetch(A1.rest('a1_stage_history'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      stage_id: stageId,
      stage_name: st.name,
      entered_at: l.stage_entered_at
    })
  }).catch(() => {});
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: id,
      type: 'stage_change',
      description:
        `Movido de "${prev ? prev.name : '—'}" para "${st.name}"` +
        (perda ? ` · motivo: ${[perda.motivo, perda.obs].filter(Boolean).join(' · ')}` : ''),
      actor_name: G.user.name
    })
  }).catch(() => {});
  if (PROP_STAGE_RE.test(st.name) && !(l.payload && l.payload.proposta))
    toast('Etapa de proposta: registre a proposta na aba Proposta do lead', 'info');
  return true;
}

// ─── O popup da etapa com selo ───────────────────────────────────────────────
/** @type {{resolver:(v:any)=>void, confirmar:()=>Promise<any>}|null} */
let SELO_PEDIDO = null;
function pedirNoSelo({ titulo, sub, corpo, botao, confirmar }) {
  // Um pedido de cada vez: um segundo arrasto com o popup aberto cancela o primeiro.
  if (SELO_PEDIDO) fecharSelo(null);
  return new Promise(resolver => {
    SELO_PEDIDO = { resolver, confirmar };
    document.getElementById('ms-title').textContent = titulo;
    document.getElementById('ms-sub').textContent = sub || '';
    document.getElementById('ms-body').innerHTML = corpo;
    document.getElementById('ms-erro').textContent = '';
    const ok = /** @type {HTMLButtonElement} */ (document.getElementById('ms-ok'));
    ok.textContent = botao;
    ok.disabled = false;
    document.getElementById('modal-selo').classList.remove('hidden');
    const primeiro = /** @type {HTMLElement|null} */ (
      document.querySelector('#ms-body input, #ms-body select, #ms-body textarea')
    );
    if (primeiro) primeiro.focus();
  });
}
function fecharSelo(valor) {
  const p = SELO_PEDIDO;
  SELO_PEDIDO = null;
  document.getElementById('modal-selo').classList.add('hidden');
  if (p) p.resolver(valor);
}
async function seloConfirmar() {
  const p = SELO_PEDIDO;
  if (!p) return;
  const ok = /** @type {HTMLButtonElement} */ (document.getElementById('ms-ok'));
  const erro = document.getElementById('ms-erro');
  erro.textContent = '';
  ok.disabled = true;
  try {
    const r = await p.confirmar();
    if (SELO_PEDIDO !== p) return;
    if (!r || r.erro) {
      erro.textContent = (r && r.erro) || 'Não foi possível concluir.';
      return;
    }
    fecharSelo(r);
  } finally {
    ok.disabled = false;
  }
}
const valSelo = id => {
  const el = /** @type {HTMLInputElement|null} */ (document.getElementById(id));
  return el ? el.value.trim() : '';
};

// Visita: data, horário, local e observação. Vai para a agenda do corretor e da
// imobiliária do lead pela função do banco, que confere se quem agenda enxerga
// o lead e registra no histórico.
function pedirVisita(l, st) {
  const quem = [l.broker_name, l.real_estate_name].filter(Boolean);
  return pedirNoSelo({
    titulo: 'Agendar visita',
    sub: `${l.client_name || 'Lead'} · etapa "${st.name}"`,
    botao: 'Agendar e mover',
    corpo: `<div class="fgrid" style="grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)">
        <div class="fg"><label>Data *</label><input id="mv-data" type="date" value="${esc(hojeISO())}"></div>
        <div class="fg"><label>Início</label><input id="mv-ini" type="time"></div>
        <div class="fg"><label>Fim</label><input id="mv-fim" type="time"></div>
      </div>
      <div class="fgrid" style="margin-top:.75rem">
        <div class="fg full"><label>Local</label><input id="mv-local" value="${esc(l.development || '')}" placeholder="Stand, decorado, endereço do imóvel…"></div>
        <div class="fg full"><label>Observação</label><textarea id="mv-obs" rows="3" placeholder="Quem vai, o que levar, o que o cliente quer ver…"></textarea></div>
      </div>
      <div style="font-size:.74rem;color:var(--t3);margin-top:.75rem;line-height:1.5">
        ${quem.length ? `Vai para a agenda de <b>${quem.map(esc).join('</b> e de <b>')}</b>, na tela Geral.` : 'O lead não tem corretor nem imobiliária: a visita vai para a sua agenda.'}</div>`,
    confirmar: async () => {
      const data = valSelo('mv-data');
      const ini = valSelo('mv-ini');
      const fim = valSelo('mv-fim');
      if (!data) return { erro: 'Informe a data da visita.' };
      if (fim && !ini) return { erro: 'Informe o horário de início.' };
      if (ini && fim && fim < ini) return { erro: 'O fim está antes do início.' };
      const res = await fetch(A1.rpc('a1_crm_agendar_visita'), {
        method: 'POST',
        headers: A1.headers(),
        body: JSON.stringify({
          p_lead: l.id,
          p_data: data,
          p_hora_inicio: ini || null,
          p_hora_fim: fim || null,
          p_local: valSelo('mv-local') || null,
          p_observacao: valSelo('mv-obs') || null
        })
      }).catch(() => null);
      const j = res ? await res.json().catch(() => null) : null;
      if (!res || !res.ok) {
        const m = (j && j.message) || '';
        return {
          erro: /sem_acesso|nao_encontrado/.test(m)
            ? 'Você não tem acesso a este lead.'
            : /modulo_desabilitado/.test(m)
              ? 'O módulo Leads está desligado para este cliente.'
              : 'Não foi possível agendar a visita. Tente de novo.'
        };
      }
      if (j && j.ok === false)
        return {
          erro:
            {
              visita_sem_data: 'Informe a data da visita.',
              visita_hora_invertida: 'O fim está antes do início.'
            }[j.erro] || 'Não foi possível agendar a visita.'
        };
      const atual = G.visitas[l.id];
      if (data >= hojeISO() && (!atual || data < String(atual.data)))
        G.visitas[l.id] = { lead_id: l.id, data, hora_inicio: ini || null };
      toast('Visita agendada e enviada para a agenda', 'success');
      return { ok: true };
    }
  });
}

// Perdido: o motivo, do catálogo de Motivos de perda (Configurações), e uma
// observação. Fica no lead (payload.perda) e no histórico.
async function pedirMotivoPerda(l, st) {
  const motivos = (await loadCad('motivos_perda').catch(() => [])).filter(
    m => m && m.name && m.active !== false
  );
  return pedirNoSelo({
    titulo: 'Motivo da perda',
    sub: `${l.client_name || 'Lead'} · etapa "${st.name}"`,
    botao: 'Registrar e mover',
    corpo: `<div class="fgrid">
        ${
          motivos.length
            ? `<div class="fg full"><label>Motivo *</label><select id="mp-motivo"><option value="">Escolha…</option>${motivos
                .map(m => `<option>${esc(m.name)}</option>`)
                .join('')}<option value="Outro">Outro</option></select></div>`
            : ''
        }
        <div class="fg full"><label>${motivos.length ? 'Observação' : 'Motivo *'}</label>
          <textarea id="mp-obs" rows="3" placeholder="O que aconteceu?"></textarea></div>
      </div>
      ${motivos.length ? '' : '<div style="font-size:.72rem;color:var(--t3);margin-top:.6rem">O catálogo de motivos fica em Configurações › Leads › Motivos de perda.</div>'}`,
    confirmar: async () => {
      const motivo = valSelo('mp-motivo');
      const obs = valSelo('mp-obs');
      if (motivos.length && !motivo) return { erro: 'Escolha o motivo da perda.' };
      if (motivo === 'Outro' && !obs) return { erro: 'Conte em observação qual foi o motivo.' };
      if (!motivos.length && !obs) return { erro: 'Conte qual foi o motivo da perda.' };
      return {
        motivo: motivo || null,
        obs: obs || null,
        em: new Date().toISOString(),
        por: G.user.name || null
      };
    }
  });
}

// ─── WhatsApp click-to-chat ─────────────────────────────────────────────────────
function waTo(phone, id) {
  const digits = (phone || '').replace(/\D/g, '');
  if (!digits) {
    toast('Sem telefone', 'error');
    return;
  }
  const num = digits.length <= 11 ? '55' + digits : digits;
  window.open(`https://wa.me/${num}`, '_blank', 'noopener');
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
function waLead() {
  const l = G.editingData || {};
  waTo(l.client_phone, G.editingId);
}

// IDs ficam no payload para não duplicarmos nomes como relacionamento. As
// colunas textuais continuam sendo preenchidas porque relatórios e registros
// antigos ainda as consomem. Ao abrir um legado sem ID, tentamos casar pelo
// nome; se o cadastro já não existir, mostramos a opção histórica sem permitir
// que o usuário invente outra por digitação livre.
function crmRefs(l) {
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
function crmOpcoes(lista, selecionado, legado, vazio) {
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
function crmEscolha(id, lista, legado) {
  const valor = val(id);
  if (!valor) return { id: null, name: '' };
  if (valor.startsWith('legacy:')) return { id: null, name: valor.slice(7) || legado || '' };
  const item = crmAtivos(lista).find(x => x._crmValor === valor);
  return { id: item ? item.id : null, name: item ? item.name : legado || '' };
}
function crmPreencherNovo() {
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
      crm_refs: { origem_id: origem.id, corretor_id: corretor.id, imobiliaria_id: imob.id }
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

// ─── Manage lead ───────────────────────────────────────────────────────────────
function openLead(id) {
  const l = G.leads.find(x => x.id === id);
  if (!l) return;
  G.editingId = id;
  G.editingData = { ...l, payload: { ...(l.payload || {}) } };
  document.getElementById('ml-title').textContent = l.client_name || 'Lead';
  const sc = leadScore(l);
  document.getElementById('ml-sub').textContent =
    `${pipeLabel(leadPipe(l))} · Score ${sc}/100 (${leadTemp(sc).k})`;
  const sts = pipeStages(leadPipe(l));
  document.getElementById('ml-stage').innerHTML = sts
    .map(s => `<option value="${s.id}" ${s.id === l.stage_id ? 'selected' : ''}>${esc(s.name)}</option>`)
    .join('');
  document.querySelectorAll('#modal-lead .modal-tab').forEach(t => t.classList.remove('active'));
  document.querySelector('#modal-lead .modal-tab[data-mt="dados"]').classList.add('active');
  G.activeMt = 'dados';
  renderLeadDados();
  pintarBotaoPreAnalise(l);
  document.getElementById('modal-lead').classList.remove('hidden');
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
        <select id="e-broker" ${souCorretor() ? 'disabled title="O lead é seu. Só um gestor pode transferi-lo."' : ''}>${crmOpcoes(G.corretores, refs.corretor_id, l.broker_name || '', '— sem corretor —')}</select></div>
      <div class="fg"><label>Imobiliária</label>
        <select id="e-imob" ${souCorretor() ? 'disabled title="Vem do seu cadastro. Quem altera é o gestor."' : ''}>${crmOpcoes(G.imobiliarias, refs.imobiliaria_id, l.real_estate_name || '', '— sem imobiliária —')}</select></div>
      <div class="fg full"><label>Interesse (empreendimento/imóvel)</label><input id="e-interest" value="${esc(l.development || '')}"></div>
      <div class="fg"><label>Valor do negócio (R$)</label><input id="e-value" type="number" step="0.01" value="${esc(l.contract_value || '')}"></div>
      <div class="fg full"><label>Observações</label><textarea id="e-obs" rows="3">${esc(l.observations || '')}</textarea></div>
    </div>`;
}
function renderLeadQual() {
  const q = (G.editingData && G.editingData.payload && G.editingData.payload.qual) || {};
  document.getElementById('ml-body').innerHTML = `
    <div class="fgrid">
      <div class="fg"><label>Finalidade</label><select id="q-finalidade"><option value="">—</option>${['Compra', 'Locação', 'Investimento'].map(o => `<option ${q.finalidade === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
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
async function saveLead() {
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
  const payload = {
    ...(G.editingData.payload || {}),
    crm_refs: { ...refsAtuais, origem_id: origem.id, corretor_id: corretor.id, imobiliaria_id: imob.id }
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
async function saveQual() {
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
async function saveProposta() {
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
async function saveTask() {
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
  // Cancelou a visita ou o motivo: o seletor volta para onde o lead está.
  sel.value = l.stage_id;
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
    renderFunil();
    refreshTaskBadge();
    toast('Lead arquivado', 'info');
  }
}

// ─── Tarefas ─────────────────────────────────────────────────────────────────
function pendingTasks() {
  return G.leads
    .filter(l => !(l.payload && l.payload.archived))
    .map(l => ({ l, t: taskState(l) }))
    .filter(x => x.t)
    .sort((a, b) => new Date(a.t.date) - new Date(b.t.date));
}
function refreshTaskBadge() {
  const over = pendingTasks().filter(x => x.t.over || x.t.today).length;
  // O selo mora na sub-barra, que e desenhada pelo casco DEPOIS que esta tela
  // carrega os dados. Se ainda nao existe, nao ha o que atualizar — e derrubar
  // a tela inteira por causa de um contador seria trocar um numero por nada.
  const el = document.getElementById('task-badge');
  if (el) el.textContent = over ? String(over) : '';
}
function renderTarefas() {
  const el = document.getElementById('tab-tarefas');
  const list = pendingTasks();
  if (!list.length) {
    el.innerHTML =
      '<div class="panel" style="padding:2rem;text-align:center;color:var(--t3)">Nenhuma tarefa/follow-up agendado.</div>';
    return;
  }
  el.innerHTML = `<div class="panel" style="overflow:hidden"><table class="pt-table"><thead><tr><th>Quando</th><th>Lead</th><th>Ação</th><th>Corretor</th><th></th></tr></thead><tbody>${list
    .map(
      ({ l, t }) => `<tr>
      <td><span class="pt-badge ${t.over ? 'pt-off' : t.today ? '' : 'pt-on'}" style="${t.today && !t.over ? 'background:#fef9c3;color:#854d0e' : ''}">${t.over ? 'Atrasada · ' : t.today ? 'Hoje · ' : ''}${fmtDate(t.date)}</span></td>
      <td><b>${esc(l.client_name || '')}</b>${l.client_phone ? `<div style="font-size:.7rem;color:var(--t3)">${esc(l.client_phone)}</div>` : ''}</td>
      <td>${esc(t.desc || '—')}</td>
      <td>${esc(l.broker_name || '—')}</td>
      <td style="text-align:right;white-space:nowrap">${(l.client_phone || '').replace(/\\D/g, '') ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waTo" data-phone="${esc((l.client_phone || '').replace(/\\D/g, ''))}" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button> ` : ''}<button class="mini-btn" data-acao="openLead" data-id="${esc(l.id)}">Abrir</button></td>
    </tr>`
    )
    .join('')}</tbody></table></div>`;
}

/* ─── Listagem ─────────────────────────────────────────────────────────────
   A carteira inteira numa tabela. O quadro responde "onde esta cada lead"; a
   listagem responde "o que eu tenho na mao" — e e nela que se cobra, se ordena
   por valor e se exporta. Todo modulo do sistema tem as duas vistas.

   Ordena no navegador de proposito: a lista ja esta carregada para o quadro, e
   uma segunda ida ao servidor para reordenar o que esta na memoria seria
   trabalho a mais para dar a mesma resposta.                                 */

const LL = { ord: 'created_at', desc: true };

function popularFiltrosLista() {
  const leads = G.leads.filter(l => !(l.payload && l.payload.archived));
  const enche = (id, lista, atual) => {
    const el = document.getElementById(id);
    if (!el) return;
    const v = atual != null ? atual : el.value;
    const rotulo = el.options[0] ? el.options[0].textContent : '';
    el.innerHTML =
      `<option value="">${esc(rotulo)}</option>` +
      lista.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
    el.value = v;
  };
  enche('ll-etapa', [...new Set(G.stages.map(s => s.name).filter(Boolean))]);
  enche('ll-origem', [...new Set(leads.map(l => l.partner_name).filter(Boolean))].sort());
  enche('ll-corretor', [...new Set(leads.map(l => l.broker_name).filter(Boolean))].sort());
}

function leadsDaLista() {
  const q = (document.getElementById('ll-busca')?.value || '').trim().toLowerCase();
  const et = document.getElementById('ll-etapa')?.value || '';
  const or = document.getElementById('ll-origem')?.value || '';
  const co = document.getElementById('ll-corretor')?.value || '';
  const tp = document.getElementById('ll-temp')?.value || '';
  const sm = stageMap();
  return G.leads.filter(l => {
    if (l.payload && l.payload.archived) return false;
    if (et && (sm[l.stage_id] || {}).name !== et) return false;
    if (or && (l.partner_name || '') !== or) return false;
    if (co && (l.broker_name || '') !== co) return false;
    if (tp && leadTemp(leadScore(l)).k !== tp) return false;
    if (q) {
      const alvo = [l.client_name, l.client_phone, l.client_email, l.development]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!alvo.includes(q)) return false;
    }
    return true;
  });
}

function ordenarLista(col) {
  if (LL.ord === col) LL.desc = !LL.desc;
  else {
    LL.ord = col;
    LL.desc = true;
  }
  renderLista();
}

function renderLista() {
  const alvo = document.getElementById('ll-corpo');
  if (!alvo) return;
  const sm = stageMap();
  const linhas = leadsDaLista()
    .slice()
    .sort((a, b) => {
      const val = l => {
        switch (LL.ord) {
          case 'nome':
            return (l.client_name || '').toLowerCase();
          case 'etapa':
            return (sm[l.stage_id] || {}).position ?? 99;
          case 'score':
            return leadScore(l);
          case 'valor':
            return Number(l.contract_value) || 0;
          case 'corretor':
            return (l.broker_name || '').toLowerCase();
          default:
            return l.created_at || '';
        }
      };
      const x = val(a),
        y = val(b);
      if (x === y) return 0;
      return (x > y ? 1 : -1) * (LL.desc ? -1 : 1);
    });

  const conta = document.getElementById('ll-conta');
  if (conta) conta.textContent = `${linhas.length} de ${G.leads.length} lead(s)`;

  if (!linhas.length) {
    alvo.innerHTML = `<div style="padding:2.4rem;text-align:center;color:var(--t3);font-size:.8rem">
      Nenhum lead com esses filtros. Limpe a busca ou crie o primeiro pelo botão do cabeçalho.</div>`;
    return;
  }

  const seta = c => (LL.ord === c ? (LL.desc ? ' ↓' : ' ↑') : '');
  const cab = [
    ['nome', 'Lead'],
    ['etapa', 'Etapa'],
    ['score', 'Temperatura'],
    ['valor', 'Valor'],
    ['corretor', 'Corretor'],
    ['created_at', 'Entrou em']
  ];
  alvo.innerHTML = `<table class="pt-table" style="width:100%">
    <thead><tr>${cab
      .map(
        ([c, r]) =>
          `<th style="cursor:pointer;white-space:nowrap" data-acao="ordenarLista" data-col="${esc(c)}">${esc(r)}${seta(c)}</th>`
      )
      .join('')}
      <th style="width:1%"></th></tr></thead>
    <tbody>${linhas
      .map(l => {
        const st = sm[l.stage_id] || {};
        const sc = leadScore(l),
          tp = leadTemp(sc);
        const ts = taskState(l);
        const fone = (l.client_phone || '').replace(/\D/g, '');
        return `<tr style="cursor:pointer" data-acao="openLead" data-id="${esc(l.id)}">
        <td><b style="display:inline-flex;align-items:center;gap:.35rem">${seloCanalDoLead(l, 16)}${esc(l.client_name || 'Sem nome')}</b>
          <div style="font-size:.69rem;color:var(--t3)">${
            [l.client_phone, l.client_email].filter(Boolean).map(esc).join(' · ') || '—'
          }</div></td>
        <td><span class="chip" style="background:${cor(st.color, '#6B827D')}22;color:${cor(st.color, '#6B827D')}">${esc(st.name || '—')}</span>
          ${ts ? `<div style="font-size:.66rem;color:${ts.over ? 'var(--red)' : 'var(--t3)'}">⏰ ${ts.over ? 'tarefa atrasada' : fmtDate(ts.date)}</div>` : ''}</td>
        <td><span class="temp" style="background:${tp.c}">${tp.k} ${sc}</span></td>
        <td style="white-space:nowrap">${l.contract_value ? `<b>${fmtBRL(l.contract_value)}</b>` : '—'}</td>
        <td>${esc(l.broker_name || '—')}</td>
        <td style="white-space:nowrap;color:var(--t3)">${fmtDate(l.created_at)}</td>
        <td style="white-space:nowrap;text-align:right">${
          fone
            ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waToSemAbrir" data-phone="${esc(fone)}" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button> `
            : ''
        }
          <button class="mini-btn">Abrir</button></td>
      </tr>`;
      })
      .join('')}</tbody></table>`;
}

// CSV do que esta na tela, e nao da tabela inteira: o gestor exporta o recorte
// que acabou de montar com os filtros. Exportar tudo ignorando o filtro e o
// jeito de entregar uma planilha que ninguem pediu.
function exportarLeads() {
  const sm = stageMap();
  const linhas = leadsDaLista();
  if (!linhas.length) {
    toast('Nada para exportar com esses filtros', 'info');
    return;
  }
  const cols = [
    'Lead',
    'Telefone',
    'E-mail',
    'Etapa',
    'Score',
    'Temperatura',
    'Valor',
    'Origem',
    'Corretor',
    'Entrou em'
  ];
  const corpo = linhas.map(l => {
    const sc = leadScore(l);
    return [
      l.client_name,
      l.client_phone,
      l.client_email,
      (sm[l.stage_id] || {}).name,
      sc,
      leadTemp(sc).k,
      l.contract_value || '',
      l.partner_name,
      l.broker_name,
      fmtDate(l.created_at)
    ]
      .map(campoCsv)
      .join(';');
  });
  // BOM na frente: sem ele o Excel em portugues abre acento como caractere
  // quebrado, e o gestor conclui que o sistema gravou errado.
  const csv = '\ufeff' + [cols.map(campoCsv).join(';')].concat(corpo).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `leads-${hojeISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// ─── Dashboard ───────────────────────────────────────────────────────────────
//
// O QUE ESTE PAINEL RESPONDE
// Um funil de leads só tem três perguntas de verdade, e o painel antigo não
// respondia nenhuma: (1) estou recebendo lead? (2) estou ATENDENDO o que
// recebo? (3) o que entra vira negócio, e em quanto tempo?
//
// Quantidade sozinha engana. "120 leads" é ótimo e é péssimo, e a diferença
// está em quantos ninguém tocou, quantos passaram do prazo de contato e quanto
// tempo o funil leva para fechar. É isso que está aqui.
//
// O RECORTE É POR SAFRA DE ENTRADA, e o seletor diz qual. Misturar lead de
// ontem com lead de um ano atrás numa taxa de conversão dá um número que sobe
// sozinho conforme o cliente envelhece.

// prazo: resumo por período; lido: quais já foram pedidos desde a última mudança.
const DASH = { dias: 30, prazo: {}, lido: {} };
function dashPeriodo(d) {
  DASH.dias = Number(d) || 0;
  renderDash();
}

// Sem primeiro contato registrado e sem tarefa marcada, ninguém pegou o lead.
// É o KPI mais importante da tela: lead sem dono é dinheiro parado na porta.
function leadSemToque(l) {
  const p = l.payload || {};
  return !p.task && !p.primeiro_contato && !l.broker_name;
}
function horasDesde(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  return isNaN(t) ? null : (Date.now() - t) / 36e5;
}

// Quanto cada corretor demora para falar com o lead que recebeu. Os números vêm
// prontos do banco (só para o gestor) e valem para as entregas do período.
async function lerResumoPrazo() {
  const dias = DASH.dias;
  if (!G.temCentral || G.user.role === 'partner' || DASH.lido[dias]) return;
  DASH.lido[dias] = true;
  const r = await fetch(A1.rpc('a1_lead_prazo_resumo'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_dias: dias })
  })
    .then(x => (x.ok ? x.json() : null))
    .catch(() => null);
  if (!r || !r.geral) return;
  DASH.prazo[dias] = r;
  if (DASH.dias === dias && estaVisivel('tab-dash')) renderDash();
}
function secaoPrazo() {
  const r = DASH.prazo[DASH.dias];
  if (!r) return '';
  const g = r.geral;
  const fechados = d => d.recebidos - d.esperando;
  const parte = d => (fechados(d) ? `${Math.round((d.no_prazo / fechados(d)) * 100)}%` : '—');
  const tempo = d => (d.mediana_min == null ? '—' : duracao(d.mediana_min));
  const vazio = r.ligado
    ? 'Nenhum lead entregue a corretor no período.'
    : 'Defina o prazo em Configurações › Leads › Roleta de distribuição para medir quanto cada corretor demora.';
  return `<section class="sb-card dash-prazo" style="margin-top:.8rem">
      <div class="sb-card-cab"><div><div class="sb-card-tit">Primeiro contato dos corretores</div>
        <div class="sb-card-sub">${
          g.recebidos ? `${parte(g)} no prazo. Metade dos contatos sai em até ${esc(tempo(g))}.` : esc(vazio)
        }</div></div></div>
      ${
        g.recebidos
          ? `<div class="sb-card-corpo" style="overflow-x:auto"><table class="dash-prazo-tab">
        <thead><tr><th>Corretor</th><th>Recebeu</th><th>No prazo</th><th>Atrasou</th><th title="O prazo venceu e o lead foi para outro corretor">Perdeu</th><th title="O prazo venceu e ninguém falou com o lead">Sem contato</th><th>Esperando</th><th title="Metade dos contatos sai em até este tempo">Demora</th></tr></thead>
        <tbody>${r.corretores
          .map(
            d =>
              `<tr><td>${esc(d.nome || 'Corretor removido')}</td><td>${esc(d.recebidos)}</td><td>${esc(d.no_prazo)} (${parte(d)})</td><td>${esc(d.atrasados)}</td><td>${esc(d.repassados)}</td><td>${esc(d.parados)}</td><td>${esc(d.esperando)}</td><td>${esc(tempo(d))}</td></tr>`
          )
          .join('')}</tbody></table></div>`
          : ''
      }
    </section>`;
}

function renderDash() {
  const el = document.getElementById('tab-dash');
  lerResumoPrazo();
  const sm = stageMap();
  const todos = G.leads.filter(l => !(l.payload && l.payload.archived));
  const corte = DASH.dias ? Date.now() - DASH.dias * 864e5 : 0;
  const safra = DASH.dias ? todos.filter(l => new Date(l.created_at).getTime() >= corte) : todos;

  // Ganho e perdido pelo selo da etapa; sem selo no funil, pelo nome, como antes.
  const fim = l => {
    const st = sm[l.stage_id];
    return !!st && (!!st.is_final || ehEtapaGanho(st) || ehEtapaPerdido(st));
  };
  const isGanho = l => ehEtapaGanho(sm[l.stage_id]);
  const isPerd = l => ehEtapaPerdido(sm[l.stage_id]);

  const abertos = todos.filter(l => !fim(l));
  const ganhos = safra.filter(isGanho);
  const perdidos = safra.filter(isPerd);
  const decididos = ganhos.length + perdidos.length;

  const vgv = ganhos.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
  const valorAberto = abertos.reduce((a, l) => a + (Number(l.contract_value) || 0), 0);
  const ticket = ganhos.length ? vgv / ganhos.length : null;

  // Conversão sobre quem JÁ FOI DECIDIDO, não sobre todo mundo. Dividir pelos
  // leads totais conta como "perda" quem ainda está em negociação, e faz a taxa
  // parecer pior quanto mais leads novos entram — exatamente ao contrário.
  const conv = decididos ? ganhos.length / decididos : null;

  const semToque = abertos.filter(leadSemToque);
  const parados = abertos.filter(l => {
    const h = horasDesde(l.stage_entered_at || l.created_at);
    return h != null && h > 7 * 24;
  });
  const tarefaAtrasada = abertos.filter(l => {
    const t = taskState(l);
    return t && t.over;
  });

  // Ciclo: da entrada até cair numa etapa final. Só quem fechou tem ciclo.
  const ciclos = ganhos
    .map(l => {
      const a = new Date(l.created_at).getTime();
      const b = new Date(l.updated_at || l.stage_entered_at || l.created_at).getTime();
      return isNaN(a) || isNaN(b) || b < a ? null : (b - a) / 864e5;
    })
    .filter(v => v != null)
    .sort((x, y) => x - y);
  const cicloMed = ciclos.length ? ciclos[Math.floor(ciclos.length / 2)] : null;

  // Entrada por semana, das últimas 8 — a resposta à pergunta "estou recebendo".
  const semanas = [];
  for (let k = 7; k >= 0; k--) {
    const de = Date.now() - (k + 1) * 7 * 864e5;
    const ate = Date.now() - k * 7 * 864e5;
    semanas.push({
      n: todos.filter(l => {
        const t = new Date(l.created_at).getTime();
        return t >= de && t < ate;
      }).length,
      rot: new Date(ate).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
    });
  }
  const topoSem = Math.max(1, ...semanas.map(x => x.n));

  const dia = n => (n == null ? '—' : n < 1 ? '<1d' : Math.round(n) + 'd');
  const pct = v => (v == null ? '—' : Math.round(v * 100) + '%');

  const kpi = (rot, val, sub, tom, tit) => `
    <div class="sb-kpi" data-tom="${tom || 'marca'}"${tit ? ` title="${esc(tit)}"` : ''}>
      <div class="sb-kpi-valor">${esc(String(val))}</div>
      <div class="sb-kpi-rot">${esc(rot)}</div>
      <div class="sb-kpi-sub">${esc(sub)}</div></div>`;

  // ── Funil, do topo ao fim, com a perda de cada degrau ──
  const sts = pipeStages(G.pipe).filter(x => (!x.is_final && !ehEtapaPerdido(x)) || ehEtapaGanho(x));
  const degraus = sts.map(st => ({
    nome: st.name,
    cor: st.color || '#0E8C7F',
    n: safra.filter(l => leadPassouPor(l, st, sm)).length
  }));
  const topoFun = Math.max(1, ...degraus.map(d => d.n));

  const rank = {};
  safra.forEach(l => {
    const b = l.broker_name || 'Sem corretor';
    rank[b] = rank[b] || { total: 0, ganho: 0, vgv: 0, sem: 0 };
    rank[b].total++;
    if (isGanho(l)) {
      rank[b].ganho++;
      rank[b].vgv += Number(l.contract_value) || 0;
    }
    if (leadSemToque(l) && !fim(l)) rank[b].sem++;
  });
  const ranking = Object.entries(rank)
    .sort((a, b) => b[1].vgv - a[1].vgv || b[1].ganho - a[1].ganho)
    .slice(0, 8);

  const porOrigem = {};
  safra.forEach(l => {
    const o = l.partner_name || 'Sem origem';
    porOrigem[o] = porOrigem[o] || { n: 0, ganho: 0 };
    porOrigem[o].n++;
    if (isGanho(l)) porOrigem[o].ganho++;
  });
  const origens = Object.entries(porOrigem)
    .sort((a, b) => b[1].n - a[1].n)
    .slice(0, 8);
  const topoOri = Math.max(1, ...origens.map(([, d]) => d.n));

  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:.5rem;flex-wrap:wrap;margin-bottom:.9rem">
      <span style="font-size:.7rem;font-weight:700;color:var(--t3)">SAFRA DE ENTRADA</span>
      ${[
        [7, '7 dias'],
        [30, '30 dias'],
        [90, '90 dias'],
        [0, 'Tudo']
      ]
        .map(
          ([d, r]) =>
            `<button class="sb-btn sb-btn-p${DASH.dias === d ? ' sb-btn-forte' : ''}"
           data-acao="dashPeriodo" data-d="${esc(d)}">${r}</button>`
        )
        .join('')}
      <span style="margin-left:auto;font-size:.7rem;color:var(--t3)">${safra.length} lead(s) na safra · ${abertos.length} em aberto agora</span>
    </div>

    <div class="sb-kpis">
      ${kpi(
        'Sem ninguém atendendo',
        semToque.length,
        semToque.length ? 'de ' + abertos.length + ' em aberto' : 'todo lead tem dono',
        semToque.length ? 'atraso' : 'marca',
        'Lead em aberto sem corretor, sem tarefa marcada e sem primeiro contato registrado. É o número que custa dinheiro: lead parado na porta.'
      )}
      ${kpi(
        'Tarefa atrasada',
        tarefaAtrasada.length,
        tarefaAtrasada.length ? 'follow-up vencido' : 'nenhum follow-up vencido',
        tarefaAtrasada.length ? 'atento' : 'marca',
        'Leads com tarefa marcada cuja data já passou.'
      )}
      ${kpi(
        'Parados há mais de 7 dias',
        parados.length,
        'sem mudar de etapa',
        parados.length ? 'atento' : 'neutro',
        'Contado pelo relógio da etapa atual — quem não anda, não avança nem sai.'
      )}
      ${kpi(
        'Conversão',
        pct(conv),
        decididos ? ganhos.length + ' de ' + decididos + ' decididos' : 'ninguém decidido ainda',
        'info',
        'Ganhos ÷ (ganhos + perdidos) da safra. Quem ainda negocia fica FORA da conta: contá-lo como perda faria a taxa cair só por entrar lead novo.'
      )}
      ${kpi(
        'Ciclo até o ganho',
        dia(cicloMed),
        ciclos.length ? 'mediana de ' + ciclos.length : 'sem ganho na safra',
        'info',
        'Mediana de dias entre a entrada do lead e o fechamento. A mediana, e não a média: um negócio de um ano puxa a média e não representa ninguém.'
      )}
      ${kpi('VGV ganho', fmtBRL(vgv), ganhos.length + ' negócio(s)', 'marca')}
      ${kpi(
        'Ticket médio',
        ticket == null ? '—' : fmtBRL(ticket),
        ganhos.length ? 'n = ' + ganhos.length : 'sem base',
        'marca',
        'Com poucos negócios no período o ticket balança demais para virar sinal de gestão — por isso o n vai junto.'
      )}
      ${kpi(
        'Em negociação',
        fmtBRL(valorAberto),
        abertos.length + ' lead(s)',
        'neutro',
        'Soma dos valores dos leads que ainda correm. É promessa, não previsão: não há probabilidade por etapa cadastrada.'
      )}
    </div>

    <div class="sb-grade sb-grade-2">
      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Funil — ${esc(pipeLabel(G.pipe))}</div>
          <div class="sb-card-sub">Quantos chegaram a cada degrau, e quanto se perde entre eles</div></div></div>
        <div class="sb-card-corpo">
          ${
            degraus.length
              ? degraus
                  .map((d, i) => {
                    const ant = i ? degraus[i - 1].n : null;
                    const queda = ant && ant > d.n ? Math.round((1 - d.n / ant) * 100) : 0;
                    return `<div style="padding:.5rem 0;border-bottom:1px solid var(--border)">
              <div style="display:flex;align-items:baseline;gap:.5rem;margin-bottom:.3rem">
                <span style="font-size:.78rem;font-weight:600">${esc(d.nome)}</span>
                <span style="margin-left:auto;font-family:var(--sb-mono);font-size:.76rem"><b>${d.n}</b></span>
                ${
                  queda
                    ? `<span style="font-size:.67rem;color:var(--red);min-width:3.2em;text-align:right">−${queda}%</span>`
                    : `<span style="min-width:3.2em"></span>`
                }
              </div>
              <div style="height:8px;border-radius:99px;background:var(--bg);overflow:hidden">
                <div style="height:100%;width:${Math.round((d.n / topoFun) * 100)}%;background:${esc(d.cor)};border-radius:99px"></div></div>
            </div>`;
                  })
                  .join('')
              : '<div class="sb-vazio"><p>Nenhuma etapa configurada neste funil.</p></div>'
          }
        </div>
      </section>

      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Entrada por semana</div>
          <div class="sb-card-sub">Últimas 8 semanas — a pergunta é se o topo do funil está enchendo</div></div></div>
        <div class="sb-card-corpo">
          <div style="display:flex;align-items:flex-end;gap:.4rem;height:150px">
            ${semanas
              .map(
                w => `<div style="flex:1;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;gap:.3rem;height:100%"
                 title="${esc(w.n + ' lead(s) na semana que terminou em ' + w.rot)}">
                 <span style="font-family:var(--sb-mono);font-size:.68rem;color:var(--t3)">${w.n || ''}</span>
                 <div style="width:100%;border-radius:5px 5px 0 0;background:var(--sb-mar);
                             height:${Math.max(2, Math.round((w.n / topoSem) * 100))}%"></div>
                 <span style="font-size:.6rem;color:var(--t3)">${esc(w.rot)}</span></div>`
              )
              .join('')}
          </div>
        </div>
      </section>
    </div>

    <div class="sb-grade sb-grade-2">
      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Corretores</div>
          <div class="sb-card-sub">Por VGV ganho. A coluna "parados" é a que cobra</div></div></div>
        <div class="sb-card-corpo justo">
          ${
            ranking.length
              ? `<table class="sb-tabela"><thead><tr>
              <th>Corretor</th><th style="text-align:right">Leads</th><th style="text-align:right">Ganhos</th>
              <th style="text-align:right">VGV</th><th style="text-align:right">Parados</th></tr></thead><tbody>
              ${ranking
                .map(
                  ([b, d]) => `<tr>
                <td class="forte">${esc(b)}</td>
                <td style="text-align:right">${d.total}</td>
                <td style="text-align:right">${d.ganho}</td>
                <td style="text-align:right;white-space:nowrap">${fmtBRL(d.vgv)}</td>
                <td style="text-align:right;${d.sem ? 'color:var(--red);font-weight:700' : ''}">${d.sem || '—'}</td>
              </tr>`
                )
                .join('')}</tbody></table>`
              : '<div class="sb-vazio"><p>Nenhum lead com corretor na safra.</p></div>'
          }
        </div>
      </section>

      <section class="sb-card">
        <div class="sb-card-cab"><div><div class="sb-card-tit">Origens</div>
          <div class="sb-card-sub">Volume e o que cada canal converte</div></div></div>
        <div class="sb-card-corpo">
          ${
            origens.length
              ? origens
                  .map(([o, d]) => {
                    const c = d.n ? Math.round((d.ganho / d.n) * 100) : 0;
                    return `<div style="padding:.45rem 0;border-bottom:1px solid var(--border)">
              <div style="display:flex;align-items:baseline;gap:.5rem;font-size:.78rem">
                <span>${esc(o)}</span>
                <span style="margin-left:auto;font-family:var(--sb-mono);font-size:.74rem"><b>${d.n}</b></span>
                <span style="font-size:.67rem;color:var(--t3);min-width:5.5em;text-align:right">${d.ganho} ganho(s) · ${c}%</span>
              </div>
              <div style="height:6px;border-radius:99px;background:var(--bg);margin-top:.3rem;overflow:hidden">
                <div style="height:100%;width:${Math.round((d.n / topoOri) * 100)}%;background:var(--sb-ardosia);border-radius:99px"></div></div>
            </div>`;
                  })
                  .join('')
              : '<div class="sb-vazio"><p>Nenhuma origem cadastrada nos leads da safra.</p></div>'
          }
        </div>
      </section>
    </div>

    ${secaoPrazo()}

    <div class="sb-card" style="margin-top:.8rem">
      <div class="sb-card-cab"><div><div class="sb-card-tit">Depende de cadastro que ainda não existe</div></div></div>
      <div class="sb-card-corpo">
        <div class="sb-kpis" style="margin-top:0">
          ${[
            [
              'Custo por lead e retorno por canal',
              'a1_config guarda o custo na origem, mas não há gasto lançado por período'
            ],
            ...(DASH.prazo[DASH.dias]
              ? []
              : [
                  [
                    'Tempo até o primeiro contato',
                    'o lead não registra quando alguém falou com ele pela primeira vez'
                  ]
                ]),
            ['Motivo de perda agrupado', 'há catálogo de motivos, mas o lead perdido não grava qual foi']
          ]
            .map(
              ([t, p]) => `<div class="sb-kpi" data-tom="neutro" title="${esc(p)}">
               <div class="sb-kpi-valor">—</div><div class="sb-kpi-rot">${esc(t)}</div>
               <div class="sb-kpi-sub">${esc(p)}</div></div>`
            )
            .join('')}
        </div>
      </div>
    </div>`;
}

function isGanhoNome(n) {
  return /ganho|ativo|assinad|convertid/i.test(n || '');
}
// Um lead "passou por" uma etapa se está nela ou numa posterior. Contar só quem
// está PARADO em cada etapa desenha um funil que não é funil — quem já avançou
// sumiria dos degraus de trás e o gráfico alargaria no meio.
function leadPassouPor(l, st, sm) {
  const atual = sm[l.stage_id];
  if (!atual) return false;
  return (atual.position ?? 0) >= (st.position ?? 0);
}

// ─── Configurações (hub + motor genérico de cadastros) ───────────────────────
// Cada cadastro é uma lista de objetos em a1_config. origens/corretores mantêm
// as chaves antigas (crm_sources/crm_brokers) para não perder dados existentes.
const CAD_KEYMAP = { origens: 'crm_sources', corretores: 'crm_brokers' };
function cadConfigKey(k) {
  return CAD_KEYMAP[k] || 'crm_cad_' + k;
}
// CODIGO PARADO, MANTIDO DE PROPOSITO.
// Daqui ate o fim do editor generico de cadastros esta a maquina que desenhava
// a aba "Configuracoes" desta tela. Ela saiu do ar quando as listas do funil
// foram para Configuracoes (src/modules/leads/cadastros-leads.js): renderConfig() virou um
// ponteiro e ninguem mais chama openCfgView/renderCadList daqui.
//
// Fica no lugar porque `loadCad`, `getCad` e `cadConfigKey` LOGO ABAIXO ainda
// sao usados — o funil le origens e corretores das mesmas chaves de a1_config
// para montar os seletores. NAO CONSERTE AQUI: a tela viva desses cadastros e
// a de Configuracoes, e mexer so nesta copia cria uma segunda verdade sobre a
// mesma lista.
const CAD = [
  // Leads & Comunicação
  {
    key: 'origens',
    sec: 'Leads & Comunicação',
    label: 'Origens de Lead',
    desc: 'Canais de captação.',
    bg: '#cffafe',
    st: '#0e7490',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      {
        k: 'tipo',
        label: 'Tipo',
        type: 'select',
        options: ['Digital', 'Indicação', 'Presencial', 'Parceria']
      },
      { k: 'custo', label: 'Custo por lead (R$)' }
    ]
  },
  {
    key: 'portais',
    sec: 'Leads & Comunicação',
    label: 'Códigos de Portais',
    desc: 'ZAP, VivaReal, OLX...',
    bg: '#e0f2fe',
    st: '#0284c7',
    fields: [
      { k: 'name', label: 'Portal', req: true },
      { k: 'codigo', label: 'Código de integração' }
    ]
  },
  {
    key: 'modelos_msg',
    sec: 'Leads & Comunicação',
    label: 'Mensagens Padrão',
    desc: 'Templates WhatsApp/e-mail.',
    bg: '#ecfeff',
    st: '#0891b2',
    fields: [
      { k: 'name', label: 'Título', req: true },
      { k: 'canal', label: 'Canal', type: 'select', options: ['WhatsApp', 'E-mail'] },
      { k: 'corpo', label: 'Mensagem', type: 'textarea' }
    ]
  },
  {
    key: 'tags',
    sec: 'Leads & Comunicação',
    label: 'Tags de Lead',
    desc: 'Etiquetas de leads.',
    bg: '#fae8ff',
    st: '#a21caf',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'color', label: 'Cor', type: 'color' }
    ]
  },
  // Pessoas
  {
    key: 'pessoas',
    sec: 'Pessoas',
    label: 'Pessoas / Clientes',
    desc: 'Cadastro unificado de clientes.',
    bg: '#dcfce7',
    st: '#0E8C7F',
    fields: [
      { k: 'name', label: 'Nome completo', req: true },
      { k: 'cpf', label: 'CPF' },
      { k: 'phone', label: 'Telefone' },
      { k: 'email', label: 'E-mail' },
      { k: 'renda', label: 'Renda mensal (R$)' },
      { k: 'profissao', label: 'Profissão' },
      { k: 'obs', label: 'Observações', type: 'textarea' }
    ]
  },
  {
    key: 'tags_pessoa',
    sec: 'Pessoas',
    label: 'Tags de Pessoas',
    desc: 'Servidor, aposentado, VIP...',
    bg: '#fce7f3',
    st: '#be185d',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'color', label: 'Cor', type: 'color' }
    ]
  },
  {
    key: 'tipos_assoc',
    sec: 'Pessoas',
    label: 'Tipos de Associação',
    desc: 'Cônjuge, fiador, procurador...',
    bg: '#ede9fe',
    st: '#7c3aed',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  {
    key: 'tipos_contato',
    sec: 'Pessoas',
    label: 'Tipos de Contato',
    desc: 'WhatsApp, e-mail, telefone...',
    bg: '#e0e7ff',
    st: '#4338ca',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  // Corretores & Equipe
  {
    key: 'corretores',
    sec: 'Corretores & Equipe',
    label: 'Corretores',
    desc: 'Força de vendas.',
    bg: '#dbeafe',
    st: '#3F6F9E',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'cpf', label: 'CPF' },
      { k: 'creci', label: 'CRECI' },
      { k: 'imobiliaria', label: 'Imobiliária', type: 'ref', ref: 'imobiliarias' },
      { k: 'phone', label: 'Telefone' },
      { k: 'email', label: 'E-mail' }
    ]
  },
  {
    key: 'cat_corretor',
    sec: 'Corretores & Equipe',
    label: 'Categorias de Corretor',
    desc: 'Ouro, prata, bronze...',
    bg: '#fef9c3',
    st: '#a16207',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'desc', label: 'Descrição' }
    ]
  },
  {
    key: 'niveis_corretor',
    sec: 'Corretores & Equipe',
    label: 'Níveis do Corretor',
    desc: 'Hierarquia/permissões.',
    bg: '#ffedd5',
    st: '#c2410c',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'desc', label: 'Descrição' }
    ]
  },
  {
    key: 'equipes',
    sec: 'Corretores & Equipe',
    label: 'Equipes',
    desc: 'Times/squads.',
    bg: '#f3e8ff',
    st: '#9333ea',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  // Imobiliárias
  {
    key: 'imobiliarias',
    sec: 'Imobiliárias',
    label: 'Imobiliárias Parceiras',
    desc: 'Parcerias corporativas.',
    bg: '#f0fdfa',
    st: '#0d9488',
    fields: [
      { k: 'name', label: 'Nome fantasia', req: true },
      { k: 'razao', label: 'Razão social' },
      { k: 'cnpj', label: 'CNPJ' },
      { k: 'responsavel', label: 'Responsável' },
      { k: 'phone', label: 'Telefone' },
      { k: 'email', label: 'E-mail' }
    ]
  },
  // Empreendimentos
  {
    key: 'incorporadoras',
    sec: 'Empreendimentos',
    label: 'Incorporadoras',
    desc: 'Empresas que constroem/vendem.',
    bg: '#e0e7ff',
    st: '#4f46e5',
    fields: [
      { k: 'name', label: 'Razão social', req: true },
      { k: 'cnpj', label: 'CNPJ' },
      { k: 'contato', label: 'Contato comercial' },
      { k: 'phone', label: 'Telefone' }
    ]
  },
  {
    key: 'empreendimentos',
    sec: 'Empreendimentos',
    label: 'Empreendimentos',
    desc: 'Prédios, loteamentos, condomínios.',
    bg: '#ccfbf1',
    st: '#0d9488',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'incorporadora', label: 'Incorporadora', type: 'ref', ref: 'incorporadoras' },
      { k: 'localizacao', label: 'Localização' },
      { k: 'total', label: 'Total de unidades' },
      { k: 'status', label: 'Status', type: 'select', options: ['Lançamento', 'Em Construção', 'Concluído'] }
    ]
  },
  {
    key: 'terceirizacao',
    sec: 'Empreendimentos',
    label: 'Empresas de Terceirização',
    desc: 'Serviços terceirizados.',
    bg: '#fef2f2',
    st: '#b91c1c',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'cnpj', label: 'CNPJ' },
      { k: 'servico', label: 'Serviço' },
      { k: 'phone', label: 'Telefone' }
    ]
  },
  {
    key: 'pdv',
    sec: 'Empreendimentos',
    label: 'Pontos de Venda',
    desc: 'Plantões de vendas.',
    bg: '#fff7ed',
    st: '#ea580c',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'endereco', label: 'Endereço' },
      { k: 'empreendimento', label: 'Empreendimento', type: 'ref', ref: 'empreendimentos' }
    ]
  },
  {
    key: 'segmentos',
    sec: 'Empreendimentos',
    label: 'Segmentos',
    desc: 'MCMV, médio/alto padrão...',
    bg: '#f0f9ff',
    st: '#0369a1',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'desc', label: 'Descrição' }
    ]
  },
  {
    key: 'preco_medio',
    sec: 'Empreendimentos',
    label: 'Preço Médio',
    desc: 'Preço por tipo de unidade.',
    bg: '#ecfccb',
    st: '#4d7c0f',
    fields: [
      { k: 'name', label: 'Empreendimento', type: 'ref', ref: 'empreendimentos', req: true },
      { k: 'tipo_unidade', label: 'Tipo de unidade' },
      { k: 'preco', label: 'Preço médio (R$)' }
    ]
  },
  // Serviços & Outros
  {
    key: 'tipos_imovel',
    sec: 'Serviços & Outros',
    label: 'Tipos de Imóvel',
    desc: 'Apartamento, casa, sala...',
    bg: '#e0f2fe',
    st: '#0284c7',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  {
    key: 'finalidades',
    sec: 'Serviços & Outros',
    label: 'Finalidades',
    desc: 'Compra, locação, investimento.',
    bg: '#fef9c3',
    st: '#a16207',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  {
    key: 'regioes',
    sec: 'Serviços & Outros',
    label: 'Regiões / Bairros',
    desc: 'Áreas de atuação.',
    bg: '#dcfce7',
    st: '#0E8C7F',
    fields: [
      { k: 'name', label: 'Bairro / Região', req: true },
      { k: 'cidade', label: 'Cidade' }
    ]
  },
  {
    key: 'motivos_perda',
    sec: 'Serviços & Outros',
    label: 'Motivos de Perda',
    desc: 'Por que um lead foi perdido.',
    bg: '#fee2e2',
    st: '#B8433A',
    fields: [{ k: 'name', label: 'Motivo', req: true }]
  },
  {
    key: 'garantias',
    sec: 'Serviços & Outros',
    label: 'Garantias Locatícias',
    desc: 'Fiador, caução, seguro...',
    bg: '#ffedd5',
    st: '#c2410c',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  {
    key: 'bancos',
    sec: 'Serviços & Outros',
    label: 'Bancos / Financiamento',
    desc: 'Instituições parceiras.',
    bg: '#e0e7ff',
    st: '#4338ca',
    fields: [{ k: 'name', label: 'Nome', req: true }]
  },
  {
    key: 'sindicos',
    sec: 'Serviços & Outros',
    label: 'Síndicos',
    desc: 'Acesso a condomínios.',
    bg: '#f5f3ff',
    st: '#6d28d9',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'phone', label: 'Telefone' },
      { k: 'email', label: 'E-mail' },
      { k: 'condominio', label: 'Condomínio', type: 'ref', ref: 'empreendimentos' }
    ]
  },
  {
    key: 'tipos_visita',
    sec: 'Serviços & Outros',
    label: 'Tipos de Visita',
    desc: 'Visita técnica, avaliação...',
    bg: '#fae8ff',
    st: '#a21caf',
    fields: [
      { k: 'name', label: 'Nome', req: true },
      { k: 'desc', label: 'Descrição' },
      { k: 'duracao', label: 'Duração (min)' }
    ]
  },
  {
    key: 'reservas_espaco',
    sec: 'Serviços & Outros',
    label: 'Reservas de Espaços',
    desc: 'Salas de reunião, plantões.',
    bg: '#f0fdf4',
    st: '#15803d',
    fields: [
      { k: 'name', label: 'Espaço', req: true },
      { k: 'localizacao', label: 'Localização' },
      { k: 'capacidade', label: 'Capacidade' },
      { k: 'regras', label: 'Regras de uso', type: 'textarea' }
    ]
  }
];
function cadDef(k) {
  return CAD.find(c => c.key === k);
}
async function loadCad(k) {
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.${cadConfigKey(k)}&select=value`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  let list = [];
  try {
    list = JSON.parse((rows && rows[0] && rows[0].value) || '[]');
  } catch {
    list = [];
  }
  G.cad[k] = Array.isArray(list) ? list : [];
  return G.cad[k];
}
async function saveCad(k) {
  await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      key: cadConfigKey(k),
      value: JSON.stringify(G.cad[k] || [])
    })
  });
  populateFilters();
}
function getCad(k) {
  return G.cad[k] || [];
}

function renderConfig() {
  // AS CONFIGURACOES DE LEADS MUDARAM DE CASA.
  // Elas viviam aqui dentro, numa aba desta tela. O dono pediu o contrario, e
  // com razao: "tudo que for configuracao vai estar em um unico lugar". Hoje os
  // mesmos cadastros — origens, motivos de perda, mensagens padrao — sao
  // cartoes do grupo Leads em Configuracoes, montados por src/modules/leads/cadastros-leads.js
  // a partir das MESMAS chaves de a1_config. Nada foi migrado e nada se perdeu.
  //
  // Esta funcao ficou como ponteiro: quem chegar por um link antigo e levado
  // para o lugar certo em vez de achar uma tela vazia.
  const el = document.getElementById('tab-config');
  if (!el) return;
  el.innerHTML = `<div class="panel" style="padding:2.4rem;text-align:center">
    <div style="font-size:.9rem;font-weight:700;margin-bottom:.4rem">As configurações de Leads ficam em Configurações</div>
    <div style="font-size:.8rem;color:var(--t3);max-width:46ch;margin:0 auto 1.1rem">
      Origens, motivos de perda, mensagens padrão e as outras listas do funil agora
      moram no mesmo lugar que o resto das configurações do sistema.</div>
    <a class="btn btn-primary" href="/${esc(G.slug)}/configuracoes">Abrir Configurações</a></div>`;
}
function openCfgView(view) {
  document.getElementById('cfg-hub').style.display = 'none';
  const el = document.getElementById('cfg-view');
  el.style.display = '';
  const hdr = t =>
    `<div class="cfg-view-hdr"><button class="cfg-back-btn" data-acao="closeCfgView">← Configurações</button><div class="cfg-view-title">${t}</div></div>`;
  if (view === 'funil') {
    el.innerHTML =
      hdr('Funis / Pipelines') +
      `
      <div class="pt-toolbar"><label style="font-size:.72rem;font-weight:700;color:var(--t3)">Pipeline</label><select id="cfg-pipe" data-acao-change="renderStageList">${pipeKeys()
        .map(k => `<option value="${k}" ${k === G.pipe ? 'selected' : ''}>${esc(pipeLabel(k))}</option>`)
        .join(
          ''
        )}</select><div style="flex:1"></div><button class="btn btn-primary btn-sm" data-acao="addStage">+ Nova etapa</button></div>
      <div id="cfg-stages"></div>
      <div style="font-size:.72rem;color:var(--t3);margin-top:.75rem">Marque <b>Inicial</b> onde os leads entram e <b>Final</b> nas etapas de fechamento (ganho/perdido).</div>`;
    renderStageList();
    return;
  }
  const def = cadDef(view);
  if (!def) {
    closeCfgView();
    return;
  }
  G.cadCur = view;
  el.innerHTML =
    hdr(def.label) +
    `
    <div class="pt-toolbar"><div style="flex:1;font-size:.78rem;color:var(--t3)">${def.desc}</div><button class="btn btn-primary btn-sm" data-acao="cadEdit">+ Novo</button></div>
    <div id="cad-editor"></div>
    <div class="panel" style="overflow:hidden;margin-top:.6rem"><table class="pt-table"><thead><tr>${def.fields
      .slice(0, 3)
      .map(f => `<th>${f.label}</th>`)
      .join(
        ''
      )}<th>Status</th><th></th></tr></thead><tbody id="cad-tbody"><tr><td colspan="9" class="pt-empty">Carregando...</td></tr></tbody></table></div>`;
  loadCad(view).then(renderCadList);
}
function closeCfgView() {
  document.getElementById('cfg-view').style.display = 'none';
  document.getElementById('cfg-hub').style.display = '';
}

function renderCadList() {
  const def = cadDef(G.cadCur);
  const tb = document.getElementById('cad-tbody');
  if (!tb) return;
  const list = getCad(G.cadCur);
  const cols = def.fields.slice(0, 3);
  if (!list.length) {
    tb.innerHTML = '<tr><td colspan="9" class="pt-empty">Nenhum item cadastrado.</td></tr>';
    return;
  }
  tb.innerHTML = list
    .map(it => {
      const on = it.active !== false;
      return `<tr>
    ${cols
      .map(f =>
        f.type === 'color'
          ? `<td><span style="display:inline-block;width:14px;height:14px;border-radius:3px;background:${cor(it.color, '#cccccc')};vertical-align:middle;margin-right:.35rem"></span>${esc(it.name || '')}</td>`
          : `<td>${esc(it[f.k] || '') || '—'}</td>`
      )
      .join('')}
    <td><span class="pt-badge ${on ? 'pt-on' : 'pt-off'}">${on ? 'Ativo' : 'Inativo'}</span></td>
    <td style="text-align:right;white-space:nowrap"><button class="mini-btn" data-acao="cadEdit" data-id="${esc(it.id)}">Editar</button> <button class="mini-btn" data-acao="cadToggle" data-id="${esc(it.id)}">${on ? 'Desativar' : 'Ativar'}</button> <button class="mini-btn" style="color:var(--red)" data-acao="cadDel" data-id="${esc(it.id)}">Excluir</button></td></tr>`;
    })
    .join('');
}
async function cadEdit(id) {
  const def = cadDef(G.cadCur);
  for (const f of def.fields) {
    if (f.type === 'ref' && !G.cad[f.ref]) await loadCad(f.ref);
  } // carrega cadastros referenciados
  const it = id ? getCad(G.cadCur).find(x => x.id === id) || {} : {};
  document.getElementById('cad-editor').innerHTML =
    `<div class="panel" style="padding:1rem;margin-bottom:.5rem"><div class="fgrid">${def.fields
      .map(f => {
        const v = it[f.k] != null ? it[f.k] : '';
        if (f.type === 'textarea')
          return `<div class="fg full"><label>${f.label}</label><textarea id="cad-f-${f.k}" rows="3">${esc(v)}</textarea></div>`;
        if (f.type === 'select')
          return `<div class="fg"><label>${f.label}</label><select id="cad-f-${f.k}"><option value="">—</option>${(f.options || []).map(o => `<option ${v === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>`;
        if (f.type === 'ref') {
          const opts = getCad(f.ref)
            .filter(x => x.active !== false)
            .map(x => x.name);
          return `<div class="fg"><label>${f.label}</label><select id="cad-f-${f.k}"><option value="">—</option>${opts.map(o => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></div>`;
        }
        if (f.type === 'color')
          return `<div class="fg"><label>${f.label}</label><input id="cad-f-${f.k}" type="color" value="${esc(v || '#7c3aed')}" style="height:38px;padding:.2rem"></div>`;
        return `<div class="fg"><label>${f.label}${f.req ? ' *' : ''}</label><input id="cad-f-${f.k}" value="${esc(v)}"></div>`;
      })
      .join(
        ''
      )}</div><div style="margin-top:.75rem;display:flex;gap:.45rem"><button class="btn btn-primary btn-sm" data-acao="cadSave" data-id="${esc(id || '')}">Salvar</button><button class="btn btn-ghost btn-sm" data-acao="cadCancelar">Cancelar</button></div></div>`;
}
async function cadSave(id) {
  const def = cadDef(G.cadCur);
  const obj = {};
  for (const f of def.fields) {
    const el = document.getElementById('cad-f-' + f.k);
    obj[f.k] = el ? String(el.value).trim() : '';
  }
  const pk = def.fields[0].k;
  if (def.fields[0].req && !obj[pk]) {
    toast('Preencha os campos obrigatórios', 'error');
    return;
  }
  if (!G.cad[G.cadCur]) G.cad[G.cadCur] = [];
  if (id) {
    const it = G.cad[G.cadCur].find(x => x.id === id);
    if (it) Object.assign(it, obj);
  } else {
    obj.id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    obj.active = true;
    G.cad[G.cadCur].push(obj);
  }
  await saveCad(G.cadCur);
  document.getElementById('cad-editor').innerHTML = '';
  renderCadList();
  toast('Salvo', 'success');
}
async function cadToggle(id) {
  const it = getCad(G.cadCur).find(x => x.id === id);
  if (!it) return;
  it.active = it.active === false;
  await saveCad(G.cadCur);
  renderCadList();
}
async function cadDel(id) {
  if (!confirm('Excluir este item?')) return;
  G.cad[G.cadCur] = getCad(G.cadCur).filter(x => x.id !== id);
  await saveCad(G.cadCur);
  renderCadList();
  toast('Removido', 'info');
}

function renderStageList() {
  const pk = document.getElementById('cfg-pipe') ? document.getElementById('cfg-pipe').value : G.pipe;
  const box = document.getElementById('cfg-stages');
  if (!box) return;
  const list = pipeStages(pk);
  if (!list.length) {
    box.innerHTML = '<div style="color:var(--t3);font-size:.8rem">Nenhuma etapa.</div>';
    return;
  }
  box.innerHTML = list
    .map(
      (s, i) => `
    <div style="display:flex;align-items:center;gap:.55rem;background:var(--card);border:1px solid var(--border);border-left:4px solid ${cor(s.color, '#64748b')};border-radius:10px;padding:.55rem .7rem;margin-bottom:.5rem">
      <input type="color" value="${cor(s.color, '#64748b')}" data-acao-change="updateStage" data-id="${esc(s.id)}" data-field="color" style="width:32px;height:32px;border:none;background:none;cursor:pointer;flex-shrink:0">
      <input value="${esc(s.name)}" data-acao-blur="updateStage" data-id="${esc(s.id)}" data-field="name" style="flex:1;min-width:120px;padding:.45rem .6rem;border:1px solid var(--border);border-radius:8px;font-size:.84rem;font-weight:600">
      <label style="font-size:.7rem;font-weight:700;color:var(--t2);display:flex;align-items:center;gap:.25rem"><input type="checkbox" ${s.is_initial ? 'checked' : ''} data-acao-change="updateStage" data-id="${esc(s.id)}" data-field="is_initial">Inicial</label>
      <label style="font-size:.7rem;font-weight:700;color:var(--t2);display:flex;align-items:center;gap:.25rem"><input type="checkbox" ${s.is_final ? 'checked' : ''} data-acao-change="updateStage" data-id="${esc(s.id)}" data-field="is_final">Final</label>
      <button class="mini-btn" data-acao="moveStage" data-pk="${esc(pk)}" data-idx="${esc(i)}" data-dir="-1" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="mini-btn" data-acao="moveStage" data-pk="${esc(pk)}" data-idx="${esc(i)}" data-dir="1" ${i === list.length - 1 ? 'disabled' : ''}>↓</button>
      <button class="mini-btn" style="color:var(--red)" data-acao="deleteStage" data-id="${esc(s.id)}">✕</button>
    </div>`
    )
    .join('');
}
async function addStage() {
  const pk = document.getElementById('cfg-pipe').value;
  const maxPos = Math.max(0, ...G.stages.map(s => s.position || 0));
  const row = {
    tenant_id: G.user.tenant_id,
    module_key: 'crm',
    group_key: pk,
    name: 'Nova etapa',
    color: '#64748b',
    position: maxPos + 1,
    is_initial: false,
    is_final: false
  };
  const [created] = await fetch(A1.rest('a1_stages'), {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify(row)
  })
    .then(r => r.json())
    .catch(() => [null]);
  if (created) {
    G.stages.push(created);
    G.stages.sort((a, b) => a.position - b.position);
    renderStageList();
    populatePipeSelector();
    renderFunil();
    toast('Etapa adicionada', 'success');
  } else toast('Erro ao adicionar', 'error');
}
async function updateStage(id, field, value) {
  const s = G.stages.find(x => x.id === id);
  if (!s || s[field] === value) return;
  s[field] = value;
  const res = await fetch(`${A1.rest('a1_stages')}?id=eq.${id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify({ [field]: value })
  });
  if (res.ok) renderFunil();
  else toast('Erro ao salvar etapa', 'error');
}
async function moveStage(pk, idx, dir) {
  const list = pipeStages(pk);
  const j = idx + dir;
  if (j < 0 || j >= list.length) return;
  const a = list[idx],
    b = list[j];
  const pa = a.position,
    pb = b.position;
  a.position = pb;
  b.position = pa;
  G.stages.sort((x, y) => x.position - y.position);
  renderStageList();
  renderFunil();
  await Promise.all([
    fetch(`${A1.rest('a1_stages')}?id=eq.${a.id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ position: a.position })
    }),
    fetch(`${A1.rest('a1_stages')}?id=eq.${b.id}`, {
      method: 'PATCH',
      headers: A1.headers(),
      body: JSON.stringify({ position: b.position })
    })
  ]).catch(() => {});
}
async function deleteStage(id) {
  const here = G.leads.filter(l => l.stage_id === id && !(l.payload && l.payload.archived)).length;
  if (here > 0) {
    toast(`Mova os ${here} lead(s) desta etapa antes de excluir`, 'error');
    return;
  }
  if (!confirm('Excluir esta etapa?')) return;
  const res = await fetch(`${A1.rest('a1_stages')}?id=eq.${id}`, { method: 'DELETE', headers: A1.headers() });
  if (res.ok || res.status === 204) {
    G.stages = G.stages.filter(s => s.id !== id);
    renderStageList();
    populatePipeSelector();
    renderFunil();
    toast('Etapa removida', 'info');
  } else toast('Erro ao remover', 'error');
}

// ─── Tabs / helpers ────────────────────────────────────────────────────────────
// /cliente/crm (quadro), /cliente/crm/listagem e /cliente/crm/dashboard.
const VISTA_ENDERECO = { funil: '', lista: 'listagem', dash: 'dashboard' };
const ROTA = criarRota('crm', sub => switchTab({ listagem: 'lista', dashboard: 'dash' }[sub] || 'funil'));

function switchTab(tab, el) {
  // A barra saiu daqui: quem marca a aba ativa agora e o casco, que sabe
  // desenhar a sub-barra de qualquer modulo. `el` continua na assinatura
  // porque ainda ha chamada antiga passando o botao — e ignora-lo e melhor que
  // caçar as chamadas em mil linhas para tirar um argumento.
  if (typeof a1ShellVista === 'function') a1ShellVista(tab);
  ['funil', 'lista', 'tarefas', 'dash', 'config'].forEach(t => {
    const n = document.getElementById('tab-' + t);
    if (n) n.style.display = t === tab ? '' : 'none';
  });
  if (tab === 'funil') renderFunil();
  else if (tab === 'dash') renderDash();
  else if (tab === 'config') renderConfig();
  else if (tab === 'lista') {
    popularFiltrosLista();
    renderLista();
  } else if (tab === 'tarefas') renderTarefas();
}
function populateFilters() {
  const cfgSrc = getCad('origens')
    .filter(x => x.active !== false)
    .map(x => x.name);
  const sources = [...new Set([...cfgSrc, ...G.leads.map(l => l.partner_name).filter(Boolean)])].sort();
  const f = document.getElementById('lead-src-filter');
  if (f)
    f.innerHTML =
      '<option value="">Todas as origens</option>' +
      sources.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  const ds = document.getElementById('dl-sources');
  if (ds) ds.innerHTML = sources.map(s => `<option value="${esc(s)}">`).join('');
  const brokers = [
    ...new Set([
      ...getCad('corretores')
        .filter(x => x.active !== false)
        .map(x => x.name),
      ...G.leads.map(l => l.broker_name).filter(Boolean)
    ])
  ].sort();
  const db = document.getElementById('dl-brokers');
  if (db) db.innerHTML = brokers.map(b => `<option value="${esc(b)}">`).join('');
  // Imobiliárias: de a1_partners, a MESMA tabela que o Repasse e a Venda leem.
  // Uma segunda lista num JSON do CRM faria o gestor cadastrar num lugar e o
  // processo não achar.
  const imobs = [
    ...new Set([
      ...(G.imobiliarias || []).map(x => x.name),
      ...G.leads.map(l => l.real_estate_name).filter(Boolean)
    ])
  ]
    .filter(Boolean)
    .sort();
  const di = document.getElementById('dl-imobs');
  if (di) di.innerHTML = imobs.map(b => `<option value="${esc(b)}">`).join('');
}
function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'modal-lead') {
    G.editingId = null;
    G.editingData = null;
  }
}
function val(id) {
  const el = document.getElementById(id);
  return el ? String(el.value).trim() : '';
}
function fmtBRL(v) {
  return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
function fmtDate(d) {
  if (!d) return '—';
  const x = typeof d === 'string' && d.length === 10 ? new Date(d + 'T00:00:00') : new Date(d);
  return x.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}
function fmtDT(d) {
  return d
    ? new Date(d).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '—';
}
function toast(msg, type = 'info') {
  const w = document.getElementById('toast-wrap');
  const d = document.createElement('div');
  d.className = `toast toast-${type}`;
  d.textContent = msg;
  w.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}

// salva Qualificação/Proposta/Tarefa quando o usuário clica em "Salvar" geral estando nessas abas
async function saveLeadRouter() {
  if (G.activeMt === 'qual') return saveQual();
  if (G.activeMt === 'prop') return saveProposta();
  if (G.activeMt === 'tarefa') return saveTask();
  return saveLead();
}

document.querySelectorAll('.modal-bg').forEach(bg =>
  bg.addEventListener('click', e => {
    if (e.target === bg) closeModal(bg.id);
  })
);
init();
