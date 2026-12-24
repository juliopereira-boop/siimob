// ─── Venda › Andamento ───────────────────────────────────────────────────
// /comercial: o quadro por situação.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { emLotes } from '../../../shared/ui/quadro-em-lotes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { brl, dataHoraBR, mascaraDoc, soDigitos, toast, traduzErro } from '../base.js';
import { carregar } from '../dados.js';
import { G } from '../estado.js';
import {
  destinosDe,
  documentoDe,
  humano,
  nomeAnalista,
  nomeCorretor,
  nomeEmpr,
  nomeImobiliaria,
  nomeSituacao,
  sla,
  tituloDe,
  valorDe
} from '../regras.js';
import { podeMoverComercial } from './dossie/dossie.js';
import { SEM_ESTEIRA } from './listagem.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  moverCartao
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  coDragEnd: (el, ev) => coDragEnd(ev, el),
  coDragLeave: (el, ev) => coDragLeave(ev, el),
  coDragOver: (el, ev) => coDragOver(ev, el),
  coDragStart: (el, ev) => coDragStart(ev, el),
  coDrop: (el, ev) => coDrop(ev, el)
});

export function renderAndamento(linhas) {
  const el = document.getElementById('kanban');
  if (!G.situacoes.length) {
    el.innerHTML = SEM_ESTEIRA;
    return;
  }
  el.innerHTML = G.situacoes
    .map(s => {
      const dela = linhas.filter(c => c.situacao_id === s.id);
      const vgv = dela.reduce((total, c) => total + valorDe(c), 0);
      return `<div class="k-col">
      <div class="k-col-header" style="background:${esc(s.cor || '#64748b')}">
        <span>${esc(s.nome)}</span><span class="k-col-count">${dela.length}</span></div>
      <div style="background:#E9EEF5;padding:.28rem .6rem;font-size:.62rem;color:var(--t2)">VGV: <strong>${esc(brl(vgv))}</strong></div>
      <div class="k-col-body" data-situacao-id="${esc(s.id)}"
           data-acao-dragover="coDragOver" data-acao-dragleave="coDragLeave" data-acao-drop="coDrop"
        >${
          emLotes('co:' + s.id, dela, cartao) ||
          '<div style="font-size:.7rem;color:var(--t3);text-align:center;padding:.8rem">vazio</div>'
        }</div>
    </div>`;
    })
    .join('');
}

function cartao(c) {
  const s = sla(c);
  const cor = s.nivel === 'ex' ? 'var(--red)' : s.nivel === 'at' ? 'var(--amber)' : 'var(--green)';
  const mover = podeMoverComercial(c);
  const documento = soDigitos(documentoDe(c));
  const desde = c.situacao_em || c.criado_em;
  const decorrido = desde
    ? 'há ' + humano(Math.max(0, (Date.now() - new Date(desde).getTime()) / 3600000))
    : '—';
  return `<div class="co-card${mover ? ' arrastavel' : ''}" data-id="${esc(c.id)}"
    ${mover ? 'draggable="true" data-acao-dragstart="coDragStart" data-acao-dragend="coDragEnd"' : ''}
    style="border-left-color:${cor}" data-acao="abrirDossie">
    <div class="co-name">${esc(tituloDe(c))}</div>
    ${
      documento
        ? `<button type="button" class="card-doc" data-acao="copiarDocumento" data-documento="${esc(documento)}" title="Copiar CPF">${esc(mascaraDoc(documento))} · copiar</button>`
        : '<div class="co-line">CPF não informado</div>'
    }
    <div class="co-line"><strong>Empreendimento:</strong> ${esc(nomeEmpr(c.empreendimento_id))}${c.unidade ? ' · un. ' + esc(c.unidade) : ''}</div>
    <div class="card-meta">
      <div class="co-line"><span class="label">Imobiliária</span>${esc(nomeImobiliaria(c.imobiliaria_id) || 'Não informada')}</div>
      <div class="co-line"><span class="label">Corretor</span>${esc(nomeCorretor(c.corretor_id))}</div>
      <div class="co-line"><span class="label">Analista</span>${esc(nomeAnalista(c.analista_id) || 'Não informado')}</div>
    </div>
    <div class="chips"><span class="chip val">${esc(brl(valorDe(c)))}</span>
      <span class="chip ${s.nivel === 'ex' ? 'r' : s.nivel === 'at' ? 'w' : ''}">${esc(s.txt)}</span>
      <span class="chip">${esc(decorrido)} na etapa</span>
      ${c.repasse_case_id ? '<span class="chip">repasse ✓</span>' : ''}</div>
    ${(G.resumoChecklist || {})[c.id] && (G.resumoChecklist || {})[c.id].total ? `<div class="card-stage">Checklist: ${esc((G.resumoChecklist || {})[c.id].concluidos)}/${esc((G.resumoChecklist || {})[c.id].total)}</div>` : ''}
    <div class="card-stage">Na etapa desde ${esc(dataHoraBR(desde))}</div>
  </div>`;
}

// ══════════ ARRASTAR O CARTÃO ENTRE COLUNAS ══════════
//
// Por que isto existe: o quadro da Venda nasceu só de leitura. O cartão não
// tinha `draggable`, a coluna não tinha `ondrop`, e quem vinha do Repasse — onde
// arrastar funciona — puxava o cartão, nada acontecia e não havia erro nenhum
// para explicar. "Não faz nada" é o pior defeito: não deixa o que consertar.
// Mover só existia enterrado no rodapé do dossiê, depois de abrir o negócio.
//
// O que NÃO se faz aqui, e é o ponto todo:
//
//  1. Não se dá PATCH em situacao_id. A esteira mora no Postgres
//     (a1_co_transicionar) e um gatilho recusa a edição direta — ele distingue o
//     orquestrador por set_config('a1.orquestrador','1',true), que o navegador
//     não tem como ligar. Tela que tenta o atalho leva erro e nada anda.
//  2. Não se move o cartão no DOM antes da resposta. Em repasse.html o moveCard
//     já teve exatamente esse defeito: o banco recusava, a tela desenhava a
//     mudança assim mesmo e o gestor via o processo na etapa nova até recarregar
//     a página. Aqui quem redesenha é carregar(), lendo do servidor, e só depois
//     de o banco dizer sim.
function coDragStart(e, el) {
  const co = G.lista.find(c => c.id === el.dataset.id);
  if (!co) {
    e.preventDefault();
    return;
  }
  if (!podeMoverComercial(co)) {
    e.preventDefault();
    return;
  }
  G.arrastando = co.id;
  el.classList.add('arrastando');
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', co.id);
    } catch {}
  }
}
function coDragEnd(e, el) {
  el.classList.remove('arrastando');
  G.arrastando = null;
}
function coDragOver(e, col) {
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  col.classList.add('sobre');
}
function coDragLeave(e, col) {
  col.classList.remove('sobre');
}
function coDrop(e, col) {
  e.preventDefault();
  col.classList.remove('sobre');
  const id =
    G.arrastando || (e.dataTransfer && e.dataTransfer.getData && e.dataTransfer.getData('text/plain')) || '';
  G.arrastando = null;
  if (id) moverCartao(id, col.dataset.situacaoId);
}

async function moverCartao(id, paraId) {
  const co = G.lista.find(c => c.id === id);
  if (!co || !paraId || co.situacao_id === paraId) return;
  if (!podeMoverComercial(co)) {
    toast(
      'Você não tem a permissão "Mover na esteira" da Venda, ou esta etapa é apenas de acompanhamento.',
      'error'
    );
    return;
  }
  // Soltar numa coluna que a esteira não liga é o caso mais comum de "não
  // moveu". Dizer QUAIS destinos existem resolve; "não pode" sozinho manda o
  // gestor adivinhar qual é o caminho certo.
  const destinos = destinosDe(co.situacao_id);
  if (!destinos.some(s => s.id === paraId)) {
    toast(
      destinos.length
        ? `A esteira não liga "${nomeSituacao(co.situacao_id)}" a "${nomeSituacao(paraId)}". ` +
            `Daqui dá para ir a: ${destinos.map(s => s.nome).join(', ')}.`
        : `"${nomeSituacao(co.situacao_id)}" não tem saída desenhada na esteira. ` +
            'Um gestor desenha o caminho em Configurações › Workflow da Venda.',
      'error'
    );
    return;
  }
  await transicionar(co, paraId, null);
}

// O único caminho de transição desta tela — o do arrasto e o do rodapé do
// dossiê. Duas cópias divergiriam, e a que ficasse para trás seria justamente a
// que deixa de conferir a resposta.
async function transicionar(co, para, justificativa) {
  const res = await fetch(A1.rpc('a1_co_transicionar'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      p_comercial: co.id,
      p_para: para,
      p_justificativa: justificativa,
      p_versao_esperada: co.versao
    })
  });
  const j = await res.json().catch(() => null);
  if (!res.ok) {
    const cru = (j && (j.message || j.error)) || '';
    toast(traduzErro(j), 'error');
    // Trava otimista: quem perdeu a corrida está olhando um estado velho. Dizer
    // "recarregue a tela" e não recarregar é passar a conta para o usuário.
    if (cru.includes('versao_desatualizada')) await carregar();
    return false;
  }
  // A esteira também recusa devolvendo 200 com ok:false (ação entre módulos
  // bloqueada). O código curto que vem em `erro` é para o log, não para gente.
  if (j && j.ok === false) {
    toast(traduzErro({ message: j.erro }), 'error');
    return false;
  }
  toast(
    j && j.repasse_case_id ? 'Situação alterada e cartão de Repasse criado.' : 'Situação alterada.',
    'success'
  );
  await carregar();
  return true;
}
