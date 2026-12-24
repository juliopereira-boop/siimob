// ─── Configurações › Empreendimentos ─────────────────────────────────────
// /configuracoes/parceiros/empreendimentos
import { dispAposSalvarEmpreendimento } from '../../../../modules/disposicao/config-disposicao.js';
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { idChip, toast } from '../../base.js';
import { G } from '../../estado.js';
import { CFG_MOD_LIB } from '../../hub.js';
import { garantirRegionais, preencherSelectRegional } from './regionais.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  editEmpreendimento
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeEmprForm: () => closeEmprForm(),
  deleteEmpreendimento: el => deleteEmpreendimento(el.dataset.id, el.dataset.name),
  editEmpreendimento: el => editEmpreendimento(el.dataset.id),
  emprEstadoMudou: () => emprEstadoMudou(),
  emprPreview: () => emprPreview(),
  openEmprModal: () => openEmprModal(),
  saveEmpreendimento: () => saveEmpreendimento(),
  setEmprTipo: el => setEmprTipo(el.dataset.tipo),
  toggleEmprSemUnidades: () => toggleEmprSemUnidades()
});

export async function loadEmpreendimentos() {
  G.emprLoaded = true;
  const [devs] = await Promise.all([
    fetch(`${A1.rest('a1_developments')}?order=name.asc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    garantirRegionais()
  ]);
  G.empreendimentos = Array.isArray(devs) ? devs : [];
  renderEmprList();
  preencherSelectRegional(document.getElementById('empr-f-regional'), '');
}

function renderEmprList() {
  const el = document.getElementById('empr-list');
  if (!G.empreendimentos.length) {
    el.innerHTML = `<div style="color:var(--t3);font-size:.77rem;text-align:center;padding:1.5rem 0">Nenhum empreendimento cadastrado.</div>`;
    return;
  }
  el.innerHTML = `<table class="pt-table">
    <thead><tr><th>Nome</th><th>Regional</th><th>Cidade / UF</th><th>Tipo</th><th>Unidades</th><th style="width:18%">ID</th><th></th></tr></thead>
    <tbody>${G.empreendimentos
      .map(
        d => `<tr>
      <td style="font-weight:600">${esc(d.name)}</td>
      <td>${esc(d.regional || '—')}</td>
      <td style="font-size:.78rem">${d.cidade || d.estado ? esc([d.cidade, d.estado].filter(Boolean).join(' / ')) : '<span style="color:var(--t3)">—</span>'}</td>
      <td><span class="pt-type" style="background:#e0f2fe;color:#0284c7">${esc(d.tipo || 'blocos')}</span></td>
      <td style="font-family:'DM Mono',monospace;font-size:.73rem">${Number(d.unit_count) || 0} unidades</td>
      <td>${idChip(d.id)}</td>
      <td style="display:flex;gap:.35rem">
        <button class="pt-act" data-acao="editEmpreendimento" data-id="${esc(d.id)}">Editar</button>
        <button class="pt-act danger" data-acao="deleteEmpreendimento" data-id="${esc(d.id)}" data-name="${esc(d.name)}">Excluir</button>
      </td>
    </tr>`
      )
      .join('')}</tbody>
  </table>`;
}

function toggleEmprSemUnidades() {
  const checked = document.getElementById('empr-f-sem-unidades').checked;
  document.getElementById('empr-unidades-wrap').style.display = checked ? 'none' : '';
  document.getElementById('empr-save-btn').textContent = checked
    ? G.editingEmprId
      ? 'Salvar Alterações'
      : 'Cadastrar'
    : G.editingEmprId
      ? 'Salvar Alterações'
      : 'Cadastrar Unidades';
}

// ── Estados e municípios (base do IBGE, tabela a1_estados / a1_municipios) ────
// A lista inteira do Brasil não vem para o navegador: os estados são 27 e as
// cidades chegam só do estado escolhido — nenhum estado passa de 853 (Minas).
const LOC = { estados: null, cidades: {} };

async function carregarEstados() {
  if (LOC.estados) return LOC.estados;
  const rows = await fetch(`${A1.rest('a1_estados')}?select=uf,nome&order=nome.asc`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => null);
  LOC.estados = Array.isArray(rows) ? rows : [];
  return LOC.estados;
}

async function carregarCidades(uf) {
  if (!uf) return [];
  if (LOC.cidades[uf]) return LOC.cidades[uf];
  const rows = await fetch(
    `${A1.rest('a1_municipios')}?uf=eq.${encodeURIComponent(uf)}&select=nome&order=nome.asc`,
    { headers: A1.headers() }
  )
    .then(r => r.json())
    .catch(() => null);
  LOC.cidades[uf] = Array.isArray(rows) ? rows.map(r => r.nome) : [];
  return LOC.cidades[uf];
}

async function preencherEstados(atual) {
  const sel = document.getElementById('empr-f-estado');
  if (!sel) return;
  const lista = await carregarEstados();
  if (!lista.length) {
    // Sem a tabela no banco, dizer o que fazer vale mais que um campo vazio.
    sel.innerHTML = '<option value="">Rode o SQL de estados e municípios</option>';
    return;
  }
  sel.innerHTML =
    '<option value="">Selecione...</option>' +
    lista
      .map(
        e => `<option value="${e.uf}"${e.uf === atual ? ' selected' : ''}>${esc(e.nome)} (${e.uf})</option>`
      )
      .join('');
}

async function preencherCidades(uf, atual) {
  const sel = document.getElementById('empr-f-cidade');
  if (!sel) return;
  if (!uf) {
    sel.innerHTML = '<option value="">Escolha o estado primeiro</option>';
    return;
  }
  sel.innerHTML = '<option value="">Carregando...</option>';
  const lista = await carregarCidades(uf);
  // Se o estado mudou enquanto a lista vinha, esta resposta já não vale.
  if (document.getElementById('empr-f-estado')?.value !== uf) return;
  if (!lista.length) {
    sel.innerHTML = '<option value="">Nenhuma cidade encontrada</option>';
    return;
  }
  sel.innerHTML =
    '<option value="">Selecione...</option>' +
    lista.map(n => `<option${n === atual ? ' selected' : ''}>${esc(n)}</option>`).join('');
  // Cidade gravada antes que não está mais na lista continua aparecendo, senão
  // salvar de novo apagaria o dado sem ninguém perceber.
  if (atual && !lista.includes(atual))
    sel.insertAdjacentHTML('beforeend', `<option selected>${esc(atual)}</option>`);
}

function emprEstadoMudou() {
  preencherCidades(document.getElementById('empr-f-estado').value, '');
}

function openEmprModal() {
  G.editingEmprId = null;
  document.getElementById('empr-form-title').textContent = 'Novo empreendimento';
  document.getElementById('empr-save-btn').textContent = 'Cadastrar Unidades';
  document.getElementById('empr-f-name').value = '';
  document.getElementById('empr-f-qtd').value = '1';
  document.getElementById('empr-f-pav').value = '1';
  document.getElementById('empr-f-upf').value = '4';
  preencherSelectRegional(document.getElementById('empr-f-regional'), '');
  preencherEstados('');
  preencherCidades('', '');
  document.getElementById('empr-f-sem-unidades').checked = false;
  document.getElementById('empr-unidades-wrap').style.display = '';
  document.getElementById('empr-err').style.display = 'none';
  G.emprTipo = 'blocos';
  setEmprTipo('blocos');
  document.getElementById('empr-list-panel').style.display = 'none';
  document.getElementById('empr-form-panel').style.display = '';
  emprPreview();
}

function editEmpreendimento(id) {
  const d = G.empreendimentos.find(x => x.id === id);
  if (!d) return;
  G.editingEmprId = id;
  const semUnidades = !d.unit_count || d.unit_count === 0;
  document.getElementById('empr-form-title').textContent = 'Editar empreendimento';
  document.getElementById('empr-save-btn').textContent = 'Salvar Alterações';
  document.getElementById('empr-f-name').value = d.name || '';
  document.getElementById('empr-f-qtd').value = d.qtd_blocos || 1;
  document.getElementById('empr-f-pav').value = d.pavimentos || 1;
  document.getElementById('empr-f-upf').value = d.unidades_pav || 4;
  preencherSelectRegional(document.getElementById('empr-f-regional'), d.regional || '');
  preencherEstados(d.estado || '').then(() => preencherCidades(d.estado || '', d.cidade || ''));
  document.getElementById('empr-f-sem-unidades').checked = semUnidades;
  document.getElementById('empr-unidades-wrap').style.display = semUnidades ? 'none' : '';
  document.getElementById('empr-err').style.display = 'none';
  setEmprTipo(d.tipo || 'blocos');
  document.getElementById('empr-list-panel').style.display = 'none';
  document.getElementById('empr-form-panel').style.display = '';
  emprPreview();
}

function closeEmprForm() {
  G.editingEmprId = null;
  document.getElementById('empr-save-btn').textContent = 'Cadastrar Unidades';
  document.getElementById('empr-f-sem-unidades').checked = false;
  document.getElementById('empr-unidades-wrap').style.display = '';
  document.getElementById('empr-list-panel').style.display = '';
  document.getElementById('empr-form-panel').style.display = 'none';
}

function setEmprTipo(tipo) {
  G.emprTipo = tipo;
  const isBlocos = tipo === 'blocos';
  document.getElementById('empr-tipo-blocos').className = isBlocos
    ? 'btn btn-primary btn-sm'
    : 'btn btn-ghost btn-sm';
  document.getElementById('empr-tipo-quadras').className = !isBlocos
    ? 'btn btn-primary btn-sm'
    : 'btn btn-ghost btn-sm';
  document.getElementById('empr-qtd-label').textContent = isBlocos ? 'Qtd. Blocos' : 'Qtd. Quadras';
  emprPreview();
}

function emprPreview() {
  if (document.getElementById('empr-f-sem-unidades')?.checked) return;
  const qtd = Math.max(1, parseInt(document.getElementById('empr-f-qtd')?.value) || 1);
  const pav = Math.max(1, parseInt(document.getElementById('empr-f-pav')?.value) || 1);
  const upf = Math.max(1, parseInt(document.getElementById('empr-f-upf')?.value) || 1);
  const tipo = G.emprTipo;
  const prefix = tipo === 'blocos' ? 'B' : 'Q';
  const label = tipo === 'blocos' ? 'BLOCO' : 'QUADRA';
  const total = qtd * pav * upf;

  let html = '';
  for (let b = 1; b <= Math.min(qtd, 3); b++) {
    const units = [];
    for (let p = 1; p <= pav; p++) {
      for (let u = 1; u <= upf; u++) {
        const seq = `${p - 1}${u.toString().padStart(2, '0')}`;
        units.push(`${prefix}${b}-${seq}`);
      }
    }
    const shown = units.slice(0, 8).join('  ');
    const more = units.length > 8 ? ` <span style="color:var(--t3)">+${units.length - 8} mais</span>` : '';
    html += `<div style="margin-bottom:.5rem"><span style="font-weight:700;color:var(--t1)">${label} ${b}:</span>  ${shown}${more}</div>`;
  }
  if (qtd > 3)
    html += `<div style="color:var(--t3)">... e mais ${qtd - 3} ${tipo === 'blocos' ? 'blocos' : 'quadras'}</div>`;

  document.getElementById('empr-preview').innerHTML = html || '—';
  const lbl = document.getElementById('empr-total-label');
  if (lbl)
    lbl.textContent = `Total: ${total} unidades (${qtd} ${label.toLowerCase()}${qtd > 1 ? 's' : ''} × ${pav} pav. × ${upf} un./pav.)`;
}

async function saveEmpreendimento() {
  limparEmprErr();
  const name = document.getElementById('empr-f-name').value.trim();
  if (!name) {
    showEmprErr('Informe o nome do empreendimento');
    return;
  }
  const semUnidades = document.getElementById('empr-f-sem-unidades').checked;

  let units = [],
    qtd = 1,
    pav = 1,
    upf = 1;
  if (!semUnidades) {
    qtd = parseInt(document.getElementById('empr-f-qtd').value) || 1;
    pav = parseInt(document.getElementById('empr-f-pav').value) || 1;
    upf = parseInt(document.getElementById('empr-f-upf').value) || 1;
    const prefix = G.emprTipo === 'blocos' ? 'B' : 'Q';
    for (let b = 1; b <= qtd; b++) {
      for (let p = 1; p <= pav; p++) {
        for (let u = 1; u <= upf; u++) {
          const seq = `${p - 1}${u.toString().padStart(2, '0')}`;
          units.push(`${prefix}${b}-${seq}`);
        }
      }
    }
  }

  const payload = {
    name,
    regional: document.getElementById('empr-f-regional').value,
    estado: document.getElementById('empr-f-estado').value || null,
    cidade: document.getElementById('empr-f-cidade').value || null,
    unit_count: units.length,
    units: units,
    ...(semUnidades
      ? {}
      : {
          tipo: G.emprTipo,
          qtd_blocos: qtd,
          pavimentos: pav,
          unidades_pav: upf
        })
  };

  // Com a Disposição, depois que o empreendimento tem fichas, quem manda nas
  // unidades são as fichas: a construtora pode ter renomeado, acrescentado ou
  // completado cada uma. Regerar a lista pelo cadastro rápido criaria fichas
  // duplicadas com os códigos antigos. Então, na edição, só os dados do
  // empreendimento vão; as unidades ficam com Configurações > Unidades.
  let soDados = false;
  if (G.editingEmprId && CFG_MOD_LIB.DISPOSICAO === true) {
    const fichas = await fetch(
      `${A1.rest('a1_unidades')}?empreendimento_id=eq.${encodeURIComponent(G.editingEmprId)}&select=id&limit=1`,
      { headers: A1.headers() }
    )
      .then(r => (r.ok ? r.json() : null))
      .catch(() => null);
    // Sem resposta, não arrisca: trata como se tivesse fichas.
    soDados = !Array.isArray(fichas) || fichas.length > 0;
    if (soDados)
      ['units', 'unit_count', 'tipo', 'qtd_blocos', 'pavimentos', 'unidades_pav'].forEach(
        k => delete payload[k]
      );
  }

  const btn = document.getElementById('empr-save-btn');
  const isEditing = !!G.editingEmprId;
  // closeEmprForm() limpa G.editingEmprId; o id vai junto para a Disposição.
  let idSalvo = G.editingEmprId;
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    if (isEditing) {
      const r = await enviarEmpr(`${A1.rest('a1_developments')}?id=eq.${G.editingEmprId}`, 'PATCH', payload);
      if (!r.ok) throw new Error(r.msg);
      const idx = G.empreendimentos.findIndex(d => d.id === G.editingEmprId);
      if (idx >= 0) G.empreendimentos[idx] = { ...G.empreendimentos[idx], ...payload };
      G.empreendimentos.sort((a, b) => a.name.localeCompare(b.name));
      renderEmprList();
      closeEmprForm();
      toast(
        soDados
          ? `"${name}" atualizado. As unidades são editadas nas fichas.`
          : `"${name}" atualizado${units.length ? ` com ${units.length} unidades` : ''}.`,
        'success'
      );
    } else {
      const r = await enviarEmpr(A1.rest('a1_developments'), 'POST', {
        ...payload,
        tenant_id: G.user.tenant_id
      });
      if (!r.ok) throw new Error(r.msg);
      const [created] = Array.isArray(r.dados) ? r.dados : [];
      if (!created) throw new Error('O servidor aceitou mas não devolveu o registro criado.');
      idSalvo = created.id;
      G.empreendimentos.push(created);
      G.empreendimentos.sort((a, b) => a.name.localeCompare(b.name));
      renderEmprList();
      closeEmprForm();
      toast(`"${name}" cadastrado${units.length ? ` com ${units.length} unidades` : ''}.`, 'success');
    }
    // Com a Disposição, cada código do cadastro rápido vira uma ficha, e a lista
    // delas abre em seguida para a construtora completar unidade por unidade.
    // As fichas que já existem não são tocadas, e a lista do empreendimento
    // volta a ser a das fichas (o banco refaz), então reduzir pavimentos aqui
    // não apaga unidade nenhuma.
    if (CFG_MOD_LIB.DISPOSICAO === true && idSalvo) dispAposSalvarEmpreendimento(idSalvo);
  } catch (e) {
    showEmprErr('Não foi possível salvar: ' + (e.message || 'erro desconhecido'));
  } finally {
    btn.disabled = false;
    btn.textContent = isEditing ? 'Salvar Alterações' : 'Cadastrar Unidades';
  }
}

// O aviso sumia sozinho em 4 segundos — quem desviava o olhar via só o botão
// "não fazer nada". Agora fica até a próxima tentativa de salvar.
function showEmprErr(msg) {
  const el = document.getElementById('empr-err');
  el.textContent = msg;
  el.style.display = '';
}
function limparEmprErr() {
  const el = document.getElementById('empr-err');
  if (el) el.style.display = 'none';
}

// PostgREST recusa a requisição INTEIRA quando o corpo traz uma coluna que a
// tabela não possui (PGRST204) — já aconteceu antes neste sistema. Em vez de
// falhar por completo, remove a coluna apontada e tenta de novo, avisando o
// que foi descartado.
async function enviarEmpr(url, metodo, corpo) {
  let payload = { ...corpo };
  const removidas = [];
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const res = await fetch(url, {
      method: metodo,
      headers: A1.returnHeaders(),
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      if (removidas.length) {
        toast(
          'Salvo, mas estes campos não existem na tabela e foram ignorados: ' + removidas.join(', '),
          'info'
        );
      }
      const dados = await res.json().catch(() => null);
      return { ok: true, dados, removidas };
    }
    const err = await res.json().catch(() => ({}));
    const msg = err.message || err.hint || `HTTP ${res.status}`;
    const m = /'([^']+)' column|column "([^"]+)"|Could not find the '([^']+)'/i.exec(msg);
    const col = m && (m[1] || m[2] || m[3]);
    if (col && Object.prototype.hasOwnProperty.call(payload, col)) {
      delete payload[col];
      removidas.push(col);
      continue;
    }
    return { ok: false, msg };
  }
  return { ok: false, msg: 'Não foi possível salvar mesmo após ajustar os campos.' };
}

async function deleteEmpreendimento(id, name) {
  if (!confirm(`Excluir o empreendimento "${name}"? Esta ação não pode ser desfeita.`)) return;
  const res = await fetch(`${A1.rest('a1_developments')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    G.empreendimentos = G.empreendimentos.filter(d => d.id !== id);
    renderEmprList();
    toast('Empreendimento removido', 'info');
  } else toast('Erro ao remover', 'error');
}
