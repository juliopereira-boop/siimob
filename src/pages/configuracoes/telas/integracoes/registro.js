// ─── Configurações › Registro de integrações ─────────────────────────────
// /configuracoes/integracoes/registro (somente leitura)
import { A1 } from '../../../../shared/api/config.js';
import { esc } from '../../../../shared/utils/texto.js';

// ── Registro de integrações (somente leitura) ────────────────────────────────
const CFG_INTEGRA_PILL = {
  OK: ['#dcfce7', '#166534'],
  BLOQUEADO: ['#fef3c7', '#92400e'],
  ERRO: ['#fee2e2', '#b91c1c'],
  PENDENTE: ['#E2E8E5', '#47615C']
};

export async function cfgIntegraCarregar() {
  const corpo = document.getElementById('integra-corpo');
  if (!corpo) return;
  corpo.innerHTML = `<div style="text-align:center;padding:2.5rem;color:var(--t3);font-size:.8rem">Carregando…</div>`;
  const linhas = await fetch(`${A1.rest('a1_integra_eventos')}?order=criado_em.desc&limit=100`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  const lista = Array.isArray(linhas) ? linhas : [];
  if (!lista.length) {
    corpo.innerHTML = `<div class="panel" style="padding:2.5rem;text-align:center;color:var(--t3);font-size:.8rem">
      Nenhuma integração registrada ainda. Assim que uma transição disparar uma ação entre módulos,
      o resultado aparece aqui.</div>`;
    return;
  }
  corpo.innerHTML = `
    <div class="tbl-wrap">
      <table><thead><tr>
        <th>Quando</th><th>Tipo</th><th>De</th><th>Para</th><th>Status</th><th>Motivo</th>
      </tr></thead><tbody>
      ${lista
        .map(e => {
          const cor = CFG_INTEGRA_PILL[e.status] || CFG_INTEGRA_PILL.PENDENTE;
          const quando = e.criado_em ? new Date(e.criado_em).toLocaleString('pt-BR') : '—';
          return `<tr>
          <td style="white-space:nowrap;color:var(--t3);font-size:.72rem">${esc(quando)}</td>
          <td style="font-weight:600">${esc(e.tipo)}</td>
          <td>${esc(e.origem_modulo || '—')}</td>
          <td>${esc(e.destino_modulo || '—')}</td>
          <td><span style="font-size:.68rem;font-weight:700;padding:.15rem .5rem;border-radius:20px;background:${cor[0]};color:${cor[1]}">${esc(e.status)}</span></td>
          <td style="font-size:.73rem;color:var(--t2)">${esc(e.motivo || '')}</td>
        </tr>`;
        })
        .join('')}
      </tbody></table>
    </div>`;
}
