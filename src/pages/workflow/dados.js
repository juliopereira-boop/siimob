// ─── Editor de Workflow › Carga e trava ──────────────────────────────────
// O que vem do banco e a trava do workflow.
import { A1 } from '../../shared/api/config.js';
import { acoes } from '../../shared/ui/acoes.js';
import { toast } from './base.js';
import { MODULE, counts, definirCounts, definirEdges, definirStages, edges, stages } from './estado.js';
import { drv, ehEsteira } from './modulos.js';
import { render } from './telas/quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  toggleWfLock: () => toggleWfLock()
});

// ─── Data ─────────────────────────────────────────────────────────────────────
let WF_LOCK = false;

// Bloqueio do workflow: quando ligado, o processo só pode ir para uma etapa
// ligada por uma seta saindo da etapa atual. Fica em a1_config, uma chave por
// módulo, para não haver disputa de escrita entre módulos.
function wfLockKey() {
  return 'wf_lock_' + MODULE;
}

async function loadWfLock() {
  const rows = await fetch(`${A1.rest('a1_config')}?key=eq.${wfLockKey()}&select=value`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  WF_LOCK = !!(rows && rows[0] && String(rows[0].value) === 'true');
  paintWfLock();
}

function paintWfLock() {
  const b = document.getElementById('wf-lock-btn');
  if (!b) return;
  // Nos módulos novos a trava não é opção: a1_pa_transicionar e
  // a1_co_transicionar RECUSAM qualquer movimento sem uma transição cadastrada,
  // no banco, antes de mexer em coisa alguma. Oferecer aqui um botão
  // "Workflow livre" que não solta nada seria mentir para o gestor.
  if (ehEsteira()) {
    b.textContent = '🔒 Só pelas setas';
    b.title = 'Nos módulos de esteira o banco sempre exige uma transição cadastrada. Não há modo livre.';
    b.disabled = true;
    b.style.color = '#8892a4';
    b.style.borderColor = 'rgba(255,255,255,.1)';
    b.style.cursor = 'default';
    b.style.opacity = '.75';
    return;
  }
  b.disabled = false;
  b.style.cursor = '';
  b.style.opacity = '';
  b.title = 'Quando bloqueado, o processo só anda para uma etapa ligada por seta';
  b.textContent = WF_LOCK ? '🔒 Workflow bloqueado' : '🔓 Workflow livre';
  b.style.color = WF_LOCK ? '#fca5a5' : '#8892a4';
  b.style.borderColor = WF_LOCK ? 'rgba(239,68,68,.35)' : 'rgba(255,255,255,.1)';
}

async function toggleWfLock() {
  const novo = !WF_LOCK;
  const res = await fetch(A1.rest('a1_config'), {
    method: 'POST',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({ tenant_id: A1.user.tenant_id, key: wfLockKey(), value: String(novo) })
  });
  if (!res.ok) {
    toast('Não foi possível salvar o bloqueio do workflow', 'error');
    return;
  }
  WF_LOCK = novo;
  paintWfLock();
  toast(
    novo
      ? 'Workflow bloqueado: o processo só anda pelas ligações desenhadas.'
      : 'Workflow livre: o processo pode ir para qualquer etapa.',
    'success'
  );
}

export async function load() {
  const d = drv();
  const [etapas, setas] = await Promise.all([d.listarNos(MODULE), d.listarLigacoes(MODULE)]);
  definirStages(etapas);
  definirEdges(setas);
  if (!Array.isArray(stages)) definirStages([]);
  if (!Array.isArray(edges)) definirEdges([]);
  loadWfLock();

  // Quantos processos estão parados em cada nó. O número no cartão é o que
  // impede o gestor de apagar uma situação achando que está vazia.
  definirCounts({});
  const contar = (linhas, campo) =>
    (Array.isArray(linhas) ? linhas : []).forEach(c => {
      counts[c[campo]] = (counts[c[campo]] || 0) + 1;
    });
  if (ehEsteira()) {
    const tabela = d.tipo === 'pa' ? 'a1_pre_analises' : 'a1_comerciais';
    contar(
      await fetch(`${A1.rest(tabela)}?select=situacao_id`, { headers: A1.headers() })
        .then(r => r.json())
        .catch(() => []),
      'situacao_id'
    );
  } else {
    contar(
      await fetch(`${A1.rest('a1_cases')}?module_key=eq.${MODULE}&select=stage_id`, { headers: A1.headers() })
        .then(r => r.json())
        .catch(() => []),
      'stage_id'
    );
  }

  // Posição de quem nunca foi arrastado. Em Leads conta dentro do funil, que é o
  // que o quadro mostra; contando todas, o segundo funil abria no meio da tela.
  const vistas = {};
  stages.forEach(s => {
    const grupo = MODULE === 'crm' ? s.group_key || '' : '';
    const i = (vistas[grupo] = (vistas[grupo] ?? -1) + 1);
    if (!s.pos_x && !s.pos_y) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      s.pos_x = 60 + col * 270;
      s.pos_y = 80 + row * 200;
    }
  });

  render();
}
