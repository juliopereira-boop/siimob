// ─── Superadmin › Mensalidade (controle manual) ──────────────────────────
// O quadro de meses e o aviso de cobrança, de antes do Asaas.
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { openModal, saHeaders, saRest, setEl, toast } from '../base.js';
import { TENANTS } from '../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  estadoMes,
  openCobranca,
  renderCobranca
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  cobPersistMeta: () => cobPersistMeta(),
  cobToggle: el => cobToggle(Number(el.dataset.mIdx)),
  cobYear: el => cobYear(Number(el.dataset.delta)),
  mailtoCobranca: () => mailtoCobranca(),
  openCobranca: el => openCobranca(el.dataset.tenantId, el.dataset.name, el.dataset.email),
  sendCobranca: () => sendCobranca()
});

// ─── Cobrança (billing) ────────────────────────────────────────────────────────
// Dados por tenant ficam em a1_config key='billing':
//   { due_day, valor, notified:{'YYYY-MM':iso},
//     paid:{'YYYY-MM':{paid:true,date:iso}}   → mês pago
//              ou {atraso:true,desde:iso}     → mês em atraso, marcado à mão
//              ou ausente                     → mês pendente }
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export let COB = { tenantId: null, name: '', email: '', year: 2026, data: null };
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirCob(valor) {
  COB = valor;
}

function cobKey(y, mIdx) {
  return `${y}-${String(mIdx + 1).padStart(2, '0')}`;
}

// Estado de um mês: 'pago' | 'atraso' | 'pendente'.
// O atraso vem de dois caminhos. AUTOMÁTICO: passou do dia de vencimento e não
// foi pago. À MÃO: o gestor marcou — que é o que permite cobrar antes de o
// vencimento chegar, ou marcar atraso num mês sem dia de vencimento cadastrado.
function estadoMes(y, mIdx, dueDay, paidMap) {
  const r = paidMap && paidMap[cobKey(y, mIdx)];
  if (r && r.paid) return 'pago';
  if (r && r.atraso) return 'atraso';
  if (!dueDay) return 'pendente';
  const due = new Date(y, mIdx, dueDay, 23, 59, 59);
  return new Date() > due ? 'atraso' : 'pendente';
}

// Mantida para quem já chamava: agora é só uma leitura do estado.
function isOverdue(y, mIdx, dueDay, paidMap) {
  return estadoMes(y, mIdx, dueDay, paidMap) === 'atraso';
}

async function loadBilling(tenantId) {
  const rows = await fetch(`${saRest('a1_config')}?tenant_id=eq.${tenantId}&key=eq.billing&select=value`, {
    headers: saHeaders()
  })
    .then(r => r.json())
    .catch(() => []);
  let d = {};
  try {
    d = JSON.parse((rows && rows[0] && rows[0].value) || '{}');
  } catch {
    d = {};
  }
  if (!d.paid) d.paid = {};
  if (!d.notified) d.notified = {};
  return d;
}

async function saveBilling(tenantId, data) {
  const body = { tenant_id: tenantId, key: 'billing', value: JSON.stringify(data) };
  const res = await fetch(saRest('a1_config'), {
    method: 'POST',
    headers: saHeaders({ Prefer: 'resolution=merge-duplicates,return=minimal' }),
    body: JSON.stringify(body)
  });
  return res.ok;
}

// E-mail efetivo da cobrança: o do financeiro, se cadastrado; senão o do
// cadastro do cliente. Empresas grandes costumam ter um e-mail só do financeiro.
function cobTo() {
  return (COB.data && COB.data.email) || COB.email || '';
}

async function openCobranca(tenantId, name, email) {
  COB = { tenantId, name, email, year: 2026, data: await loadBilling(tenantId) };
  setEl('cob-name', name);
  document.getElementById('cob-email-input').value = COB.data.email || '';
  const em = document.getElementById('cob-email');
  const alvo = cobTo();
  if (em)
    em.textContent = alvo ? (COB.data.email ? 'Financeiro: ' + alvo : alvo) : '⚠ sem e-mail cadastrado';
  document.getElementById('cob-day').value = COB.data.due_day || '';
  document.getElementById('cob-valor').value = COB.data.valor || '';
  cobErr('');
  renderCobranca();
  openModal('modal-cobranca');
}

function cobYear(delta) {
  COB.year += delta;
  renderCobranca();
}

function renderCobranca() {
  setEl('cob-year', COB.year);
  const grid = document.getElementById('cob-grid');
  if (!grid) return;
  const paid = COB.data.paid || {};
  const dueDay = parseInt(COB.data.due_day) || 0;
  grid.innerHTML = MESES.map((m, i) => {
    const k = cobKey(COB.year, i);
    const est = estadoMes(COB.year, i, dueDay, paid);
    const r = paid[k] || {};
    const bg = est === 'pago' ? '#dcfce7' : est === 'atraso' ? '#fee2e2' : '#f1f5f9';
    const col = est === 'pago' ? '#15803d' : est === 'atraso' ? '#b91c1c' : '#64748b';
    const lbl = est === 'pago' ? 'Pago' : est === 'atraso' ? 'Em atraso' : 'Pendente';
    // Data embaixo: quando pagou, ou desde quando está marcado em atraso.
    const quando = est === 'pago' ? r.date : r.atraso ? r.desde : '';
    const sub = quando ? new Date(quando).toLocaleDateString('pt-BR') : '';
    return `<button data-acao="cobToggle" data-m-idx="${esc(i)}" style="text-align:left;border:1px solid ${col}33;background:${bg};color:${col};border-radius:.5rem;padding:.5rem .6rem;cursor:pointer;font-family:inherit">
      <div style="font-size:.8rem;font-weight:700">${m}</div>
      <div style="font-size:.68rem;font-weight:600">${lbl}</div>
      ${sub ? `<div style="font-size:.6rem;opacity:.8">${sub}</div>` : ''}
    </button>`;
  }).join('');

  // Resumo do status do mês corrente
  const now = new Date();
  const curK = cobKey(now.getFullYear(), now.getMonth());
  const st = document.getElementById('cob-status');
  if (st) {
    const cp = paid[curK] && paid[curK].paid;
    const cur = new Date();
    const curOver =
      !cp &&
      dueDay &&
      cur.getFullYear() === now.getFullYear() &&
      isOverdue(now.getFullYear(), now.getMonth(), dueDay, paid);
    st.textContent = cp ? '● Mês atual pago' : curOver ? '● Mês atual EM ATRASO' : '● Mês atual pendente';
    st.style.color = cp ? '#15803d' : curOver ? '#b91c1c' : '#64748b';
  }
}

// O clique gira entre os três estados, na ordem em que a cobrança acontece na
// vida real: está pendente → pagou → não pagou, virou atraso → resolveu.
async function cobToggle(mIdx) {
  const k = cobKey(COB.year, mIdx);
  if (!COB.data.paid) COB.data.paid = {};
  const r = COB.data.paid[k];
  if (r && r.paid) {
    COB.data.paid[k] = { atraso: true, desde: new Date().toISOString() }; // pago → em atraso
  } else if (r && r.atraso) {
    delete COB.data.paid[k]; // em atraso → pendente
  } else {
    COB.data.paid[k] = { paid: true, date: new Date().toISOString() }; // pendente → pago
    // ao marcar como pago, limpa a marca de notificação do mês
    if (COB.data.notified) delete COB.data.notified[k];
  }
  renderCobranca();
  const ok = await saveBilling(COB.tenantId, COB.data);
  if (!ok) cobErr('Não foi possível salvar. Verifique a conexão.');
  updateCobHint(COB.tenantId, COB.data);
}

async function cobPersistMeta() {
  COB.data.due_day = parseInt(document.getElementById('cob-day').value) || null;
  COB.data.valor = document.getElementById('cob-valor').value.trim() || null;
  const mailIn = document.getElementById('cob-email-input');
  const mail = (mailIn ? mailIn.value : '').trim();
  if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) {
    cobErr('E-mail do financeiro parece inválido. Confira antes de enviar a cobrança.');
  } else {
    cobErr('');
  }
  COB.data.email = mail || null;
  const em = document.getElementById('cob-email');
  if (em) {
    const alvo = cobTo();
    em.textContent = alvo ? (COB.data.email ? 'Financeiro: ' + alvo : alvo) : '⚠ sem e-mail cadastrado';
  }
  renderCobranca();
  const ok = await saveBilling(COB.tenantId, COB.data);
  if (!ok) cobErr('Não foi possível salvar. Verifique a conexão.');
  updateCobHint(COB.tenantId, COB.data);
}

function cobErr(msg) {
  const el = document.getElementById('cob-err');
  if (!el) return;
  el.textContent = msg || '';
  el.style.display = msg ? 'block' : 'none';
}

// Modelo padrão da mensagem de cobrança
function cobrancaBody(name, valor, dueDay, refMonthLabel) {
  const v = valor ? `no valor de R$ ${valor} ` : '';
  const venc = dueDay ? ` (vencimento todo dia ${dueDay})` : '';
  return `Prezado(a) responsável pela ${name},

Identificamos que a mensalidade da sua assinatura SIIMOB referente a ${refMonthLabel} ${v}consta como EM ABERTO em nosso sistema${venc}.

Caso o pagamento já tenha sido efetuado, por favor desconsidere este aviso e nos encaminhe o comprovante para regularização.

Para evitar a SUSPENSÃO automática do acesso à plataforma, solicitamos a regularização o quanto antes.

Em caso de dúvidas sobre valores, boletos ou datas, estamos à disposição.

Atenciosamente,
Equipe SIIMOB`;
}

function cobCurrentRef() {
  const now = new Date();
  return {
    key: cobKey(now.getFullYear(), now.getMonth()),
    label: `${MESES[now.getMonth()]}/${now.getFullYear()}`
  };
}

async function sendCobranca() {
  cobErr('');
  if (!cobTo()) {
    cobErr('Sem e-mail para enviar. Informe o e-mail do financeiro acima ou cadastre um e-mail no cliente.');
    return;
  }
  const ref = cobCurrentRef();
  const subject = `SIIMOB · Aviso de pagamento em aberto — ${ref.label}`;
  const body = cobrancaBody(COB.name, COB.data.valor, COB.data.due_day, ref.label);
  const res = await fetch(saRest('a1_emails'), {
    method: 'POST',
    headers: saHeaders({ Prefer: 'return=minimal' }),
    body: JSON.stringify({
      tenant_id: COB.tenantId,
      to_email: cobTo(),
      subject,
      body,
      status: 'pending'
    })
  });
  if (!res.ok) {
    const t = await res.text().catch(() => '');
    cobErr(
      'Falha ao enfileirar o e-mail. Verifique se a tabela a1_emails existe (rode a migração SQL). ' +
        (t ? '· ' + t.slice(0, 120) : '')
    );
    return;
  }
  if (!COB.data.notified) COB.data.notified = {};
  COB.data.notified[ref.key] = new Date().toISOString();
  await saveBilling(COB.tenantId, COB.data);
  toast(`Cobrança de ${ref.label} enfileirada para ${cobTo()}.`, 'success');
}

// Fallback: abre o cliente de e-mail do superadmin já preenchido
function mailtoCobranca() {
  if (!cobTo()) {
    cobErr('Sem e-mail para enviar. Informe o e-mail do financeiro acima.');
    return;
  }
  const ref = cobCurrentRef();
  const subject = `SIIMOB · Aviso de pagamento em aberto — ${ref.label}`;
  const body = cobrancaBody(COB.name, COB.data.valor, COB.data.due_day, ref.label);
  window.location.href = `mailto:${encodeURIComponent(cobTo())}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// Pinta a linha do cliente com um aviso quando há mês vencido em aberto
function updateCobHint(tenantId, data) {
  const el = document.getElementById(`cob-hint-${tenantId}`);
  if (!el) return;
  const dueDay = parseInt(data && data.due_day) || 0;
  if (!dueDay) {
    el.textContent = '';
    return;
  }
  const now = new Date();
  const over = isOverdue(now.getFullYear(), now.getMonth(), dueDay, data.paid || {});
  el.textContent = over ? '● vencido' : '';
  el.style.color = '#B8433A';
}

// Auto-envio: ao abrir a aba Clientes, para cada tenant com dia de vencimento
// configurado cujo mês atual está em aberto e já passou do vencimento e ainda
// não foi notificado neste mês, enfileira o e-mail de cobrança. Guarda 1x/mês.
export async function autoCobrancaCheck() {
  let rows = [];
  try {
    rows = await fetch(`${saRest('a1_config')}?key=eq.billing&select=tenant_id,value`, {
      headers: saHeaders()
    }).then(r => r.json());
  } catch {
    return;
  }
  if (!Array.isArray(rows)) return;
  const now = new Date();
  const ref = cobCurrentRef();
  let queued = 0;
  for (const row of rows) {
    let d = {};
    try {
      d = JSON.parse(row.value || '{}');
    } catch {
      continue;
    }
    updateCobHint(row.tenant_id, d);
    const dueDay = parseInt(d.due_day) || 0;
    if (!dueDay) continue;
    const paid = d.paid || {};
    if (paid[ref.key] && paid[ref.key].paid) continue; // mês atual já pago
    if (!isOverdue(now.getFullYear(), now.getMonth(), dueDay, paid)) continue; // ainda não venceu
    if (d.notified && d.notified[ref.key]) continue; // já notificado neste mês
    const t = TENANTS.find(x => x.id === row.tenant_id);
    if (!t || !t.email) continue; // precisa de e-mail
    const subject = `SIIMOB · Aviso de pagamento em aberto — ${ref.label}`;
    const body = cobrancaBody(t.name, d.valor, dueDay, ref.label);
    const res = await fetch(saRest('a1_emails'), {
      method: 'POST',
      headers: saHeaders({ Prefer: 'return=minimal' }),
      body: JSON.stringify({ tenant_id: row.tenant_id, to_email: t.email, subject, body, status: 'pending' })
    }).catch(() => null);
    if (res && res.ok) {
      if (!d.notified) d.notified = {};
      d.notified[ref.key] = new Date().toISOString();
      await saveBilling(row.tenant_id, d);
      queued++;
    }
  }
  if (queued > 0) toast(`${queued} cobrança(s) automática(s) enfileirada(s) para clientes vencidos.`, 'info');
}
