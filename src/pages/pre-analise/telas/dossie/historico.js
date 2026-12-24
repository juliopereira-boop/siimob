// ─── Pré-análise › Dossiê › Histórico ────────────────────────────────────
import { a1AtorHistorico } from '../../../../shared/ui/modulo-shell.js';
import { esc } from '../../../../shared/utils/texto.js';
import { dataHoraBR } from '../../base.js';
import { G } from '../../estado.js';
import { nomeSituacao } from '../../regras.js';

export function dosHistorico() {
  if (!G.atualEv.length) return '<div class="sub">Sem histórico ainda.</div>';
  return `<div class="timeline">${G.atualEv
    .map(e => {
      const de = e.de_situacao ? nomeSituacao(e.de_situacao) : null;
      const para = e.para_situacao ? nomeSituacao(e.para_situacao) : null;
      const just = e.detalhe && e.detalhe.justificativa;
      return `<div class="tl-item">
      <div class="tl-dot">${e.evento === 'transicao' ? '→' : e.evento === 'decisao_invalidada' ? '!' : '•'}</div>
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
    .join('')}</div>
  <div class="aviso i" style="margin-top:.9rem">O histórico só recebe linhas novas. Não se edita e não se
    apaga — nem pelo gestor, nem pela API.</div>`;
}
function rotuloEvento(e) {
  return (
    {
      transicao: 'Mudança de situação',
      pre_analise_criada: 'Pré-análise criada',
      criado_da_pre_analise: 'Venda criada',
      decisao_invalidada: 'Decisão de crédito invalidada',
      decisao_credito_registrada: 'Decisão de crédito registrada',
      documento_enviado: 'Documento enviado',
      documento_status_alterado: 'Documento analisado',
      participante_adicionado: 'Pessoa adicionada',
      participante_removido: 'Pessoa removida',
      dados_atualizados: 'Dados atualizados',
      checklist_atualizado: 'Checklist atualizado',
      transicao_automatica_credito: 'Avanço automático por aprovação'
    }[e] || e
  );
}
