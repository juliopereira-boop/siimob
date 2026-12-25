// ─── Leads › Cadastros e etapas ──────────────────────────────────────────
// O motor das listas (origens, motivos, etiquetas) e o editor de etapas.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { toast } from '../base.js';
import { populateFilters } from '../dados.js';
import { G } from '../estado.js';
import { pipeKeys, pipeLabel, pipeStages, populatePipeSelector } from '../funis.js';
import { saveLead, saveProposta, saveQual, saveTask } from './ficha.js';
import { renderFunil } from './quadro.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeCfgView,
  openCfgView
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  addStage: () => addStage(),
  cadDel: el => cadDel(el.dataset.id),
  cadEdit: el => cadEdit(el.dataset.id ?? null),
  cadSave: el => cadSave(el.dataset.id),
  cadToggle: el => cadToggle(el.dataset.id),
  closeCfgView: () => closeCfgView(),
  deleteStage: el => deleteStage(el.dataset.id),
  moveStage: el => moveStage(el.dataset.pk, Number(el.dataset.idx), Number(el.dataset.dir)),
  renderStageList: () => renderStageList(),
  saveLeadRouter: () => saveLeadRouter(),
  updateStage: el =>
    updateStage(el.dataset.id, el.dataset.field, el.type === 'checkbox' ? el.checked : el.value)
});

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
export async function loadCad(k) {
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
export function getCad(k) {
  return G.cad[k] || [];
}

// As listas de Configurações › Leads que a tela oferece, lidas de uma vez só ao
// abrir. Lista que falta ou que não deu para ler fica vazia, e vazia quer dizer
// "como sempre foi": nenhum campo novo aparece.
const LISTAS_DA_TELA = ['finalidades', 'modelos_msg', 'tags', 'tipos_visita'];
export async function carregarListas() {
  const linhas = await fetch(
    `${A1.rest('a1_config')}?key=in.(${LISTAS_DA_TELA.map(cadConfigKey).join(',')})&select=key,value`,
    { headers: A1.headers() }
  )
    .then(r => (r.ok ? r.json() : []))
    .catch(() => []);
  for (const k of LISTAS_DA_TELA) {
    const linha = (Array.isArray(linhas) ? linhas : []).find(x => x && x.key === cadConfigKey(k));
    let lista = [];
    try {
      lista = JSON.parse((linha && linha.value) || '[]');
    } catch {
      lista = [];
    }
    G.cad[k] = Array.isArray(lista) ? lista : [];
  }
}
/** Os itens de uma lista que estão valendo, com nome. */
export function cadAtivos(k) {
  return getCad(k).filter(x => x && x.name && x.active !== false);
}

export function renderConfig() {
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

// salva Qualificação/Proposta/Tarefa quando o usuário clica em "Salvar" geral estando nessas abas
async function saveLeadRouter() {
  if (G.activeMt === 'qual') return saveQual();
  if (G.activeMt === 'prop') return saveProposta();
  if (G.activeMt === 'tarefa') return saveTask();
  return saveLead();
}
