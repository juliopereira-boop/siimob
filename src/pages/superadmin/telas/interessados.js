// ─── Superadmin › Interessados ───────────────────────────────────────────
// /superadmin/leads: quem pediu contato pelo site.
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { saHeaders, saRest, setEl, toast } from '../base.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  deleteLead: el => deleteLead(el.dataset.id, el.dataset.nome),
  loadLeads: () => loadLeads(),
  renderLeads: () => renderLeads(),
  setLeadStatus: el => setLeadStatus(el.dataset.id, el.value)
});

// ─── Interessados (leads da landing page) ─────────────────────────────────────
// A tabela a1_leads é gravável pelo formulário público, mas SÓ legível pela
// service role — por isso a lista vive aqui e não vaza para nenhum cliente.
let LEADS = [];
const LEAD_STATUS = ['novo', 'contatado', 'negociando', 'ganho', 'perdido'];
const LEAD_CORES = {
  novo: '#0E8C7F',
  contatado: '#0891b2',
  negociando: '#F5A524',
  ganho: '#0E8C7F',
  perdido: '#6B827D'
};

export async function loadLeads() {
  const box = document.getElementById('leads-list');
  box.innerHTML =
    '<div style="padding:1.5rem;text-align:center;color:var(--t3);font-size:.77rem">Carregando...</div>';
  try {
    const res = await fetch(`${saRest('a1_leads')}?order=created_at.desc`, { headers: saHeaders() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    LEADS = await res.json();
  } catch (e) {
    box.innerHTML = `<div style="padding:1.5rem;text-align:center;color:#B8433A;font-size:.8rem">Não foi possível carregar os interessados (${esc(e.message)}).</div>`;
    return;
  }
  const n = k => LEADS.filter(l => l.status === k).length;
  setEl('lead-k-total', LEADS.length);
  setEl('lead-k-novo', n('novo'));
  setEl('lead-k-nego', n('negociando'));
  setEl('lead-k-ganho', n('ganho'));
  const badge = document.getElementById('leads-badge');
  if (badge) {
    badge.textContent = n('novo');
    badge.style.display = n('novo') ? '' : 'none';
  }
  renderLeads();
}

function renderLeads() {
  const box = document.getElementById('leads-list');
  const filtro = document.getElementById('lead-filter').value;
  const lista = filtro ? LEADS.filter(l => l.status === filtro) : LEADS;
  if (!lista.length) {
    box.innerHTML =
      '<div style="padding:2.5rem;text-align:center;color:var(--t3);font-size:.8rem">Nenhum interessado por aqui ainda. Divulgue o site <b>siimob.com</b> para começar a receber contatos.</div>';
    return;
  }
  box.style.padding = '0';
  box.innerHTML = `<div class="tbl-wrap" style="border:0;box-shadow:none;border-radius:0"><table style="width:100%;border-collapse:collapse;font-size:.8rem">
    <thead><tr style="background:#F4F6F4;color:var(--t3);text-align:left">
      <th style="padding:.6rem .8rem;font-weight:700">Quando</th>
      <th style="padding:.6rem .8rem;font-weight:700">Contato</th>
      <th style="padding:.6rem .8rem;font-weight:700">Empresa</th>
      <th style="padding:.6rem .8rem;font-weight:700">Perfil</th>
      <th style="padding:.6rem .8rem;font-weight:700">Situação</th>
      <th style="padding:.6rem .8rem;font-weight:700"></th>
    </tr></thead><tbody>
    ${lista
      .map(l => {
        const d = new Date(l.created_at);
        const quando = isNaN(d)
          ? '—'
          : d.toLocaleDateString('pt-BR') +
            ' ' +
            d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        const zap = (l.phone || '').replace(/\D/g, '');
        return `<tr style="border-top:1px solid var(--border);vertical-align:top">
        <td style="padding:.7rem .8rem;color:var(--t3);white-space:nowrap">${quando}
          <div style="margin-top:.3rem"><span style="font-size:.62rem;font-weight:800;padding:.12rem .4rem;border-radius:4px;${l.source === 'contato' ? 'background:#E9F0F7;color:#345C84' : 'background:#E6F4F1;color:#0B7568'}">${l.source === 'contato' ? 'PÁGINA DE CONTATO' : 'LP /CONHECA'}</span></div></td>
        <td style="padding:.7rem .8rem">
          <div style="font-weight:700;color:var(--t1)">${esc(l.name)}</div>
          <div style="color:var(--t3);font-size:.74rem;margin-top:.1rem">
            <a href="mailto:${esc(l.email)}" style="color:#0E8C7F">${esc(l.email)}</a>
            ${l.phone ? ` · <a href="https://wa.me/55${zap}" target="_blank" rel="noopener" style="color:#0E8C7F">${esc(l.phone)}</a>` : ''}
          </div>
          ${l.message ? `<div style="color:var(--t2);font-size:.74rem;margin-top:.35rem;max-width:34ch;line-height:1.45">"${esc(l.message)}"</div>` : ''}
        </td>
        <td style="padding:.7rem .8rem;color:var(--t2)">${esc(l.company || '—')}</td>
        <td style="padding:.7rem .8rem;color:var(--t2)">${esc(l.segment || '—')}${l.volume ? `<div style="color:var(--t3);font-size:.72rem">${esc(l.volume)}/mês</div>` : ''}</td>
        <td style="padding:.7rem .8rem">
          <select data-acao-change="setLeadStatus" data-id="${esc(l.id)}" style="font-size:.72rem;padding:.25rem .45rem;border-radius:6px;border:1px solid var(--border);font-weight:700;color:${LEAD_CORES[l.status] || 'var(--t1)'}">
            ${LEAD_STATUS.map(s => `<option value="${s}"${s === l.status ? ' selected' : ''}>${s[0].toUpperCase() + s.slice(1)}</option>`).join('')}
          </select>
        </td>
        <td style="padding:.7rem .8rem;text-align:right">
          <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="deleteLead" data-id="${esc(l.id)}" data-nome="${esc(l.name)}">Excluir</button>
        </td>
      </tr>`;
      })
      .join('')}
  </tbody></table></div>`;
}

async function setLeadStatus(id, status) {
  try {
    const res = await fetch(`${saRest('a1_leads')}?id=eq.${id}`, {
      method: 'PATCH',
      headers: saHeaders(),
      body: JSON.stringify({ status, updated_at: new Date().toISOString() })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const l = LEADS.find(x => x.id === id);
    if (l) l.status = status;
    toast('Situação atualizada.', 'success');
    loadLeads();
  } catch (e) {
    toast('Não foi possível atualizar: ' + e.message, 'error');
  }
}

async function deleteLead(id, nome) {
  if (!confirm(`Excluir o contato de ${nome}? Isso não pode ser desfeito.`)) return;
  try {
    const res = await fetch(`${saRest('a1_leads')}?id=eq.${id}`, { method: 'DELETE', headers: saHeaders() });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    toast('Contato excluído.', 'info');
    loadLeads();
  } catch (e) {
    toast('Não foi possível excluir: ' + e.message, 'error');
  }
}
