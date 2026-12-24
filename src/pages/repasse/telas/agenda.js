// ─── Repasse › Agenda ────────────────────────────────────────────────────
// Entrevistas e assinaturas no calendário.
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { closeModal, fmtDateHour, toast } from '../base.js';
import { G } from '../estado.js';
import { renderDashboard } from './dashboard.js';
import { gravarPayload } from './processo/fluxo.js';
import { renderKanban } from './quadro.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  agendaNavMonth: el => agendaNavMonth(Number(el.dataset.delta)),
  confirmAgendamento: () => confirmAgendamento(),
  openAgendamento: (el, ev) => openAgendamento(el.dataset.id, ev),
  toggleAgdDay: el => toggleAgdDay(el)
});

// ─── Interview ────────────────────────────────────────────────────────────────
let _agdCaseId = null;

function openAgendamento(caseId, e) {
  e.stopPropagation();
  _agdCaseId = caseId;
  const c = G.cases.find(x => x.id === caseId);
  const existing = c?.payload?.agendamento_data || '';
  if (existing) {
    const [d, t] = existing.split('T');
    document.getElementById('agd-date').value = d || '';
    document.getElementById('agd-time').value = (t || '').slice(0, 5);
  } else {
    document.getElementById('agd-date').value = hojeISO();
    document.getElementById('agd-time').value = '09:00';
  }
  document.getElementById('agd-obs').value = c?.payload?.agendamento_obs || '';
  document.getElementById('modal-agendamento-bg').classList.remove('hidden');
}

async function confirmAgendamento() {
  const date = document.getElementById('agd-date').value;
  const time = document.getElementById('agd-time').value;
  const obs = document.getElementById('agd-obs').value.trim();
  if (!date || !time) {
    toast('Informe data e hora', 'error');
    return;
  }
  const iso = `${date}T${time}:00`;
  const caseId = _agdCaseId;
  const c = G.cases.find(x => x.id === caseId);
  if (!c) return;
  const payload = await gravarPayload(caseId, {
    entrevista_status: 'agendado',
    agendamento_data: iso,
    agendamento_obs: obs
  });
  if (!payload) return;
  fetch(A1.rest('a1_events'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({
      tenant_id: G.user.tenant_id,
      case_id: caseId,
      type: 'agendamento',
      description: `Entrevista agendada para ${fmtDateHour(iso)}${obs ? ' — ' + obs : ''}`,
      actor_name: G.user.name
    })
  });
  closeModal('modal-agendamento-bg');
  renderKanban();
  renderDashboard();
  toast('Entrevista agendada', 'success');
}

// ─── Agenda calendar ──────────────────────────────────────────────────────────
let _agendaYear = new Date().getFullYear(),
  _agendaMonth = new Date().getMonth();

function agendaNavMonth(delta) {
  _agendaMonth += delta;
  if (_agendaMonth < 0) {
    _agendaMonth = 11;
    _agendaYear--;
  }
  if (_agendaMonth > 11) {
    _agendaMonth = 0;
    _agendaYear++;
  }
  renderAgendaCalendar();
}

export function renderAgendaCalendar() {
  const el = document.getElementById('agenda-calendar');
  if (!el) return;
  const label = document.getElementById('agenda-month-label');
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro'
  ];
  if (label) label.textContent = months[_agendaMonth] + ' ' + _agendaYear;

  // entrevistas agendadas no mês
  const agds = G.cases.filter(c => {
    const d = c.payload && c.payload.agendamento_data;
    if (!d) return false;
    const dt = new Date(d);
    return dt.getFullYear() === _agendaYear && dt.getMonth() === _agendaMonth;
  });
  // vencimentos de avaliação no mês
  const venctos = G.cases.filter(c => {
    if (!c.evaluation_expiry) return false;
    const dt = new Date(c.evaluation_expiry + 'T12:00:00');
    return dt.getFullYear() === _agendaYear && dt.getMonth() === _agendaMonth;
  });

  const firstDay = new Date(_agendaYear, _agendaMonth, 1).getDay();
  const daysInMonth = new Date(_agendaYear, _agendaMonth + 1, 0).getDate();
  const today = new Date();

  const byDay = {},
    byDayVenc = {};
  for (const c of agds) {
    const day = new Date(c.payload.agendamento_data).getDate();
    if (!byDay[day]) byDay[day] = [];
    byDay[day].push(c);
  }
  for (const c of venctos) {
    const day = new Date(c.evaluation_expiry + 'T12:00:00').getDate();
    if (!byDayVenc[day]) byDayVenc[day] = [];
    byDayVenc[day].push(c);
  }

  const dayLabels = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let html =
    '<div style="display:flex;gap:1rem;margin-bottom:.65rem;align-items:center">' +
    '<span style="display:inline-flex;align-items:center;gap:.3rem;font-size:.65rem;color:var(--t2)"><span style="width:10px;height:10px;background:#dbeafe;border:1px solid #93c5fd;border-radius:2px;display:inline-block"></span>Entrevista agendada</span>' +
    '<span style="display:inline-flex;align-items:center;gap:.3rem;font-size:.65rem;color:var(--t2)"><span style="width:10px;height:10px;background:#fef9c3;border:1px solid #fde047;border-radius:2px;display:inline-block"></span>Venc. avaliação</span>' +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:2px;margin-bottom:4px">' +
    dayLabels
      .map(function (d) {
        return (
          '<div style="text-align:center;font-size:.6rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:var(--t3);padding:.25rem 0">' +
          d +
          '</div>'
        );
      })
      .join('') +
    '</div>' +
    '<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:3px">';

  for (let i = 0; i < firstDay; i++) html += '<div style="min-height:60px"></div>';

  for (let d = 1; d <= daysInMonth; d++) {
    const isToday =
      today.getFullYear() === _agendaYear && today.getMonth() === _agendaMonth && today.getDate() === d;
    const items = byDay[d] || [];
    const vencs = byDayVenc[d] || [];
    const hasItems = items.length > 0 || vencs.length > 0;
    const borderColor = isToday
      ? 'var(--violet)'
      : items.length
        ? '#93c5fd'
        : vencs.length
          ? '#fde047'
          : 'var(--border)';
    const bgColor = isToday ? '#f5f3ff' : items.length ? '#eff6ff' : vencs.length ? '#fefce8' : 'var(--bg)';
    const numColor = isToday
      ? 'var(--violet)'
      : items.length
        ? 'var(--blue)'
        : vencs.length
          ? '#854d0e'
          : 'var(--t2)';
    let cell =
      '<div style="min-height:60px;border-radius:6px;border:1px solid ' +
      borderColor +
      ';background:' +
      bgColor +
      ';padding:3px 4px;cursor:' +
      (hasItems ? 'pointer' : 'default') +
      '"' +
      (hasItems ? ' data-acao="toggleAgdDay"' : '') +
      '>' +
      '<div style="font-size:.68rem;font-weight:' +
      (isToday ? '800' : '600') +
      ';color:' +
      numColor +
      ';margin-bottom:2px">' +
      d +
      '</div>';
    items.slice(0, 1).forEach(function (c) {
      cell +=
        '<div style="font-size:.55rem;font-weight:600;color:#1e40af;background:#dbeafe;border-radius:2px;padding:.05rem .2rem;margin-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="Entrevista: ' +
        esc(c.client_name) +
        '">📅 ' +
        esc(c.client_name.split(' ')[0]) +
        '</div>';
    });
    vencs.slice(0, 1).forEach(function (c) {
      cell +=
        '<div style="font-size:.55rem;font-weight:600;color:#854d0e;background:#fef9c3;border-radius:2px;padding:.05rem .2rem;margin-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="Venc: ' +
        esc(c.client_name) +
        '">⚠️ ' +
        esc(c.client_name.split(' ')[0]) +
        '</div>';
    });
    const extra = items.length + vencs.length - (items.length > 0 ? 1 : 0) - (vencs.length > 0 ? 1 : 0);
    if (extra > 0) cell += '<div style="font-size:.5rem;color:var(--t3)">+' + extra + '</div>';
    cell += '</div>';

    // detail panel (shown on click)
    let detail = '<div class="agd-day-detail" style="display:none">';
    items.forEach(function (c) {
      detail +=
        '<div data-acao="openCard" data-id="' +
        esc(c.id) +
        '" style="padding:.35rem .5rem;border-radius:5px;border:1px solid #bfdbfe;background:#eff6ff;cursor:pointer;margin-bottom:.25rem">' +
        '<div style="font-size:.6rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#3b82f6;margin-bottom:.1rem">📅 Entrevista</div>' +
        '<div style="font-size:.72rem;font-weight:700;color:var(--t1)">' +
        esc(c.client_name) +
        '</div>' +
        '<div style="font-size:.62rem;color:var(--blue)">' +
        fmtDateHour(c.payload.agendamento_data) +
        '</div>' +
        (c.payload.agendamento_obs
          ? '<div style="font-size:.6rem;color:var(--t3)">' + esc(c.payload.agendamento_obs) + '</div>'
          : '') +
        '</div>';
    });
    vencs.forEach(function (c) {
      detail +=
        '<div data-acao="openCard" data-id="' +
        esc(c.id) +
        '" style="padding:.35rem .5rem;border-radius:5px;border:1px solid #fde047;background:#fefce8;cursor:pointer;margin-bottom:.25rem">' +
        '<div style="font-size:.6rem;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#854d0e;margin-bottom:.1rem">⚠️ Venc. Avaliação</div>' +
        '<div style="font-size:.72rem;font-weight:700;color:var(--t1)">' +
        esc(c.client_name) +
        '</div>' +
        '<div style="font-size:.62rem;color:#92400e">' +
        new Date(c.evaluation_expiry + 'T12:00:00').toLocaleDateString('pt-BR') +
        '</div>' +
        '</div>';
    });
    detail += '</div>';
    html += cell + detail;
  }

  html += '</div>';

  // upcoming list: entrevistas + vencimentos ordenados
  const todayStr = today.toDateString();
  const upcomingEnt = agds
    .filter(function (c) {
      return new Date(c.payload.agendamento_data) >= new Date(todayStr);
    })
    .map(function (c) {
      return { c: c, type: 'ent', date: new Date(c.payload.agendamento_data) };
    });
  const upcomingVenc = venctos
    .filter(function (c) {
      return new Date(c.evaluation_expiry + 'T12:00:00') >= new Date(todayStr);
    })
    .map(function (c) {
      return { c: c, type: 'venc', date: new Date(c.evaluation_expiry + 'T12:00:00') };
    });
  const upcoming = upcomingEnt
    .concat(upcomingVenc)
    .sort(function (a, b) {
      return a.date - b.date;
    })
    .slice(0, 8);

  if (upcoming.length) {
    html +=
      '<div style="margin-top:1rem"><div style="font-size:.65rem;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:var(--t3);margin-bottom:.5rem">Próximos eventos</div>';
    upcoming.forEach(function (item) {
      const c = item.c,
        type = item.type,
        date = item.date;
      const isEnt = type === 'ent';
      const tagBg = isEnt ? '#dbeafe' : '#fef9c3';
      const tagClr = isEnt ? '#1e40af' : '#854d0e';
      const tagTxt = isEnt ? 'Entrevista' : 'Venc. Avaliação';
      const sub = isEnt ? fmtDateHour(c.payload.agendamento_data) : date.toLocaleDateString('pt-BR');
      html +=
        '<div data-acao="openCard" data-id="' +
        esc(c.id) +
        '" style="display:flex;align-items:center;gap:.6rem;padding:.5rem .6rem;border-radius:7px;border:1px solid var(--border);background:var(--bg);cursor:pointer;margin-bottom:.35rem;transition:border-color .15s" data-acao-mouseenter="realcarBorda" data-cor="' +
        (isEnt ? '#93c5fd' : '#fde047') +
        '" data-acao-mouseleave="soltarBorda">' +
        '<div style="width:36px;height:36px;border-radius:6px;background:' +
        tagBg +
        ';display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0">' +
        '<span style="font-size:.68rem;font-weight:800;color:' +
        tagClr +
        ';line-height:1">' +
        date.getDate() +
        '</span>' +
        '<span style="font-size:.5rem;font-weight:700;color:' +
        tagClr +
        ';text-transform:uppercase">' +
        months[date.getMonth()].slice(0, 3) +
        '</span>' +
        '</div>' +
        '<div style="flex:1;min-width:0">' +
        '<div style="font-size:.75rem;font-weight:700;color:var(--t1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' +
        esc(c.client_name) +
        '</div>' +
        '<div style="font-size:.62rem;color:var(--t3)">' +
        sub +
        ' <span style="margin-left:.2rem;font-size:.55rem;background:' +
        tagBg +
        ';color:' +
        tagClr +
        ';padding:.05rem .25rem;border-radius:2px;font-weight:700">' +
        tagTxt +
        '</span></div>' +
        '</div>' +
        '<div style="font-size:.6rem;font-weight:600;color:var(--t3);flex-shrink:0">' +
        esc(c.partner_name || '') +
        '</div>' +
        '</div>';
    });
    html += '</div>';
  } else if (!agds.length && !venctos.length) {
    html +=
      '<div style="text-align:center;padding:1.5rem;color:var(--t3);font-size:.78rem">Nenhum evento neste mês</div>';
  }

  el.innerHTML = html;
}

function toggleAgdDay(dayEl) {
  const detail = dayEl.nextElementSibling;
  if (!detail) return;
  const isOpen = detail.style.display !== 'none';
  detail.style.display = isOpen ? 'none' : 'block';
}
