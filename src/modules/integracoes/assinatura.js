// @ts-check
// ─── Assinatura eletrônica (Configurações › Integrações) ─────────────────────
//
// A empresa conecta a conta que já tem na Clicksign, na DocuSign ou na ZapSign,
// uma ou mais. Clicksign e ZapSign: o gestor cola a chave, que vai direto para o
// cofre e não volta para a tela. DocuSign: autoriza na página dela.
//
// Entra no DOM só com a licença do Comercial ou da Locação. Quem barra de
// verdade é o banco (a1_assinatura_*: gestor e licença).
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { PROVEDOR, funcao, rpc } from '../assinatura/api.js';

const COMO = /** @type {Record<string,string>} */ ({
  clicksign: `<ol class="mi-passos">
      <li>Na Clicksign, abra <b>Configurações</b> e depois <b>API</b>.</li>
      <li>Clique em <b>Gerar Access Token</b>, dê o nome SIIMOB e copie.</li>
      <li>Na mesma página, associe o e-mail do responsável e salve. Sem isso os envios são recusados.</li>
    </ol>`,
  zapsign: `<ol class="mi-passos">
      <li>Na ZapSign, abra <b>Configurações</b>, <b>Integrações</b> e <b>API ZapSign</b>.</li>
      <li>Copie o token da conta. O plano precisa incluir envio pela API.</li>
    </ol>`
});
const PROBLEMA = /** @type {Record<string,string>} */ ({
  credencial_recusada: 'O provedor parou de aceitar o acesso. Conecte de novo para voltar a enviar.',
  plano_sem_api:
    'O plano desta conta não inclui envio pela API. Ajuste o plano no provedor e conecte de novo.'
});

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
/** @type {{contas:any[], docusign:boolean}|null} */
let estado = null;
/** provedor com o formulário da chave aberto */
let abrindo = '';
let ocupado = false;

acoes({
  assCtAbrir: el => {
    abrindo = el.dataset.p || '';
    pintar();
    document.getElementById('asc-chave')?.focus();
  },
  assCtFechar: () => {
    abrindo = '';
    pintar();
  },
  assCtConectar: () => conectar(),
  assCtDocusign: () =>
    fazer(async () => {
      const { url } = await funcao('docusign_iniciar');
      const u = new URL(url);
      if (!/^account(-d)?\.docusign\.com$/.test(u.host) || u.protocol !== 'https:')
        throw new Error('Endereço da DocuSign inesperado.');
      location.assign(u.href);
    }),
  assCtPadrao: el =>
    fazer(async () => {
      await rpc('a1_assinatura_definir_padrao', { p_provedor: el.dataset.p });
      await assinaturaCartaoCarregar();
    }),
  assCtDesligar: el => desligar(el.dataset.p || ''),
  assCtAtualizar: () => assinaturaCartaoCarregar()
});

const LOGO =
  '<svg class="mi-logo" width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="#1f2f6b"/><path d="M12 34c6-1 9-16 14-16 4 0-2 12 2 12 3 0 3-5 8-5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 38h24" stroke="#8ea2e8" stroke-width="2" stroke-linecap="round"/></svg>';

/** Põe o cartão em Integrações. Chamar só com a licença confirmada. */
export function assinaturaCartaoMontar() {
  const vista = document.getElementById('cfg-view-integracoes');
  if (!vista || document.getElementById('ass-card')) return;
  const box = document.createElement('div');
  box.id = 'ass-card';
  box.className = 'mi-cartao mi-portais mi-assinatura';
  box.innerHTML = `
    <div class="mi-topo">
      ${LOGO}
      <div class="mi-nome"><b>Assinatura eletrônica</b><small>Clicksign, DocuSign e ZapSign</small></div>
      <span id="asc-selo" class="mi-selo mi-selo-off" role="status" hidden><i aria-hidden="true"></i><span></span></span>
    </div>
    <div id="asc-corpo"><p class="mi-resumo">Carregando…</p></div>
    <p id="asc-aviso" class="mi-aviso" role="status" hidden></p>`;
  (document.getElementById('portais-card') || $('meta-config')).after(box);
  if (vista.style.display !== 'none') assinaturaCartaoCarregar();
}

function aviso(msg = '', ok = false) {
  const el = $('asc-aviso');
  el.hidden = !msg;
  el.textContent = msg;
  el.classList.toggle('mi-aviso-ok', ok);
}

function formulario(/** @type {string} */ p) {
  return `<div class="asc-form">
    ${COMO[p]}
    <div class="mi-form">
      <label class="mi-campo"><span>Chave da ${esc(PROVEDOR[p])}</span><input id="asc-chave" type="password" autocomplete="off" spellcheck="false" maxlength="300"></label>
      <label class="mi-campo"><span>Ambiente</span><select id="asc-amb"><option value="producao">Produção</option><option value="teste">Teste (sem valor legal)</option></select></label>
    </div>
    <div class="mi-acoes">
      <button type="button" class="btn btn-primary" data-acao="assCtConectar">Conectar</button>
      <button type="button" class="btn btn-ghost" data-acao="assCtFechar">Voltar</button>
    </div>
  </div>`;
}
function linha(/** @type {string} */ p) {
  const c = (estado?.contas || []).find(x => x.provedor === p);
  const b = (/** @type {string} */ acao, /** @type {string} */ rotulo, cls = 'btn-ghost') =>
    `<button type="button" class="btn ${cls} btn-sm" data-acao="${acao}" data-p="${p}">${rotulo}</button>`;
  const conectar =
    p === 'docusign'
      ? b('assCtDocusign', c ? 'Entrar de novo' : 'Entrar na DocuSign', c ? 'btn-ghost' : 'btn-primary')
      : b('assCtAbrir', c ? 'Trocar a chave' : 'Conectar', c ? 'btn-ghost' : 'btn-primary');
  const livre = p !== 'docusign' || estado?.docusign;
  const texto = c
    ? [c.conta, c.ambiente === 'teste' ? 'ambiente de teste' : '', c.padrao ? 'usada como padrão' : '']
        .filter(Boolean)
        .join(', ')
    : livre
      ? 'Não conectada'
      : 'Ainda não liberada no SIIMOB';
  return `<section class="mi-bloco" data-prov="${p}">
    <div class="mi-bloco-cab">
      <div><h3>${esc(PROVEDOR[p])}</h3><p>${esc(texto)}</p></div>
      ${
        abrindo === p
          ? ''
          : `<div class="mi-acoes">
        ${c && !c.padrao ? b('assCtPadrao', 'Usar como padrão') : ''}
        ${livre ? conectar : ''}
        ${c ? b('assCtDesligar', 'Desconectar', 'btn-ghost mi-perigo') : ''}
      </div>`
      }
    </div>
    ${c?.problema ? `<p class="mi-faixa">${esc(PROBLEMA[c.problema] || 'A conta está com problema. Conecte de novo.')}</p>` : ''}
    ${abrindo === p ? formulario(p) : ''}
  </section>`;
}
function pintar() {
  if (!estado) return;
  const n = estado.contas.length;
  const ruim = estado.contas.some(c => c.problema);
  const s = $('asc-selo');
  s.hidden = false;
  s.className = `mi-selo mi-selo-${ruim ? 'inativa' : n ? 'ok' : 'off'}`;
  /** @type {HTMLElement} */ (s.querySelector('span')).textContent = ruim
    ? 'Precisa de atenção'
    : n
      ? 'Conectado'
      : 'Não conectado';
  $('asc-corpo').innerHTML = `
    <p class="mi-resumo">Conecte a conta que a empresa já tem. O contrato do Comercial e da Locação sai daqui direto para o e-mail de quem assina, e fica marcado como assinado quando todos assinarem. A cobrança por documento é do provedor, na conta de vocês.</p>
    ${Object.keys(PROVEDOR).map(linha).join('')}`;
}

export async function assinaturaCartaoCarregar() {
  if (!document.getElementById('ass-card')) return;
  aviso();
  try {
    // A função diz se a DocuSign está liberada; se ela não responder, as contas
    // vêm do banco e o resto do cartão funciona.
    estado = await funcao('estado').catch(async () => ({
      contas: await rpc('a1_assinatura_contas'),
      docusign: false
    }));
    pintar();
  } catch (e) {
    $('asc-corpo').innerHTML =
      '<div class="mi-acoes mi-portais-fim"><button type="button" class="btn btn-ghost" data-acao="assCtAtualizar">Tentar novamente</button></div>';
    aviso(/** @type {Error} */ (e).message);
  }
}

/** Uma ação por vez, com o erro na tela. */
async function fazer(/** @type {() => Promise<void>} */ fn) {
  if (ocupado) return;
  ocupado = true;
  aviso();
  const bs = /** @type {NodeListOf<HTMLButtonElement>} */ ($('ass-card').querySelectorAll('button'));
  bs.forEach(b => (b.disabled = true));
  try {
    await fn();
  } catch (e) {
    aviso(/** @type {Error} */ (e).message);
  } finally {
    ocupado = false;
    bs.forEach(b => (b.disabled = false));
  }
}

function conectar() {
  const token = /** @type {HTMLInputElement} */ ($('asc-chave')).value.trim();
  const ambiente = /** @type {HTMLSelectElement} */ ($('asc-amb')).value;
  const p = abrindo;
  if (token.length < 16) return aviso('Cole a chave inteira, como o provedor mostra.');
  return fazer(async () => {
    await funcao('conectar', { provedor: p, token, ambiente });
    abrindo = '';
    await assinaturaCartaoCarregar();
    aviso(`${PROVEDOR[p]} conectada.`, true);
  });
}
function desligar(/** @type {string} */ p) {
  const c = (estado?.contas || []).find(x => x.provedor === p);
  const n = Number(c?.abertas) || 0;
  if (
    !confirm(
      `Desconectar a ${PROVEDOR[p]}?\n\n${
        n
          ? `${n === 1 ? 'Há 1 documento' : `Há ${n} documentos`} aguardando assinatura por esta conta. O SIIMOB deixa de acompanhar, mas as pessoas continuam podendo assinar no provedor.`
          : 'Nenhum documento está aguardando assinatura por esta conta.'
      }`
    )
  )
    return;
  return fazer(async () => {
    await funcao('desconectar', { provedor: p });
    await assinaturaCartaoCarregar();
    aviso(`${PROVEDOR[p]} desconectada.`, true);
  });
}
