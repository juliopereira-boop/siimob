// ─── Superadmin › Monitor de acessos ─────────────────────────────────────
// /superadmin/monitor
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { saHeaders } from '../base.js';
import { SA_URL } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  alternarAutoMonitor: () => alternarAutoMonitor(),
  loadMonitor: () => loadMonitor()
});

// ═══ Monitor de acessos ══════════════════════════════════════════════════════
// Uma chamada só (a1_sa_monitor) devolve o agora, o histórico e a quebra por
// cliente — a soma é feita no banco. Baixar as linhas para contar aqui pararia
// de funcionar assim que o histórico crescesse, que é justamente quando o
// painel passa a interessar.
let MON_TIMER = null;

function alternarAutoMonitor() {
  const lig = document.getElementById('mon-auto').checked;
  if (MON_TIMER) {
    clearInterval(MON_TIMER);
    MON_TIMER = null;
  }
  if (lig) MON_TIMER = setInterval(loadMonitor, 30000);
}

export async function loadMonitor() {
  const janela = (document.getElementById('mon-janela') || {}).value || 'dia';
  let d;
  try {
    const r = await fetch(`${SA_URL}/rest/v1/rpc/a1_sa_monitor`, {
      method: 'POST',
      headers: saHeaders(),
      body: JSON.stringify({ p_janela: janela })
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    d = await r.json();
  } catch (e) {
    document.getElementById('mon-kpis').innerHTML =
      `<div style="grid-column:1/-1;background:#FEF2F2;border:1px solid #FECACA;color:#B91C1C;
        border-radius:8px;padding:.8rem;font-size:.8rem">
        Não consegui ler o monitor (${esc(e.message)}). Se as tabelas ainda não existem,
        rode <code>sql/2026-09-02_monitor_acessos.sql</code> no Supabase.</div>`;
    ['mon-online', 'mon-clientes'].forEach(
      i =>
        (document.getElementById(i).innerHTML =
          '<tr><td colspan="4" style="padding:1rem;text-align:center;color:var(--t3)">—</td></tr>')
    );
    document.getElementById('mon-grafico').innerHTML = '';
    return;
  }

  const baldes = Array.isArray(d.baldes) ? d.baldes : [];
  const pico = baldes.reduce((a, b) => Math.max(a, Number(b.acessos) || 0), 0);
  const rotuloJanela =
    { hora: 'nas últimas 24 horas', dia: 'nos últimos 30 dias', semana: 'nas últimas 12 semanas' }[
      d.janela
    ] || '';

  const kpi = (rot, val, sub, cor) => `
    <div style="border:1px solid var(--border);border-radius:10px;padding:.85rem 1rem">
      <div style="font-size:.63rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--t3)">${rot}</div>
      <div style="font-size:1.75rem;font-weight:900;letter-spacing:-.03em;margin-top:.15rem;color:${cor || 'var(--t1)'}">${val}</div>
      <div style="font-size:.7rem;color:var(--t3);margin-top:.1rem">${sub}</div>
    </div>`;

  const papeis =
    (d.online_por_papel || []).map(x => `${x.quantos} ${esc(x.papel)}`).join(' · ') || 'ninguém agora';
  document.getElementById('mon-kpis').innerHTML =
    kpi('Online agora', d.online || 0, papeis, d.online > 0 ? '#0E8C7F' : 'var(--t3)') +
    kpi('Acessos', d.total_acessos || 0, rotuloJanela) +
    kpi('Usuários distintos', d.total_usuarios || 0, rotuloJanela) +
    kpi(
      'Pico do período',
      pico,
      d.janela === 'hora'
        ? 'na hora mais movimentada'
        : d.janela === 'semana'
          ? 'na semana mais movimentada'
          : 'no dia mais movimentado'
    ) +
    kpi('Máx. simultâneo', d.pico_simultaneos ?? '—', 'pessoas juntas, em qualquer cliente') +
    kpi('Entradas de suporte', d.acessos_suporte || 0, 'suas, fora da conta acima');

  // ─── gráfico ───────────────────────────────────────────────────────────────
  // SVG desenhado aqui: nenhuma biblioteca externa para uma barra por balde.
  const L = 34,
    C = 190,
    larg = Math.max(24, Math.floor(760 / Math.max(baldes.length, 1)));
  const total = L + baldes.length * larg + 10;
  const alt = v => (pico ? Math.round(((Number(v) || 0) / pico) * (C - 30)) : 0);
  const rot = iso => {
    const dt = new Date(iso);
    if (d.janela === 'hora') return String(dt.getHours()).padStart(2, '0') + 'h';
    if (d.janela === 'semana') return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
  };
  const passo = Math.ceil(baldes.length / 14); // não empilhar rótulo

  document.getElementById('mon-grafico-leg').textContent =
    `Cada barra é ${d.janela === 'hora' ? 'uma hora' : d.janela === 'semana' ? 'uma semana' : 'um dia'}. Pico: ${pico} acesso${pico === 1 ? '' : 's'}.`;

  document.getElementById('mon-grafico').innerHTML = baldes.length
    ? `
    <svg width="${total}" height="${C + 26}" role="img" aria-label="Acessos por período" style="display:block">
      ${[0, 0.5, 1]
        .map(f => {
          const y = C - 30 - (C - 30) * f + 8;
          return `<line x1="${L}" y1="${y}" x2="${total - 6}" y2="${y}" stroke="#E2E8E5" stroke-width="1"/>
                <text x="4" y="${y + 4}" font-size="10" fill="#6B827D">${Math.round(pico * f)}</text>`;
        })
        .join('')}
      ${baldes
        .map((b, i) => {
          const h = alt(b.acessos),
            x = L + i * larg,
            y = C - 22 - h;
          return `<rect x="${x + 2}" y="${y}" width="${larg - 4}" height="${Math.max(h, b.acessos > 0 ? 2 : 0)}"
                  rx="2" fill="#0E8C7F"><title>${esc(rot(b.inicio))} — ${b.acessos} acesso(s), ${b.usuarios} usuário(s)</title></rect>
                ${
                  i % passo === 0
                    ? `<text x="${x + larg / 2}" y="${C + 2}" font-size="10" fill="#6B827D"
                  text-anchor="middle">${esc(rot(b.inicio))}</text>`
                    : ''
                }`;
        })
        .join('')}
    </svg>`
    : '<div style="color:var(--t3);font-size:.8rem">Sem acesso registrado neste período.</div>';

  // ─── online agora ──────────────────────────────────────────────────────────
  const quando = seg => (seg < 60 ? 'agora' : `há ${Math.floor(seg / 60)} min`);
  const online = d.online_lista || [];
  document.getElementById('mon-online').innerHTML = online.length
    ? online
        .map(
          u => `<tr>
        <td style="font-weight:600">${esc(u.nome || '—')}
          <span class="badge badge-gray" style="margin-left:.3rem">${esc(u.papel)}</span></td>
        <td>${esc(u.cliente || '—')}</td>
        <td style="color:var(--t3)">${esc(u.modulo || '—')}</td>
        <td style="white-space:nowrap">${esc(quando(Number(u.ha_segundos) || 0))}</td>
      </tr>`
        )
        .join('')
    : '<tr><td colspan="4" style="padding:1rem;text-align:center;color:var(--t3)">Ninguém no sistema neste instante.</td></tr>';

  // ─── por cliente ───────────────────────────────────────────────────────────
  const porCli = d.por_cliente || [];
  document.getElementById('mon-clientes').innerHTML = porCli.length
    ? porCli
        .map(c => {
          // Estourar o teto do plano é o tipo de coisa que não pode passar
          // despercebida numa tabela: fica em vermelho, com o limite ao lado.
          const max = c.max_simultaneos,
            lim = c.limite;
          const passou = max != null && lim > 0 && max > lim;
          const cel =
            max == null
              ? '<span style="color:var(--t3)">—</span>'
              : `<b style="color:${passou ? '#B8433A' : max === lim ? '#C87E12' : 'var(--t1)'}">${max}</b>` +
                (lim > 0 ? `<span style="color:var(--t3)"> / ${lim}</span>` : '') +
                (passou
                  ? ' <span style="color:#B8433A;font-size:.68rem;font-weight:800">acima do teto</span>'
                  : '');
          return `<tr>
          <td style="font-weight:600">${esc(c.cliente)}</td>
          <td>${c.acessos}</td>
          <td>${c.usuarios}</td>
          <td style="white-space:nowrap">${cel}</td>
          <td style="white-space:nowrap;color:var(--t3)">${c.ultimo ? new Date(c.ultimo).toLocaleString('pt-BR') : '—'}</td>
        </tr>`;
        })
        .join('')
    : '<tr><td colspan="5" style="padding:1rem;text-align:center;color:var(--t3)">Nada no período.</td></tr>';
}
