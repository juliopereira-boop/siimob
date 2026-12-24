// ─── Central › Conversa ──────────────────────────────────────────────────
// /atendimento/<conversa>
import { A1, A1_URL } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { atualizar } from '../ao-vivo.js';
import { $, ICONE_CANAL, avatar, aviso, canalDe, dia, hora, motivo, soDigitos } from '../base.js';
import { lerMensagens } from '../dados.js';
import { G, ROTA } from '../estado.js';
import { desenharLead } from './lead.js';
import { desenharLista } from './lista.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atAbrir: el => abrirConversa(el.dataset.id || ''),
  atTipo: el => escolherTipo(el.dataset.tipo || 'mensagem'),
  atEnviar: () => enviar(),
  atMensagemPadrao: el => usarMensagemPadrao(el)
});

// ─── Conversa ────────────────────────────────────────────────────────────────
export function conversaAberta() {
  return G.conversas.find(c => c.id === G.aberta) || null;
}

export async function abrirConversa(id) {
  if (G.qualDirty && G.aberta !== id)
    return aviso('Salve ou cancele os dados de qualificação antes de trocar de conversa.', 'erro');
  G.aberta = id;
  // Recarregar volta para a mesma conversa. Não entra no histórico: o botão
  // voltar sai da Central, em vez de percorrer cada conversa aberta no dia.
  ROTA.trocar(id);
  G.desqualificando = false;
  G.qualDirty = false;
  document.body.classList.remove('at-painel-aberto');
  document.body.classList.add('at-com-conversa');
  desenharLista();
  const c = conversaAberta();
  if (!c) return;
  $('at-vazio').hidden = true;
  $('at-conversa').hidden = false;
  $('at-lead').hidden = false;
  desenharCabecalho();
  desenharLead();
  $('at-msgs').innerHTML = '<div class="at-carregando">Carregando conversa…</div>';
  G.msgs = await lerMensagens(id);
  if (G.aberta !== id) return;
  desenharMensagens(true);
  escolherTipo(G.tipo);
}

export function desenharCabecalho() {
  const c = conversaAberta();
  if (!c) return;
  const l = G.leads[c.case_id] || {};
  const tel = soDigitos(l.client_phone);
  const canal = canalDe(c, l);
  $('at-chat-cab').innerHTML = `
    <button type="button" class="at-voltar" data-acao="atVoltar" aria-label="Voltar para a lista">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="m15 18-6-6 6-6"/></svg></button>
    ${avatar(c, l, 40)}
    <div class="at-chat-quem"><b>${esc(l.client_name || 'Lead')}</b>
      <small>${esc([l.client_phone, canal.rot].filter(Boolean).join(' · '))}</small></div>
    <div class="at-chat-acoes">
      <button type="button" class="at-btn-ic at-so-estreito" data-acao="atPainel" title="Dados do lead e qualificação" aria-label="Dados do lead e qualificação">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button>
      ${tel ? `<a class="at-btn-ic" href="https://wa.me/${esc(tel.length <= 11 ? '55' + tel : tel)}" target="_blank" rel="noopener noreferrer" data-acao="atAbrirWa" title="Abrir no WhatsApp">${ICONE_CANAL.whatsapp.replace(/width="11" height="11"/, 'width="18" height="18"')}</a>` : ''}
      <a class="at-btn-ic" href="/${esc(A1.slug || '')}/crm" title="Abrir o funil de Leads">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="10" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/></svg></a>
    </div>`;
}

function bolha(/** @type {any} */ m) {
  if (m.tipo === 'evento' || m.autor_tipo === 'sistema')
    return `<div class="at-evento"><span>${esc(m.corpo)}</span><time>${esc(hora(m.criado_em))}</time></div>`;
  if (m.tipo === 'nota')
    return `<div class="at-msg at-nota"><div class="at-msg-rot">Nota interna · ${esc(m.autor_nome || '')}</div>${esc(m.corpo)}<time>${esc(hora(m.criado_em))}</time></div>`;
  const minha = m.autor_tipo === 'atendente' || m.autor_tipo === 'ia';
  const reserva = minha && m.canal === 'evolution' && G.wa.oficial;
  return `<div class="at-msg ${minha ? 'at-sai' : 'at-entra'}">${minha ? `<div class="at-msg-rot">${m.autor_tipo === 'ia' ? '<img class="at-elia-logo" src="/assets/elia/logo.png" width="18" height="18" alt=""> ELIA · agente de IA' : esc(m.autor_nome || '')}${reserva ? ' <span class="at-canal" title="Saiu pelo WhatsApp por QR Code (reserva)">reserva</span>' : ''}</div>` : ''}${esc(m.corpo)}<time>${esc(hora(m.criado_em))}${minha ? ` ${entrega(m.entrega)}` : ''}</time></div>`;
}

// Marca de entrega do WhatsApp oficial. Sem status (Evolution, registro manual):
// a marca de sempre.
function entrega(/** @type {string|null} */ e) {
  if (e === 'falhou')
    return '<span class="at-vistos at-falhou" role="img" aria-label="Não entregue" title="Não entregue">!</span>';
  if (e === 'enviada')
    return '<span class="at-vistos at-cinza" role="img" aria-label="Enviada" title="Enviada">✓</span>';
  if (e === 'entregue')
    return '<span class="at-vistos at-cinza" role="img" aria-label="Entregue" title="Entregue">✓✓</span>';
  if (e === 'lida') return '<span class="at-vistos" role="img" aria-label="Lida" title="Lida">✓✓</span>';
  return '<span class="at-vistos" aria-hidden="true">✓✓</span>';
}

/** Até quando vai a janela de 24 h (última mensagem do lead pelo WhatsApp). */
function janelaAte() {
  let ultima = 0;
  for (const m of G.msgs)
    if (m.autor_tipo === 'lead' && m.externo) ultima = Math.max(ultima, new Date(m.criado_em).getTime() || 0);
  const ate = ultima + 86400000;
  return ultima && ate > Date.now() ? new Date(ate).toISOString() : null;
}

export function desenharMensagens(rolar = false) {
  const area = $('at-msgs');
  const noFim = area.scrollHeight - area.scrollTop - area.clientHeight < 60;
  let ultimoDia = '';
  area.innerHTML = G.msgs
    .map(m => {
      const d = dia(m.criado_em);
      const sep = d !== ultimoDia ? `<div class="at-dia"><span>${esc(d)}</span></div>` : '';
      ultimoDia = d;
      return sep + bolha(m);
    })
    .join('');
  if (rolar || noFim) area.scrollTop = area.scrollHeight;
}

// Por que esta pessoa não escreve nesta conversa ('' = escreve). É a regra de
// a1_atend_enviar e de a1_atend_wa_alvo, dita antes: na fila só o gestor; depois,
// o gestor e o corretor do lead, em etapa que ele pode editar. O coordenador vê a
// conversa da equipe e não escreve: a caixa aparecia livre e o banco recusava o
// texto pronto.
function porQueNaoEscreve(/** @type {any} */ c) {
  if (!c) return 'Digite uma mensagem';
  if (c.status === 'encerrada') return 'Conversa encerrada';
  if (G.gestor) return '';
  if (c.status !== 'distribuida') return 'Só o gestor conversa com leads da fila';
  const l = G.leads[c.case_id] || {};
  const nome = (/** @type {any} */ s) =>
    String(s || '')
      .trim()
      .toLowerCase();
  if (G.user?.type !== 'corretor' || nome(l.broker_name) !== nome(G.user.name))
    return 'Só o corretor do lead e o gestor conversam por aqui';
  if (G.etapas && G.etapas[l.stage_id] !== 'editar')
    return 'O seu acesso à etapa deste lead é só para consulta';
  return '';
}
export function podeEscrever(/** @type {any} */ c) {
  return !porQueNaoEscreve(c);
}

// Escolher põe o texto na caixa, depois do que já estiver escrito. Nada é
// enviado: a pessoa lê, ajusta e manda.
function usarMensagemPadrao(/** @type {HTMLSelectElement} */ el) {
  const m = el.value === '' ? null : G.mensagens[Number(el.value)];
  el.value = '';
  if (!m) return;
  const caixa = /** @type {HTMLTextAreaElement} */ ($('at-texto'));
  caixa.value = [caixa.value.trim(), m.corpo].filter(Boolean).join('\n');
  caixa.dispatchEvent(new Event('input', { bubbles: true }));
  caixa.focus();
}

export function escolherTipo(/** @type {string} */ t) {
  G.tipo = t === 'nota' ? 'nota' : 'mensagem';
  document.querySelectorAll('.at-compor-tipo button').forEach(b => {
    b.classList.toggle('ativo', /** @type {HTMLElement} */ (b).dataset.tipo === G.tipo);
    b.setAttribute('aria-selected', String(/** @type {HTMLElement} */ (b).dataset.tipo === G.tipo));
  });
  const c = conversaAberta();
  const l = c ? G.leads[c.case_id] || {} : {};
  const caixa = /** @type {HTMLTextAreaElement} */ ($('at-texto'));
  const pode = podeEscrever(c);
  const whatsapp = G.wa.ligado && Boolean(soDigitos(l.client_phone));
  $('at-compor-clipe').hidden = !(G.tipo === 'mensagem' && pode && whatsapp);
  const janela = G.wa.oficial ? janelaAte() : null;
  $('at-chat-modelo').hidden = !(G.tipo === 'mensagem' && pode && whatsapp && G.wa.oficial);
  const padrao = $('at-chat-padrao');
  padrao.hidden = !(G.tipo === 'mensagem' && pode && G.mensagens.length);
  if (!padrao.hidden && !padrao.querySelector('option + option'))
    padrao.innerHTML =
      '<option value="">Mensagem padrão</option>' +
      G.mensagens.map((m, i) => `<option value="${i}">${esc(m.name)}</option>`).join('');
  $('at-chat-vincular').hidden = !(c && G.gestor && c.status !== 'encerrada');
  const elia = $('at-chat-elia');
  elia.hidden = !(c && G.gestor && (c.elia_ativa || whatsapp));
  elia.setAttribute('aria-pressed', String(Boolean(c?.elia_ativa)));
  const tituloElia = c?.elia_ativa ? 'ELIA ativa · Retomar' : 'Atendimento ELIA';
  if (elia.textContent !== tituloElia) elia.textContent = tituloElia;
  $('at-compor').classList.toggle('nota', G.tipo === 'nota');
  caixa.disabled = !pode;
  /** @type {HTMLButtonElement} */ ($('at-enviar')).disabled = !pode;
  caixa.placeholder = !pode
    ? porQueNaoEscreve(c)
    : G.tipo === 'nota'
      ? 'Nota interna: só a equipe vê'
      : 'Digite uma mensagem';
  $('at-compor-aviso').textContent =
    !pode || G.tipo === 'nota'
      ? ''
      : !soDigitos(l.client_phone)
        ? 'Este lead não tem telefone. Registre o contato como nota interna.'
        : G.wa.ligado && G.wa.pausado_ate
          ? `Envios pelo WhatsApp pausados até ${hora(G.wa.pausado_ate)} para proteger o número. ${G.wa.pausa_motivo || ''}`.trim()
          : G.wa.oficial
            ? janela
              ? `WhatsApp oficial · janela de 24 h aberta até ${hora(janela)}.`
              : `Fora da janela de 24 h: use "Enviar modelo"${G.wa.reserva ? ' ou o texto sai pela reserva (QR Code)' : ''}.`
            : G.wa.ligado
              ? 'A mensagem sai pelo WhatsApp da empresa.'
              : 'WhatsApp ainda não integrado: ao enviar, a conversa abre no WhatsApp com o texto e a mensagem fica registrada aqui.';
}

export async function enviar() {
  const c = conversaAberta();
  const caixa = /** @type {HTMLTextAreaElement} */ ($('at-texto'));
  const texto = caixa.value.trim();
  if (!c || !texto || G.enviando || !podeEscrever(c)) return;
  const l = G.leads[c.case_id] || {};
  const tel = soDigitos(l.client_phone);
  if (G.tipo === 'mensagem' && !tel) {
    aviso('Este lead não tem telefone. Use a nota interna para registrar o contato.', 'erro');
    return;
  }
  G.enviando = true;
  if (G.tipo === 'mensagem' && G.wa.ligado) {
    try {
      await enviarPeloWhatsapp(c.id, texto);
      caixa.value = '';
      caixa.style.height = 'auto';
      G.msgs = await lerMensagens(c.id);
      desenharMensagens(true);
      await atualizar();
    } catch (e) {
      aviso(/** @type {Error} */ (e).message, 'erro');
    } finally {
      G.enviando = false;
    }
    return;
  }
  // Abre o WhatsApp na hora do clique: depois de um await, o navegador trata a
  // janela nova como pop-up não pedido e bloqueia.
  if (G.tipo === 'mensagem')
    window.open(
      `https://wa.me/${tel.length <= 11 ? '55' + tel : tel}?text=${encodeURIComponent(texto)}`,
      '_blank',
      'noopener'
    );
  try {
    const r = await fetch(A1.rpc('a1_atend_enviar'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_atendimento: c.id, p_tipo: G.tipo, p_corpo: texto })
    });
    if (!r.ok) throw new Error(await motivo(r));
    caixa.value = '';
    caixa.style.height = 'auto';
    G.msgs = await lerMensagens(c.id);
    desenharMensagens(true);
    await atualizar();
  } catch (e) {
    aviso(/** @type {Error} */ (e).message, 'erro');
  } finally {
    G.enviando = false;
  }
}

// Envio de verdade pelo WhatsApp da empresa: a função confere a posse da
// conversa, os limites anti-bloqueio e grava a mensagem com o id do WhatsApp.
const ERROS_WA = /** @type {Record<string,string>} */ ({
  whatsapp_desconectado:
    'O WhatsApp da empresa está desconectado. Peça ao gestor para conectar em Configurações › Integrações.',
  sem_permissao: 'Você não pode responder nesta conversa.',
  conversa_encerrada: 'Conversa encerrada.',
  sem_telefone: 'Este lead não tem telefone.',
  fora_da_janela:
    'Fora da janela de 24 h do WhatsApp oficial: envie um modelo aprovado (botão "Enviar modelo").',
  falha_oficial: 'O WhatsApp oficial recusou a mensagem.',
  oficial_desconectado: 'O WhatsApp oficial não está conectado.',
  modelo_indisponivel: 'Este modelo não está aprovado para envio. Escolha outro.',
  anexo_invalido: 'Envie PDF, JPG, PNG, WebP, DOCX ou XLSX de até 5 MB, com legenda de até 900 caracteres.',
  falha_envio: 'O WhatsApp não aceitou a mensagem agora. Tente de novo em instantes.'
});
export async function enviarPeloWhatsapp(
  /** @type {string} */ id,
  /** @type {string} */ texto,
  /** @type {{nome:string,mime:string,dados:string}|null} */ anexo = null,
  /** @type {{modelo:{nome:string,idioma:string}, parametros:string[]}|null} */ modelo = null
) {
  /** @type {Response} */
  let r;
  try {
    r = await fetch(`${A1_URL}/functions/v1/atendimento-conectores`, {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify(
        modelo
          ? { action: 'wa_modelo', atendimento_id: id, ...modelo }
          : { action: anexo ? 'wa_anexo' : 'wa_enviar', atendimento_id: id, texto, anexo }
      ),
      signal: AbortSignal.timeout(30000)
    });
  } catch {
    throw new Error('Não foi possível falar com o WhatsApp agora. Confira a internet e tente de novo.');
  }
  const b = await r.json().catch(() => ({}));
  if (r.status === 429) {
    G.wa = { ...G.wa, pausado_ate: b.volta_em || null, pausa_motivo: b.motivo || null };
    escolherTipo(G.tipo);
    throw new Error(
      `${b.motivo || 'Limite de envio atingido.'}${b.volta_em ? ` Volta às ${hora(b.volta_em)}.` : ''}`
    );
  }
  if (!r.ok)
    throw new Error(
      (ERROS_WA[b.error] || 'Não foi possível enviar agora. Tente de novo.') +
        (b.error === 'falha_oficial' && b.motivo ? ` (${b.motivo})` : '')
    );
  if (b.alerta) aviso('Atenção: o número está perto do limite seguro de envios. Vá com calma.', 'erro');
  else if (b.reserva) aviso('Enviado pela reserva (WhatsApp por QR Code).', 'ok');
}
