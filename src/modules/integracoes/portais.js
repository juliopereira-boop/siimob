// @ts-check
// ─── ZAP, VivaReal e OLX (Configurações › Integrações) ───────────────────────
//
// O Grupo OLX avisa um endereço a cada lead dos três portais. A empresa ativa
// aqui, copia o endereço dela e cola no Canal Pro (o painel do anunciante). O
// código no fim do endereço é o que diz de quem é o lead: quem tem o endereço
// consegue criar lead nesta empresa, e só isso. Por isso dá para trocar.
//
// Faz parte do módulo de Leads: sem a licença o cartão não entra no DOM. Quem
// barra de verdade é o banco (a1_portais_*: gestor e licença).
import { A1, A1_URL } from '../../shared/api/config.js';
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { funisDeLeads } from './meta.js';

acoes({
  portaisAtivar: () => salvar(true),
  portaisInativar: () => {
    if (
      confirm(
        'Inativar os portais?\n\nOs leads que chegarem ficam guardados aqui e entram no funil quando você ativar de novo (até 30 dias).'
      )
    )
      salvar(false);
  },
  portaisSalvarFunis: () => salvar(true, 'Funis salvos.'),
  portaisCopiar: () => copiar(),
  portaisTrocar: () => trocar(),
  portaisAtualizar: () => portaisCarregar(),
  portaisReprocessar: () => reprocessar()
});

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));

const ERROS = /** @type {Record<string,string>} */ ({
  sem_permissao: 'Só o gestor da empresa mexe nas integrações.',
  modulo_desabilitado: 'O módulo de Leads não está ligado para esta empresa.',
  funil_invalido: 'Este funil não existe mais. Atualize a tela e escolha de novo.',
  integracao_inativa: 'Ative a integração antes de tentar de novo.',
  nao_configurado: 'Ative a integração primeiro.'
});
async function rpc(/** @type {string} */ fn, params = {}) {
  /** @type {Response} */
  let r;
  try {
    r = await fetch(A1.rpc(fn), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new Error('Não foi possível falar com o servidor agora. Confira a internet e tente de novo.');
  }
  const b = await r.json().catch(() => null);
  if (!r.ok) throw new Error(ERROS[b && b.message] || 'Não foi possível concluir agora. Tente de novo.');
  return b;
}

const quando = (/** @type {string|null} */ iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';

const SITUACAO = /** @type {Record<string,{rotulo:string, cls:string}>} */ ({
  criado: { rotulo: 'Entrou no funil', cls: 'ok' },
  junto: { rotulo: 'Juntou ao lead que já existia', cls: 'ok' },
  recebido: { rotulo: 'Aguardando', cls: 'espera' },
  guardado: { rotulo: 'Guardado', cls: 'espera' },
  erro: { rotulo: 'Não entrou', cls: 'erro' }
});
const MOTIVO = /** @type {Record<string,string>} */ ({
  integracao_inativa: 'chegou com a integração inativa',
  sem_anuncio: 'o anúncio está sem código no portal',
  sem_modulo_leads: 'o módulo de Leads não está ligado',
  sem_etapa: 'o funil não tem etapas',
  empresa_inativa: 'a conta está suspensa',
  falha_interna: 'falha ao gravar, tente de novo'
});
const CANAL = /** @type {Record<string,string>} */ ({
  CLICK_SCHEDULE: 'agendamento',
  CLICK_WHATSAPP: 'clicou no WhatsApp',
  CONTACT_CHAT: 'chat',
  CONTACT_FORM: 'formulário',
  LEAD_FINANCING: 'simulação de financiamento',
  PHONE_VIEW: 'viu o telefone',
  VISIT_REQUEST: 'pediu visita',
  MCMV: 'simulação Minha Casa Minha Vida'
});
const do_ = (/** @type {Record<string,any>} */ mapa, /** @type {string} */ k) =>
  Object.prototype.hasOwnProperty.call(mapa, k) ? mapa[k] : null;

const LOGO =
  '<svg class="mi-logo" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#6b4fbb"/><path d="M24 11 11 22.5h3.6V36h6.9v-8h5v8h6.9V22.5H37z" fill="#fff"/></svg>';

/** @type {any} */
let estado = null;

/** Põe o cartão em Integrações. Chamar só com a licença de Leads confirmada. */
export function portaisMontar() {
  const vista = document.getElementById('cfg-view-integracoes');
  if (!vista || document.getElementById('portais-card')) return;
  const box = document.createElement('div');
  box.id = 'portais-card';
  box.className = 'mi-cartao mi-portais';
  box.innerHTML = `
    <div class="mi-topo">
      ${LOGO}
      <div class="mi-nome"><b>ZAP, VivaReal e OLX</b><small>Leads dos anúncios do Grupo OLX (Canal Pro)</small></div>
      <span id="portais-selo" class="mi-selo mi-selo-off" role="status" hidden><i aria-hidden="true"></i><span></span></span>
    </div>
    <div id="portais-corpo"><p class="mi-resumo">Carregando…</p></div>
    <p id="portais-aviso" class="mi-aviso" role="status" hidden></p>`;
  $('meta-config').after(box);
  if (vista.style.display !== 'none') portaisCarregar();
}

function aviso(msg = '', ok = false) {
  const el = $('portais-aviso');
  el.hidden = !msg;
  el.textContent = msg;
  el.classList.toggle('mi-aviso-ok', ok);
}

function selo() {
  const el = $('portais-selo');
  const [cls, txt] = !estado?.configurado
    ? ['off', 'Não conectado']
    : !estado.ativo
      ? ['inativa', 'Inativa']
      : estado.ultimo_em
        ? ['ok', 'Recebendo']
        : ['off', 'Aguardando o primeiro lead'];
  el.hidden = false;
  el.className = `mi-selo mi-selo-${cls}`;
  /** @type {HTMLElement} */ (el.querySelector('span')).textContent = txt;
}

const endereco = () => `${A1_URL}/functions/v1/portais-leads/${estado.codigo}`;

/** @param {string} id @param {string} rotulo @param {string|null} atual @param {{chave:string, rotulo:string, inicio:string}[]} funis */
function campoFunil(id, rotulo, atual, funis) {
  return `<label class="mi-campo" for="${id}"><span>${esc(rotulo)}</span><select id="${id}" class="mi-funil">
    <option value="">${esc(funis[0] ? `Padrão: ${funis[0].rotulo}` : 'Funil padrão')}</option>
    ${funis.map(f => `<option value="${esc(f.chave)}"${f.chave === atual ? ' selected' : ''}>${esc(f.rotulo)} · entra em ${esc(f.inicio)}</option>`).join('')}
  </select></label>`;
}

function listaHTML(/** @type {any[]} */ leads) {
  if (!leads.length)
    return '<p class="mi-msg">Nenhum lead chegou ainda. Depois de colar o endereço no Canal Pro, o próximo contato de um anúncio aparece aqui em segundos.</p>';
  return leads
    .map(l => {
      const s = do_(SITUACAO, l.status) || { rotulo: l.status, cls: 'off' };
      const motivo = l.detalhe ? do_(MOTIVO, l.detalhe) || l.detalhe : '';
      const linha = [l.anuncio ? `Anúncio ${l.anuncio}` : '', do_(CANAL, l.tipo) || '', l.etapa || '']
        .filter(Boolean)
        .join(' · ');
      return `<div class="mi-lead">
        <span class="mi-lead-q">${esc(quando(l.quando))}</span>
        <span class="mi-lead-n"><b>${esc(l.nome || 'Sem nome')}</b><small>${esc(linha)}</small></span>
        <span class="mi-lead-s mi-lead-${s.cls}" title="${esc(motivo)}">${esc(s.rotulo)}${motivo ? ` · ${esc(motivo)}` : ''}</span>
      </div>`;
    })
    .join('');
}

function pintar(/** @type {any[]} */ leads, /** @type {any[]} */ funis) {
  selo();
  if (!estado.configurado) {
    $('portais-corpo').innerHTML =
      `<p class="mi-resumo">O contato feito em um anúncio seu no ZAP, no VivaReal ou na OLX entra sozinho no módulo de Leads, na etapa de início do funil. Ative para gerar o endereço da empresa e cole no Canal Pro.</p>
      <div class="mi-acoes"><button type="button" class="btn btn-primary" data-acao="portaisAtivar">Ativar e gerar o endereço</button></div>`;
    return;
  }
  const n = Number(estado.pendentes) || 0;
  $('portais-corpo').innerHTML = `
    ${estado.ativo ? '' : '<p class="mi-faixa">Integração inativa: os leads que chegarem ficam guardados e entram no funil quando você ativar de novo (até 30 dias).</p>'}
    <section class="mi-bloco">
      <div class="mi-bloco-cab"><div><h3>Endereço da empresa</h3><p>Um endereço só, para os três portais. Quem tiver este endereço consegue mandar lead para a empresa: não publique.</p></div></div>
      <div class="mi-endereco">
        <input id="portais-url" type="text" readonly value="${esc(endereco())}" aria-label="Endereço para o Canal Pro">
        <button id="portais-copiar" type="button" class="btn btn-primary" data-acao="portaisCopiar">Copiar</button>
      </div>
      <ol class="mi-passos">
        <li>Entre no Canal Pro com o usuário administrador da conta.</li>
        <li>Abra <b>Integrações</b>, aba <b>Leads</b>, e em <b>Receber leads no CRM</b> clique em Configurar.</li>
        <li>No nome do CRM escreva <b>SIIMOB</b>, cole o endereço e salve.</li>
        <li>Confira se cada anúncio tem o <b>código do imóvel</b> preenchido: é ele que diz ao corretor de qual imóvel o cliente fala.</li>
      </ol>
    </section>
    <section class="mi-bloco">
      <div class="mi-bloco-cab"><div><h3>Funil de destino</h3><p>O lead entra na etapa de início, sem corretor. A mesma pessoa interessada em outro anúncio dentro de 30 dias não vira lead novo: o interesse vai para o histórico do lead aberto.</p></div></div>
      <div class="mi-funis">
        ${campoFunil('portais-venda', 'Anúncios de venda e simulações', estado.funil_venda, funis)}
        ${campoFunil('portais-aluguel', 'Anúncios de aluguel', estado.funil_aluguel, funis)}
        ${estado.ativo ? '<button type="button" class="btn btn-ghost" data-acao="portaisSalvarFunis">Salvar funis</button>' : ''}
      </div>
    </section>
    <section class="mi-bloco">
      <div class="mi-bloco-cab">
        <div><h3>Últimos leads recebidos</h3></div>
        <div class="mi-acoes">
          <button type="button" class="btn btn-ghost btn-sm" data-acao="portaisAtualizar">Atualizar</button>
          ${estado.ativo && n ? `<button type="button" class="btn btn-ghost btn-sm" data-acao="portaisReprocessar">Tentar de novo ${n === 1 ? 'o que não entrou' : `os ${n} que não entraram`}</button>` : ''}
        </div>
      </div>
      <div id="portais-leads" class="mi-leads">${listaHTML(leads)}</div>
    </section>
    <div class="mi-acoes mi-portais-fim">
      ${
        estado.ativo
          ? '<button type="button" class="btn btn-ghost btn-sm" data-acao="portaisInativar">Inativar</button>'
          : '<button type="button" class="btn btn-primary btn-sm" data-acao="portaisAtivar">Ativar de novo</button>'
      }
      <button type="button" class="btn btn-ghost btn-sm mi-perigo" data-acao="portaisTrocar">Trocar o endereço</button>
    </div>`;
}

/** Busca o estado e desenha. Com `novo`, usa o que a ação acabou de devolver. */
export async function portaisCarregar(/** @type {any} */ novo = null) {
  if (!document.getElementById('portais-card')) return;
  if (!novo) aviso();
  try {
    estado = novo || (await rpc('a1_portais_config'));
    const [leads, funis] = estado.configurado
      ? await Promise.all([rpc('a1_portais_lista'), funisDeLeads()])
      : [[], []];
    pintar(Array.isArray(leads) ? leads : [], funis);
  } catch (e) {
    if (!estado)
      $('portais-corpo').innerHTML =
        '<div class="mi-acoes mi-portais-fim"><button type="button" class="btn btn-ghost" data-acao="portaisAtualizar">Tentar novamente</button></div>';
    aviso(/** @type {Error} */ (e).message);
  }
}

let ocupado = false;
/** Uma ação por vez, com o erro na tela. */
async function fazer(/** @type {() => Promise<void>} */ fn) {
  if (ocupado) return;
  ocupado = true;
  aviso();
  try {
    await fn();
  } catch (e) {
    aviso(/** @type {Error} */ (e).message);
  } finally {
    ocupado = false;
  }
}

function salvar(/** @type {boolean} */ ativo, msg = '') {
  const v = (/** @type {string} */ id, /** @type {string|null|undefined} */ senao) => {
    const el = /** @type {HTMLSelectElement|null} */ (document.getElementById(id));
    return (el ? el.value : senao) || null;
  };
  return fazer(async () => {
    const r = await rpc('a1_portais_salvar', {
      p_ativo: ativo,
      p_funil_venda: v('portais-venda', estado?.funil_venda),
      p_funil_aluguel: v('portais-aluguel', estado?.funil_aluguel)
    });
    await portaisCarregar(r);
    if (msg) aviso(msg, true);
  });
}

function trocar() {
  if (
    !confirm(
      'Trocar o endereço?\n\nO endereço atual para de funcionar na hora. Até você colar o novo no Canal Pro, os leads dos portais não chegam ao SIIMOB.'
    )
  )
    return;
  return fazer(async () => {
    await portaisCarregar(await rpc('a1_portais_trocar_endereco'));
    aviso('Endereço novo gerado. Copie e troque no Canal Pro.', true);
  });
}

function reprocessar() {
  return fazer(async () => {
    const r = await rpc('a1_portais_reprocessar');
    await portaisCarregar();
    const falhou = Number(r?.falharam) || 0;
    aviso(
      falhou
        ? `${Number(r?.entraram) || 0} entraram e ${falhou} não. O motivo está em cada linha.`
        : 'Tudo o que estava guardado entrou no funil.',
      !falhou
    );
  });
}

async function copiar() {
  const campo = /** @type {HTMLInputElement} */ ($('portais-url'));
  let ok = false;
  try {
    await navigator.clipboard.writeText(campo.value);
    ok = true;
  } catch {
    campo.select();
  }
  aviso(ok ? 'Endereço copiado.' : 'Endereço selecionado: copie com Ctrl+C.', true);
}
