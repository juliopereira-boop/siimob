// ─── Leads › Carga ───────────────────────────────────────────────────────
// O que vem do banco ao abrir, e o lead novo que aparece sem recarregar.
import { envelhecerChips, lerPrazos } from '../../modules/leads/prazo.js';
import { A1 } from '../../shared/api/config.js';
import { lerParceiros } from '../../shared/api/parceiros.js';
import { hojeISO } from '../../shared/utils/datas.js';
import { esc } from '../../shared/utils/texto.js';
import { lerTravaDoWorkflow } from '../../shared/utils/trava-do-workflow.js';
import { toast } from './base.js';
import { G } from './estado.js';
import { DEFAULT_PIPELINES, PIPE_ORDER, pipeKeys, populatePipeSelector } from './funis.js';
import { carregarListas, getCad, loadCad } from './telas/cadastros.js';
import { DASH, renderDash } from './telas/dashboard.js';
import { renderLista } from './telas/listagem.js';
import { dragId, estaVisivel, renderFunil } from './telas/quadro.js';
import { encherFiltroDeTags } from './telas/tags.js';
import { refreshTaskBadge } from './telas/tarefas.js';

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
export let redesenhoPendente = false;
export const novosAoVivo = new Set();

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
export async function aplicarPrazos(lidos, avisar = true) {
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

export function redesenharAoVivo() {
  if (dragId) {
    redesenhoPendente = true;
    return;
  }
  redesenhoPendente = false;
  renderFunil();
  if (estaVisivel('tab-lista')) renderLista();
  if (estaVisivel('tab-dash')) renderDash();
}

export function ligarAoVivo() {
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
export async function carregarCadastros() {
  [G.imobiliarias, G.corretores] = await Promise.all([
    lerParceiros('type=eq.imobiliaria&order=name.asc', 'id,name'),
    lerParceiros('type=eq.corretor&is_active=is.true&approved=is.true&order=name.asc', 'id,name,extra'),
    carregarMinhaImobiliaria()
  ]);
}

export function buscarDados() {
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
    carregarVisitas(),
    carregarListas(),
    lerTravaDoWorkflow('crm').then(t => (G.trava = t))
  ]);
}

// Quem pode mexer no desenho do funil: o gestor e o parceiro com 'gerente'. Para
// os demais o banco recusa a gravação de etapa, então a tela nem tenta.
export function podeSemearFunil() {
  return G.user.role !== 'partner' || !!(G.user.permissions && G.user.permissions.gerente);
}

export async function loadData(dados = buscarDados()) {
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

export function souCorretor() {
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
export function populateFilters() {
  const cfgSrc = getCad('origens')
    .filter(x => x.active !== false)
    .map(x => x.name);
  const sources = [...new Set([...cfgSrc, ...G.leads.map(l => l.partner_name).filter(Boolean)])].sort();
  const f = document.getElementById('lead-src-filter');
  if (f)
    f.innerHTML =
      '<option value="">Todas as origens</option>' +
      sources.map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  encherFiltroDeTags('lead-tag-filter');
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
