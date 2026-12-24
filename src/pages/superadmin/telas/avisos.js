// ─── Superadmin › Mural de avisos ────────────────────────────────────────
// /superadmin/avisos
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { closeModal, openModal, saHeaders, toast } from '../base.js';
import { SA_KEY, SA_URL, TENANTS } from '../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  abrirAviso,
  salvarAviso
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirAviso: el => abrirAviso(el.dataset.id ?? null),
  alternarPublicacao: el => alternarPublicacao(el.dataset.id),
  excluirAviso: el => excluirAviso(el.dataset.id),
  pintarPreviaAviso: () => pintarPreviaAviso(),
  salvarAviso: el => salvarAviso(el.dataset.publicar === 'true'),
  subirArquivoAviso: el => subirArquivoAviso(el, el.dataset.qual),
  tirarArquivoAviso: el => tirarArquivoAviso(el.dataset.qual),
  usarBannerPronto: el => {
    /** @type {HTMLInputElement} */ (document.getElementById('av-imagem')).value = el.dataset.url;
    pintarPreviaAviso();
  }
});

// ═══ Mural de Avisos ═════════════════════════════════════════════════════════
// Aviso é da plataforma, não de um cliente: por isso a tabela não tem tenant_id
// e a escrita só acontece daqui, com a chave de serviço. Quem lê é o sistema de
// cada cliente, e só o que está publicado e dentro do prazo.
let AVISOS = [],
  EDIT_AVISO = null,
  AVISO_ARQ = { imagem: '', video: '' };
const AV_ROTULO = {
  gestor: 'Gestores',
  correspondente: 'Correspondentes',
  analista: 'Analistas',
  corretor: 'Corretores',
  despachante: 'Despachantes'
};

export async function loadAvisos() {
  const box = document.getElementById('avisos-lista');
  box.innerHTML =
    '<div style="padding:1.5rem;text-align:center;color:var(--t3);font-size:.77rem">Carregando...</div>';
  try {
    const r = await fetch(`${SA_URL}/rest/v1/a1_avisos?order=criado_em.desc`, { headers: saHeaders() });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    AVISOS = await r.json();
    if (!Array.isArray(AVISOS)) AVISOS = [];
  } catch (e) {
    box.innerHTML = `<div style="padding:1.2rem;color:#b91c1c;font-size:.8rem">
      Não consegui ler os avisos: ${esc(e.message)}.<br>
      Se a tabela ainda não existe, rode <code>sql/2026-09-01_mural_avisos.sql</code> no Supabase.</div>`;
    return;
  }
  renderAvisos();
}

function renderAvisos() {
  const box = document.getElementById('avisos-lista');
  if (!AVISOS.length) {
    box.innerHTML =
      '<div style="padding:1.5rem;text-align:center;color:var(--t3);font-size:.8rem">Nenhum aviso criado ainda.</div>';
    return;
  }
  const agora = new Date();
  box.innerHTML = `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.82rem">
    <thead><tr>
      <th style="text-align:left;padding:.5rem;border-bottom:1px solid var(--border);font-size:.63rem;text-transform:uppercase;letter-spacing:.07em;color:var(--t3)">Aviso</th>
      <th style="text-align:left;padding:.5rem;border-bottom:1px solid var(--border);font-size:.63rem;text-transform:uppercase;letter-spacing:.07em;color:var(--t3)">Quem vê</th>
      <th style="text-align:left;padding:.5rem;border-bottom:1px solid var(--border);font-size:.63rem;text-transform:uppercase;letter-spacing:.07em;color:var(--t3)">Situação</th>
      <th style="width:230px;padding:.5rem;border-bottom:1px solid var(--border)"></th>
    </tr></thead><tbody>
    ${AVISOS.map(a => {
      const venceu = a.expira_em && new Date(a.expira_em) < agora;
      const sit = !a.publicado
        ? '<span style="color:var(--t3);font-weight:700">Rascunho</span>'
        : venceu
          ? '<span style="color:#9A6008;font-weight:700">Vencido</span>'
          : '<span style="color:#0E8C7F;font-weight:700">No ar</span>';
      const quem =
        a.publicos && a.publicos.length ? a.publicos.map(p => AV_ROTULO[p] || p).join(', ') : 'Todos';
      const clientes = a.tenants && a.tenants.length ? `${a.tenants.length} cliente(s)` : 'Todos os clientes';
      return `<tr>
        <td style="padding:.55rem .5rem;border-bottom:1px solid var(--border2,#f1f5f9)">
          <b>${esc(a.titulo)}</b>${a.fixado ? ' <span style="font-size:.62rem;background:#EEF2FF;color:#0E8C7F;padding:.1rem .35rem;border-radius:4px;font-weight:800">FIXADO</span>' : ''}
          <div style="color:var(--t3);font-size:.72rem;margin-top:.15rem">
            ${a.imagem_url ? 'imagem · ' : ''}${a.video_url ? 'vídeo · ' : ''}${esc((a.corpo || '').slice(0, 70))}${(a.corpo || '').length > 70 ? '…' : ''}
          </div>
        </td>
        <td style="padding:.55rem .5rem;border-bottom:1px solid var(--border2,#f1f5f9);color:var(--t2)">
          ${esc(quem)}<div style="color:var(--t3);font-size:.72rem">${esc(clientes)}</div>
        </td>
        <td style="padding:.55rem .5rem;border-bottom:1px solid var(--border2,#f1f5f9)">${sit}</td>
        <td style="padding:.55rem .5rem;border-bottom:1px solid var(--border2,#f1f5f9);white-space:nowrap;text-align:right">
          <button class="btn btn-ghost" style="font-size:.74rem" data-acao="abrirAviso" data-id="${esc(a.id)}">Editar</button>
          <button class="btn btn-ghost" style="font-size:.74rem" data-acao="alternarPublicacao" data-id="${esc(a.id)}">${a.publicado ? 'Despublicar' : 'Publicar'}</button>
          <button class="btn btn-ghost" style="font-size:.74rem;color:#B8433A" data-acao="excluirAviso" data-id="${esc(a.id)}">Excluir</button>
        </td></tr>`;
    }).join('')}
  </tbody></table></div>`;
}

function abrirAviso(id) {
  const a = id ? AVISOS.find(x => x.id === id) : null;
  EDIT_AVISO = a ? a.id : null;
  AVISO_ARQ = { imagem: (a && a.imagem_url) || '', video: (a && a.video_url) || '' };
  document.getElementById('aviso-titulo-modal').textContent = a ? 'Editar aviso' : 'Novo aviso';
  document.getElementById('av-titulo').value = (a && a.titulo) || '';
  document.getElementById('av-corpo').value = (a && a.corpo) || '';
  document.getElementById('av-imagem').value = (a && a.imagem_url) || '';
  document.getElementById('av-link').value = (a && a.link_url) || '';
  document.getElementById('av-link-texto').value = (a && a.link_texto) || '';
  document.getElementById('av-video').value = (a && a.video_url) || '';
  document.getElementById('av-expira').value = a && a.expira_em ? String(a.expira_em).slice(0, 10) : '';
  document.getElementById('av-fixado').checked = !!(a && a.fixado);
  document.getElementById('av-erro').classList.add('hidden');
  document.getElementById('av-img-arq').value = '';
  document.getElementById('av-vid-arq').value = '';
  pintarPreviaAviso();

  const pub = new Set((a && a.publicos) || []);
  document.querySelectorAll('.av-pub').forEach(cb => {
    cb.checked = pub.has(cb.value);
  });

  // Lista de clientes: marcar nenhum quer dizer "todos", que é o caso comum.
  const sel = new Set((a && a.tenants) || []);
  const box = document.getElementById('av-tenants');
  const lista = Array.isArray(TENANTS) ? TENANTS : [];
  box.innerHTML = lista.length
    ? lista
        .map(
          t => `<label style="display:flex;align-items:center;gap:.4rem;font-size:.8rem;cursor:pointer">
        <input type="checkbox" class="av-tenant" value="${esc(t.id)}"${sel.has(t.id) ? ' checked' : ''}> ${esc(t.name)}
      </label>`
        )
        .join('')
    : '<span style="color:var(--t3);font-size:.78rem">Nenhum cliente carregado.</span>';

  document.getElementById('av-btn-publicar').textContent =
    a && a.publicado ? 'Salvar e manter no ar' : 'Publicar';
  openModal('modal-aviso');
}

// A imagem pode vir de duas portas: link colado ou arquivo enviado. O link
// digitado ganha da última coisa enviada — é o que a pessoa está vendo na tela.
function imagemDoAviso() {
  const t = (document.getElementById('av-imagem').value || '').trim();
  return t || AVISO_ARQ.imagem || '';
}
function pintarPreviaAviso() {
  const i = document.getElementById('av-img-prev');
  const url = imagemDoAviso();
  i.innerHTML = url
    ? `<img src="${esc(url)}" style="max-width:260px;border-radius:8px;display:block"
            data-acao-error="imagemDoAvisoFalhou">
       <button class="btn btn-ghost" style="font-size:.72rem;margin-top:.3rem" data-acao="tirarArquivoAviso" data-qual="imagem">Remover imagem</button>`
    : '';
  const v = document.getElementById('av-vid-prev');
  v.innerHTML = AVISO_ARQ.video
    ? `Arquivo enviado. <button class="btn btn-ghost" style="font-size:.72rem" data-acao="tirarArquivoAviso" data-qual="video">Remover</button>`
    : '';
}
function tirarArquivoAviso(qual) {
  AVISO_ARQ[qual] = '';
  document.getElementById(qual === 'video' ? 'av-video' : 'av-imagem').value = '';
  if (qual === 'imagem') document.getElementById('av-img-arq').value = '';
  pintarPreviaAviso();
}

// Envia para o bucket público "avisos". Aviso é conteúdo que todo mundo do
// sistema vê, então link público simplifica e não expõe nada que já não fosse
// para ser visto.
async function subirArquivoAviso(input, qual) {
  const arq = input.files && input.files[0];
  if (!arq) return;
  const limite = qual === 'video' ? 50 : 5;
  if (arq.size > limite * 1024 * 1024) {
    erroAviso(`Arquivo grande demais (${(arq.size / 1048576).toFixed(1)} MB). O limite é ${limite} MB.`);
    input.value = '';
    return;
  }
  const nome = `${Date.now()}-${arq.name.replace(/[^\w.\-]/g, '_')}`;
  try {
    const r = await fetch(`${SA_URL}/storage/v1/object/avisos/${nome}`, {
      method: 'POST',
      headers: {
        apikey: SA_KEY,
        Authorization: `Bearer ${SA_KEY}`,
        'x-upsert': 'true',
        'Content-Type': arq.type || 'application/octet-stream'
      },
      body: arq
    });
    if (!r.ok) {
      const txt = await r.text().catch(() => '');
      throw new Error(
        /Bucket not found/i.test(txt)
          ? 'O bucket "avisos" não existe. Crie no Supabase em Storage → New bucket → nome "avisos" → marque Public.'
          : 'HTTP ' + r.status
      );
    }
    AVISO_ARQ[qual] = `${SA_URL}/storage/v1/object/public/avisos/${nome}`;
    document.getElementById(qual === 'video' ? 'av-video' : 'av-imagem').value = AVISO_ARQ[qual];
    document.getElementById('av-erro').classList.add('hidden');
    pintarPreviaAviso();
  } catch (e) {
    erroAviso('Não consegui enviar: ' + e.message);
    input.value = '';
  }
}

function erroAviso(msg) {
  const el = document.getElementById('av-erro');
  el.textContent = msg;
  el.classList.remove('hidden');
}

async function salvarAviso(publicar) {
  const titulo = document.getElementById('av-titulo').value.trim();
  if (!titulo) {
    erroAviso('Escreva um título para o aviso.');
    return;
  }

  const publicos = [...document.querySelectorAll('.av-pub:checked')].map(c => c.value);
  const tenants = [...document.querySelectorAll('.av-tenant:checked')].map(c => c.value);
  const expira = document.getElementById('av-expira').value;
  const jaEstava = EDIT_AVISO && (AVISOS.find(a => a.id === EDIT_AVISO) || {}).publicado;

  const corpo = {
    titulo,
    corpo: document.getElementById('av-corpo').value,
    imagem_url: imagemDoAviso() || null,
    link_url: document.getElementById('av-link').value.trim() || null,
    link_texto: document.getElementById('av-link-texto').value.trim() || null,
    video_url: document.getElementById('av-video').value.trim() || AVISO_ARQ.video || null,
    publicos,
    tenants,
    fixado: document.getElementById('av-fixado').checked,
    publicado: publicar,
    expira_em: expira ? expira + 'T23:59:59' : null
  };
  // publicado_em marca a estreia: republicar não deve reordenar o mural.
  if (publicar && !jaEstava) corpo.publicado_em = new Date().toISOString();

  const btns = ['av-btn-publicar', 'av-btn-rascunho'].map(i => document.getElementById(i));
  btns.forEach(b => (b.disabled = true));
  try {
    const url = EDIT_AVISO
      ? `${SA_URL}/rest/v1/a1_avisos?id=eq.${EDIT_AVISO}`
      : `${SA_URL}/rest/v1/a1_avisos`;
    const r = await fetch(url, {
      method: EDIT_AVISO ? 'PATCH' : 'POST',
      headers: saHeaders({ Prefer: 'return=representation' }),
      body: JSON.stringify(corpo)
    });
    if (!r.ok) {
      const e = await r.json().catch(() => ({}));
      throw new Error(e.message || 'HTTP ' + r.status);
    }
    closeModal('modal-aviso');
    toast(publicar ? 'Aviso no ar' : 'Rascunho salvo', 'success');
    loadAvisos();
  } catch (e) {
    erroAviso('Não consegui salvar: ' + e.message);
  } finally {
    btns.forEach(b => (b.disabled = false));
  }
}

async function alternarPublicacao(id) {
  const a = AVISOS.find(x => x.id === id);
  if (!a) return;
  const corpo = { publicado: !a.publicado };
  if (!a.publicado && !a.publicado_em) corpo.publicado_em = new Date().toISOString();
  try {
    const r = await fetch(`${SA_URL}/rest/v1/a1_avisos?id=eq.${id}`, {
      method: 'PATCH',
      headers: saHeaders(),
      body: JSON.stringify(corpo)
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    toast(a.publicado ? 'Aviso saiu do ar' : 'Aviso no ar', 'info');
    loadAvisos();
  } catch (e) {
    toast('Não consegui alterar: ' + e.message, 'error');
  }
}

async function excluirAviso(id) {
  const a = AVISOS.find(x => x.id === id);
  if (!confirm(`Excluir o aviso "${a ? a.titulo : ''}"? Isso não pode ser desfeito.`)) return;
  try {
    const r = await fetch(`${SA_URL}/rest/v1/a1_avisos?id=eq.${id}`, {
      method: 'DELETE',
      headers: saHeaders()
    });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    toast('Aviso excluído', 'info');
    loadAvisos();
  } catch (e) {
    toast('Não consegui excluir: ' + e.message, 'error');
  }
}
