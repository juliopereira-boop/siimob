// ─── Configurações › Correspondentes / CCA ───────────────────────────────
// /configuracoes/usuarios/correspondentes
// A empresa correspondente e os usuários dela.
import { A1 } from '../../../../shared/api/config.js';
import { lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { SENHA_MINIMA, closeModal, sha256, toast } from '../../base.js';
import { G } from '../../estado.js';
import {
  CO_ETAPAS,
  definirCoEtapas,
  definirEtapasPrefixo,
  etapasGarantir,
  pintarEtapasCorretor
} from './corretores.js';
import {
  perfilAplicado,
  perfilEtiqueta,
  perfisGarantir,
  perfisParaSelect,
  permsColetar,
  permsMontar
} from './perfis.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  loadEmpresas,
  openPartnerModal,
  savePartner
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  ceFilter: () => ceFilter(),
  deleteEmpresa: el => deleteEmpresa(el.dataset.id, el.dataset.name),
  deletePartner: el => deletePartner(el.dataset.id, el.dataset.name),
  openEmpresaModal: el => openEmpresaModal(el.dataset.id),
  openPartnerModal: el => openPartnerModal(el.dataset.id),
  ptFilter: () => ptFilter(),
  ptGo: el => ptGo(Number(el.dataset.n)),
  saveEmpresa: () => saveEmpresa(),
  savePartner: () => savePartner(),
  switchCorrTab: el => switchCorrTab(el.dataset.tab),
  toggleAnalistaChecklist: el => toggleAnalistaChecklist(el.checked)
});

export async function loadPartners() {
  G.partnersLoaded = true;
  await perfisGarantir();
  G.partners = await lerParceiros('type=eq.cca&order=name.asc');
  ptFilter();
  refreshCorrLimits();
}

function ptFilter() {
  const q = (document.getElementById('pt-search')?.value || '').toLowerCase();
  const empresaId = document.getElementById('pt-empresa')?.value || '';
  const status = document.getElementById('pt-status')?.value || '';
  G.ptFiltered = G.partners.filter(p => {
    if (empresaId && p.empresa_id !== empresaId) return false;
    if (status === 'active' && !(p.is_active && p.approved)) return false;
    if (status === 'pending' && !(p.is_active && !p.approved)) return false;
    if (status === 'inactive' && p.is_active) return false;
    if (q) {
      const hay = `${p.name} ${p.cpf || ''} ${p.email || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  G.ptPage = 0;
  renderPartnerTable();
}

function renderPartnerTable() {
  const tbody = document.getElementById('pt-tbody');
  const total = G.ptFiltered.length;
  const start = G.ptPage * G.ptPerPage;
  const page = G.ptFiltered.slice(start, start + G.ptPerPage);

  document.getElementById('pt-count').textContent =
    total === 0 ? 'Nenhum resultado' : `${start + 1}–${Math.min(start + page.length, total)} de ${total}`;

  if (!page.length) {
    tbody.innerHTML = `<tr><td colspan="8" class="pt-empty">Nenhum cadastro encontrado.</td></tr>`;
    renderPtPagination(total);
    return;
  }

  tbody.innerHTML = page
    .map(p => {
      const st =
        p.is_active && p.approved
          ? `<span class="pt-status"><span class="pt-dot pt-dot-green"></span>Ativo</span>`
          : p.is_active && !p.approved
            ? `<span class="pt-status"><span class="pt-dot pt-dot-yellow"></span>Pendente</span>`
            : `<span class="pt-status"><span class="pt-dot pt-dot-red"></span>Inativo</span>`;
      const empresa = G.empresas.find(e => e.id === p.empresa_id);
      return `<tr>
      <td style="font-weight:600">${esc(p.name)}${perfilEtiqueta(p.perfil_id)}</td>
      <td style="font-family:'DM Mono',monospace;font-size:.73rem">${esc(p.cpf || '—')}</td>
      <td>${esc(p.email || '—')}</td>
      <td>${esc(p.phone || '—')}</td>
      <td>${empresa ? esc(empresa.name) : '<span style="color:var(--t3)">—</span>'}</td>
      <td>${esc(p.region || '—')}</td>
      <td>${st}</td>
      <td><div style="display:flex;gap:.3rem">
        <button class="pt-act" data-acao="openPartnerModal" data-id="${esc(p.id)}">Editar</button>
        <button class="pt-act danger" data-acao="deletePartner" data-id="${esc(p.id)}" data-name="${esc(p.name)}">Excluir</button>
      </div></td>
    </tr>`;
    })
    .join('');
  renderPtPagination(total);
}

function renderPtPagination(total) {
  const pages = Math.ceil(total / G.ptPerPage);
  const el = document.getElementById('pt-pg-btns');
  if (pages <= 1) {
    el.innerHTML = '';
    return;
  }
  let html = `<button class="pt-pg-btn" ${G.ptPage === 0 ? 'disabled' : ''} data-acao="ptGo" data-n="${esc(G.ptPage - 1)}">Anterior</button>`;
  for (let i = 0; i < pages; i++) {
    if (pages > 7 && Math.abs(i - G.ptPage) > 2 && i !== 0 && i !== pages - 1) {
      if (i === 1 || i === pages - 2) html += `<span style="padding:.2rem .3rem;color:var(--t3)">…</span>`;
      continue;
    }
    html += `<button class="pt-pg-btn ${i === G.ptPage ? 'active' : ''}" data-acao="ptGo" data-n="${esc(i)}">${i + 1}</button>`;
  }
  html += `<button class="pt-pg-btn" ${G.ptPage === pages - 1 ? 'disabled' : ''} data-acao="ptGo" data-n="${esc(G.ptPage + 1)}">Próximo</button>`;
  el.innerHTML = html;
}

function ptGo(n) {
  G.ptPage = n;
  renderPartnerTable();
}

function toggleAnalistaChecklist(verTodos, permitidos = []) {
  const wrap = document.getElementById('pt-analista-checklist');
  const lbl = document.getElementById('pt-analistas-label');
  if (!wrap) return;
  wrap.style.display = verTodos ? 'none' : '';
  if (lbl) {
    lbl.style.borderColor = verTodos ? '#3F6F9E' : 'var(--border)';
    lbl.style.background = verTodos ? '#eff6ff' : '#F4F6F4';
  }
  if (!verTodos) {
    const list = document.getElementById('pt-analista-chk-list');
    if (!list) return;
    const src = G.analistas.length ? G.analistas : [];
    if (!src.length) {
      list.innerHTML = '<span style="color:var(--t3);font-size:.75rem">Nenhum analista cadastrado.</span>';
      return;
    }
    list.innerHTML = src
      .map(
        a => `
      <label style="display:flex;align-items:center;gap:.4rem;cursor:pointer">
        <input type="checkbox" class="pt-analista-chk" value="${esc(a.name)}" ${permitidos.includes(a.name) ? 'checked' : ''}>
        ${esc(a.name)}
      </label>`
      )
      .join('');
  }
}

async function openPartnerModal(id) {
  const p = id ? G.partners.find(x => x.id === id) : null;
  G.editingPartnerId = p ? p.id : null;
  document.getElementById('partner-modal-title').textContent = p
    ? 'Editar usuário'
    : 'Novo usuário correspondente';
  // populate empresa select
  const sel = document.getElementById('pt-f-empresa');
  sel.innerHTML =
    '<option value="">Selecione a empresa...</option>' +
    G.empresas
      .map(e => `<option value="${e.id}"${p?.empresa_id === e.id ? ' selected' : ''}>${esc(e.name)}</option>`)
      .join('');
  document.getElementById('pt-f-name').value = p?.name || '';
  document.getElementById('pt-f-cpf').value = p?.cpf || '';
  document.getElementById('pt-f-email').value = p?.email || '';
  document.getElementById('pt-f-phone').value = p?.phone || '';
  document.getElementById('pt-f-region').value = p?.region || '';
  document.getElementById('pt-f-password').value = '';
  document.getElementById('pt-f-active').checked = p ? !!p.is_active : true;
  document.getElementById('pt-f-approved').checked = p ? !!p.approved : false;
  // As tres chaves de peso — gerente, ver todos os processos, ver de todos os
  // analistas — continuam nos cartoes grandes abaixo; o montador as pula.
  permsMontar('pt-perm-caixas', 'pt-perm', ['gerente', 'ver_todos_repasses', 'ver_todos_analistas']);
  // Ver o módulo é o padrão — sem isto o correspondente novo nasceria trancado
  // para fora do Repasse.
  const PERM_DEFAULTS = {
    ver_repasses: true,
    criar_repasses: true,
    editar_repasses: false,
    ver_todos_repasses: false
  };
  const savedPerms = p?.permissions || {};
  document.querySelectorAll('.pt-perm').forEach(cb => {
    const k = cb.dataset.key;
    cb.checked = k in savedPerms ? !!savedPerms[k] : (PERM_DEFAULTS[k] ?? false);
  });
  // atualiza visual do toggle de visualizacao geral
  const vizGeral = document.getElementById('pt-viz-geral');
  const vizLabel = document.getElementById('pt-viz-geral-label');
  if (vizGeral && vizLabel) {
    vizLabel.style.borderColor = vizGeral.checked ? '#0E8C7F' : 'var(--border)';
    vizLabel.style.background = vizGeral.checked ? '#EEF2FF' : '#F4F6F4';
  }
  const gerChk = document.getElementById('pt-gerente');
  const gerLabel = document.getElementById('pt-gerente-label');
  if (gerChk && gerLabel) {
    gerLabel.style.borderColor = gerChk.checked ? '#0d9488' : 'var(--border)';
    gerLabel.style.background = gerChk.checked ? '#ccfbf1' : '#F4F6F4';
  }
  // atualiza visual e checklist de analistas
  const verAnalistas = document.getElementById('pt-ver-analistas');
  const analLabel = document.getElementById('pt-analistas-label');
  if (verAnalistas) {
    verAnalistas.checked = 'ver_todos_analistas' in savedPerms ? !!savedPerms.ver_todos_analistas : true;
    if (analLabel) {
      analLabel.style.borderColor = verAnalistas.checked ? '#3F6F9E' : 'var(--border)';
      analLabel.style.background = verAnalistas.checked ? '#eff6ff' : '#F4F6F4';
    }
    const permitidos = savedPerms.analistas_permitidos || [];
    toggleAnalistaChecklist(verAnalistas.checked, permitidos);
  }
  await perfisParaSelect(document.getElementById('pt-perfil'), p?.perfil_id);
  perfilAplicado('pt-perfil', 'pt-perm');

  // Acesso por etapa, o mesmo seletor do corretor e do analista. Cadastro sem
  // mapa nenhum abre sem restrição — é como ele sempre funcionou, e passar a
  // exigir marcação aqui trancaria os correspondentes que já trabalham hoje.
  definirEtapasPrefixo('pt');
  await etapasGarantir();
  definirCoEtapas({});
  if (savedPerms.etapas && typeof savedPerms.etapas === 'object' && !Array.isArray(savedPerms.etapas)) {
    Object.entries(savedPerms.etapas).forEach(([k, v]) => {
      if (v === 'ver' || v === 'editar') CO_ETAPAS[k] = v;
    });
  } else if (Array.isArray(savedPerms.etapas_permitidas)) {
    savedPerms.etapas_permitidas.forEach(id => {
      CO_ETAPAS[id] = 'editar';
    });
  }
  pintarEtapasCorretor();

  document.getElementById('modal-partner-bg').classList.remove('hidden');
}

async function savePartner() {
  const name = document.getElementById('pt-f-name').value.trim();
  const empresaId = document.getElementById('pt-f-empresa').value;
  if (!name) {
    toast('Nome é obrigatório', 'error');
    return;
  }
  if (!empresaId) {
    toast('Selecione a empresa correspondente', 'error');
    return;
  }
  const senhaNova = document.getElementById('pt-f-password').value;
  if (senhaNova && senhaNova.length < SENHA_MINIMA) {
    toast(`A senha deve ter ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }
  // O cadastro já tinha mapa de etapas? A resposta muda o que o salvamento faz
  // com um mapa vazio — ver o comentário em permissions, abaixo.
  const _atual = G.editingPartnerId ? G.partners.find(x => x.id === G.editingPartnerId) || {} : {};
  const _pAtual = _atual.permissions || {};
  const tinhaEtapas =
    !!(
      _pAtual.etapas &&
      typeof _pAtual.etapas === 'object' &&
      !Array.isArray(_pAtual.etapas) &&
      Object.keys(_pAtual.etapas).length
    ) ||
    (Array.isArray(_pAtual.etapas_permitidas) && _pAtual.etapas_permitidas.length > 0);
  if (
    tinhaEtapas &&
    !Object.keys(CO_ETAPAS).length &&
    !confirm(
      'Nenhuma etapa ficou marcada. Esta pessoa vai entrar no sistema e não verá processo nenhum. Salvar assim mesmo?'
    )
  )
    return;
  const payload = {
    tenant_id: G.user.tenant_id,
    name,
    type: 'cca',
    empresa_id: empresaId,
    cpf: document.getElementById('pt-f-cpf').value.trim(),
    email: document.getElementById('pt-f-email').value.trim(),
    phone: document.getElementById('pt-f-phone').value.trim(),
    region: document.getElementById('pt-f-region').value.trim(),
    is_active: document.getElementById('pt-f-active').checked,
    approved: document.getElementById('pt-f-approved').checked,
    perfil_id: document.getElementById('pt-perfil').value || null,
    permissions: (() => {
      const perms = permsColetar('pt-perm', 'pt-perfil');
      // As etapas são da PESSOA, não do perfil: um perfil descreve um tipo de
      // gente, e em que etapas cada um atua é decisão de carteira. Por isso
      // elas são gravadas aqui mesmo quando há perfil escolhido.
      //
      // MAPA VAZIO NÃO É GRAVADO quando não havia mapa antes. Mapa vazio quer
      // dizer "não vê etapa nenhuma": um correspondente que trabalha hoje sem
      // mapa, aberto só para trocar o telefone, sairia cego do salvamento. Quem
      // quiser tirar todo o acesso desmarca as etapas de quem JÁ tinha mapa —
      // aí o vazio é decisão, não descuido.
      const marcadas = Object.keys(CO_ETAPAS);
      if (marcadas.length || tinhaEtapas) {
        perms.etapas = { ...CO_ETAPAS };
        perms.etapas_permitidas = marcadas;
      }
      // Com perfil, quem decide "ver de todos" e o perfil: sobrescrever aqui
      // pelo estado da tela gravaria a decisao dele como se fosse dela.
      const comPerfil = !!document.getElementById('pt-perfil').value;
      const verTodos = comPerfil
        ? perms.ver_todos_analistas === true
        : document.getElementById('pt-ver-analistas')?.checked !== false;
      perms.ver_todos_analistas = verTodos;
      if (!verTodos) {
        perms.analistas_permitidos = [...document.querySelectorAll('.pt-analista-chk:checked')].map(
          c => c.value
        );
      } else {
        perms.analistas_permitidos = [];
      }
      return perms;
    })()
  };
  const pwd = document.getElementById('pt-f-password').value;
  if (pwd) payload.password_hash = await sha256(pwd + '::a1');

  const btn = document.getElementById('pt-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (G.editingPartnerId) {
      const res = await fetch(urlGravarParceiro(G.editingPartnerId), {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(res.status);
      const idx = G.partners.findIndex(p => p.id === G.editingPartnerId);
      if (idx !== -1) G.partners[idx] = { ...G.partners[idx], ...payload };
      toast('Cadastro atualizado', 'success');
    } else {
      const [created] = await fetch(urlGravarParceiro(null), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      }).then(r => r.json());
      if (!created) throw new Error('no data');
      G.partners.push(created);
      G.partners.sort((a, b) => a.name.localeCompare(b.name));
      toast('Cadastro criado', 'success');
      refreshCorrLimits();
    }
    ptFilter();
    closeModal('modal-partner-bg');
  } catch {
    toast('Erro ao salvar. Verifique os dados.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deletePartner(id, name) {
  if (!confirm(`Excluir o cadastro de "${name}"? Esta ação não pode ser desfeita.`)) return;
  const partner = G.partners.find(p => p.id === id);
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    // Remove também de a1_users caso exista entrada com o mesmo CPF no tenant
    if (partner?.cpf) {
      await fetch(`${A1.rest('a1_users')}?cpf=eq.${partner.cpf}&tenant_id=eq.${G.user.tenant_id}`, {
        method: 'DELETE',
        headers: A1.headers()
      }).catch(() => {});
    }
    G.partners = G.partners.filter(p => p.id !== id);
    ptFilter();
    refreshCorrLimits();
    toast('Cadastro removido', 'info');
  } else toast('Erro ao remover', 'error');
}

// Quantos acessos ao mesmo tempo o plano dá. O banco não deixa ler a1_tenants
// daqui (a consulta volta vazia, e a tela mostrava 999 para todo mundo): o valor
// certo é o que o login devolveu. A regra é a do login: 0 ou vazio = sem limite;
// 999 é o que o plano sob medida grava quando não há teto combinado.
function textoAcessos() {
  // Em sessão de suporte o "login" é montado à mão, com um número que não é o da
  // empresa: melhor não dizer nenhum.
  if (sessionStorage.getItem('a1_sa_mode')) return '';
  const gravado = G.tenant?.max_users ?? G.user?.max_users;
  if (gravado === undefined) return '';
  const n = Number(gravado || 0);
  if (!(n > 0) || n === 999) return 'sem limite de acessos simultâneos';
  return `${n} acesso${n !== 1 ? 's' : ''} simultâneo${n !== 1 ? 's' : ''}`;
}

function refreshCorrLimits() {
  const tipo = G.tenant?.tipo_cliente || '';

  // ── Empresas: limite de 1 para correspondente_bancario
  const EMPRESA_LIMIT = { correspondente_bancario: 1, imobiliaria: 1 };
  const maxEmpresas = EMPRESA_LIMIT[tipo] ?? 999;
  const qtdEmpresas = G.empresas.length;
  const btnEmpresa = document.getElementById('btn-nova-empresa');
  const bannerEmpresa = document.getElementById('corr-empresa-limit-banner');

  if (maxEmpresas < 999) {
    if (qtdEmpresas >= maxEmpresas) {
      if (btnEmpresa) btnEmpresa.style.display = 'none';
      if (bannerEmpresa) {
        bannerEmpresa.textContent = `Limite atingido: seu plano permite apenas ${maxEmpresas} empresa${maxEmpresas > 1 ? 's' : ''} cadastrada${maxEmpresas > 1 ? 's' : ''}.`;
        bannerEmpresa.style.display = '';
      }
    } else {
      if (btnEmpresa) btnEmpresa.style.display = '';
      if (bannerEmpresa) bannerEmpresa.style.display = 'none';
    }
  } else {
    if (btnEmpresa) btnEmpresa.style.display = '';
    if (bannerEmpresa) bannerEmpresa.style.display = 'none';
  }

  // ── Usuários: limite pelo max_users do plano
  const qtdUsers = G.partners.length;
  const btnUser = document.getElementById('btn-novo-usuario');
  const counter = document.getElementById('corr-user-counter');
  const bannerUser = document.getElementById('corr-user-limit-banner');

  // Cadastro de usuários é ILIMITADO; o plano limita apenas acessos simultâneos.
  if (counter)
    counter.textContent = [`${qtdUsers} cadastrado${qtdUsers !== 1 ? 's' : ''}`, textoAcessos()]
      .filter(Boolean)
      .join(' · ');
  if (btnUser) btnUser.style.display = '';
  if (bannerUser) bannerUser.style.display = 'none';
}

function switchCorrTab(tab) {
  const isEmpresas = tab === 'empresas';
  document.getElementById('corr-panel-empresas').style.display = isEmpresas ? '' : 'none';
  document.getElementById('corr-panel-usuarios').style.display = isEmpresas ? 'none' : '';
  const btnE = document.getElementById('corr-tab-empresas');
  const btnU = document.getElementById('corr-tab-usuarios');
  btnE.style.background = isEmpresas ? '#fff' : 'none';
  btnE.style.color = isEmpresas ? 'var(--t1)' : 'var(--t3)';
  btnE.style.boxShadow = isEmpresas ? '0 1px 4px rgba(0,0,0,.1)' : 'none';
  btnU.style.background = !isEmpresas ? '#fff' : 'none';
  btnU.style.color = !isEmpresas ? 'var(--t1)' : 'var(--t3)';
  btnU.style.boxShadow = !isEmpresas ? '0 1px 4px rgba(0,0,0,.1)' : 'none';
}

export async function loadEmpresas() {
  G.empresasLoaded = true;
  G.empresas = await fetch(`${A1.rest('a1_corr_empresas')}?order=name.asc`, { headers: A1.headers() })
    .then(r => r.json())
    .catch(() => []);
  ceFilter();
  const opts = G.empresas.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
  const sel = document.getElementById('pt-empresa');
  if (sel) sel.innerHTML = '<option value="">Todas as empresas</option>' + opts;
  refreshCorrLimits();
}

function ceFilter() {
  const q = (document.getElementById('ce-search')?.value || '').toLowerCase();
  const status = document.getElementById('ce-status')?.value || '';
  G.ceFiltered = G.empresas.filter(e => {
    if (status === 'active' && !e.is_active) return false;
    if (status === 'inactive' && e.is_active) return false;
    if (q) {
      const hay = `${e.name} ${e.cnpj || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  G.cePage = 0;
  renderEmpresaTable();
}

function renderEmpresaTable() {
  const tbody = document.getElementById('ce-tbody');
  const total = G.ceFiltered.length;
  const start = G.cePage * G.cePerPage;
  const page = G.ceFiltered.slice(start, start + G.cePerPage);
  document.getElementById('ce-count').textContent =
    total === 0 ? 'Nenhum resultado' : `${start + 1}–${Math.min(start + page.length, total)} de ${total}`;
  if (!page.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="pt-empty">Nenhuma empresa encontrada.</td></tr>`;
    return;
  }
  tbody.innerHTML = page
    .map(e => {
      const st = e.is_active
        ? `<span class="pt-status"><span class="pt-dot pt-dot-green"></span>Ativa</span>`
        : `<span class="pt-status"><span class="pt-dot pt-dot-red"></span>Inativa</span>`;
      return `<tr>
      <td style="font-weight:600">${esc(e.name)}</td>
      <td style="font-family:'DM Mono',monospace;font-size:.73rem">${esc(e.cnpj || '—')}</td>
      <td>${esc(e.email || '—')}</td>
      <td>${esc(e.phone || '—')}</td>
      <td>${esc(e.regional || '—')}</td>
      <td>${st}</td>
      <td><div style="display:flex;gap:.3rem">
        <button class="pt-act" data-acao="openEmpresaModal" data-id="${esc(e.id)}">Editar</button>
        <button class="pt-act danger" data-acao="deleteEmpresa" data-id="${esc(e.id)}" data-name="${esc(e.name)}">Excluir</button>
      </div></td>
    </tr>`;
    })
    .join('');
}

function openEmpresaModal(id) {
  const e = id ? G.empresas.find(x => x.id === id) : null;
  G.editingEmpresaId = e ? e.id : null;
  document.getElementById('empresa-modal-title').textContent = e
    ? 'Editar empresa'
    : 'Nova empresa correspondente';
  document.getElementById('ce-f-name').value = e?.name || '';
  document.getElementById('ce-f-cnpj').value = e?.cnpj || '';
  document.getElementById('ce-f-email').value = e?.email || '';
  document.getElementById('ce-f-phone').value = e?.phone || '';
  document.getElementById('ce-f-regional').value = e?.regional || '';
  document.getElementById('ce-f-address').value = e?.address || '';
  document.getElementById('ce-f-active').checked = e ? !!e.is_active : true;
  document.getElementById('modal-empresa-bg').classList.remove('hidden');
}

async function saveEmpresa() {
  const name = document.getElementById('ce-f-name').value.trim();
  if (!name) {
    toast('Nome da empresa é obrigatório', 'error');
    return;
  }
  const payload = {
    tenant_id: G.user.tenant_id,
    name,
    cnpj: document.getElementById('ce-f-cnpj').value.trim(),
    email: document.getElementById('ce-f-email').value.trim(),
    phone: document.getElementById('ce-f-phone').value.trim(),
    regional: document.getElementById('ce-f-regional').value.trim(),
    address: document.getElementById('ce-f-address').value.trim(),
    is_active: document.getElementById('ce-f-active').checked
  };
  const btn = document.getElementById('ce-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (G.editingEmpresaId) {
      const res = await fetch(`${A1.rest('a1_corr_empresas')}?id=eq.${G.editingEmpresaId}`, {
        method: 'PATCH',
        headers: A1.upsertHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(res.status);
      const idx = G.empresas.findIndex(e => e.id === G.editingEmpresaId);
      if (idx !== -1) G.empresas[idx] = { ...G.empresas[idx], ...payload };
      toast('Empresa atualizada', 'success');
    } else {
      const [created] = await fetch(A1.rest('a1_corr_empresas'), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      }).then(r => r.json());
      if (!created) throw new Error('no data');
      G.empresas.push(created);
      G.empresas.sort((a, b) => a.name.localeCompare(b.name));
      toast('Empresa criada', 'success');
    }
    ceFilter();
    const opts = G.empresas.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('');
    const sel = document.getElementById('pt-empresa');
    if (sel) sel.innerHTML = '<option value="">Todas as empresas</option>' + opts;
    refreshCorrLimits();
    closeModal('modal-empresa-bg');
  } catch {
    toast('Erro ao salvar empresa.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteEmpresa(id, name) {
  if (!confirm(`Excluir a empresa "${name}"? Todos os usuários vinculados perderão a associação.`)) return;
  const res = await fetch(`${A1.rest('a1_corr_empresas')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.empresas = G.empresas.filter(e => e.id !== id);
    ceFilter();
    refreshCorrLimits();
    toast('Empresa removida', 'info');
  } else toast('Erro ao remover empresa', 'error');
}
