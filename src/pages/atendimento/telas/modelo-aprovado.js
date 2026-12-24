// ─── Central › Modelo aprovado ───────────────────────────────────────────
// WhatsApp oficial, fora da janela de 24 h.
import { A1, A1_URL } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $ } from '../base.js';
import { G } from '../estado.js';
import { conversaAberta } from './conversa.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atModelo: () => abrirModelo(),
  atModeloEscolher: () => desenharModelo()
});

// ─── Modelo aprovado (WhatsApp oficial, fora da janela de 24 h) ─────────────
async function abrirModelo() {
  const conversa = conversaAberta();
  const dialog = /** @type {HTMLDialogElement} */ ($('at-modelo'));
  if (!conversa || dialog.open) return;
  const select = /** @type {HTMLSelectElement} */ ($('at-modelo-escolha'));
  const erro = $('at-modelo-erro');
  const enviarBtn = /** @type {HTMLButtonElement} */ (dialog.querySelector('[value="enviar"]'));
  enviarBtn.disabled = true;
  select.innerHTML = '';
  $('at-modelo-vars').innerHTML = '';
  $('at-modelo-previa').textContent = '';
  erro.textContent = 'Carregando modelos…';
  dialog.showModal();
  try {
    const r = await fetch(`${A1_URL}/functions/v1/atendimento-conectores`, {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ action: 'wa_modelos' }),
      signal: AbortSignal.timeout(20000)
    });
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Não foi possível carregar os modelos agora.');
    G.modelos = (Array.isArray(b.modelos) ? b.modelos : []).filter(
      m => m.status === 'APPROVED' && m.suportado
    );
    if (!G.modelos.length) {
      erro.textContent =
        'Nenhum modelo aprovado. O gestor cria em Configurações › Integrações › WhatsApp oficial.';
      return;
    }
    G.modelos.forEach((m, i) => select.append(new Option(`${m.nome} (${m.idioma})`, String(i))));
    erro.textContent = '';
    enviarBtn.disabled = false;
    desenharModelo();
  } catch (e) {
    erro.textContent = /** @type {Error} */ (e).message;
  }
}

function desenharModelo() {
  const m = G.modelos[Number(/** @type {HTMLSelectElement} */ ($('at-modelo-escolha')).value)];
  const vars = $('at-modelo-vars');
  if (!m) {
    vars.innerHTML = '';
    return;
  }
  const c = conversaAberta();
  const nome = (c && (G.leads[c.case_id] || {}).client_name) || '';
  const primeiro = String(nome).trim().split(/\s+/)[0] || '';
  vars.innerHTML = Array.from(
    { length: m.variaveis },
    (_, i) =>
      `<label>Variável {{${i + 1}}}<input data-var="${i}" maxlength="300" data-lgpd-livre value="${i === 0 ? esc(primeiro) : ''}"></label>`
  ).join('');
  previaModelo(m);
}

export function valoresModelo() {
  return Array.from(document.querySelectorAll('#at-modelo-vars input')).map(i =>
    /** @type {HTMLInputElement} */ (i).value.trim()
  );
}

export function previaModelo(/** @type {any} */ m) {
  const v = valoresModelo();
  const corpo = String(m.corpo || '').replace(/\{\{\s*(\d{1,2})\s*\}\}/g, (x, n) => v[Number(n) - 1] || x);
  $('at-modelo-previa').textContent = [m.cabecalho, corpo, m.rodape].filter(Boolean).join('\n');
}
