// ─── Venda › Dossiê › Origem, Histórico e Repasse ────────────────────────
// De onde a venda veio e para onde foi.
import { a1AtorHistorico } from '../../../../shared/ui/modulo-shell.js';
import { esc } from '../../../../shared/utils/texto.js';
import { brl, dataHoraBR } from '../../base.js';
import { G } from '../../estado.js';
import { nomeSituacao } from '../../regras.js';

export function dosOrigem() {
  const s = G.atual.origem_snapshot || {};
  const cr = s.credito || {},
    pa = s.pre_analise || {},
    ps = s.participantes || [];
  // O atalho para a Pré-análise no fim só sai se o cliente TIVER o módulo. A
  // barra de abas antiga o mostrava sempre, e quem clicava batia numa tela que
  // o módulo desligado devolve na porta.
  return `
    <div class="aviso i">Esta é a <strong>fotografia</strong> do que foi aprovado no momento em que o
      negócio nasceu. Se a pré-análise mudar depois, isto <em>não</em> muda — e é de propósito:
      o que entrou em negociação foi isto.</div>
    <div class="sec-title" style="margin-top:0">Pré-análise de origem</div>
    <div class="fgrid">
      <div class="fg"><label>Código</label><input value="${esc(pa.codigo || (pa.id || '').slice(0, 8))}" disabled></div>
      <div class="fg"><label>Unidade</label><input value="${esc(pa.unidade || '—')}" disabled></div>
      <div class="fg"><label>Capturado em</label><input value="${esc(dataHoraBR(s.capturado_em))}" disabled></div>
      <div class="fg"><label>Versão do crédito</label><input value="${esc(cr.versao != null ? cr.versao : '—')}" disabled></div>
    </div>
    <div class="sec-title">Participantes na aprovação</div>
    ${
      ps.length
        ? ps
            .map(
              p => `
      <div class="linha"><div><div class="nm">${esc(p.nome || '—')}
        <span class="pill ${p.papel === 'TITULAR' ? 'nt' : 'wt'}">${esc(p.papel || '')}</span></div></div>
        <div class="nm">${p.renda_analisada ? esc(brl(p.renda_analisada)) : 'renda não informada'}</div></div>`
            )
            .join('')
        : '<div class="sub">sem participantes registrados</div>'
    }
    <div class="sec-title">Valores aprovados</div>
    <div class="fgrid">
      <div class="fg"><label>Financiado</label><input value="${esc(brl(cr.valor_aprovado))}" disabled></div>
      <div class="fg"><label>Subsídio</label><input value="${esc(brl(cr.valor_subsidio))}" disabled></div>
      <div class="fg"><label>FGTS</label><input value="${esc(brl(cr.valor_fgts))}" disabled></div>
      <div class="fg"><label>Total</label><input value="${esc(brl(cr.valor_total))}" disabled></div>
      <div class="fg"><label>Prestação</label><input value="${esc(brl(cr.prestacao))}" disabled></div>
      <div class="fg"><label>Prazo</label><input value="${cr.prazo_meses ? esc(cr.prazo_meses) + ' meses' : '—'}" disabled></div>
    </div>
    ${
      G.atual.pre_analise_id && G.modulos.PRE_ANALISE
        ? `<div style="margin-top:1rem">
      <a class="btn btn-ghost btn-sm" href="/${esc(G.slug)}/pre-analise">Abrir a Pré-análise ↗</a></div>`
        : ''
    }`;
}

export function dosHistorico() {
  if (!G.atualEv.length) return '<div class="sub">Sem histórico ainda.</div>';
  return `<div class="timeline">${G.atualEv
    .map(e => {
      const de = e.de_situacao ? nomeSituacao(e.de_situacao) : null;
      const para = e.para_situacao ? nomeSituacao(e.para_situacao) : null;
      const just = e.detalhe && e.detalhe.justificativa;
      return `<div class="tl-item">
      <div class="tl-dot">${e.evento === 'transicao' ? '→' : e.evento === 'repasse_criado' ? '✓' : '•'}</div>
      <div><div class="tl-desc">${esc(rotuloEvento(e.evento))}${
        de && para
          ? ` — <strong>${esc(de)}</strong> para <strong>${esc(para)}</strong>`
          : para
            ? ` — <strong>${esc(para)}</strong>`
            : ''
      }</div>
        ${just ? `<div class="tl-meta">${esc(just)}</div>` : ''}
        <div class="tl-meta">${esc(dataHoraBR(e.criado_em))}${a1AtorHistorico(e) ? ' · ' + esc(a1AtorHistorico(e)) : ''}</div></div>
    </div>`;
    })
    .join('')}</div>`;
}
function rotuloEvento(e) {
  return (
    {
      transicao: 'Mudança de situação',
      criado_da_pre_analise: 'Criado a partir da pré-análise',
      criado_avulso: 'Criado como venda avulsa',
      criado_da_reserva: 'Criado a partir da reserva da unidade',
      repasse_criado: 'Cartão de Repasse criado',
      dados_atualizados: 'Dados da venda atualizados',
      contrato_registrado: 'Contrato registrado',
      contrato_status_alterado: 'Situação do contrato alterada',
      checklist_atualizado: 'Checklist atualizado'
    }[e] || e
  );
}

export function dosRepasse() {
  const co = G.atual;
  if (co.repasse_case_id) {
    return `<div class="aviso s">O cartão de Repasse deste negócio já foi criado.</div>
      <p style="font-size:.82rem;line-height:1.5;color:var(--t2)">O vínculo é único: um comercial gera
      um cartão e só um. Clicar de novo devolve o mesmo — não cria um segundo, mesmo com dois cliques
      simultâneos ou duas abas abertas.</p>
      <div style="margin-top:1rem"><a class="btn btn-primary btn-sm" href="/${esc(G.slug)}/repasse/andamento">Abrir o Repasse ↗</a></div>`;
  }
  const assinado = G.atualContratos.some(c => c.status === 'ASSINADO');
  return `<div class="aviso i">Ainda não existe cartão de Repasse para este negócio.</div>
    ${
      assinado
        ? '<div class="aviso s">Há contrato assinado.</div>'
        : '<div class="aviso w">Não há contrato assinado. Exigir contrato assinado antes do repasse é <strong>opção do cliente</strong>, marcada na transição da esteira — não é regra fixa do sistema.</div>'
    }
    <p style="font-size:.82rem;line-height:1.5;color:var(--t2)">O cartão de Repasse nasce sozinho
    quando o negócio chega à situação marcada com o selo <strong>VENDIDO</strong> na esteira da Venda
    — é só arrastar o cartão para lá no Andamento. Ele nasce na etapa inicial que o próprio cliente
    configurou no workflow de Repasse, com o nome do titular e os valores aprovados. Se o Repasse
    ainda não estiver apto, a esteira recusa a mudança e explica o motivo, em vez de deixar uma venda
    vendida sem repasse correspondente.</p>`;
}
