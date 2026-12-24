// ─── Configurações › Convênios, Modalidades e Agências ───────────────────
// /configuracoes/repasse/{convenios,modalidades,agencias}
// Três listas de nome só: a mesma tela, com o tipo por parâmetro.
import { A1 } from '../../../../shared/api/config.js';
import { lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { closeModal, idChip, openModal, toast } from '../../base.js';
import { G } from '../../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openSimples
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteSimples: el => deleteSimples(el.dataset.tipo, el.dataset.id),
  openSimples: el => openSimples(el.dataset.tipo, el.dataset.id ?? null),
  saveSimples: () => saveSimples()
});

// ═══ Cadastros auxiliares (Convênio, Agência, Coordenador) ════════════════════
// Todos vivem em a1_partners, distinguidos por "type", usando o campo extra
// (JSONB) para o que é específico de cada um. Assim não foi preciso criar
// tabela nova nem migração.
const SIMPLES = {
  convenio: { titulo: 'convênio', novo: 'Novo', tbody: 'convenio-tbody', colunas: 3, temNumero: false },
  agencia: { titulo: 'agência', novo: 'Nova', tbody: 'agencia-tbody', colunas: 4, temNumero: true },
  modalidade: {
    titulo: 'modalidade de imóvel',
    novo: 'Nova',
    tbody: 'modalidade-tbody',
    colunas: 3,
    temNumero: false
  }
};
export const CAD = { convenio: [], agencia: [], coordenador: [], modalidade: [], imobiliaria: [] };

export async function loadSimples(tipo) {
  CAD[tipo] = await lerParceiros(`type=eq.${tipo}&order=name.asc`);
  if (!Array.isArray(CAD[tipo])) CAD[tipo] = [];
  renderSimples(tipo);
}

function renderSimples(tipo) {
  const cfg = SIMPLES[tipo];
  const tb = document.getElementById(cfg.tbody);
  if (!tb) return;
  const lista = CAD[tipo];
  if (!lista.length) {
    tb.innerHTML = `<tr><td colspan="${cfg.colunas}" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum registro cadastrado.</td></tr>`;
    return;
  }
  tb.innerHTML = lista
    .map(
      r => `<tr>
    ${cfg.temNumero ? `<td style="font-family:Consolas,monospace">${esc((r.extra && r.extra.numero) || '—')}</td>` : ''}
    <td style="font-weight:600">${esc(r.name)}</td>
    <td>${idChip(r.id)}</td>
    <td style="white-space:nowrap">
      <button class="btn btn-ghost btn-sm" data-acao="openSimples" data-tipo="${esc(tipo)}" data-id="${esc(r.id)}">Editar</button>
      <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteSimples" data-tipo="${esc(tipo)}" data-id="${esc(r.id)}">Excluir</button>
    </td></tr>`
    )
    .join('');
}

let SIMPLES_TIPO = null,
  SIMPLES_ID = null;
function openSimples(tipo, id) {
  SIMPLES_TIPO = tipo;
  SIMPLES_ID = id || null;
  const cfg = SIMPLES[tipo];
  const r = id ? CAD[tipo].find(x => x.id === id) : null;
  document.getElementById('simples-title').textContent = `${r ? 'Editar' : cfg.novo} ${cfg.titulo}`;
  document.getElementById('simples-nome').value = r?.name || '';
  document.getElementById('simples-numero-wrap').style.display = cfg.temNumero ? '' : 'none';
  document.getElementById('simples-numero').value = (r && r.extra && r.extra.numero) || '';
  document.getElementById('simples-id-wrap').style.display = r ? '' : 'none';
  document.getElementById('simples-id').value = r?.id || '';
  openModal('modal-simples-bg');
}

async function saveSimples() {
  const tipo = SIMPLES_TIPO,
    cfg = SIMPLES[tipo];
  const nome = document.getElementById('simples-nome').value.trim();
  const numero = document.getElementById('simples-numero').value.trim();
  if (!nome) {
    toast('Informe o nome', 'error');
    return;
  }
  if (cfg.temNumero && !numero) {
    toast('Informe o número da agência', 'error');
    return;
  }
  const dup = CAD[tipo].some(x => x.id !== SIMPLES_ID && (x.name || '').toLowerCase() === nome.toLowerCase());
  if (dup && !confirm(`Já existe um registro com o nome "${nome}". Cadastrar assim mesmo?`)) return;

  const payload = {
    tenant_id: G.user.tenant_id,
    type: tipo,
    name: nome,
    is_active: true,
    approved: true,
    extra: cfg.temNumero ? { numero } : {}
  };
  const btn = document.getElementById('simples-save-btn');
  btn.disabled = true;
  btn.textContent = 'Salvando...';
  try {
    const url = urlGravarParceiro(SIMPLES_ID);
    const res = await fetch(url, {
      method: SIMPLES_ID ? 'PATCH' : 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      throw new Error(e.message || 'HTTP ' + res.status);
    }
    toast(SIMPLES_ID ? 'Registro atualizado' : 'Registro cadastrado', 'success');
    closeModal('modal-simples-bg');
    loadSimples(tipo);
  } catch (e) {
    toast('Erro ao salvar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Salvar';
  }
}

async function deleteSimples(tipo, id) {
  const r = CAD[tipo].find(x => x.id === id);
  if (!confirm(`Excluir "${r ? r.name : ''}"?`)) return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok || res.status === 204) {
    toast('Registro excluído', 'info');
    loadSimples(tipo);
  } else toast('Não foi possível excluir', 'error');
}
