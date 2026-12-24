// ─── Central › Ao vivo ───────────────────────────────────────────────────
// A atualização periódica.
import { $, aviso } from './base.js';
import {
  RELER_TUDO_MS,
  lerConversas,
  lerMensagens,
  lerProximo,
  lerWhatsapp,
  listaEnvelheceu,
  ultimaLeituraInteira
} from './dados.js';
import { G, ROTA } from './estado.js';
import { conversaAberta, desenharCabecalho, desenharMensagens, escolherTipo } from './telas/conversa.js';
import { desenharLead } from './telas/lead.js';
import { desenharLista } from './telas/lista.js';
import { atualizarPrazos } from './telas/prazo.js';

// ─── Ao vivo ─────────────────────────────────────────────────────────────────
export async function atualizar(tudo = true) {
  const anterior = conversaAberta();
  const eliaAnterior = anterior && Boolean(anterior.elia_ativa);
  const antes = new Set(G.conversas.filter(c => c.status === 'aberta').map(c => c.id));
  const comigo = new Set(G.conversas.filter(c => c.status === 'distribuida').map(c => c.id));
  if (tudo) await Promise.all([lerConversas(), lerProximo(), atualizarPrazos()]);
  // Nada mudou: não há o que redesenhar, e a roleta também não andou.
  else if (!(await lerConversas(false))) return false;
  else await Promise.all([lerProximo(), atualizarPrazos()]);
  const atual = conversaAberta();
  if (atual && anterior && Boolean(atual.elia_ativa) !== eliaAnterior) {
    G.modo = atual.elia_ativa ? 'elia' : 'humano';
  }
  desenharLista();
  const novos = G.conversas.filter(c => c.status === 'aberta' && !antes.has(c.id));
  if (antes.size && novos.length && G.gestor) {
    const l = G.leads[novos[0].case_id] || {};
    aviso(
      novos.length === 1
        ? `Novo lead na fila: ${l.client_name || 'Lead'}`
        : `${novos.length} leads novos na fila`,
      'ok'
    );
  }
  // Lead que a roleta acabou de entregar (ou que outro corretor deixou vencer).
  const chegaram = G.gestor ? [] : G.conversas.filter(c => c.status === 'distribuida' && !comigo.has(c.id));
  if (chegaram.length) {
    const l = G.leads[chegaram[0].case_id] || {};
    aviso(
      chegaram.length === 1
        ? `Novo lead para você: ${l.client_name || 'Lead'}`
        : `${chegaram.length} leads novos para você`,
      'ok'
    );
  }
  // Prazo venceu e o lead foi para outro: a conversa some daqui com aviso, e não
  // deixa o corretor escrevendo para um lead que não é mais dele.
  if (anterior && !atual) {
    G.aberta = null;
    ROTA.trocar('');
    G.qualDirty = false;
    $('at-conversa').hidden = true;
    $('at-lead').hidden = true;
    $('at-vazio').hidden = false;
    document.body.classList.remove('at-com-conversa', 'at-painel-aberto');
    aviso(
      G.gestor
        ? 'Esta conversa não está mais disponível.'
        : 'Esta conversa saiu da sua lista: o lead foi para outro corretor.',
      'erro'
    );
  }
  if (G.aberta) {
    desenharCabecalho();
    const editando = document.activeElement?.closest('.at-qual-campos');
    if (!G.desqualificando && !G.qualDirty && !editando) desenharLead();
    escolherTipo(G.tipo);
  }
  return true;
}

let tiques = 0;
export async function tique(tudo = false) {
  if (document.hidden) return;
  tiques++;
  const inteira =
    tudo === true ||
    Date.now() - ultimaLeituraInteira >= RELER_TUDO_MS ||
    (tiques % 5 === 0 && (await listaEnvelheceu()));
  const mudou = await atualizar(inteira).catch(() => false);
  // O prazo vence sem mexer na data da conversa: confere a cada ~40 s.
  if (!mudou && tiques % 5 === 0 && (await atualizarPrazos())) {
    desenharLista();
    const editando = document.activeElement?.closest('.at-qual-campos');
    if (G.aberta && !G.desqualificando && !G.qualDirty && !editando) desenharLead();
  }
  // "há 3 min" envelhece sozinho: a lista é redesenhada de tempos em tempos.
  if (!mudou && tiques % 8 === 0) desenharLista();
  // o estado do WhatsApp (ligado, pausa) muda pouco: confere a cada ~40 s
  if (tiques % 5 === 0) {
    const antes = JSON.stringify(G.wa);
    await lerWhatsapp();
    if (JSON.stringify(G.wa) !== antes && G.aberta) escolherTipo(G.tipo);
  }
  // Mensagem nova mexe na conversa; as demais voltas não precisam perguntar.
  if (G.aberta && (mudou || tiques % 5 === 0)) {
    const id = G.aberta;
    const msgs = await lerMensagens(id);
    if (G.aberta === id && msgs.length !== G.msgs.length) {
      G.msgs = msgs;
      desenharMensagens();
    }
  }
}
