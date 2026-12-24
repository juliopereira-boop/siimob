// ─── Central › Painel do lead ────────────────────────────────────────────
// Dados, qualificação, vínculo, distribuir e desqualificar.
import { chipPrazo } from '../../../modules/leads/prazo.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { atualizar } from '../ao-vivo.js';
import { $, avatar, aviso, canalDe, motivo, quandoCurto, respostasDo } from '../base.js';
import { lerMensagens } from '../dados.js';
import { G, corretorDa } from '../estado.js';
import { conversaAberta, desenharMensagens, podeEscrever } from './conversa.js';
import { prazoDa } from './prazo.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  atDistribuir: () => abrirVinculo(),
  atElia: el => trocarElia(el),
  atQualSalvar: () => salvarQualificacao(),
  atQualCancelar: () => {
    G.qualDirty = false;
    desenharLead();
  },
  atDesqualificar: () => {
    if (G.qualDirty) return aviso('Salve ou cancele os dados de qualificação antes de continuar.', 'erro');
    G.desqualificando = !G.desqualificando;
    desenharLead();
  },
  atConfirmarDesq: () => finalizar('desqualificado')
});

export function desenharLead() {
  const c = conversaAberta();
  const alvo = $('at-lead');
  if (!c) {
    alvo.hidden = true;
    return;
  }
  const l = G.leads[c.case_id] || {};
  G.qualVersao = c.versao;
  const dados = (l.payload && l.payload.integracao && l.payload.integracao.dados) || {};
  const resp = respostasDo(l);
  const qual = l.payload?.qualificacao || {};
  const valores = {
    ...qual,
    nome: l.client_name || '',
    telefone: l.client_phone || '',
    email: l.client_email || '',
    cpf: l.client_cpf || '',
    empreendimento: qual.empreendimento || l.development || ''
  };
  const campos = [
    ['nome', 'Nome'],
    ['telefone', 'Telefone'],
    ['email', 'E-mail'],
    ['cpf', 'CPF'],
    ['empreendimento', 'Empreendimento'],
    ['renda', 'Renda familiar'],
    ['cidade', 'Cidade de interesse'],
    ['tipo_imovel', 'Tipo de imóvel'],
    ['quartos', 'Quartos'],
    ['orcamento', 'Orçamento'],
    ['prazo', 'Prazo de compra'],
    ['observacoes', 'Observações']
  ];
  // Quem não escreve na conversa também não grava a qualificação (é a regra do
  // banco): vê os dados, sem campo aberto nem botão que seria recusado.
  const edita = !c.elia_ativa && (G.gestor || podeEscrever(c));
  const qualificacao = `<section class="at-bloco"><h3>Dados de qualificação</h3>
    <p class="at-qual-ajuda">${c.elia_ativa ? 'A ELIA preenche os dados informados durante a conversa.' : edita ? 'Preencha os dados informados pelo lead.' : 'Quem preenche é o corretor do lead ou o gestor.'}</p>
    <div class="at-qual-campos">${campos.map(([key, label]) => `<label>${esc(label)}<input data-qual="${key}" data-original="${esc(valores[key] || '')}" data-acao-input="atQualEdicao" maxlength="${key === 'observacoes' ? 500 : 255}" value="${esc(valores[key] || '')}" ${edita ? '' : 'disabled'}></label>`).join('')}</div>
    ${!edita ? '' : '<div class="at-qual-botoes"><button type="button" class="at-btn at-btn-forte" data-acao="atQualSalvar">Salvar dados</button><button type="button" class="at-btn at-btn-linha" data-acao="atQualCancelar">Cancelar</button></div>'}
    </section>`;
  const linha = (rot, val) =>
    val ? `<div class="at-dado"><span>${esc(rot)}</span><b>${esc(val)}</b></div>` : '';
  const acoes =
    G.gestor && c.status === 'aberta'
      ? `<section class="at-bloco at-acoes">
          <h3>Qualificação</h3>
          <button type="button" class="at-btn at-btn-forte" data-acao="atDistribuir">Qualificado: vincular a corretor</button>
          <p class="at-proximo">${G.proximo ? `Próximo da vez: <b>${esc(G.proximo)}</b>` : 'A roleta está vazia. Escolha os corretores em Configurações › Leads › Roleta de distribuição.'}</p>
          <button type="button" class="at-btn at-btn-linha" data-acao="atDesqualificar" aria-expanded="${G.desqualificando}">Desqualificar</button>
          ${
            G.desqualificando
              ? `<div class="at-desq">
                  ${
                    G.motivos.length
                      ? `<label for="at-motivo">Motivo</label><select id="at-motivo"><option value="">Escolha…</option>${G.motivos.map(m => `<option>${esc(m)}</option>`).join('')}</select>`
                      : ''
                  }
                  <label for="at-obs">${G.motivos.length ? 'Observação' : 'Motivo'}</label>
                  <textarea id="at-obs" rows="2" placeholder="Ex.: renda abaixo do mínimo"></textarea>
                  <button type="button" class="at-btn at-btn-perigo" data-acao="atConfirmarDesq">Confirmar: mover para Perdido</button>
                </div>`
              : ''
          }
        </section>`
      : c.status !== 'aberta'
        ? `<section class="at-bloco"><h3>Resultado</h3>
            <p class="at-resultado ${c.resultado === 'qualificado' ? 'ok' : 'nao'}">${c.resultado === 'qualificado' ? `Qualificado e distribuído para <b>${esc(corretorDa(c))}</b>` : 'Desqualificado: o lead foi para Perdido'}</p>
            ${c.finalizado_por ? `<small class="at-quem">por ${esc(c.finalizado_por)} · ${esc(quandoCurto(c.finalizado_em))}</small>` : ''}
          </section>`
        : '';
  const prazo = prazoDa(c.id);
  const blocoPrazo = prazo
    ? `<section class="at-bloco at-contato">
        <h3>Primeiro contato</h3>
        <p>${chipPrazo(prazo)}</p>
        <p class="at-qual-ajuda">${
          G.gestor
            ? `${esc(prazo.corretor_nome || 'O corretor')} ainda não falou com este lead. Se alguém já falou, registre:`
            : 'Mensagem enviada por aqui já conta. Se foi de outro jeito, registre:'
        }</p>
        <div class="at-contato-botoes">
          <button type="button" class="at-btn at-btn-linha" data-acao="atContato" data-meio="ligacao">Por ligação</button>
          <button type="button" class="at-btn at-btn-linha" data-acao="atContato" data-meio="whatsapp">Pelo WhatsApp</button>
          <button type="button" class="at-btn at-btn-linha" data-acao="atContato" data-meio="pessoalmente">Pessoalmente</button>
        </div>
      </section>`
    : '';
  alvo.innerHTML = `
    <section class="at-bloco at-perfil">
      ${avatar(c, l, 64)}
      <h2>${esc(l.client_name || 'Lead')}</h2>
      <p>${esc(l.partner_name || canalDe(c, l).rot)}</p>
    </section>
    ${blocoPrazo}
    ${acoes}
    ${qualificacao}
    <section class="at-bloco">
      <h3>Contato</h3>
      ${linha('Telefone', l.client_phone)}${linha('E-mail', l.client_email)}
      ${linha('Etapa no funil', l.stage_name)}${linha('Corretor', l.broker_name)}${linha('Imobiliária', l.real_estate_name)}
    </section>
    ${
      dados.campanha || dados.formulario_nome || dados.anuncio
        ? `<section class="at-bloco"><h3>Origem</h3>
            ${linha('Formulário', dados.formulario_nome)}${linha('Campanha', dados.campanha)}${linha('Conjunto', dados.conjunto)}${linha('Anúncio', dados.anuncio)}
          </section>`
        : ''
    }
    ${
      resp.length
        ? `<section class="at-bloco"><h3>Respostas do formulário</h3>${resp.map(r => linha(r.pergunta, r.resposta)).join('')}</section>`
        : ''
    }`;
}

async function salvarQualificacao() {
  const c = conversaAberta();
  if (!c || c.elia_ativa) return;
  const dados = {};
  document.querySelectorAll('#at-lead [data-qual]').forEach(el => {
    if (el.value.trim() !== (el.dataset.original || '').trim()) dados[el.dataset.qual] = el.value.trim();
  });
  if (!Object.keys(dados).length) {
    G.qualDirty = false;
    desenharLead();
    return;
  }
  try {
    await acaoConversa('a1_atend_qualificacao_manual', {
      p_atendimento: c.id,
      p_versao: G.qualVersao,
      p_dados: dados
    });
    G.qualDirty = false;
    await atualizar();
    aviso('Dados de qualificação salvos.', 'ok');
  } catch (error) {
    aviso(error.message || 'Não foi possível salvar os dados.', 'erro');
  }
}

export let alvoVinculo = null;

async function abrirVinculo() {
  if (G.qualDirty) return aviso('Salve ou cancele os dados de qualificação antes de vincular.', 'erro');
  const conversa = conversaAberta();
  const dialog = /** @type {HTMLDialogElement} */ ($('at-vincular'));
  if (!conversa || dialog.open) return;
  alvoVinculo = conversa;
  const select = /** @type {HTMLSelectElement} */ ($('at-escolher-corretor'));
  const erro = $('at-vincular-erro');
  const confirmar = /** @type {HTMLButtonElement} */ (dialog.querySelector('[value="vincular"]'));
  confirmar.disabled = true;
  select.innerHTML = '';
  erro.textContent = 'Carregando corretores…';
  dialog.showModal();
  try {
    const corretores = await acaoConversa('a1_atend_corretores', {});
    if (alvoVinculo !== conversa || !dialog.open) return;
    select.append(new Option('Escolha como vincular', ''));
    const roleta = new Option(
      G.proximo ? `Fila de distribuição · ${G.proximo}` : 'Fila de distribuição · sem corretores',
      'roleta'
    );
    roleta.disabled = !G.proximo;
    select.append(roleta);
    for (const corretor of corretores) select.append(new Option(corretor.name, corretor.id));
    erro.textContent = '';
    confirmar.disabled = false;
  } catch (error) {
    erro.textContent = error.message;
  }
}

export async function acaoConversa(nome, dados) {
  const resposta = await fetch(A1.rpc(nome), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify(dados)
  });
  if (!resposta.ok) throw Error(await motivo(resposta));
  const corpo = await resposta.text();
  return corpo ? JSON.parse(corpo) : null;
}

async function trocarElia(elemento) {
  const conversa = conversaAberta();
  if (!conversa || elemento.disabled) return;
  if (G.qualDirty)
    return aviso('Salve ou cancele os dados de qualificação antes de transferir o atendimento.', 'erro');
  const ativa = !conversa.elia_ativa;
  if (
    ativa &&
    conversa.status === 'distribuida' &&
    !window.confirm('Retirar o corretor e devolver esta conversa à ELIA para qualificação?')
  )
    return;
  elemento.disabled = true;
  try {
    await acaoConversa('a1_atend_elia', {
      p_atendimento: conversa.id,
      p_versao: conversa.versao,
      p_ativa: ativa
    });
    G.modo = ativa ? 'elia' : 'humano';
    await atualizar();
    aviso(ativa ? 'Conversa encaminhada à ELIA.' : 'Conversa retomada pela equipe.', 'ok');
  } catch (error) {
    aviso(error.message, 'erro');
  } finally {
    elemento.disabled = false;
  }
}

async function finalizar(/** @type {'qualificado'|'desqualificado'} */ resultado) {
  const c = conversaAberta();
  if (!c || !G.gestor) return;
  let motivoSel = '';
  let obs = '';
  if (resultado === 'desqualificado') {
    motivoSel = /** @type {HTMLSelectElement|null} */ (document.getElementById('at-motivo'))?.value || '';
    obs = /** @type {HTMLTextAreaElement|null} */ (document.getElementById('at-obs'))?.value.trim() || '';
    if (G.motivos.length && !motivoSel) return aviso('Escolha o motivo da desqualificação.', 'erro');
    if (!motivoSel && !obs) return aviso('Conte por que o lead foi desqualificado.', 'erro');
  }
  document
    .querySelectorAll('#at-lead .at-btn')
    .forEach(b => /** @type {HTMLButtonElement} */ (b.disabled = true));
  try {
    const r = await fetch(A1.rpc('a1_atend_finalizar'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({
        p_atendimento: c.id,
        p_resultado: resultado,
        p_versao: c.versao,
        p_motivo: motivoSel || null,
        p_obs: obs || null
      })
    });
    if (!r.ok) throw new Error(await motivo(r));
    const d = await r.json().catch(() => ({}));
    aviso(
      resultado === 'qualificado'
        ? `Lead distribuído para ${d.corretor || 'o corretor da vez'}, na etapa ${d.etapa || 'Em atendimento'}.`
        : 'Lead desqualificado e movido para Perdido.',
      'ok'
    );
    G.desqualificando = false;
    await atualizar();
    G.msgs = await lerMensagens(c.id);
    desenharMensagens(true);
  } catch (e) {
    aviso(/** @type {Error} */ (e).message, 'erro');
    desenharLead();
  }
}
