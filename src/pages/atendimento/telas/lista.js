// ─── Central › Lista de conversas ────────────────────────────────────────
// /atendimento
import { chipPrazo } from '../../../modules/leads/prazo.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { $, avatar, aviso, quandoCurto } from '../base.js';
import { G, ROTA, corretorDa } from '../estado.js';
import { desenharAvisoPrazo, prazoDa } from './prazo.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atAba: el => {
    G.aba = el.dataset.aba || 'fila';
    desenharLista();
  },
  atFiltrar: el => {
    G.busca = /** @type {HTMLInputElement} */ (el).value.trim().toLowerCase();
    desenharLista();
  },
  atVoltar: () => {
    if (G.qualDirty) return aviso('Salve ou cancele os dados de qualificação antes de sair.', 'erro');
    G.aberta = null;
    ROTA.trocar('');
    document.body.classList.remove('at-com-conversa');
    desenharLista();
  }
});

// ─── Lista ───────────────────────────────────────────────────────────────────
const ABAS = [
  { k: 'fila', rot: 'Na fila', so: c => c.status === 'aberta', gestor: true },
  { k: 'distribuidas', rot: 'Com corretor', so: c => c.status === 'distribuida' },
  { k: 'encerradas', rot: 'Encerradas', so: c => c.status === 'encerrada' },
  { k: 'todas', rot: 'Todas', so: () => true }
];

export function desenharLista() {
  for (const modo of ['elia', 'humano']) {
    const botao = $('at-' + modo);
    botao.classList.toggle('ativo', G.modo === modo);
    botao.setAttribute('aria-pressed', String(G.modo === modo));
  }
  desenharAvisoPrazo();
  const conversas = G.conversas.filter(c => Boolean(c.elia_ativa) === (G.modo === 'elia'));
  const abas = ABAS.filter(a => G.gestor || !a.gestor);
  if (!abas.some(a => a.k === G.aba)) G.aba = abas[0].k;
  $('at-abas').innerHTML = abas
    .map(a => {
      const n = conversas.filter(a.so).length;
      return `<button type="button" role="tab" class="at-aba${a.k === G.aba ? ' ativo' : ''}" aria-selected="${a.k === G.aba}"
        data-acao="atAba" data-aba="${a.k}">${esc(a.rot)}<span>${n}</span></button>`;
    })
    .join('');
  const aba = abas.find(a => a.k === G.aba) || abas[0];
  const lista = conversas.filter(aba.so).filter(c => {
    if (!G.busca) return true;
    const l = G.leads[c.case_id] || {};
    return [l.client_name, l.client_phone, l.client_email, c.ultima_previa, corretorDa(c)]
      .filter(Boolean)
      .some(x => String(x).toLowerCase().includes(G.busca));
  });
  $('at-itens').innerHTML = lista.length
    ? lista
        .map(c => {
          const l = G.leads[c.case_id] || {};
          const status =
            c.status === 'distribuida'
              ? `<span class="at-item-st st-corretor">${esc(corretorDa(c) || 'Corretor')}</span>`
              : c.status === 'encerrada'
                ? '<span class="at-item-st st-encerrada">Encerrada</span>'
                : '';
          return `<button type="button" class="at-item${c.id === G.aberta ? ' ativo' : ''}" data-acao="atAbrir" data-id="${esc(c.id)}">
            ${avatar(c, l)}
            <span class="at-item-txt">
              <span class="at-item-l1"><b>${esc(l.client_name || 'Lead')}</b><time>${esc(quandoCurto(c.ultima_em))}</time></span>
              <span class="at-item-l2"><span class="at-item-prev">${esc(c.ultima_previa || '')}</span>${c.pendente ? '<span class="at-novo">Novo</span>' : ''}</span>
              ${status || prazoDa(c.id) ? `<span class="at-item-l3">${status}${chipPrazo(prazoDa(c.id))}</span>` : ''}
            </span>
          </button>`;
        })
        .join('')
    : `<p class="at-lista-vazia">${G.busca ? 'Nenhuma conversa com esse termo.' : aba.k === 'fila' ? 'Fila vazia. Os leads dos anúncios chegam aqui sozinhos.' : 'Nenhuma conversa aqui.'}</p>`;
}
