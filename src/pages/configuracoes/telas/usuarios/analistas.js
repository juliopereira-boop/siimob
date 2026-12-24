// ─── Configurações › Analistas de Crédito ────────────────────────────────
// /configuracoes/usuarios/analistas
import { A1 } from '../../../../shared/api/config.js';
import { lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { SENHA_MINIMA, closeModal, idChip, sha256, toast } from '../../base.js';
import { G } from '../../estado.js';
import { loadEmpresas } from './correspondentes.js';
import {
  CO_ETAPAS,
  definirCoEtapas,
  definirEtapasPrefixo,
  etapasGarantir,
  etapasGrupos,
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
  openAnalista
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  analistaFilter: () => analistaFilter(),
  deleteAnalista: el => deleteAnalista(el.dataset.id, el.dataset.name),
  irParaPaginaAnalista: el => {
    G.analistaPage = Number(el.dataset.pagina);
    renderAnalistaList();
  },
  openAnalista: el => openAnalista(el.dataset.analista ? JSON.parse(el.dataset.analista) : null),
  saveAnalista: () => saveAnalista()
});

export async function loadAnalistas() {
  G.analistasLoaded = true;
  await perfisGarantir();
  G.analistas = await lerParceiros('type=eq.analista&order=name.asc');
  analistaFilter();
}

function analistaFilter() {
  const q = (document.getElementById('analista-search')?.value || '').toLowerCase();
  const st = document.getElementById('analista-status-filter')?.value;
  G.analistaFiltered = G.analistas.filter(a => {
    if (q && !a.name.toLowerCase().includes(q)) return false;
    if (st !== '' && st !== undefined) {
      if (String(a.is_active !== false) !== st) return false;
    }
    return true;
  });
  G.analistaPage = 0;
  renderAnalistaList();
}

function renderAnalistaList() {
  const tbody = document.getElementById('analista-tbody');
  if (!tbody) return;
  const total = G.analistaFiltered.length;
  const page = G.analistaFiltered.slice(
    G.analistaPage * G.analistaPerPage,
    (G.analistaPage + 1) * G.analistaPerPage
  );
  if (!total) {
    tbody.innerHTML =
      '<tr><td colspan="7" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum analista encontrado.</td></tr>';
    return;
  }
  tbody.innerHTML = page
    .map(a => {
      const p = a.permissions || {};
      const mapa = p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas) ? p.etapas : null;
      const ed = mapa ? Object.keys(mapa).filter(k => mapa[k] === 'editar') : [];
      const vr = mapa ? Object.keys(mapa).filter(k => mapa[k] === 'ver') : [];
      const chip = (t, cor, bg) =>
        `<span style="display:inline-block;font-size:.68rem;font-weight:700;padding:.1rem .45rem;border-radius:5px;background:${bg};color:${cor};margin-right:.25rem">${t}</span>`;
      const acesso = !mapa
        ? '<span style="color:var(--t3);font-size:.72rem">Sem restrição por etapa</span>'
        : ed.length || vr.length
          ? (ed.length ? chip(ed.length + ' editar', '#047857', '#ecfdf5') : '') +
            (vr.length ? chip(vr.length + ' ver', '#1e40af', '#eff6ff') : '')
          : '<span style="color:#9A6008;font-size:.72rem">Nenhuma etapa — não verá nada</span>';
      const semLogin = !a.cpf ? '<div style="color:#9A6008;font-size:.68rem">sem login</div>' : '';
      return `<tr>
    <td style="font-weight:600">${esc(a.name)}${perfilEtiqueta(a.perfil_id)}${p.ver_todos_analistas ? '<div style="font-size:.66rem;color:#3F6F9E;font-weight:700">vê todos</div>' : ''}</td>
    <td style="color:var(--t2)">${esc(a.cpf || '—')}${semLogin}</td>
    <td style="color:var(--t2);font-size:.78rem">${esc(a.email || '—')}${a.phone ? `<div style="color:var(--t3)">${esc(a.phone)}</div>` : ''}</td>
    <td>${acesso}</td>
    <td>${a.is_active !== false ? '<span class="badge badge-green">Ativo</span>' : '<span class="badge badge-red">Inativo</span>'}</td>
    <td>${idChip(a.id)}</td>
    <td><div style="display:flex;gap:.3rem">
      <button class="btn btn-ghost btn-sm" data-acao="openAnalista" data-analista="${esc(JSON.stringify(a))}">Editar</button>
      <button class="btn btn-danger btn-sm" data-acao="deleteAnalista" data-id="${esc(a.id)}" data-name="${esc(a.name)}">Excluir</button>
    </div></td>
  </tr>`;
    })
    .join('');
  // pagination
  const pages = Math.ceil(total / G.analistaPerPage);
  const pgEl = document.getElementById('analista-pg-btns');
  if (pgEl)
    pgEl.innerHTML =
      pages <= 1
        ? ''
        : `<button class="pt-pg-btn" ${G.analistaPage === 0 ? 'disabled' : ''} data-acao="irParaPaginaAnalista" data-pagina="${G.analistaPage - 1}">Anterior</button>` +
          Array.from(
            { length: pages },
            (_, i) =>
              `<button class="pt-pg-btn${G.analistaPage === i ? ' active' : ''}" data-acao="irParaPaginaAnalista" data-pagina="${i}">${i + 1}</button>`
          ).join('') +
          `<button class="pt-pg-btn" ${G.analistaPage === pages - 1 ? 'disabled' : ''} data-acao="irParaPaginaAnalista" data-pagina="${G.analistaPage + 1}">Próximo</button>`;
}

// O cartão que esta função pintava saiu da tela: analista não escolhe mais ver
// tudo. Fica como no-op porque o HTML antigo ainda podia chamá-la, e uma
// referência quebrada num onchange derruba o formulário inteiro.
function paintAnVisao() {}

async function openAnalista(a) {
  G.editingAnalistaId = a?.id || null;
  definirEtapasPrefixo('an');
  document.getElementById('analista-modal-title').textContent = a ? 'Editar analista' : 'Novo analista';
  if (!G.empresasLoaded) loadEmpresas().then(() => _populateAnalistaEmpresa(a?.empresa_id));
  else _populateAnalistaEmpresa(a?.empresa_id);
  document.getElementById('analista-f-name').value = a?.name || '';
  document.getElementById('analista-f-cpf').value = a?.cpf || '';
  document.getElementById('analista-f-email').value = a?.email || '';
  document.getElementById('analista-f-phone').value = a?.phone || '';
  document.getElementById('analista-f-password').value = '';
  document.getElementById('analista-pw-hint').textContent = a ? '(deixe vazio para manter a atual)' : '*';
  document.getElementById('analista-f-active').checked = a ? a.is_active !== false : true;

  const p = a?.permissions || {};
  // "Ver todos" tem cartão próprio logo abaixo das caixas; gerente e
  // compartilhar carteira não pertencem a este cadastro.
  permsMontar('an-perm-caixas', 'an-perm', ['gerente', 'ver_todos_repasses', 'ver_todos_analistas']);
  const PADRAO = {
    criar_repasses: false,
    ver_repasses: true,
    editar_repasses: true,
    alterar_etapa: true,
    ver_dashboard: true
  };
  document.querySelectorAll('.an-perm').forEach(cb => {
    const k = cb.dataset.key;
    cb.checked = k in p ? !!p[k] : (PADRAO[k] ?? false);
  });
  paintAnVisao();
  await perfisParaSelect(document.getElementById('an-perfil'), a?.perfil_id);
  perfilAplicado('an-perfil', 'an-perm');

  // Etapas já cadastradas; sem elas o seletor abriria vazio.
  if (!Array.isArray(G.stages) || !G.stages.length) {
    G.stages = await fetch(`${A1.rest('a1_stages')}?module_key=eq.repasse&order=position.asc`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .catch(() => []);
    if (!Array.isArray(G.stages)) G.stages = [];
  }
  await etapasGarantir();
  definirCoEtapas({});
  if (p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas)) {
    Object.entries(p.etapas).forEach(([k, v]) => {
      if (v === 'ver' || v === 'editar') CO_ETAPAS[k] = v;
    });
  } else if (!a) {
    // Analista novo nasce podendo editar em todas as etapas — de todos os
    // módulos licenciados — e o gestor restringe a partir daí. Analista
    // existente sem configuração segue sem restrição.
    etapasGrupos().forEach(g =>
      g.etapas.forEach(st => {
        CO_ETAPAS[st.id] = 'editar';
      })
    );
  }
  pintarEtapasCorretor();

  const btn = document.getElementById('analista-save-btn');
  btn.disabled = false;
  btn.textContent = 'Salvar';
  document.getElementById('modal-analista-bg').classList.remove('hidden');
}

function _populateAnalistaEmpresa(selectedId) {
  const sel = document.getElementById('analista-f-empresa');
  sel.innerHTML =
    '<option value="">Selecione...</option>' +
    G.empresas
      .filter(e => e.is_active !== false)
      .map(e => `<option value="${e.id}">${esc(e.name)}</option>`)
      .join('');
  if (selectedId) sel.value = selectedId;
}

async function saveAnalista() {
  const name = document.getElementById('analista-f-name').value.trim();
  if (!name) {
    toast('Informe o nome do analista', 'error');
    return;
  }
  const cpf = document.getElementById('analista-f-cpf').value.replace(/\D/g, '');
  const pw = document.getElementById('analista-f-password').value;
  if (cpf.length !== 11) {
    toast('O CPF deve ter 11 dígitos — é o login do analista', 'error');
    return;
  }
  if (!G.editingAnalistaId && pw.length < SENHA_MINIMA) {
    toast(`Defina uma senha de ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }
  if (pw && pw.length < SENHA_MINIMA) {
    toast(`A senha deve ter ao menos ${SENHA_MINIMA} caracteres`, 'error');
    return;
  }

  const perms = permsColetar('an-perm', 'an-perfil');
  perms.etapas = { ...CO_ETAPAS };
  perms.etapas_permitidas = Object.keys(CO_ETAPAS);
  if (
    !perms.etapas_permitidas.length &&
    !confirm(
      'Nenhuma etapa foi marcada. O analista vai entrar no sistema e não verá processo nenhum. Salvar assim mesmo?'
    )
  )
    return;

  const empresaId = document.getElementById('analista-f-empresa').value || null;
  const payload = {
    tenant_id: G.user.tenant_id,
    type: 'analista',
    name,
    cpf,
    email: document.getElementById('analista-f-email').value.trim(),
    phone: document.getElementById('analista-f-phone').value.trim(),
    is_active: document.getElementById('analista-f-active').checked,
    approved: true,
    permissions: perms,
    perfil_id: document.getElementById('an-perfil').value || null,
    empresa_id: empresaId
  };
  if (pw) payload.password_hash = await sha256(pw + '::a1');
  const btn = document.getElementById('analista-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (G.editingAnalistaId) {
      const res = await fetch(urlGravarParceiro(G.editingAnalistaId), {
        method: 'PATCH',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      const idx = G.analistas.findIndex(a => a.id === G.editingAnalistaId);
      if (idx !== -1) G.analistas[idx] = { ...G.analistas[idx], ...payload };
      toast('Analista atualizado', 'success');
    } else {
      const res = await fetch(urlGravarParceiro(null), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error();
      const [created] = await res.json();
      if (created) G.analistas.push(created);
      G.analistas.sort((a, b) => a.name.localeCompare(b.name));
      toast('Analista criado', 'success');
    }
    closeModal('modal-analista-bg');
    analistaFilter();
  } catch (e) {
    toast('Erro ao salvar analista: ' + (e.message || 'verifique os dados'), 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteAnalista(id, name) {
  if (!confirm(`Excluir o analista "${name}"? Esta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.analistas = G.analistas.filter(a => a.id !== id);
    analistaFilter();
    toast('Analista removido', 'info');
  } else toast('Erro ao remover', 'error');
}
