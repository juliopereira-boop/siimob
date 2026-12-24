// ─── Pré-análise › Andamento ─────────────────────────────────────────────
// /pre-analise: o quadro por situação.
import {
  a1DocsAvisoFaltando,
  a1DocsFaltando,
  a1DocsObrigatorios
} from '../../../modules/documentos/documentos.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { emLotes } from '../../../shared/ui/quadro-em-lotes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { brl, dataHoraBR, faltaPermissao, mascaraDoc, soDigitos, toast, traduzErro } from '../base.js';
import { carregar } from '../dados.js';
import { G } from '../estado.js';
import {
  humano,
  nivelNaSituacao,
  nomeAnalista,
  nomeCorretor,
  nomeEmpr,
  nomeImobiliaria,
  nomeSituacao,
  perm,
  sla
} from '../regras.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  moverCartao
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  aoArrastarSobre: (el, ev) => aoArrastarSobre(ev, el),
  aoComecarArrasto: (el, ev) => aoComecarArrasto(ev, el),
  aoSoltar: (el, ev) => aoSoltar(ev, el)
});

// ─── andamento (quadro por situação) ─────────────────────────────────────────
export function renderAndamento(linhas) {
  const el = document.getElementById('kanban');
  if (!G.situacoes.length) {
    el.innerHTML = `<div class="vazio">A esteira ainda não foi configurada.</div>`;
    return;
  }
  el.innerHTML = G.situacoes
    .map(s => {
      const dela = linhas.filter(p => p.situacao_id === s.id);
      const avaliacao = dela.reduce((total, p) => total + (Number(p.valor_avaliacao_inicial) || 0), 0);
      return `<div class="k-col">
      <div class="k-col-header" style="background:${esc(s.cor || '#64748b')}">
        <span>${esc(s.nome)}</span><span class="k-col-count">${dela.length}</span></div>
      <div style="background:#E9EEF5;padding:.28rem .6rem;font-size:.62rem;color:var(--t2)">Avaliação: <strong>${esc(brl(avaliacao))}</strong></div>
      <div class="k-col-body" data-sit="${esc(s.id)}"
           data-acao-dragover="aoArrastarSobre" data-acao-drop="aoSoltar"
           data-acao-dragleave="saiuDaColuna">${
             emLotes('pa:' + s.id, dela, cartao) ||
             '<div style="font-size:.7rem;color:var(--t3);text-align:center;padding:.8rem">vazio</div>'
           }</div>
    </div>`;
    })
    .join('');
}

function cartao(p) {
  const t = G.titulares[p.id],
    s = sla(p);
  const cor = s.nivel === 'ex' ? 'var(--red)' : s.nivel === 'at' ? 'var(--amber)' : 'var(--green)';
  const arrasta = podeMoverPa(p);
  const documento = t && t.documento ? soDigitos(t.documento) : '';
  const desde = p.situacao_em || p.criado_em;
  const decorrido = desde
    ? 'há ' + humano(Math.max(0, (Date.now() - new Date(desde).getTime()) / 3600000))
    : '—';
  return `<div class="pa-card" style="border-left-color:${cor}" data-id="${esc(p.id)}"
    ${
      arrasta
        ? `draggable="true" data-acao-dragstart="aoComecarArrasto"
    data-acao-dragend="soltouCartao"`
        : ''
    }
    data-acao="abrirDossie">
    <div class="pa-name">${esc(t ? t.nome : 'Sem titular')}</div>
    ${
      documento
        ? `<button type="button" class="card-doc" data-acao="copiarDocumento" data-documento="${esc(documento)}" title="Copiar CPF">${esc(mascaraDoc(documento))} · copiar</button>`
        : '<div class="pa-line">CPF não informado</div>'
    }
    <div class="pa-line"><strong>Empreendimento:</strong> ${esc(nomeEmpr(p.empreendimento_id))}${p.unidade ? ' · un. ' + esc(p.unidade) : ''}</div>
    <div class="card-meta">
      <div class="pa-line"><span class="label">Imobiliária</span>${esc(nomeImobiliaria(p.imobiliaria_id) || 'Não informada')}</div>
      <div class="pa-line"><span class="label">Corretor</span>${esc(nomeCorretor(p.corretor_id))}</div>
      <div class="pa-line"><span class="label">Analista</span>${esc(nomeAnalista(p.analista_id) || 'Não informado')}</div>
    </div>
    <div class="chips"><span class="chip ${s.nivel === 'ex' ? 'r' : s.nivel === 'at' ? 'w' : ''}">${esc(s.txt)}</span>
      <span class="chip">${esc(decorrido)} na etapa</span></div>
    ${(G.resumoChecklist || {})[p.id] && (G.resumoChecklist || {})[p.id].total ? `<div class="card-stage">Checklist: ${esc((G.resumoChecklist || {})[p.id].concluidos)}/${esc((G.resumoChecklist || {})[p.id].total)}</div>` : ''}
    <div class="card-stage">Na etapa desde ${esc(dataHoraBR(desde))}</div>
  </div>`;
}

// ─── Mover cartão no quadro ──────────────────────────────────────────────────
//
// O quadro da Pré-análise nasceu só de leitura: nenhum cartão era arrastável e
// nenhuma coluna recebia o soltar. No Repasse o gesto existia, então "não move"
// aqui parecia defeito de uma tela que na verdade nunca teve a função.
//
// QUEM MOVE É SEMPRE a1_pa_transicionar. PATCH direto em situacao_id é recusado
// pelo gatilho trg_pa_guarda ('situacao_so_muda_por_transicao'), e com razão:
// pular o orquestrador é pular a aresta da esteira, o papel, o histórico e a
// ação ligada à transição.
function podeMoverPa(p) {
  // Mover exige "editar" NA SITUAÇÃO ATUAL: quem só acompanha uma etapa não a
  // empurra para a seguinte.
  return !!p && perm('pa_mover') && nivelNaSituacao(p.situacao_id) === 'editar';
}

// As situações de destino são as arestas que a esteira do cliente permite a
// partir daqui. A tela não inventa caminho: mostra o que o banco aceita.
function destinosDe(situacaoId) {
  return G.transicoes
    .filter(t => t.de_id === null || t.de_id === situacaoId)
    .map(t => G.situacoes.find(s => s.id === t.para_id))
    .filter((s, i, a) => s && a.indexOf(s) === i && s.id !== situacaoId);
}

function aoComecarArrasto(e, el) {
  el.classList.add('dragging');
  G.arrastando = el.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  // Sem algum dado no dataTransfer o Chromium cancela o arrasto antes do soltar.
  try {
    e.dataTransfer.setData('text/plain', el.dataset.id);
  } catch {}
}
function aoArrastarSobre(e, col) {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
  col.classList.add('drag-over');
}
function aoSoltar(e, col) {
  e.preventDefault();
  col.classList.remove('drag-over');
  const id = G.arrastando || (e.dataTransfer && e.dataTransfer.getData('text/plain'));
  G.arrastando = null;
  if (id) moverCartao(id, col.dataset.sit);
}

async function moverCartao(id, paraId) {
  const p = G.lista.find(x => x.id === id);
  if (!p || !paraId || p.situacao_id === paraId) return;

  if (!perm('pa_mover')) {
    toast(faltaPermissao('pa_mover', 'Mover a pré-análise'), 'error');
    return;
  }
  if (nivelNaSituacao(p.situacao_id) !== 'editar') {
    toast(
      `Em "${nomeSituacao(p.situacao_id)}" você só acompanha. Peça ao gestor a permissão de editar nesta situação.`,
      'error'
    );
    return;
  }
  const destinos = destinosDe(p.situacao_id);
  if (!destinos.some(s => s.id === paraId)) {
    toast(
      destinos.length
        ? `A esteira não liga "${nomeSituacao(p.situacao_id)}" a "${nomeSituacao(paraId)}". Daqui dá para ir para: ` +
            destinos.map(s => s.nome).join(', ') +
            '.'
        : `"${nomeSituacao(p.situacao_id)}" não tem saída desenhada. Ajuste em Configurações › Editor de Workflow.`,
      'error'
    );
    return;
  }

  // Documento obrigatório: o banco tranca (a1_pa_transicionar), mas o aviso que
  // resolve o dia é este — e ele custa uma consulta só quando o cliente de fato
  // marcou algum tipo como obrigatório. Quem não usa o recurso não paga nada.
  if (a1DocsObrigatorios(G.tiposDocCru || [], 'PRE_ANALISE').length) {
    const docs = await fetch(`${A1.rest('a1_pa_documentos')}?pre_analise_id=eq.${id}&select=tipo,status`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .catch(() => null);
    // Não deu para perguntar: não inventa falta. A trava de verdade é do banco.
    if (Array.isArray(docs)) {
      const entregues = docs
        .filter(d => d && !['REPROVADO', 'SUBSTITUIDO', 'PENDENTE_ENVIO'].includes(d.status))
        .map(d => d.tipo);
      const falta = a1DocsFaltando(G.tiposDocCru || [], 'PRE_ANALISE', entregues);
      if (falta.length) {
        toast(a1DocsAvisoFaltando(falta), 'error');
        return;
      }
    }
  }

  const res = await fetch(A1.rpc('a1_pa_transicionar'), {
    method: 'POST',
    headers: A1.headers(),
    // p_versao_esperada: se alguém moveu este processo enquanto o quadro estava
    // aberto, a chamada falha em vez de escrever por cima do que o outro fez.
    body: JSON.stringify({
      p_pre_analise: id,
      p_para: paraId,
      p_justificativa: null,
      p_versao_esperada: p.versao
    })
  });
  const j = await res.json().catch(() => null);
  // O cartão só se move na tela DEPOIS de o banco confirmar. O Repasse já teve
  // o defeito oposto — movia primeiro, e o processo ficava na etapa nova até
  // alguém recarregar a página e descobrir que nunca tinha saído do lugar.
  if (!res.ok) {
    toast(traduzErro(j), 'error');
    return;
  }
  if (j && j.ok === false) {
    toast(traduzErro({ message: j.erro }), 'error');
    return;
  }
  toast(`Movido para "${nomeSituacao(paraId)}".`, 'success');
  await carregar();
}
