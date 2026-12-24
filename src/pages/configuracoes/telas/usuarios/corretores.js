// ─── Configurações › Corretores ──────────────────────────────────────────
// /configuracoes/usuarios/corretores
import { A1 } from '../../../../shared/api/config.js';
import { COLUNAS_IMOBILIARIA, lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { cor, esc } from '../../../../shared/utils/texto.js';
import {
  SENHA_MINIMA,
  closeModal,
  etapasLista,
  idChip,
  nomeEtapa,
  openModal,
  sha256,
  toast
} from '../../base.js';
import { G } from '../../estado.js';
import { nomeImobiliaria } from '../parceiros/imobiliarias.js';
import { CAD } from '../repasse/listas-simples.js';
import {
  perfilAplicado,
  perfilEtiqueta,
  perfisGarantir,
  perfisParaSelect,
  permsColetar,
  permsMontar
} from './perfis.js';
import { PRECAD_PEND, definirPrecadPend, pintarPrecadBadge } from './validacao-de-corretores.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openCorretor,
  saveCorretor,
  setEtapaNivel
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  coEtapasTodas: el => coEtapasTodas(el.dataset.nivel ?? null),
  deleteCorretor: el => deleteCorretor(el.dataset.id),
  openCorretor: el => openCorretor(el.dataset.id ?? null),
  renderCorretores: () => renderCorretores(),
  saveCorretor: () => saveCorretor(),
  setEtapaNivel: el => setEtapaNivel(el.dataset.stageId, el.dataset.alvo)
});

// ═══ Corretores ═══════════════════════════════════════════════════════════════
// Corretor é um parceiro de type='corretor' — reaproveita o login de parceiro
// (a1_partner_login) já existente, então ganha acesso sem função nova no banco.
// O diferencial é o conjunto de etapas em que ele atua: as permissões abaixo
// valem SOBRE essas etapas.
export let CORRETORES = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirCorretores(valor) {
  CORRETORES = valor;
}

export async function loadCorretores() {
  // As etapas normalmente já vieram no carregamento da página; se ainda não,
  // busca aqui — sem elas a lista de seleção de etapas ficaria vazia.
  if (!Array.isArray(G.stages) || !G.stages.length) {
    G.stages = await fetch(`${A1.rest('a1_stages')}?module_key=eq.repasse&order=position.asc`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .catch(() => []);
    if (!Array.isArray(G.stages)) G.stages = [];
  }
  await perfisGarantir();
  const [corrs, coords, imobs] = await Promise.all([
    lerParceiros('type=eq.corretor&order=name.asc'),
    lerParceiros('type=eq.coordenador&order=name.asc'),
    // A imobiliária entra aqui e não no boot porque só esta tela precisa dela:
    // uma busca a mais no carregamento de todas as páginas custaria a todo mundo.
    lerParceiros('type=eq.imobiliaria&order=name.asc', COLUNAS_IMOBILIARIA)
  ]);
  const todos = Array.isArray(corrs) ? corrs : [];
  // Quem veio pelo link entra com approved = false e não aparece aqui: o lugar
  // dele é a fila de Validação, senão o gestor acharia que já tem acesso.
  CORRETORES = todos.filter(c => c.approved !== false);
  definirPrecadPend(todos.filter(c => c.approved === false));
  CAD.coordenador = Array.isArray(coords) ? coords : [];
  CAD.imobiliaria = Array.isArray(imobs) ? imobs : [];
  pintarPrecadBadge();
  const aviso = document.getElementById('corretor-pendentes-aviso');
  if (aviso) {
    aviso.style.display = PRECAD_PEND.length ? '' : 'none';
    aviso.innerHTML = PRECAD_PEND.length
      ? `${PRECAD_PEND.length} cadastro(s) aguardando validação. <a href="#" data-acao="abrirValidacaoCorretores" style="color:#9a3412;font-weight:700">Abrir Validação de corretores</a>`
      : '';
  }
  renderCorretores();
}

function renderCorretores() {
  const tb = document.getElementById('corretor-tbody');
  if (!tb) return;
  const q = (document.getElementById('corretor-search')?.value || '').toLowerCase();
  const lista = CORRETORES.filter(
    c => !q || `${c.name} ${c.cpf || ''} ${c.email || ''}`.toLowerCase().includes(q)
  );
  if (!lista.length) {
    tb.innerHTML =
      '<tr><td colspan="8" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum corretor cadastrado.</td></tr>';
    return;
  }
  tb.innerHTML = lista
    .map(c => {
      const p = c.permissions || {};
      let mapa = p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas) ? p.etapas : null;
      if (!mapa) {
        mapa = {};
        (Array.isArray(p.etapas_permitidas) ? p.etapas_permitidas : []).forEach(id => (mapa[id] = 'editar'));
      }
      const ed = Object.keys(mapa).filter(k => mapa[k] === 'editar');
      const vr = Object.keys(mapa).filter(k => mapa[k] === 'ver');
      const chip = (nome, cor, bg) =>
        `<span style="display:inline-block;font-size:.68rem;font-weight:700;padding:.1rem .45rem;border-radius:5px;background:${bg};color:${cor};margin-right:.25rem">${nome}</span>`;
      const etapasTxt =
        ed.length + vr.length
          ? (ed.length ? chip(ed.length + ' editar', '#047857', '#ecfdf5') : '') +
            (vr.length ? chip(vr.length + ' ver', '#1e40af', '#eff6ff') : '') +
            `<div style="color:var(--t3);font-size:.7rem;margin-top:.15rem">${esc([...ed, ...vr].map(nomeEtapa).filter(Boolean).slice(0, 3).join(', '))}${ed.length + vr.length > 3 ? '…' : ''}</div>`
          : '<span style="color:#9A6008;font-size:.72rem">Nenhuma etapa marcada — não verá nada</span>';
      return `<tr>
      <td><b>${esc(c.name)}</b>${perfilEtiqueta(c.perfil_id)}</td>
      <td style="color:var(--t2)">${esc(c.cpf || '—')}<div style="color:var(--t3);font-size:.72rem">${esc(c.email || '')}</div></td>
      <td style="color:var(--t2);font-size:.78rem">${esc(nomeImobiliaria(c.extra && c.extra.imobiliaria_id) || '—')}</td>
      <td style="color:var(--t2);font-size:.78rem">${esc(((CAD.coordenador || []).find(k => k.id === (c.extra && c.extra.coordenador_id)) || {}).name || '—')}</td>
      <td>${etapasTxt}</td>
      <td>${c.is_active !== false ? '<span style="color:#0E8C7F;font-weight:700;font-size:.75rem">Ativo</span>' : '<span style="color:var(--t3);font-size:.75rem">Inativo</span>'}</td>
      <td>${idChip(c.id)}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-acao="openCorretor" data-id="${esc(c.id)}">Editar</button>
        <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteCorretor" data-id="${esc(c.id)}">Excluir</button>
      </td></tr>`;
    })
    .join('');
}

// Nível de acesso do corretor por etapa: ausente = não vê; 'ver' = só acompanha;
// 'editar' = pode alterar e mover. Editar implica ver, por definição.
export let CO_ETAPAS = {};
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirCoEtapas(valor) {
  CO_ETAPAS = valor;
}
// Prefixo do formulário aberto: 'co' (corretor) ou 'an' (analista). Os dois
// cadastros usam o mesmo seletor de etapas.
let ETAPAS_PREFIXO = 'co';
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirEtapasPrefixo(valor) {
  ETAPAS_PREFIXO = valor;
}

function setEtapaNivel(stageId, alvo) {
  const atual = CO_ETAPAS[stageId] || null;
  if (alvo === 'ver') {
    // Em "editar", clicar em Ver rebaixa para somente leitura — é o caminho
    // natural de "quero que ele só acompanhe esta etapa". Clicar de novo tira
    // o acesso por completo.
    if (atual === 'ver') delete CO_ETAPAS[stageId];
    else CO_ETAPAS[stageId] = 'ver';
  } else {
    if (atual === 'editar')
      CO_ETAPAS[stageId] = 'ver'; // desce um degrau
    else CO_ETAPAS[stageId] = 'editar'; // editar liga o ver junto
  }
  pintarEtapasCorretor();
}

// As etapas de TODOS os módulos licenciados, na ordem do processo.
//
// O seletor mostrava só as etapas do Repasse. Corretor e analista trabalham
// também na Pré-análise e na Venda, e lá o acesso era tudo-ou-nada — a
// mesma pessoa que o gestor limitava a duas etapas do Repasse enxergava a
// esteira inteira dos outros dois módulos.
//
// A esteira de cada módulo mora em tabela própria (a1_stages, a1_pa_situacoes,
// a1_co_situacoes) com nomes de coluna diferentes; aqui elas viram a mesma
// forma. Os ids são uuid, então o mapa continua sendo um só, sem prefixo e sem
// risco de um id de módulo colidir com o de outro.
export function etapasGrupos() {
  const g = [];
  const pa = Array.isArray(G.paSituacoes) ? G.paSituacoes : [];
  const co = Array.isArray(G.coSituacoes) ? G.coSituacoes : [];
  if (G.temPA && pa.length)
    g.push({
      chave: 'PRE_ANALISE',
      rotulo: 'Pré-análise',
      etapas: pa.map(x => ({ id: x.id, name: x.nome, color: x.cor }))
    });
  if (G.temCO && co.length)
    g.push({
      chave: 'COMERCIAL',
      rotulo: 'Venda',
      etapas: co.map(x => ({ id: x.id, name: x.nome, color: x.cor }))
    });
  g.push({ chave: 'repasse', rotulo: 'Repasse', etapas: etapasLista() });
  return g.filter(x => x.etapas.length);
}

// Busca as esteiras dos módulos novos. Só com a licença — sem ela a política do
// banco devolveria lista vazia de qualquer jeito, e a consulta seria um
// round-trip jogado fora em todo cliente que não tem o módulo.
export async function etapasGarantir() {
  const tarefas = [];
  if (G.temPA && !Array.isArray(G.paSituacoes))
    tarefas.push(
      fetch(`${A1.rest('a1_pa_situacoes')}?ativo=eq.true&select=id,nome,cor,ordem&order=ordem.asc`, {
        headers: A1.headers()
      })
        .then(r => r.json())
        .then(a => {
          G.paSituacoes = Array.isArray(a) ? a : [];
        })
        .catch(() => {
          G.paSituacoes = [];
        })
    );
  if (G.temCO && !Array.isArray(G.coSituacoes))
    tarefas.push(
      fetch(`${A1.rest('a1_co_situacoes')}?ativo=eq.true&select=id,nome,cor,ordem&order=ordem.asc`, {
        headers: A1.headers()
      })
        .then(r => r.json())
        .then(a => {
          G.coSituacoes = Array.isArray(a) ? a : [];
        })
        .catch(() => {
          G.coSituacoes = [];
        })
    );
  if (tarefas.length) await Promise.all(tarefas);
}

function coEtapasTodas(nivel) {
  CO_ETAPAS = {};
  if (nivel)
    etapasGrupos().forEach(g =>
      g.etapas.forEach(st => {
        CO_ETAPAS[st.id] = nivel;
      })
    );
  pintarEtapasCorretor();
}

export function pintarEtapasCorretor() {
  const box = document.getElementById(ETAPAS_PREFIXO + '-etapas-list');
  if (!box) return;
  const grupos = etapasGrupos();
  const total = grupos.reduce((n, g) => n + g.etapas.length, 0);
  if (!total) {
    box.innerHTML =
      '<div style="color:#9A6008;font-size:.75rem">Nenhuma etapa cadastrada ainda. Crie as etapas no Workflow primeiro.</div>';
    return;
  }
  const btn = (id, lvl, ativo, label) => {
    const cor = ativo ? '#0E8C7F' : 'var(--border)';
    const bg = ativo ? '#ecfdf5' : '#fff';
    const tx = ativo ? '#047857' : 'var(--t3)';
    return `<button type="button" data-acao="setEtapaNivel" data-stage-id="${esc(id)}" data-alvo="${esc(lvl)}"
      style="font-size:.7rem;font-weight:700;padding:.22rem .6rem;border-radius:6px;cursor:pointer;
             border:1.5px solid ${cor};background:${bg};color:${tx};min-width:56px">${label}</button>`;
  };
  const linha = st => {
    const n = CO_ETAPAS[st.id] || null;
    return `<div style="display:flex;align-items:center;gap:.55rem;padding:.3rem .1rem">
      <span style="width:9px;height:9px;border-radius:50%;background:${cor(st.color, '#6B827D')};flex-shrink:0"></span>
      <span style="flex:1;font-size:.8rem;color:${n ? 'var(--t1)' : 'var(--t3)'};font-weight:${n ? '600' : '400'}">${esc(st.name)}</span>
      ${btn(st.id, 'ver', n === 'ver' || n === 'editar', 'Ver')}
      ${btn(st.id, 'editar', n === 'editar', 'Editar')}
    </div>`;
  };
  // Com um módulo só, o título do grupo seria enfeite: é o cliente de hoje, e
  // a tela dele não deve mudar de aparência por causa de um recurso que ele
  // não tem.
  box.innerHTML = grupos
    .map(
      g =>
        (grupos.length > 1
          ? `<div data-modulo="${g.chave}" style="font-size:.65rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--t3);margin:.5rem 0 .15rem;padding-top:.35rem;border-top:1px solid var(--border)">${esc(g.rotulo)}</div>`
          : '') + g.etapas.map(linha).join('')
    )
    .join('');

  const nVer = Object.values(CO_ETAPAS).filter(v => v === 'ver').length;
  const nEd = Object.values(CO_ETAPAS).filter(v => v === 'editar').length;
  const res = document.getElementById(ETAPAS_PREFIXO + '-etapas-resumo');
  if (res)
    res.textContent =
      nVer + nEd
        ? `${nEd} etapa(s) com edição · ${nVer} apenas leitura · ${total - nVer - nEd} sem acesso`
        : 'Nenhuma etapa marcada — a pessoa entrará e não verá processo nenhum.';
}

let EDIT_CORRETOR_ID = null;
async function openCorretor(id) {
  const c = id ? CORRETORES.find(x => x.id === id) : null;
  EDIT_CORRETOR_ID = c ? c.id : null;
  ETAPAS_PREFIXO = 'co';
  document.getElementById('corretor-modal-title').textContent = c ? 'Editar corretor' : 'Novo corretor';
  document.getElementById('co-name').value = c?.name || '';
  document.getElementById('co-cpf').value = c?.cpf || '';
  document.getElementById('co-email').value = c?.email || '';
  document.getElementById('co-phone').value = c?.phone || '';
  document.getElementById('co-password').value = '';
  document.getElementById('co-pw-hint').textContent = c ? '(deixe vazio para manter a atual)' : '*';
  document.getElementById('co-active').checked = c ? c.is_active !== false : true;
  const coordSel = document.getElementById('co-coordenador');
  const coordAtual = (c && c.extra && c.extra.coordenador_id) || '';
  coordSel.innerHTML =
    '<option value="">Sem coordenador</option>' +
    (CAD.coordenador || [])
      .map(k => `<option value="${k.id}"${k.id === coordAtual ? ' selected' : ''}>${esc(k.name)}</option>`)
      .join('');
  const imobSel = document.getElementById('co-imob');
  const imobAtual = (c && c.extra && c.extra.imobiliaria_id) || '';
  imobSel.innerHTML =
    '<option value="">Sem imobiliária</option>' +
    (CAD.imobiliaria || [])
      .map(i => `<option value="${i.id}"${i.id === imobAtual ? ' selected' : ''}>${esc(i.name)}</option>`)
      .join('');
  // Imobiliária que ficou inativa (ou foi apagada) continuaria vinculada no
  // banco e sumiria da tela — salvar o cadastro apagaria o vínculo sem avisar.
  if (imobAtual && !imobSel.querySelector(`option[value="${imobAtual}"]`)) {
    const o = new Option(nomeImobiliaria(imobAtual) || 'Imobiliária removida', imobAtual, true, true);
    imobSel.add(o);
  }
  document.getElementById('co-id-wrap').style.display = c ? '' : 'none';
  document.getElementById('co-id').value = c?.id || '';

  const p = c?.permissions || {};
  // Gerente e "compartilhar carteira" ficam de fora: o corretor nunca teve
  // essas duas aqui, e um formulário não é lugar de estrear poder novo.
  // 'ver_todos_analistas' entra na lista de fora: corretor vê apenas o que está
  // vinculado a ele, e o interruptor prometeria o contrário.
  permsMontar('co-perm-caixas', 'co-perm', ['gerente', 'ver_todos_repasses', 'ver_todos_analistas']);
  // 'ver_repasses' nasce MARCADA, e isso não é detalhe: ela é o degrau que abre
  // o módulo. Nascendo desmarcada, todo corretor cadastrado a partir daqui
  // seria salvo com ver_repasses:false e bateria em "Sem acesso ao Repasse" no
  // primeiro login. Ver o módulo é o padrão; o que se concede é o resto.
  const PADRAO = {
    ver_repasses: true,
    criar_repasses: false,
    editar_repasses: false,
    alterar_etapa: false,
    ver_dashboard: false
  };
  document.querySelectorAll('.co-perm').forEach(cb => {
    const k = cb.dataset.key;
    cb.checked = k in p ? !!p[k] : (PADRAO[k] ?? false);
  });
  await perfisParaSelect(document.getElementById('co-perfil'), c?.perfil_id);
  perfilAplicado('co-perfil', 'co-perm');

  // Compatibilidade: cadastros antigos guardavam só a lista de etapas liberadas,
  // sem nível. Viram "editar", que era o que valia antes.
  CO_ETAPAS = {};
  if (p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas)) {
    Object.entries(p.etapas).forEach(([k, v]) => {
      if (v === 'ver' || v === 'editar') CO_ETAPAS[k] = v;
    });
  } else if (Array.isArray(p.etapas_permitidas)) {
    p.etapas_permitidas.forEach(id => {
      CO_ETAPAS[id] = 'editar';
    });
  }
  await etapasGarantir();
  pintarEtapasCorretor();
  const crmArea = document.getElementById('co-crm-etapas-area');
  crmArea.hidden = !G.temCRM;
  if (G.temCRM) {
    const resposta = await fetch(
      `${A1.rest('a1_stages')}?module_key=eq.crm&select=id,name,group_key,position&order=position.asc`,
      { headers: A1.headers() }
    );
    if (!resposta.ok) {
      toast('Não foi possível carregar as etapas de Leads.', 'error');
      return;
    }
    const etapas = await resposta.json();
    if (!Array.isArray(etapas)) {
      toast('Não foi possível carregar as etapas de Leads.', 'error');
      return;
    }
    const mapa =
      p.crm_etapas && typeof p.crm_etapas === 'object' && !Array.isArray(p.crm_etapas) ? p.crm_etapas : {};
    document.getElementById('co-crm-limitar').checked = Object.hasOwn(p, 'crm_etapas');
    document.getElementById('co-crm-etapas-list').innerHTML =
      etapas
        .map(
          etapa =>
            `<label style="display:flex;justify-content:space-between;gap:1rem;align-items:center;padding:.3rem"><span>${esc(etapa.name)} <small>${esc(etapa.group_key || 'geral')}</small></span><select data-crm-etapa="${esc(etapa.id)}"><option value="">Sem acesso</option><option value="ver"${mapa[etapa.id] === 'ver' ? ' selected' : ''}>Ver</option><option value="editar"${mapa[etapa.id] === 'editar' ? ' selected' : ''}>Editar</option></select></label>`
        )
        .join('') || '<p>Nenhuma etapa de Leads cadastrada.</p>';
  }
  openModal('modal-corretor-bg');
}

async function saveCorretor() {
  const name = document.getElementById('co-name').value.trim();
  const cpf = document.getElementById('co-cpf').value.replace(/\D/g, '');
  const pw = document.getElementById('co-password').value;
  if (!name) {
    toast('Informe o nome do corretor', 'error');
    return;
  }
  if (cpf.length !== 11) {
    toast('O CPF deve ter 11 dígitos — é o login do corretor', 'error');
    return;
  }
  if (!EDIT_CORRETOR_ID && pw.length < SENHA_MINIMA) {
    toast(`Defina uma senha de ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }
  if (pw && pw.length < SENHA_MINIMA) {
    toast(`A senha deve ter ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }

  const atual = EDIT_CORRETOR_ID ? CORRETORES.find(x => x.id === EDIT_CORRETOR_ID) || {} : {};
  const perms = { ...(atual.permissions || {}), ...permsColetar('co-perm', 'co-perfil') };
  if (G.temCRM) {
    if (document.getElementById('co-crm-limitar').checked) {
      const mapa = { ...(atual.permissions?.crm_etapas || {}) };
      document.querySelectorAll('[data-crm-etapa]').forEach(select => {
        if (select.value) mapa[select.dataset.crmEtapa] = select.value;
        else delete mapa[select.dataset.crmEtapa];
      });
      perms.crm_etapas = mapa;
    } else delete perms.crm_etapas;
  }
  perms.etapas = { ...CO_ETAPAS };
  // Lista simples mantida junto para não quebrar leitura antiga do campo.
  perms.etapas_permitidas = Object.keys(CO_ETAPAS);
  if (
    !perms.etapas_permitidas.length &&
    !confirm(
      'Nenhuma etapa foi marcada. O corretor vai entrar no sistema e não verá processo nenhum. Salvar assim mesmo?'
    )
  )
    return;

  const payload = {
    tenant_id: G.user.tenant_id,
    type: 'corretor',
    name,
    cpf,
    email: document.getElementById('co-email').value.trim(),
    phone: document.getElementById('co-phone').value.trim(),
    is_active: document.getElementById('co-active').checked,
    approved: true,
    permissions: perms,
    perfil_id: document.getElementById('co-perfil').value || null,
    // O vínculo com o coordenador é o mesmo dado editado na tela do coordenador.
    // A imobiliária divide o mesmo `extra` porque é onde o pré-cadastro por link
    // já a gravava — duas moradas para o mesmo vínculo seria a divergência de
    // sempre.
    extra: {
      ...(atual.extra || {}),
      coordenador_id: document.getElementById('co-coordenador').value || null,
      imobiliaria_id: document.getElementById('co-imob').value || null
    }
  };
  if (pw) payload.password_hash = await sha256(pw + '::a1');

  const btn = document.getElementById('co-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    let res;
    if (EDIT_CORRETOR_ID) {
      res = await fetch(urlGravarParceiro(EDIT_CORRETOR_ID), {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
    } else {
      res = await fetch(urlGravarParceiro(null), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
    }
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.message || 'HTTP ' + res.status);
    }
    toast(EDIT_CORRETOR_ID ? 'Corretor atualizado' : 'Corretor cadastrado', 'success');
    closeModal('modal-corretor-bg');
    loadCorretores();
  } catch (e) {
    toast('Erro ao salvar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteCorretor(id) {
  const c = CORRETORES.find(x => x.id === id);
  if (!confirm(`Excluir o corretor ${c ? c.name : ''}? Ele perde o acesso ao sistema.`)) return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok) {
    toast('Corretor excluído', 'info');
    loadCorretores();
  } else toast('Não foi possível excluir', 'error');
}
