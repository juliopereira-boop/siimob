// ─── Configurações › Validação de corretores ─────────────────────────────
// /configuracoes/usuarios/validacao-de-corretores
// Quem se cadastrou pelo link público e espera o gestor.
import { A1 } from '../../../../shared/api/config.js';
import { COLUNAS_IMOBILIARIA, lerParceiros, urlGravarParceiro } from '../../../../shared/api/parceiros.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { copiarTexto, dataHoraBR, idChip, openModal, toast } from '../../base.js';
import { G } from '../../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  openPrecadLink
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  copiarPrecadLink: () => copiarPrecadLink(),
  copiarPrecadUrl: el => copiarPrecadUrl(el.dataset.token),
  gerarPrecadLink: () => gerarPrecadLink(),
  openPrecadLink: () => openPrecadLink(),
  recusarPrecad: el => recusarPrecad(el.dataset.id),
  revogarPrecadLink: el => revogarPrecadLink(el.dataset.token),
  validarPrecad: el => validarPrecad(el.dataset.id)
});

// ═══ Pré-cadastro de corretores por link ══════════════════════════════════════
// O gestor gera um link com prazo de validade; o corretor preenche só os dados
// de login numa página pública e o registro nasce SEM acesso (approved=false).
// A liberação é um ato do gestor, aqui na fila de validação — o link sozinho
// nunca dá entrada no sistema.
export let PRECAD_PEND = [];
/** Quem está em outro arquivo troca por aqui: import não aceita atribuição. */
export function definirPrecadPend(valor) {
  PRECAD_PEND = valor;
}
let PRECAD_LINKS = [];

export function pintarPrecadBadge() {
  const b = document.getElementById('precad-badge');
  if (!b) return;
  b.style.display = PRECAD_PEND.length ? '' : 'none';
  b.textContent = PRECAD_PEND.length > 99 ? '99+' : String(PRECAD_PEND.length);
}

export async function loadPrecad() {
  const [pend, links, imobs] = await Promise.all([
    lerParceiros('type=eq.corretor&approved=eq.false&order=created_at.desc'),
    fetch(`${A1.rest('a1_precad_links')}?order=created_at.desc`, { headers: A1.headers() })
      .then(r => r.json())
      .catch(() => []),
    G.imobsLoaded
      ? Promise.resolve(G.imobs)
      : lerParceiros('type=eq.imobiliaria&order=name.asc', COLUNAS_IMOBILIARIA)
  ]);
  PRECAD_PEND = Array.isArray(pend) ? pend : [];
  PRECAD_LINKS = Array.isArray(links) ? links : [];
  if (!G.imobsLoaded && Array.isArray(imobs)) {
    G.imobs = imobs;
    G.imobsLoaded = true;
  }
  pintarPrecadBadge();
  renderPrecadPendentes();
  renderPrecadLinks(Array.isArray(links));
}

function renderPrecadPendentes() {
  const tb = document.getElementById('precad-tbody');
  if (!tb) return;
  if (!PRECAD_PEND.length) {
    tb.innerHTML =
      '<tr><td colspan="6" style="padding:2rem;text-align:center;color:var(--t3)">Nenhum cadastro aguardando validação.</td></tr>';
    return;
  }
  tb.innerHTML = PRECAD_PEND.map(c => {
    const ex = c.extra || {};
    return `<tr>
      <td><b>${esc(c.name)}</b><div style="color:var(--t3);font-size:.7rem">${idChip(c.id)}</div></td>
      <td style="color:var(--t2)">${esc(c.cpf || '—')}</td>
      <td style="color:var(--t2);font-size:.78rem">${esc(c.email || '—')}<div style="color:var(--t3)">${esc(c.phone || '')}</div></td>
      <td style="color:var(--t2);font-size:.78rem">${esc(ex.imobiliaria_nome || '—')}</td>
      <td style="color:var(--t3);font-size:.75rem">${esc(dataHoraBR(ex.enviado_em || c.created_at))}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-primary btn-sm" data-acao="validarPrecad" data-id="${esc(c.id)}">Validar</button>
        <button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="recusarPrecad" data-id="${esc(c.id)}">Recusar</button>
      </td></tr>`;
  }).join('');
}

async function validarPrecad(id) {
  const c = PRECAD_PEND.find(x => x.id === id);
  if (!c) return;
  if (
    !confirm(
      `Validar o cadastro de ${c.name}?\n\nEle passa a conseguir entrar no sistema. As etapas que ele pode ver e editar são definidas em Corretores.`
    )
  )
    return;

  // Permissão inicial mínima: entra e acompanha. Etapa nenhuma marcada ainda —
  // é o gestor quem decide onde ele atua.
  const corpo = { approved: true, is_active: true };
  const p = c.permissions;
  if (!p || typeof p !== 'object' || !Object.keys(p).length) {
    corpo.permissions = {
      criar_repasses: false,
      editar_repasses: false,
      alterar_etapa: false,
      ver_dashboard: false,
      ver_todos_analistas: false,
      etapas: {},
      etapas_permitidas: []
    };
  }
  const res = await fetch(urlGravarParceiro(id), {
    method: 'PATCH',
    headers: A1.returnHeaders(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    toast('Não foi possível validar: ' + (e.message || 'HTTP ' + res.status), 'error');
    return;
  }
  toast(`${c.name} validado. Agora defina as etapas dele em Corretores.`, 'success');
  loadPrecad();
}

async function recusarPrecad(id) {
  const c = PRECAD_PEND.find(x => x.id === id);
  if (!c) return;
  if (
    !confirm(
      `Recusar o cadastro de ${c.name}?\n\nO registro é apagado e ele não terá acesso. Se for engano, ele pode se cadastrar de novo pelo link.`
    )
  )
    return;
  const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${id}`, {
    method: 'DELETE',
    headers: A1.headers()
  });
  if (res.ok) {
    toast('Cadastro recusado e removido', 'info');
    loadPrecad();
  } else toast('Não foi possível recusar', 'error');
}

// ── Links ────────────────────────────────────────────────────────────────────
function precadUrl(token) {
  return `${location.origin}/cadastro-corretor?t=${token}`;
}

function renderPrecadLinks(ok) {
  const tb = document.getElementById('precad-links-tbody');
  if (!tb) return;
  if (!ok) {
    tb.innerHTML =
      '<tr><td colspan="5" style="padding:1.4rem;text-align:center;color:#9A6008;font-size:.78rem">Os links de cadastro ainda não foram habilitados no banco. Rode o arquivo <code>sql/2026-08-26_precadastro_corretores.sql</code> no Supabase.</td></tr>';
    return;
  }
  if (!PRECAD_LINKS.length) {
    tb.innerHTML =
      '<tr><td colspan="5" style="padding:1.4rem;text-align:center;color:var(--t3)">Nenhum link gerado ainda.</td></tr>';
    return;
  }
  tb.innerHTML = PRECAD_LINKS.map(l => {
    const venceu = new Date(l.expires_at) < new Date();
    const sit = l.revoked
      ? '<span style="color:var(--t3);font-size:.75rem">Desativado</span>'
      : venceu
        ? '<span style="color:#9A6008;font-weight:700;font-size:.75rem">Vencido</span>'
        : '<span style="color:#0E8C7F;font-weight:700;font-size:.75rem">Ativo</span>';
    return `<tr>
      <td style="color:var(--t2);font-size:.8rem">${esc(l.imobiliaria_nome || '—')}</td>
      <td style="color:var(--t3);font-size:.75rem">até ${esc(dataHoraBR(l.expires_at))}</td>
      <td style="color:var(--t2);font-size:.8rem">${l.usos || 0}</td>
      <td>${sit}</td>
      <td style="white-space:nowrap">
        <button class="btn btn-ghost btn-sm" data-acao="copiarPrecadUrl" data-token="${esc(l.token)}">Copiar link</button>
        ${l.revoked ? '' : `<button class="btn btn-ghost btn-sm" style="color:#B8433A;border-color:#fecaca" data-acao="revogarPrecadLink" data-token="${esc(l.token)}">Desativar</button>`}
      </td></tr>`;
  }).join('');
}

function openPrecadLink() {
  const sel = document.getElementById('pl-imob');
  const imobs = Array.isArray(G.imobs) ? G.imobs : [];
  sel.innerHTML =
    '<option value="">Sem imobiliária</option>' +
    imobs.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
  if (!imobs.length && !G.imobsLoaded) {
    lerParceiros('type=eq.imobiliaria&order=name.asc', COLUNAS_IMOBILIARIA)
      .then(list => {
        if (!list.length) return;
        G.imobs = list;
        G.imobsLoaded = true;
        sel.innerHTML =
          '<option value="">Sem imobiliária</option>' +
          list.map(i => `<option value="${i.id}">${esc(i.name)}</option>`).join('');
      })
      .catch(() => {});
  }
  document.getElementById('pl-validade').value = '7';
  document.getElementById('pl-result').style.display = 'none';
  document.getElementById('pl-url').value = '';
  openModal('modal-precad-bg');
}

async function gerarPrecadLink() {
  const dias = parseInt(document.getElementById('pl-validade').value, 10) || 7;
  const sel = document.getElementById('pl-imob');
  const imobId = sel.value || null;
  const imobNome = imobId ? sel.options[sel.selectedIndex].textContent || null : null;
  const expira = new Date(Date.now() + dias * 24 * 60 * 60 * 1000);

  const btn = document.getElementById('pl-gerar-btn');
  btn.disabled = true;
  btn.textContent = 'Gerando...';
  try {
    const res = await fetch(A1.rest('a1_precad_links'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify({
        tenant_id: G.user.tenant_id,
        imobiliaria_id: imobId,
        imobiliaria_nome: imobNome,
        criado_por: G.user.name || null,
        expires_at: expira.toISOString()
      })
    });
    if (!res.ok) {
      const e = await res.json().catch(() => ({}));
      const msg =
        /a1_precad_links/.test(e.message || '') || res.status === 404
          ? 'Os links de cadastro ainda não foram habilitados no banco. Rode sql/2026-08-26_precadastro_corretores.sql no Supabase.'
          : e.message || 'HTTP ' + res.status;
      throw new Error(msg);
    }
    const rows = await res.json().catch(() => []);
    const token = rows && rows[0] && rows[0].token;
    if (!token) throw new Error('O banco não devolveu o link gerado.');

    document.getElementById('pl-url').value = precadUrl(token);
    document.getElementById('pl-hint').textContent =
      `Válido até ${dataHoraBR(expira)}. Pode ser usado por vários corretores — cada cadastro cai na fila de validação.`;
    document.getElementById('pl-result').style.display = '';
    copiarPrecadLink();
    if (document.getElementById('cfg-view-precad').style.display !== 'none') loadPrecad();
  } catch (e) {
    toast(e.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Gerar link';
  }
}

function copiarPrecadLink() {
  copiarTexto(document.getElementById('pl-url').value);
}
function copiarPrecadUrl(token) {
  copiarTexto(precadUrl(token));
}

async function revogarPrecadLink(token) {
  if (
    !confirm(
      'Desativar este link?\n\nQuem já se cadastrou continua na fila; o link só deixa de aceitar novos cadastros.'
    )
  )
    return;
  const res = await fetch(`${A1.rest('a1_precad_links')}?token=eq.${encodeURIComponent(token)}`, {
    method: 'PATCH',
    headers: A1.upsertHeaders(),
    body: JSON.stringify({ revoked: true })
  });
  if (res.ok) {
    toast('Link desativado', 'info');
    loadPrecad();
  } else toast('Não foi possível desativar o link', 'error');
}
