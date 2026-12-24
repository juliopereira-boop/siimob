// ─── O que toda tela de Configurações usa ────────────────────────────────
// Aviso, janela, campo, permissão e os filtros de lista.
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { esc } from '../../shared/utils/texto.js';
import { G } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  closeModal,
  copiarId,
  toast,
  v
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  closeModal: el => closeModal(el.dataset.id),
  copiarId: el => copiarId(el.dataset.id),
  fecharPeloFundo: (el, ev) => {
    if (ev.target === el) closeModal(el.id);
  }
});

// ── Toast ──────────────────────────────────────────────────────────────────────

export function showToast(msg, type = 'success') {
  const wrap = document.getElementById('toast-wrap');
  const t = document.createElement('div');
  t.className = `toast toast-${type}`;
  t.textContent = msg;
  wrap.appendChild(t);
  setTimeout(() => t.remove(), 3200);
}

// ── Modal helpers ──────────────────────────────────────────────────────────────

export function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
}

export function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

export function hasPerm(key) {
  if (G.user.role !== 'partner') return true;
  const p = G.user.permissions || {};
  if (p.gerente) return true; // Gerente = acesso total, como o gestor
  const defaults = {
    ver_repasses: true,
    criar_repasses: true,
    editar_repasses: false,
    ver_dashboard: false,
    baixar_documentos: false,
    editar_perfil: true,
    ver_todos_repasses: false,
    ver_todos_analistas: true
  };
  return key in p ? !!p[key] : (defaults[key] ?? false);
}

// Identificador visível em todos os cadastros — serve para importações.
// Mostra um trecho e copia o valor inteiro no clique.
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

export function etapasLista() {
  return Array.isArray(G.stages) ? G.stages : [];
}
export function nomeEtapa(id) {
  const st = etapasLista().find(x => x.id === id);
  return st ? st.name : null;
}

export function dataHoraBR(v) {
  if (!v) return '—';
  const d = new Date(v);
  return isNaN(d)
    ? '—'
    : d.toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
}

export function copiarTexto(txt) {
  if (!txt) return;
  navigator.clipboard.writeText(txt).then(
    () => toast('Link copiado', 'success'),
    () => toast('Não foi possível copiar. O link é: ' + txt, 'info')
  );
}

// Senha nova, em qualquer cadastro de pessoa: a mesma regra da recuperação de
// senha. Vale só para quem define agora; a senha que já existe continua entrando.
export const SENHA_MINIMA = 8;

export async function sha256(msg) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function v(id) {
  const el = document.getElementById(id);
  return el ? el.value.trim() : '';
}

export function toast(msg, type = 'info') {
  const wrap = document.getElementById('toast-wrap');
  const d = document.createElement('div');
  d.className = `toast toast-${type}`;
  d.textContent = msg;
  wrap.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}

// Os três cadastros abaixo dividem o mesmo formato: carrega, guarda a lista e
// desenha. A busca refiltra o que já está na memória — antes ela chamava uma
// função que não existia e digitar não fazia nada.
// O id do container muda entre as telas ('bancos-list' aqui, 'banco-list' no
// pipeline), então aceita os dois em vez de desistir em silêncio.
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

// ── Despachantes, bancos e cartórios: gravar e excluir ─────────────────────────
// Com a política do banco, editar ou excluir sem permissão NÃO dá erro: volta
// sucesso com zero linhas. Por isso pede a linha de volta e confere.
async function _escreverCadastro(url, metodo, corpo) {
  const res = await fetch(url, {
    method: metodo,
    headers: A1.returnHeaders(),
    ...(corpo ? { body: JSON.stringify(corpo) } : {})
  });
  const dados = await res.json().catch(() => null);
  if (!res.ok) {
    const erro = new Error(
      dados && dados.code === '42501'
        ? 'Você não tem permissão para mexer neste cadastro.'
        : (dados && dados.message) || 'HTTP ' + res.status
    );
    erro.codigo = dados && dados.code;
    throw erro;
  }
  return Array.isArray(dados) ? dados.length : 0;
}
export async function gravarCadastro(tabela, id, corpo) {
  if (!id) {
    await _escreverCadastro(A1.tbl(tabela), 'POST', { ...corpo, tenant_id: G.user.tenant_id });
    return;
  }
  const n = await _escreverCadastro(`${A1.tbl(tabela)}?id=eq.${encodeURIComponent(id)}`, 'PATCH', corpo);
  if (!n)
    throw new Error('Nada foi alterado: o cadastro não existe mais ou você não tem permissão para editá-lo.');
}
/** Exclui com confirmação. Devolve true se excluiu; o aviso já sai daqui. */
export async function excluirCadastro(tabela, id, nome) {
  if (!confirm(`Excluir "${nome || ''}"? Não dá para desfazer.`)) return false;
  try {
    const n = await _escreverCadastro(`${A1.tbl(tabela)}?id=eq.${encodeURIComponent(id)}`, 'DELETE');
    if (!n) {
      toast('Nada foi excluído: o cadastro não existe mais ou você não tem permissão.', 'error');
      return false;
    }
    toast('Cadastro excluído.', 'info');
    return true;
  } catch (e) {
    // 23503: outra tabela aponta para este cadastro
    toast(
      e.codigo === '23503'
        ? `Não dá para excluir "${nome || ''}": ele já está em uso em outros registros.`
        : e.codigo === '42501'
          ? e.message
          : 'Não foi possível excluir. Tente de novo.',
      'error'
    );
    return false;
  }
}
