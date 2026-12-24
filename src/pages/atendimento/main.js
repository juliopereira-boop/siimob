// ─── Central de atendimento (módulo ATENDIMENTO) ─────────────────────────────
//
// O PEDIDO DO DONO
//   "os leads que vêm das integrações caem no início do pipeline e entram na
//    central de atendimento (...) o agente entra em contato e qualifica, depois
//    envia o lead para a fila de distribuição e distribui para algum corretor
//    (...) omnichannel, igual o chatwoot, com características visuais do
//    WhatsApp + SIIMOB"
//
// COMO FUNCIONA
//   - A conversa nasce no banco quando um lead chega por integração (gatilho em
//     a1_cases, só com a licença). A tela só LÊ as tabelas; mandar mensagem,
//     distribuir e desqualificar são funções do banco (a1_atend_*), que
//     conferem quem pode o quê.
//   - Na fila (sem corretor) só o gestor vê e conversa: "se não for atribuído a
//     nenhum corretor, somente o gestor conversa". Depois da roleta, o corretor
//     da vez passa a ver e conversar com o lead dele.
//   - O WhatsApp ainda não está integrado: "Mensagem" abre o WhatsApp Web com o
//     texto e registra aqui o que foi mandado. Quando a integração vier, o
//     mesmo botão passa a mandar de verdade. "Nota interna" o lead nunca vê.
//   - WhatsApp: o oficial (API da Meta) é o principal; a Evolution fica de
//     reserva. Com o oficial, a tela mostra a janela de 24 h e, fora dela,
//     oferece os modelos aprovados. Cada mensagem enviada mostra a entrega
//     (enviada, entregue, lida, falhou) e, se saiu pela reserva, avisa.
//   - A lista e a conversa aberta se atualizam sozinhas (a cada 8 s e ao voltar
//     para a aba), como o funil de Leads.
import '../../shared/ui/avisos.js';
import { envelhecerChips } from '../../modules/leads/prazo.js';
import { A1 } from '../../shared/api/config.js';
import { a1RequireAuth, a1RequireModule, a1StartHeartbeat } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { atualizar, tique } from './ao-vivo.js';
import { $, aviso } from './base.js';
import {
  lerConversas,
  lerMensagens,
  lerMensagensPadrao,
  lerMinhasEtapas,
  lerMotivos,
  lerProximo,
  lerWhatsapp
} from './dados.js';
import { AO_VIVO_MS, G, ROTA } from './estado.js';
import {
  abrirConversa,
  conversaAberta,
  desenharMensagens,
  enviar,
  enviarPeloWhatsapp,
  podeEscrever
} from './telas/conversa.js';
import { acaoConversa, alvoVinculo } from './telas/lead.js';
import { desenharLista } from './telas/lista.js';
import { previaModelo, valoresModelo } from './telas/modelo-aprovado.js';
import { atualizarPrazos, desenharAvisoPrazo } from './telas/prazo.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atModo: el => {
    if (G.qualDirty)
      return aviso('Salve ou cancele os dados de qualificação antes de trocar de lista.', 'erro');
    G.modo = el.dataset.modo === 'elia' ? 'elia' : 'humano';
    G.aba = G.modo === 'elia' ? 'todas' : G.gestor ? 'fila' : 'distribuidas';
    const atual = conversaAberta();
    if (atual && Boolean(atual.elia_ativa) !== (G.modo === 'elia')) {
      G.aberta = null;
      ROTA.trocar('');
      $('at-conversa').hidden = true;
      $('at-lead').hidden = true;
      $('at-vazio').hidden = false;
      document.body.classList.remove('at-com-conversa', 'at-painel-aberto');
    }
    desenharLista();
  },
  atAutoAltura: el => {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 160) + 'px';
  },
  // Em tela estreita o painel do lead vira gaveta por cima da conversa.
  atPainel: () => document.body.classList.toggle('at-painel-aberto')
});

// Enter manda, Shift+Enter quebra a linha (como no WhatsApp).
document.addEventListener('keydown', ev => {
  const t = /** @type {HTMLElement} */ (ev.target);
  if (t && t.id === 'at-texto' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
    ev.preventDefault();
    enviar();
  }
});

$('at-vincular').addEventListener('submit', async event => {
  const submit = /** @type {SubmitEvent} */ (event);
  if (submit.submitter?.getAttribute('value') !== 'vincular') return;
  event.preventDefault();
  const button = /** @type {HTMLButtonElement} */ (submit.submitter);
  const dialog = /** @type {HTMLDialogElement} */ ($('at-vincular'));
  const conversa = alvoVinculo;
  const escolha = /** @type {HTMLSelectElement} */ ($('at-escolher-corretor')).value;
  if (!conversa || !escolha || button.disabled) return;
  button.disabled = true;
  try {
    const dados = await acaoConversa('a1_atend_finalizar_com_corretor', {
      p_atendimento: conversa.id,
      p_versao: conversa.versao,
      p_resultado: 'qualificado',
      p_motivo: null,
      p_obs: null,
      p_corretor: escolha === 'roleta' ? null : escolha
    });
    dialog.close();
    await atualizar();
    aviso(`Lead vinculado a ${dados.corretor}.`, 'ok');
  } catch (error) {
    $('at-vincular-erro').textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

$('at-modelo').addEventListener('input', () => {
  const m = G.modelos[Number(/** @type {HTMLSelectElement} */ ($('at-modelo-escolha')).value)];
  if (m) previaModelo(m);
});

$('at-modelo').addEventListener('submit', async event => {
  const submit = /** @type {SubmitEvent} */ (event);
  if (submit.submitter?.getAttribute('value') !== 'enviar') return;
  event.preventDefault();
  const button = /** @type {HTMLButtonElement} */ (submit.submitter);
  const dialog = /** @type {HTMLDialogElement} */ ($('at-modelo'));
  const c = conversaAberta();
  const m = G.modelos[Number(/** @type {HTMLSelectElement} */ ($('at-modelo-escolha')).value)];
  const valores = valoresModelo();
  if (!c || !m || button.disabled) return;
  if (valores.some(v => !v)) {
    $('at-modelo-erro').textContent = 'Preencha todas as variáveis.';
    return;
  }
  button.disabled = true;
  try {
    await enviarPeloWhatsapp(c.id, '', null, {
      modelo: { nome: m.nome, idioma: m.idioma },
      parametros: valores
    });
    dialog.close();
    G.msgs = await lerMensagens(c.id);
    desenharMensagens(true);
    await atualizar();
    aviso('Modelo enviado.', 'ok');
  } catch (e) {
    $('at-modelo-erro').textContent = /** @type {Error} */ (e).message;
  } finally {
    button.disabled = false;
  }
});

$('at-arquivo').addEventListener('change', async event => {
  const input = /** @type {HTMLInputElement} */ (event.currentTarget);
  const file = input.files?.[0];
  input.value = '';
  const conversa = conversaAberta();
  if (!file || !conversa || !podeEscrever(conversa) || G.enviando) return;
  if (!file.size || file.size > 5242880) return aviso('Escolha um arquivo de até 5 MB.', 'erro');
  const mime =
    file.type ||
    {
      pdf: 'application/pdf',
      docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    }[file.name.split('.').pop()?.toLowerCase()];
  if (!mime) return aviso('Formato de arquivo não identificado.', 'erro');
  if (!window.confirm(`Enviar ${file.name} ao lead desta conversa pelo WhatsApp?`)) return;
  G.enviando = true;
  try {
    const dados = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.onerror = () => reject(Error('Não foi possível ler o arquivo.'));
      reader.readAsDataURL(file);
    });
    await enviarPeloWhatsapp(conversa.id, '', { nome: file.name, mime, dados });
    await atualizar();
    if (G.aberta === conversa.id) {
      G.msgs = await lerMensagens(conversa.id);
      if (G.aberta === conversa.id) desenharMensagens(true);
    }
    aviso('Arquivo enviado pelo WhatsApp.', 'ok');
  } catch (error) {
    aviso(error.message, 'erro');
  } finally {
    G.enviando = false;
  }
});

// ─── Início ──────────────────────────────────────────────────────────────────
async function init() {
  try {
    G.user = a1RequireAuth();
  } catch {
    return;
  }
  try {
    await a1RequireModule('crm');
    await a1RequireModule('ATENDIMENTO');
  } catch {
    return;
  }
  G.gestor = !!G.user && G.user.role !== 'partner';
  G.aba = G.gestor ? 'fila' : 'distribuidas';
  const slug = encodeURIComponent(A1.slug || '');
  await a1MontarShell(document.getElementById('sb-casco'), {
    ativo: 'crm',
    sub: [
      { rot: 'Central de atendimento', href: `/${slug}/atendimento`, ativo: true },
      { rot: 'Andamento', href: `/${slug}/crm` },
      { rot: 'Listagem', href: `/${slug}/crm/listagem` },
      { rot: 'Dashboard', href: `/${slug}/crm/dashboard` }
    ]
  });
  a1StartHeartbeat('atendimento');
  await Promise.all([
    lerConversas(),
    lerProximo(),
    G.gestor ? lerMotivos() : null,
    lerMensagensPadrao(),
    lerMinhasEtapas(),
    lerWhatsapp(),
    atualizarPrazos()
  ]);
  desenharLista();
  const pedido = ROTA.inicial('conversa');
  if (pedido && G.conversas.some(c => c.id === pedido)) {
    G.modo = G.conversas.find(c => c.id === pedido).elia_ativa ? 'elia' : 'humano';
    abrirConversa(pedido);
  } else if (pedido) ROTA.trocar('');
  setInterval(() => tique(), AO_VIVO_MS);
  setInterval(() => {
    if (document.hidden || !G.prazos.length) return;
    envelhecerChips(G.prazos);
    desenharAvisoPrazo();
  }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) tique(true);
  });
}

init();
