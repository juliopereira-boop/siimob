// ─── Central › Prazo do primeiro atendimento ─────────────────────────────
// O aviso na conversa e a marca na lista.
import { chipPrazo, lerPrazos, situacaoPrazo } from '../../../modules/leads/prazo.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { atualizar } from '../ao-vivo.js';
import { $, aviso } from '../base.js';
import { lerMensagens } from '../dados.js';
import { G } from '../estado.js';
import { desenharMensagens } from './conversa.js';
import { acaoConversa } from './lead.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atContato: el => registrarContato(el.dataset.meio || 'outro'),
  // O corretor abriu o WhatsApp pelo ícone: é contato, como no funil de Leads.
  // O link segue abrindo normalmente.
  atAbrirWa: () => {
    if (!G.gestor && prazoDa(G.aberta)) registrarContato('whatsapp');
  }
});

export const prazoDa = (/** @type {string|null} */ id) => G.prazos.find(d => d.atendimento_id === id);

/** Devolve true quando algum prazo abriu, fechou ou venceu. */
export async function atualizarPrazos() {
  const lidos = await lerPrazos();
  if (!lidos) return false;
  const marca = (/** @type {any[]} */ l) =>
    l
      .map(d => d.atendimento_id + d.prazo_em + d.estado)
      .sort()
      .join();
  const mudou = marca(lidos) !== marca(G.prazos);
  G.prazos = lidos;
  return mudou;
}

async function registrarContato(/** @type {string} */ meio) {
  const id = G.aberta;
  if (!id) return;
  document
    .querySelectorAll('[data-acao="atContato"]')
    .forEach(b => /** @type {HTMLButtonElement} */ (b.disabled = true));
  try {
    await acaoConversa('a1_atend_registrar_contato', { p_atendimento: id, p_meio: meio });
    aviso('Contato registrado.', 'ok');
  } catch (e) {
    aviso(/** @type {Error} */ (e).message, 'erro');
  }
  await atualizar();
  if (G.aberta === id) {
    G.msgs = await lerMensagens(id);
    if (G.aberta === id) desenharMensagens(true);
  }
}

// O corretor vê quantos leads esperam por ele; o gestor, quantos venceram.
export function desenharAvisoPrazo() {
  const alvo = $('at-prazo');
  const meus = G.gestor ? G.prazos.filter(d => situacaoPrazo(d).tom === 'vencido') : G.prazos;
  alvo.hidden = !meus.length;
  if (!meus.length) return;
  const n = meus.length;
  if (G.gestor)
    alvo.textContent =
      n === 1
        ? '1 lead com prazo vencido, sem contato do corretor.'
        : `${n} leads com prazo vencido, sem contato do corretor.`;
  else
    alvo.innerHTML = `<span>${n === 1 ? '1 lead espera' : `${n} leads esperam`} seu primeiro contato.</span> ${chipPrazo(meus[0])}`;
}
