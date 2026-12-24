// ─── Configurações › Ciclo de Distribuição ───────────────────────────────
// /configuracoes/pre-analise/ciclo-de-distribuicao
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { toast } from '../../base.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  cicloAlternarAnalista
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  cicloAbrir: el => cicloAbrir(el.dataset.id),
  cicloAlternarAnalista: el => cicloAlternarAnalista(el.dataset.id, el.checked),
  cicloAtivar: () => cicloAtivar(),
  cicloDesativar: () => cicloDesativar(),
  cicloCampo: el => {
    CICLO_PA.rascunho[el.dataset.campo] = el.value;
  },
  cicloEmpresaMudou: el => cicloEmpresaMudou(el.value),
  cicloFiltrarAnalistas: el => cicloFiltrarAnalistas(el.value),
  cicloNova: () => cicloNova(),
  cicloRemover: el => cicloRemover(el.dataset.id),
  cicloSalvar: () => cicloSalvar(),
  cicloSelecionarVisiveis: el => cicloSelecionarVisiveis(el.dataset.marcar === 'true')
});

// ══ Ciclo de distribuição da Pré-análise ════════════════════════════════════
const CICLO_PA = {
  configuracoes: [],
  selecionadaId: null,
  rascunho: null,
  empresas: [],
  correspondentes: [],
  analistas: []
};

export async function cicloCarregar() {
  const el = document.getElementById('ciclo-pa-corpo');
  if (!el) return;
  el.innerHTML = '<div class="pt-empty">Carregando ciclo…</div>';
  const h = { headers: A1.headers() };
  const [rc, re, rr, ra] = await Promise.all([
    fetch(A1.rpc('a1_pa_ciclo_configuracoes'), { method: 'POST', headers: A1.headers(), body: '{}' }),
    fetch(`${A1.rest('a1_corr_empresas')}?select=id,name&order=name.asc`, h),
    fetch(
      `${A1.rest('a1_partners')}?type=eq.cca&is_active=is.true&approved=is.true&select=id,name,empresa_id&order=name.asc`,
      h
    ),
    fetch(
      `${A1.rest('a1_partners')}?type=eq.analista&is_active=is.true&approved=is.true&select=id,name,empresa_id&order=name.asc`,
      h
    )
  ]);
  if (!rc.ok) {
    el.innerHTML =
      '<div class="aviso w">O SQL do Ciclo de Distribuição ainda não foi aplicado no Supabase.</div>';
    return;
  }
  const cfg = await rc.json().catch(() => ({}));
  CICLO_PA.configuracoes = Array.isArray(cfg.configuracoes) ? cfg.configuracoes : [];
  CICLO_PA.empresas = await re.json().catch(() => []);
  CICLO_PA.correspondentes = await rr.json().catch(() => []);
  CICLO_PA.analistas = await ra.json().catch(() => []);
  if (!Array.isArray(CICLO_PA.empresas)) CICLO_PA.empresas = [];
  if (!Array.isArray(CICLO_PA.correspondentes)) CICLO_PA.correspondentes = [];
  if (!Array.isArray(CICLO_PA.analistas)) CICLO_PA.analistas = [];
  const manter = CICLO_PA.configuracoes.find(x => x.id === CICLO_PA.selecionadaId);
  const alvo = manter || CICLO_PA.configuracoes.find(x => x.ativo) || CICLO_PA.configuracoes[0];
  if (alvo) cicloAbrir(alvo.id, false);
  else cicloNova(false);
  cicloRender();
}

function cicloAbrir(id, render = true) {
  const c = CICLO_PA.configuracoes.find(x => x.id === id);
  if (!c) return;
  CICLO_PA.selecionadaId = id;
  CICLO_PA.rascunho = {
    id: c.id,
    nome: c.nome || '',
    ativo: c.ativo === true,
    modo: c.modo || 'LIVRE',
    empresa_id: c.empresa_id || '',
    correspondente_id: c.correspondente_id || '',
    proxima_ordem: Number(c.proxima_ordem || 1),
    participantes: Array.isArray(c.participantes) ? c.participantes.map(x => ({ ...x })) : []
  };
  if (render) cicloRender();
}
function cicloNova(render = true) {
  CICLO_PA.selecionadaId = null;
  CICLO_PA.rascunho = {
    id: null,
    nome: '',
    ativo: false,
    modo: 'LIVRE',
    empresa_id: '',
    correspondente_id: '',
    proxima_ordem: 1,
    participantes: []
  };
  if (render) cicloRender();
}

function cicloRender() {
  const el = document.getElementById('ciclo-pa-corpo');
  if (!el) return;
  const c = CICLO_PA.rascunho || { participantes: [] },
    ps = c.participantes || [];
  const corr = CICLO_PA.correspondentes.filter(x => x.empresa_id === c.empresa_id);
  const anas = CICLO_PA.analistas.filter(x => x.empresa_id === c.empresa_id);
  const marcados = new Set(ps.map(x => x.analista_id));
  el.innerHTML = `
    <div class="ciclo-layout">
      <aside class="ciclo-side">
        <div class="ciclo-side-hdr"><div class="ciclo-side-title">Configurações salvas</div><button class="btn btn-primary btn-sm" data-acao="cicloNova">+ Nova</button></div>
        <div class="ciclo-list">${
          CICLO_PA.configuracoes.length
            ? CICLO_PA.configuracoes
                .map(
                  x => `
          <button class="ciclo-config ${x.id === CICLO_PA.selecionadaId ? 'active' : ''}" data-acao="cicloAbrir" data-id="${esc(x.id)}">
            <span class="ciclo-config-top"><span class="ciclo-config-name">${esc(x.nome)}</span>${x.ativo ? '<span class="ciclo-status">Ativa</span>' : ''}</span>
            <span class="ciclo-config-meta">${esc(x.empresa || 'Sem empresa')} · ${Number((x.participantes || []).length)} analista(s)</span>
          </button>`
                )
                .join('')
            : '<div class="ciclo-empty">Nenhuma configuração criada.</div>'
        }</div>
      </aside>
      <section class="ciclo-editor">
        <div class="ciclo-editor-hdr">
          <div><div class="ciclo-editor-title">${c.id ? 'Editar configuração' : 'Nova configuração'}</div><div class="ciclo-editor-sub">Uma empresa, um usuário correspondente e todos os analistas que participarão da fila.</div></div>
          <div class="ciclo-actions">
            ${c.id && !c.ativo ? `<button id="ciclo-ativar" class="btn btn-ghost" data-acao="cicloAtivar">Ativar configuração</button>` : ''}
            ${c.ativo ? '<span class="ciclo-status">Padrão do sistema</span><button id="ciclo-desativar" class="btn btn-ghost" data-acao="cicloDesativar">Desativar</button>' : ''}
            <button id="ciclo-salvar" class="btn btn-primary" data-acao="cicloSalvar">Salvar alterações</button>
          </div>
        </div>
        <div class="ciclo-body">
          <div class="ciclo-fields">
            <div class="form-group"><label>Nome da configuração</label><input id="ciclo-nome" maxlength="100" value="${esc(c.nome || '')}" placeholder="Ex.: Equipe principal" data-acao-input="cicloCampo" data-campo="nome"></div>
            <div class="form-group"><label>Critério de distribuição</label><select id="ciclo-modo" data-acao-change="cicloCampo" data-campo="modo">
              <option value="LIVRE" ${c.modo === 'LIVRE' ? 'selected' : ''}>Livre — rodízio igual</option>
              <option value="DESEMPENHO" ${c.modo === 'DESEMPENHO' ? 'selected' : ''}>Desempenho — peso por aprovações</option>
            </select></div>
          </div>
          <div class="ciclo-hierarquia">
            <div class="form-group"><label>Empresa correspondente</label><select id="ciclo-empresa" data-acao-change="cicloEmpresaMudou"><option value="">Selecione uma empresa</option>${CICLO_PA.empresas.map(x => `<option value="${esc(x.id)}" ${x.id === c.empresa_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
            <div class="form-group"><label>Usuário correspondente</label><select id="ciclo-corr" data-acao-change="cicloCampo" data-campo="correspondente_id" ${c.empresa_id ? '' : 'disabled'}><option value="">${c.empresa_id ? 'Selecione o responsável' : 'Escolha primeiro a empresa'}</option>${corr.map(x => `<option value="${esc(x.id)}" ${x.id === c.correspondente_id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
          </div>
          <div class="ciclo-analistas">
            <div class="ciclo-analistas-hdr">
              <div style="display:flex;align-items:center;gap:.45rem"><span class="ciclo-analistas-title">Analistas da fila</span><span class="ciclo-count" id="ciclo-count">${marcados.size} selecionado(s)</span></div>
              <div class="ciclo-tools"><input class="ciclo-search" type="search" placeholder="Buscar analista…" data-acao-input="cicloFiltrarAnalistas"><button class="btn btn-ghost btn-sm" data-acao="cicloSelecionarVisiveis" data-marcar="true">Selecionar visíveis</button><button class="btn btn-ghost btn-sm" data-acao="cicloSelecionarVisiveis" data-marcar="false">Limpar</button></div>
            </div>
            <div class="ciclo-analistas-grid" id="ciclo-analistas-grid">${
              !c.empresa_id
                ? '<div class="ciclo-empty">Selecione a empresa para listar os analistas.</div>'
                : anas.length
                  ? anas
                      .map(
                        a => `
              <label class="ciclo-analista ${marcados.has(a.id) ? 'marcado' : ''}" data-nome="${esc((a.name || '').toLowerCase())}"><input type="checkbox" value="${esc(a.id)}" ${marcados.has(a.id) ? 'checked' : ''} data-acao-change="cicloAlternarAnalista" data-id="${esc(a.id)}"><span class="ciclo-analista-info"><span class="ciclo-analista-nome">${esc(a.name)}</span><span class="ciclo-analista-meta">Analista de crédito</span></span></label>`
                      )
                      .join('')
                  : '<div class="ciclo-empty">Nenhum analista ativo nesta empresa.</div>'
            }</div>
          </div>
          ${ps.length ? `<div class="ciclo-resumo tbl-wrap"><table><thead><tr><th>Ordem</th><th>Analista</th><th>Recebidas</th><th>Aprovadas</th><th></th></tr></thead><tbody>${ps.map((p, i) => `<tr><td>${i + 1}${c.ativo && c.modo === 'LIVRE' && Number(p.ordem) === Number(c.proxima_ordem) ? ' · próximo' : ''}</td><td><b>${esc(p.analista || CICLO_PA.analistas.find(a => a.id === p.analista_id)?.name || '—')}</b></td><td>${Number(p.recebidas || 0)}</td><td>${Number(p.aprovadas || 0)}</td><td><button class="btn btn-danger btn-sm" data-acao="cicloRemover" data-id="${esc(p.analista_id)}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : ''}
          <div style="font-size:.69rem;color:var(--t3);margin-top:.75rem">No modo desempenho, o peso é recalculado pelas aprovações na etapa com o selo FIM POSITIVO.</div>
        </div>
      </section>
    </div>`;
}

function cicloEmpresaMudou(id) {
  CICLO_PA.rascunho.empresa_id = id;
  CICLO_PA.rascunho.correspondente_id = '';
  CICLO_PA.rascunho.participantes = [];
  cicloRender();
}
function cicloAlternarAnalista(id, marcado) {
  const ps = CICLO_PA.rascunho.participantes,
    atual = ps.find(x => x.analista_id === id);
  if (marcado && !atual) {
    const a = CICLO_PA.analistas.find(x => x.id === id);
    ps.push({ analista_id: id, analista: a?.name, ordem: ps.length + 1, recebidas: 0, aprovadas: 0 });
  }
  if (!marcado && atual)
    CICLO_PA.rascunho.participantes = ps
      .filter(x => x.analista_id !== id)
      .map((x, i) => ({ ...x, ordem: i + 1 }));
  const box = document.querySelector(`.ciclo-analista input[value="${id}"]`);
  if (box) box.closest('.ciclo-analista').classList.toggle('marcado', marcado);
  const count = document.getElementById('ciclo-count');
  if (count) count.textContent = `${CICLO_PA.rascunho.participantes.length} selecionado(s)`;
}
function cicloFiltrarAnalistas(busca) {
  const q = (busca || '').trim().toLowerCase();
  document
    .querySelectorAll('#ciclo-analistas-grid .ciclo-analista')
    .forEach(x => (x.style.display = !q || x.dataset.nome.includes(q) ? '' : 'none'));
}
function cicloSelecionarVisiveis(marcar) {
  document.querySelectorAll('#ciclo-analistas-grid .ciclo-analista').forEach(x => {
    if (x.style.display === 'none') return;
    const cb = x.querySelector('input');
    if (cb.checked !== marcar) {
      cb.checked = marcar;
      cicloAlternarAnalista(cb.value, marcar);
    }
  });
  cicloRender();
}
function cicloRemover(id) {
  CICLO_PA.rascunho.participantes = CICLO_PA.rascunho.participantes
    .filter(x => x.analista_id !== id)
    .map((x, i) => ({ ...x, ordem: i + 1 }));
  cicloRender();
}
async function cicloSalvar() {
  const btn = document.getElementById('ciclo-salvar'),
    c = CICLO_PA.rascunho;
  c.nome = (document.getElementById('ciclo-nome')?.value || '').trim();
  c.modo = document.getElementById('ciclo-modo')?.value || c.modo;
  c.correspondente_id = document.getElementById('ciclo-corr')?.value || '';
  if (!c.nome) {
    toast('Informe um nome para a configuração.', 'error');
    return;
  }
  if (!c.empresa_id || !c.correspondente_id) {
    toast('Selecione a empresa e o usuário correspondente.', 'error');
    return;
  }
  if (!c.participantes.length) {
    toast('Selecione ao menos um analista.', 'error');
    return;
  }
  btn.disabled = true;
  btn.textContent = 'Salvando…';
  const r = await fetch(A1.rpc('a1_pa_ciclo_salvar_configuracao'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      p_config_id: c.id,
      p_nome: c.nome,
      p_modo: c.modo,
      p_empresa_id: c.empresa_id,
      p_correspondente_id: c.correspondente_id,
      p_analistas: c.participantes.map(p => p.analista_id)
    })
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    toast(e.message || 'Não foi possível salvar o ciclo.', 'error');
    btn.disabled = false;
    btn.textContent = 'Salvar configuração';
    return;
  }
  const salvo = await r.json().catch(() => ({}));
  CICLO_PA.selecionadaId = salvo.config_id || c.id;
  toast('Configuração salva.', 'success');
  await cicloCarregar();
}
// Desligado, pré-análise nova volta a nascer sem analista definido pelo ciclo. As
// já distribuídas ficam com quem estão, e a configuração continua salva.
async function cicloDesativar() {
  const c = CICLO_PA.rascunho;
  if (
    !c?.id ||
    !confirm(
      `Desativar "${c.nome}"? As próximas pré-análises não serão mais distribuídas sozinhas. As que já têm analista continuam com ele.`
    )
  )
    return;
  const btn = document.getElementById('ciclo-desativar');
  btn.disabled = true;
  const r = await fetch(A1.rpc('a1_pa_ciclo_desativar'), {
    method: 'POST',
    headers: A1.headers(),
    body: '{}'
  }).catch(() => null);
  if (!r || !r.ok) {
    const e = r ? await r.json().catch(() => ({})) : {};
    toast(
      /sem_permissao/.test(e.message || '')
        ? 'Só um gestor com a Pré-análise liberada pode desativar o ciclo.'
        : 'Não foi possível desativar o ciclo. Tente de novo.',
      'error'
    );
    btn.disabled = false;
    return;
  }
  toast('Ciclo desativado.', 'success');
  await cicloCarregar();
}
async function cicloAtivar() {
  const c = CICLO_PA.rascunho;
  if (!c?.id) return;
  const atual = CICLO_PA.configuracoes.find(x => x.ativo);
  const msg = atual
    ? `Ativar "${c.nome}"? A configuração "${atual.nome}" deixará de ser o padrão do sistema.`
    : `Ativar "${c.nome}" como padrão do sistema?`;
  if (!confirm(msg)) return;
  const btn = document.getElementById('ciclo-ativar');
  btn.disabled = true;
  btn.textContent = 'Ativando…';
  const r = await fetch(A1.rpc('a1_pa_ciclo_ativar'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({ p_config_id: c.id })
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    toast(e.message || 'Não foi possível ativar a configuração.', 'error');
    btn.disabled = false;
    btn.textContent = 'Ativar configuração';
    return;
  }
  toast('Configuração ativada como padrão.', 'success');
  await cicloCarregar();
}
