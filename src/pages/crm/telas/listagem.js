// ─── Leads › Listagem ────────────────────────────────────────────────────
// /crm/listagem
import { acoes } from '../../../shared/ui/acoes.js';
import { seloCanalDoLead } from '../../../shared/ui/canal-origem.js';
import { a1Svg } from '../../../shared/ui/modulo-shell.js';
import { campoCsv } from '../../../shared/utils/csv.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { cor, esc } from '../../../shared/utils/texto.js';
import { fmtBRL, fmtDate, toast } from '../base.js';
import { G } from '../estado.js';
import { stageMap } from '../funis.js';
import { leadScore, leadTemp, taskState } from './quadro.js';
import { chipsDeTags, encherFiltroDeTags, tagsDoLead, temTag } from './tags.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  exportarLeads: () => exportarLeads(),
  ordenarLista: el => ordenarLista(el.dataset.col),
  renderLista: () => renderLista(),
  toggleArquivados: () => toggleArquivados()
});

/* ─── Listagem ─────────────────────────────────────────────────────────────
   A carteira inteira numa tabela. O quadro responde "onde esta cada lead"; a
   listagem responde "o que eu tenho na mao" — e e nela que se cobra, se ordena
   por valor e se exporta. Todo modulo do sistema tem as duas vistas.

   Ordena no navegador de proposito: a lista ja esta carregada para o quadro, e
   uma segunda ida ao servidor para reordenar o que esta na memoria seria
   trabalho a mais para dar a mesma resposta.                                 */

const LL = { ord: 'created_at', desc: true };

// Ativos e arquivados são duas listas: nunca aparecem juntos, nem na conta.
const daVista = l => !!(l.payload && l.payload.archived) === G.verArquivados;

function toggleArquivados() {
  G.verArquivados = !G.verArquivados;
  const b = document.getElementById('ll-arquivados');
  b.textContent = G.verArquivados ? 'Ver ativos' : 'Arquivados';
  b.classList.toggle('btn-primary', G.verArquivados);
  b.classList.toggle('btn-ghost', !G.verArquivados);
  popularFiltrosLista();
  renderLista();
}

export function popularFiltrosLista() {
  const leads = G.leads.filter(daVista);
  const enche = (id, lista, atual) => {
    const el = document.getElementById(id);
    if (!el) return;
    const v = atual != null ? atual : el.value;
    const rotulo = el.options[0] ? el.options[0].textContent : '';
    el.innerHTML =
      `<option value="">${esc(rotulo)}</option>` +
      lista.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
    el.value = v;
    // O filtro que valia nos ativos pode não existir nos arquivados.
    if (el.selectedIndex < 0) el.value = '';
  };
  enche('ll-etapa', [...new Set(G.stages.map(s => s.name).filter(Boolean))]);
  enche('ll-origem', [...new Set(leads.map(l => l.partner_name).filter(Boolean))].sort());
  enche('ll-corretor', [...new Set(leads.map(l => l.broker_name).filter(Boolean))].sort());
  encherFiltroDeTags('ll-tag');
}

function leadsDaLista() {
  const q = (document.getElementById('ll-busca')?.value || '').trim().toLowerCase();
  const et = document.getElementById('ll-etapa')?.value || '';
  const or = document.getElementById('ll-origem')?.value || '';
  const co = document.getElementById('ll-corretor')?.value || '';
  const tp = document.getElementById('ll-temp')?.value || '';
  const tag = /** @type {HTMLSelectElement|null} */ (document.getElementById('ll-tag'))?.value || '';
  const sm = stageMap();
  return G.leads.filter(l => {
    if (!daVista(l)) return false;
    if (et && (sm[l.stage_id] || {}).name !== et) return false;
    if (or && (l.partner_name || '') !== or) return false;
    if (co && (l.broker_name || '') !== co) return false;
    if (tp && leadTemp(leadScore(l)).k !== tp) return false;
    if (!temTag(l, tag)) return false;
    if (q) {
      const alvo = [l.client_name, l.client_phone, l.client_email, l.development]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!alvo.includes(q)) return false;
    }
    return true;
  });
}

function ordenarLista(col) {
  if (LL.ord === col) LL.desc = !LL.desc;
  else {
    LL.ord = col;
    LL.desc = true;
  }
  renderLista();
}

export function renderLista() {
  const alvo = document.getElementById('ll-corpo');
  if (!alvo) return;
  const sm = stageMap();
  const linhas = leadsDaLista()
    .slice()
    .sort((a, b) => {
      const val = l => {
        switch (LL.ord) {
          case 'nome':
            return (l.client_name || '').toLowerCase();
          case 'etapa':
            return (sm[l.stage_id] || {}).position ?? 99;
          case 'score':
            return leadScore(l);
          case 'valor':
            return Number(l.contract_value) || 0;
          case 'corretor':
            return (l.broker_name || '').toLowerCase();
          default:
            return l.created_at || '';
        }
      };
      const x = val(a),
        y = val(b);
      if (x === y) return 0;
      return (x > y ? 1 : -1) * (LL.desc ? -1 : 1);
    });

  const conta = document.getElementById('ll-conta');
  const total = G.leads.filter(daVista).length;
  if (conta)
    conta.textContent = `${linhas.length} de ${total} lead(s)${G.verArquivados ? ' arquivado(s)' : ''}`;

  if (!linhas.length) {
    alvo.innerHTML = `<div style="padding:2.4rem;text-align:center;color:var(--t3);font-size:.8rem">
      ${
        G.verArquivados
          ? 'Nenhum lead arquivado com esses filtros.'
          : 'Nenhum lead com esses filtros. Limpe a busca ou crie o primeiro pelo botão do cabeçalho.'
      }</div>`;
    return;
  }

  const seta = c => (LL.ord === c ? (LL.desc ? ' ↓' : ' ↑') : '');
  const cab = [
    ['nome', 'Lead'],
    ['etapa', 'Etapa'],
    ['score', 'Temperatura'],
    ['valor', 'Valor'],
    ['corretor', 'Corretor'],
    ['created_at', 'Entrou em']
  ];
  alvo.innerHTML = `<table class="pt-table" style="width:100%">
    <thead><tr>${cab
      .map(
        ([c, r]) =>
          `<th style="cursor:pointer;white-space:nowrap" data-acao="ordenarLista" data-col="${esc(c)}">${esc(r)}${seta(c)}</th>`
      )
      .join('')}
      <th style="width:1%"></th></tr></thead>
    <tbody>${linhas
      .map(l => {
        const st = sm[l.stage_id] || {};
        const sc = leadScore(l),
          tp = leadTemp(sc);
        const ts = taskState(l);
        const fone = (l.client_phone || '').replace(/\D/g, '');
        const tags = chipsDeTags(l);
        return `<tr style="cursor:pointer" data-acao="openLead" data-id="${esc(l.id)}">
        <td><b style="display:inline-flex;align-items:center;gap:.35rem">${seloCanalDoLead(l, 16)}${esc(l.client_name || 'Sem nome')}</b>
          <div style="font-size:.69rem;color:var(--t3)">${
            [l.client_phone, l.client_email].filter(Boolean).map(esc).join(' · ') || '—'
          }</div>${tags ? `<div class="lead-chips">${tags}</div>` : ''}</td>
        <td><span class="chip" style="background:${cor(st.color, '#6B827D')}22;color:${cor(st.color, '#6B827D')}">${esc(st.name || '—')}</span>
          ${ts ? `<div style="font-size:.66rem;color:${ts.over ? 'var(--red)' : 'var(--t3)'}">⏰ ${ts.over ? 'tarefa atrasada' : fmtDate(ts.date)}</div>` : ''}</td>
        <td><span class="temp" style="background:${tp.c}">${tp.k} ${sc}</span></td>
        <td style="white-space:nowrap">${l.contract_value ? `<b>${fmtBRL(l.contract_value)}</b>` : '—'}</td>
        <td>${esc(l.broker_name || '—')}</td>
        <td style="white-space:nowrap;color:var(--t3)">${fmtDate(l.created_at)}</td>
        <td style="white-space:nowrap;text-align:right">${
          fone
            ? `<button class="wa" aria-label="Abrir conversa no WhatsApp" title="WhatsApp" data-acao="waToSemAbrir" data-id="${esc(l.id)}">${a1Svg('whatsapp', 15)}</button> `
            : ''
        }
          <button class="mini-btn">Abrir</button></td>
      </tr>`;
      })
      .join('')}</tbody></table>`;
}

// CSV do que esta na tela, e nao da tabela inteira: o gestor exporta o recorte
// que acabou de montar com os filtros. Exportar tudo ignorando o filtro e o
// jeito de entregar uma planilha que ninguem pediu.
function exportarLeads() {
  const sm = stageMap();
  const linhas = leadsDaLista();
  if (!linhas.length) {
    toast('Nada para exportar com esses filtros', 'info');
    return;
  }
  const cols = [
    'Lead',
    'Telefone',
    'E-mail',
    'Etapa',
    'Score',
    'Temperatura',
    'Valor',
    'Origem',
    'Corretor',
    'Entrou em',
    'Tags'
  ];
  const corpo = linhas.map(l => {
    const sc = leadScore(l);
    return [
      l.client_name,
      l.client_phone,
      l.client_email,
      (sm[l.stage_id] || {}).name,
      sc,
      leadTemp(sc).k,
      l.contract_value || '',
      l.partner_name,
      l.broker_name,
      fmtDate(l.created_at),
      tagsDoLead(l)
        .map(t => t.name)
        .join(', ')
    ]
      .map(campoCsv)
      .join(';');
  });
  // BOM na frente: sem ele o Excel em portugues abre acento como caractere
  // quebrado, e o gestor conclui que o sistema gravou errado.
  const csv = '\ufeff' + [cols.map(campoCsv).join(';')].concat(corpo).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `leads-${hojeISO()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
