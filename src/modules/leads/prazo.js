// ─── Prazo do primeiro atendimento: o que a Central e o funil têm em comum ───
//
// Quem abre, para e vence o prazo é o banco (a1_lead_distribuicoes e
// a1_prazo_rodar). Aqui só se lê o que está em aberto e se escreve quanto falta.
import { A1 } from '../../shared/api/config.js';
import { esc } from '../../shared/utils/texto.js';

/**
 * @typedef {{atendimento_id:string, case_id:string, corretor_nome:string|null, conta_de:string,
 *   prazo_em:string, estado:'esperando'|'parado', ordem:number}} Prazo
 */

// O banco ainda sem a tabela responde 404: a tela segue como era, sem perguntar
// de novo a cada volta.
let existe = true;

/** Entregas em aberto que a pessoa pode ver. null = não deu para saber agora. */
export async function lerPrazos() {
  if (!existe) return null;
  try {
    const r = await fetch(
      `${A1.rest('a1_lead_distribuicoes')}?estado=in.(esperando,parado)&select=atendimento_id,case_id,corretor_nome,conta_de,prazo_em,estado,ordem&order=prazo_em.asc&limit=1000`,
      { headers: A1.headers() }
    );
    if (!r.ok) {
      if (r.status === 404) existe = false;
      return null;
    }
    const linhas = await r.json();
    return Array.isArray(linhas) ? linhas.filter(d => d && d.case_id && d.prazo_em) : null;
  } catch {
    return null;
  }
}

/** 95 -> "1 h 35 min" */
export function duracao(/** @type {number} */ minutos) {
  const m = Math.max(0, Math.round(minutos));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h >= 24) {
    const d = Math.floor(h / 24);
    return `${d} ${d === 1 ? 'dia' : 'dias'}${h % 24 ? ` ${h % 24} h` : ''}`;
  }
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

/** @returns {{txt:string, tom:'ok'|'perto'|'vencido'}} */
export function situacaoPrazo(/** @type {Prazo} */ d, agora = Date.now()) {
  const vence = new Date(d.prazo_em).getTime();
  const comeca = new Date(d.conta_de).getTime();
  if (d.estado === 'parado' || vence <= agora) return { txt: 'Prazo vencido', tom: 'vencido' };
  if (comeca > agora) {
    const q = new Date(comeca);
    const hora = q.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const hoje = q.toDateString() === new Date(agora).toDateString();
    const dia = q.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
    return { txt: `Prazo conta a partir de ${hoje ? '' : dia + ' '}${hora}`, tom: 'ok' };
  }
  const falta = (vence - agora) / 60000;
  const perto = falta <= 5 || vence - agora <= (vence - comeca) / 3;
  return {
    txt: `${falta < 1 ? 'Menos de 1 min' : duracao(falta)} para atender`,
    tom: perto ? 'perto' : 'ok'
  };
}

const RELOGIO =
  '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2M9 2h6"/></svg>';

export function chipPrazo(/** @type {Prazo|undefined} */ d) {
  if (!d) return '';
  const s = situacaoPrazo(d);
  return `<span class="sb-prazo sb-prazo-${s.tom}" data-prazo="${esc(d.atendimento_id)}" title="Prazo para o primeiro contato">${RELOGIO}<b>${esc(s.txt)}</b></span>`;
}

/** "12 min" vira "11 min" sem redesenhar a lista (nem perder rolagem ou arraste). */
export function envelhecerChips(/** @type {Prazo[]} */ prazos) {
  const por = new Map(prazos.map(d => [d.atendimento_id, d]));
  document.querySelectorAll('[data-prazo]').forEach(el => {
    const d = por.get(/** @type {HTMLElement} */ (el).dataset.prazo || '');
    if (!d) return;
    const s = situacaoPrazo(d);
    el.className = `sb-prazo sb-prazo-${s.tom}`;
    const b = el.querySelector('b');
    if (b && b.textContent !== s.txt) b.textContent = s.txt;
  });
}
