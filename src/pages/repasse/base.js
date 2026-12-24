// ─── O que toda tela do Repasse usa ──────────────────────────────────────
// Aviso, janela, campo, máscara e formatação.
import { a1DocsAvisoFaltando } from '../../modules/documentos/documentos.js';
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';
import { brToNum } from './telas/importar-pdf.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeModal,
  copiarId,
  toast,
  v
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  blurValor: el => blurValor(el),
  closeModal: el => closeModal(el.dataset.id),
  copiarId: el => copiarId(el.dataset.id),
  copyCpf: (el, ev) => copyCpf(ev, el.dataset.cpf),
  fecharPeloFundo: (el, ev) => {
    if (ev.target === el) closeModal(el.id);
  },
  maskValor: el => maskValor(el)
});

// O banco recusa com um codigo curto. Quem le e uma pessoa.
export async function motivoDoErro(res) {
  let m = '';
  try {
    const j = await res.json();
    m = (j && (j.message || j.hint || j.details)) || '';
  } catch {}
  if (/parceiro_nao_define_permissao/.test(m))
    return 'E-mail, telefone e senha você mesmo altera. Nome, CPF e permissões só o gestor muda.';
  if (/nome_so_o_gestor_altera/.test(m)) return 'Para corrigir o nome, fale com o gestor.';
  if (/senha_muito_curta/.test(m)) return 'A nova senha deve ter ao menos 6 caracteres.';
  if (/parceiro_nao_apaga_cadastro/.test(m)) return 'Apagar cadastro e coisa do gestor.';
  // O gatilho manda o nome do que falta junto da mensagem. Repetir o nome aqui
  // e o que faz o gestor resolver em vez de recarregar a tela.
  const _falta = /documento_obrigatorio_faltando:\s*([^\n"}]*)/.exec(m);
  if (_falta)
    return a1DocsAvisoFaltando(
      _falta[1]
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
    );
  if (res.status === 401 || res.status === 403 || /row-level security/i.test(m))
    return 'Voce nao tem permissao para essa alteracao.';
  return 'Erro ao salvar. Tente novamente.';
}

// Um PATCH em muitos processos, em lotes que cabem na URL. Com todos os ids numa
// chamada só, acima de ~450 processos o servidor devolve 414, e o .catch engolia:
// a correção em massa não acontecia e ninguém via.
//
// Devolve os ids que o banco aceitou e a primeira recusa (null se não houve). Um
// lote pode passar e outro não: quem chama atualiza na tela só o que passou.
export async function gravarEmLotes(ids, corpo) {
  const lotes = [];
  for (let i = 0; i < ids.length; i += 150) lotes.push(ids.slice(i, i + 150));
  const res = await Promise.all(
    lotes.map(l =>
      fetch(`${A1.rest('a1_cases')}?id=in.(${l.join(',')})`, {
        method: 'PATCH',
        headers: A1.headers(),
        body: JSON.stringify(corpo)
      }).catch(() => null)
    )
  );
  const ruim = res.findIndex(r => !r || !r.ok);
  return {
    gravados: new Set(lotes.filter((l, i) => res[i] && res[i].ok).flat()),
    recusa: ruim < 0 ? null : { res: res[ruim] }
  };
}

// ─── Módulo Financeiro (helpers) ──────────────────────────────────────────────
export function brNum(x) {
  if (x == null || x === '') return 0;
  if (typeof x === 'number') return x;
  const n = parseFloat(
    String(x)
      .replace(/\./g, '')
      .replace(',', '.')
      .replace(/[^\d.-]/g, '')
  );
  return isNaN(n) ? 0 : n;
}
export function fmtBRLShort(v) {
  return Number(v || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0
  });
}

export function selOpts(items, cur) {
  cur = cur || '';
  items = Array.isArray(items) ? items : [];
  const has = items.some(x => x === cur);
  let html = '<option value="">— Selecione —</option>';
  if (cur && !has) html += `<option value="${esc(cur)}" selected>${esc(cur)} (não cadastrado)</option>`;
  html += items
    .map(x => `<option value="${esc(x)}"${x === cur ? ' selected' : ''}>${esc(x)}</option>`)
    .join('');
  return html;
}

// ─── Valores de Repasse ───────────────────────────────────────────────────────
export function fmtNum(n) {
  return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Resolve o NOME a partir do id escolhido no seletor. Devolve '' quando o id
// nao esta na lista — o chamador entao mantem o texto que ja estava gravado.
// Opções que valem por ID. O `escolhido` aceita id OU nome, porque os cartões
// antigos guardam só o texto — enquanto a migração não termina, abrir um cartão
// velho tem de mostrar o vínculo que ele tem, não um seletor em branco.
export function selOptsId(lista, escolhido) {
  const arr = Array.isArray(lista) ? lista : [];
  const achado = arr.find(x => x.id === escolhido) || arr.find(x => x.name === escolhido);
  // Texto que não casa com cadastro nenhum vira uma opção própria, marcada.
  // Cartão antigo guarda só o nome, e há nomes em produção que não existem
  // mais em cadastro algum — apagar em silêncio o que está gravado seria
  // perder a informação justamente de quem mais precisa dela.
  const orfao =
    !achado && escolhido
      ? `<option value="" selected>${esc(escolhido)} (não está mais no cadastro)</option>`
      : '';
  return (
    '<option value="">Selecione...</option>' +
    orfao +
    arr
      .map(
        x =>
          `<option value="${esc(x.id)}"${achado && x.id === achado.id ? ' selected' : ''}>${esc(x.name)}</option>`
      )
      .join('')
  );
}

export async function sha256(msg) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
export function stageMap() {
  return Object.fromEntries(G.stages.map(s => [s.id, s]));
}
export function v(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}
export function fmtDateHour(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return (
    d.toLocaleDateString('pt-BR') +
    ' ' +
    d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  );
}
export function fmtCpf(cpf) {
  const d = cpf.replace(/\D/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}` : cpf;
}
function maskValor(el) {
  const parts = String(el.value)
    .replace(/[^\d,]/g, '')
    .split(',');
  let intp = parts[0].replace(/\D/g, '').replace(/^0+(?=\d)/, '');
  let out = intp.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  if (parts.length > 1) out += ',' + parts.slice(1).join('').replace(/\D/g, '').slice(0, 2);
  el.value = out;
}
function blurValor(el) {
  const n = brToNum(el.value);
  el.value =
    n == null ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
export function fmtBRL(val) {
  return Number(val).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}
export function fmtDate(dt) {
  return dt
    ? new Date(dt).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit' })
    : '—';
}
export function fmtDT(dt) {
  return dt
    ? new Date(dt).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '—';
}
export function daysSince(dt) {
  return dt ? Math.floor((Date.now() - new Date(dt)) / 86400000) : 0;
}
function copyCpf(e, cpf) {
  e.stopPropagation();
  navigator.clipboard.writeText(cpf).then(() => toast('CPF copiado', 'info'));
}
export function setT(id, val) {
  const el = document.getElementById(id);
  if (el) el.textContent = val;
}
export function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
  if (id === 'modal-card-bg') {
    G.editingCaseId = null;
    G.editingCaseData = null;
  }
}

export function toast(msg, type = 'info') {
  const wrap = document.getElementById('toast-wrap');
  const d = document.createElement('div');
  d.className = `toast toast-${type}`;
  d.textContent = msg;
  wrap.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}

// ── Registro sub-module loaders ─────────────────────────────────────────────
// Os três cadastros abaixo dividem o mesmo formato: carrega, guarda a lista e
// desenha. A busca refiltra o que já está na memória — antes ela chamava uma
// função que não existia e digitar não fazia nada.
// O id do container muda entre as telas ('bancos-list' aqui, 'banco-list' no
// pipeline), então aceita os dois em vez de desistir em silêncio.
// Identificador visível dos cadastros — serve para importações e para casar
// registro com planilha. Mostra um trecho e copia o valor inteiro no clique.
export function idChip(id) {
  if (!id) return '<span style="color:var(--t3)">—</span>';
  return `<code data-acao="copiarId" data-id="${esc(id)}" title="Clique para copiar: ${esc(id)}"
    style="cursor:pointer;font-size:.7rem;background:var(--bg);border:1px solid var(--border);
           border-radius:4px;padding:.1rem .35rem;color:var(--t2)">${esc(String(id).slice(0, 8))}…</code>`;
}
function copiarId(id) {
  navigator.clipboard.writeText(id).then(
    () => toast('ID copiado: ' + id, 'success'),
    () => toast('Não foi possível copiar. O ID é: ' + id, 'info')
  );
}

export function _listaEl(...ids) {
  for (const id of ids) {
    const el = document.getElementById(id);
    if (el) return el;
  }
  return null;
}
export function _combina(texto, termo) {
  return (
    !termo ||
    String(texto || '')
      .toLowerCase()
      .includes(termo)
  );
}
