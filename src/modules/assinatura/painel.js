// @ts-check
// ─── Assinatura eletrônica: envio e andamento ────────────────────────────────
//
// Usado pelo Comercial (contrato da venda) e pela Locação (contrato e termo).
// Cada tela diz de que documento se trata; daqui saem o andamento em HTML e a
// janela de envio. Sem conta conectada nada disto aparece.
import { A1 } from '../../shared/api/config.js';
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { PAPEL, PROVEDOR, funcao, rpc } from './api.js';

/** @typedef {{nome:string, email:string, papel:string, linha?:string}} Pessoa */

const SITUACAO = /** @type {Record<string,{rotulo:string, cls:string}>} */ ({
  preparando: { rotulo: 'Enviando', cls: 'espera' },
  enviada: { rotulo: 'Aguardando assinaturas', cls: 'espera' },
  assinada: { rotulo: 'Assinado por todos', cls: 'ok' },
  recusada: { rotulo: 'Recusado', cls: 'erro' },
  cancelada: { rotulo: 'Cancelado', cls: 'fim' },
  expirada: { rotulo: 'Prazo vencido', cls: 'erro' },
  incompleta: { rotulo: 'Encerrado sem todas as assinaturas', cls: 'erro' },
  erro: { rotulo: 'Não foi enviado', cls: 'erro' }
});
const dataHora = (/** @type {string|null} */ iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : '';
const dia = (/** @type {string} */ iso) => String(iso).slice(0, 10).split('-').reverse().join('/');

export const aberta = (/** @type {any} */ a) => a.situacao === 'preparando' || a.situacao === 'enviada';

/** Contas que a pessoa pode usar. Falhou ou não tem: lista vazia, tela igual. */
export async function assinaturaOpcoes() {
  const r = await rpc('a1_assinatura_opcoes').catch(() => []);
  return Array.isArray(r) ? r : [];
}
/** @param {'comercial'|'locacao'} origem @param {string[]} ids */
export async function assinaturaLista(origem, ids) {
  if (!ids.length) return [];
  const r = await rpc('a1_assinaturas_lista', { p_origem: origem, p_contratos: ids }).catch(() => []);
  return Array.isArray(r) ? r : [];
}

// ─── Andamento ──────────────────────────────────────────────────────────────
/** Quem está na tela diz o que fazer depois de cada ação. @type {(() => Promise<void>)|null} */
let depois = null;
export const assinaturaAoMudar = (/** @type {() => Promise<void>} */ fn) => {
  depois = fn;
};

function pessoaHTML(/** @type {any} */ p, /** @type {any} */ a) {
  const s =
    p.situacao === 'assinou'
      ? `<span class="ass-p ass-ok">Assinou${p.assinou_em ? ` em ${esc(dataHora(p.assinou_em))}` : ''}</span>`
      : p.situacao === 'recusou'
        ? '<span class="ass-p ass-erro">Recusou</span>'
        : `<span class="ass-p">${a.situacao === 'enviada' ? 'Ainda não assinou' : 'Não assinou'}</span>`;
  return `<li>
    <span class="ass-nome"><b>${esc(p.nome)}</b><small>${esc(PAPEL[p.papel] || '')}, ${esc(p.email)}</small></span>
    ${s}
    ${p.link ? `<button type="button" class="ass-link" data-acao="assCopiar" data-link="${esc(p.link)}">Copiar link</button>` : ''}
  </li>`;
}
function motivoHTML(/** @type {any} */ a) {
  if (a.situacao === 'incompleta')
    return 'O provedor encerrou o documento antes de todos assinarem. O contrato não foi marcado como assinado.';
  if (a.motivo === 'cancelada_so_aqui')
    return 'Cancelado só no SIIMOB: a conta não respondia. Cancele também no site do provedor.';
  if (a.motivo === 'envio_interrompido') return 'O envio foi interrompido antes de chegar ao provedor.';
  if (a.situacao === 'recusada') return a.motivo ? `Motivo: ${a.motivo}` : '';
  if (a.situacao === 'assinada' && !a.arquivo_assinado)
    return 'O PDF assinado ainda não ficou pronto no provedor. Ele entra aqui sozinho.';
  return '';
}

/** O andamento de um pedido. @param {any} a */
export function assinaturaHTML(a) {
  const s = SITUACAO[a.situacao] || { rotulo: a.situacao, cls: 'fim' };
  const n = a.pessoas.filter((/** @type {any} */ p) => p.situacao === 'assinou').length;
  const motivo = motivoHTML(a);
  const quando = aberta(a)
    ? `prazo até ${dia(a.prazo)}`
    : a.concluido_em
      ? dataHora(a.concluido_em)
      : dataHora(a.criado_em);
  const b = (/** @type {string} */ acao, /** @type {string} */ rotulo, cls = '') =>
    `<button type="button" class="ass-btn ${cls}" data-acao="${acao}" data-id="${esc(a.id)}">${rotulo}</button>`;
  return `<div class="ass" data-ass="${esc(a.id)}">
    <div class="ass-cab">
      <span class="ass-selo ass-${s.cls}">${esc(s.rotulo)}</span>
      <span class="ass-info">${esc(PROVEDOR[a.provedor] || a.provedor)}, ${esc(quando)}${
        a.situacao === 'enviada' ? `. ${n} de ${a.pessoas.length} assinaram` : ''
      }</span>
    </div>
    ${motivo ? `<p class="ass-motivo">${esc(motivo)}</p>` : ''}
    <ul class="ass-pessoas">${a.pessoas.map((/** @type {any} */ p) => pessoaHTML(p, a)).join('')}</ul>
    <div class="ass-acoes">
      ${a.arquivo_assinado ? `<button type="button" class="ass-btn ass-forte" data-acao="assAbrir" data-caminho="${esc(a.arquivo_assinado)}">Abrir assinado</button>` : ''}
      ${
        a.situacao === 'enviada' && a.pode_mexer
          ? b('assAtualizar', 'Atualizar') +
            b('assLembrar', 'Lembrar por e-mail') +
            b('assCancelar', 'Cancelar', 'ass-perigo')
          : ''
      }
    </div>
    <p class="ass-aviso" role="status" hidden></p>
  </div>`;
}

/** @param {HTMLElement} el @param {string} msg @param {boolean} [ok] */
function avisar(el, msg, ok = false) {
  const p = /** @type {HTMLElement|null} */ (el.closest('.ass')?.querySelector('.ass-aviso') || null);
  if (!p) return;
  p.hidden = false;
  p.textContent = msg;
  p.classList.toggle('ass-ok', ok);
}
async function agir(/** @type {HTMLElement} */ el, /** @type {() => Promise<string>} */ fn) {
  const bs = /** @type {HTMLButtonElement[]} */ ([...(el.closest('.ass')?.querySelectorAll('button') || [])]);
  if (bs.some(b => b.disabled)) return;
  const id = el.dataset.id || '';
  bs.forEach(b => (b.disabled = true));
  try {
    const msg = await fn();
    if (depois) await depois();
    const novo = /** @type {HTMLElement|null} */ (
      document.querySelector(`.ass[data-ass="${CSS.escape(id)}"] .ass-aviso`)
    );
    if (novo && msg) avisar(novo, msg, true);
  } catch (e) {
    avisar(el, /** @type {Error} */ (e).message);
  } finally {
    bs.forEach(b => (b.disabled = false));
  }
}

/** Conta de teste envia de verdade, mas não vale: a pessoa precisa saber antes. */
function avisarTeste() {
  const p = /** @type {HTMLSelectElement} */ (document.getElementById('ass-prov')).value;
  /** @type {HTMLElement} */ (document.getElementById('ass-teste')).hidden =
    pedido?.opcoes.find((/** @type {any} */ o) => o.provedor === p)?.ambiente !== 'teste';
}

acoes({
  assProvedor: () => avisarTeste(),
  assAtualizar: el =>
    agir(el, async () => {
      const r = await funcao('conferir', { id: el.dataset.id });
      return r.recente ? 'Conferido há pouco. As novidades chegam sozinhas.' : 'Andamento atualizado.';
    }),
  assLembrar: el =>
    agir(el, async () => {
      await funcao('lembrar', { id: el.dataset.id });
      return 'Lembrete enviado a quem falta assinar.';
    }),
  assCancelar: el => {
    if (
      !confirm(
        'Cancelar a assinatura?\n\nOs links param de funcionar e quem já assinou precisará assinar de novo.'
      )
    )
      return;
    return agir(el, async () => {
      const r = await funcao('cancelar', { id: el.dataset.id });
      return r.situacao === 'assinada' ? 'Não deu para cancelar: todos já tinham assinado.' : '';
    });
  },
  assCopiar: async el => {
    try {
      await navigator.clipboard.writeText(el.dataset.link || '');
      avisar(el, 'Link copiado. Ele abre a assinatura desta pessoa: mande só para ela.', true);
    } catch {
      avisar(el, 'O navegador não deixou copiar.');
    }
  },
  assAbrir: async el => {
    const url = await A1.storageSignedUrl('case-documents', el.dataset.caminho, 60);
    if (url) window.open(url, '_blank', 'noopener');
    else avisar(el, 'Não foi possível abrir o arquivo.');
  },
  assFechar: () => janela()?.close(),
  assMais: () => {
    pessoas = lerPessoas();
    pessoas.push({ nome: '', email: '', papel: 'parte' });
    pintarPessoas(pessoas.length - 1);
  },
  assMenos: el => {
    pessoas = lerPessoas();
    pessoas.splice(Number(el.dataset.n), 1);
    pintarPessoas();
  },
  assEnviar: () => enviar()
});

// ─── Janela de envio ────────────────────────────────────────────────────────
/** @type {Pessoa[]} */
let pessoas = [];
/** @type {any} */
let pedido = null;
const janela = () => /** @type {HTMLDialogElement|null} */ (document.getElementById('ass-janela'));
const val = (/** @type {string} */ id) =>
  /** @type {HTMLInputElement} */ (document.getElementById(id)).value.trim();

/** @returns {Pessoa[]} */
function lerPessoas() {
  return [...document.querySelectorAll('#ass-lista .ass-linha')].map((l, i) => ({
    ...pessoas[i],
    nome: /** @type {HTMLInputElement} */ (l.querySelector('[data-c=nome]')).value.trim(),
    email: /** @type {HTMLInputElement} */ (l.querySelector('[data-c=email]')).value.trim(),
    papel: /** @type {HTMLSelectElement} */ (l.querySelector('[data-c=papel]')).value
  }));
}
function pintarPessoas(foco = -1) {
  /** @type {HTMLElement} */ (document.getElementById('ass-lista')).innerHTML = pessoas
    .map(
      (p, i) => `<div class="ass-linha">
      <input data-c="nome" value="${esc(p.nome)}" placeholder="Nome e sobrenome" aria-label="Nome da pessoa ${i + 1}" maxlength="100" autocomplete="off">
      <input data-c="email" type="email" value="${esc(p.email)}" placeholder="E-mail" aria-label="E-mail da pessoa ${i + 1}" maxlength="100" autocomplete="off">
      <select data-c="papel" aria-label="Papel da pessoa ${i + 1}">${Object.entries(PAPEL)
        .map(([k, r]) => `<option value="${k}"${k === p.papel ? ' selected' : ''}>${r}</option>`)
        .join('')}</select>
      <button type="button" class="ass-tira" data-acao="assMenos" data-n="${i}" aria-label="Tirar a pessoa ${i + 1}"${pessoas.length === 1 ? ' disabled' : ''}>×</button>
    </div>`
    )
    .join('');
  if (foco >= 0)
    /** @type {HTMLElement|null} */ (
      document.querySelector(`#ass-lista .ass-linha:nth-child(${foco + 1}) input`)
    )?.focus();
  const b = document.getElementById('ass-ok');
  if (b)
    b.textContent = pessoas.length === 1 ? 'Enviar para 1 pessoa' : `Enviar para ${pessoas.length} pessoas`;
}

/**
 * @param {{origem:'comercial'|'locacao', contratoId:string, documento?:string, titulo:string,
 *   opcoes:any[], pessoas:Pessoa[], arquivo?:(p:Pessoa[]) => Promise<string>, aoEnviar:(msg:string) => void}} d
 *   arquivo: gera e guarda o PDF na hora do envio (Locação) e devolve o caminho.
 */
export function assinaturaEnviar(d) {
  pedido = d;
  pessoas = d.pessoas.length ? d.pessoas.map(p => ({ ...p })) : [{ nome: '', email: '', papel: 'parte' }];
  janela()?.remove();
  const j = document.createElement('dialog');
  j.id = 'ass-janela';
  j.className = 'ass-janela';
  j.setAttribute('aria-labelledby', 'ass-titulo-janela');
  j.innerHTML = `
    <h2 id="ass-titulo-janela">Enviar para assinatura</h2>
    <div class="ass-form">
      <label>Nome do documento<input id="ass-titulo" value="${esc(d.titulo)}" maxlength="120"></label>
      <div class="ass-dupla">
        <label>Assinar pela<select id="ass-prov" data-acao-change="assProvedor">${d.opcoes
          .map(
            o =>
              `<option value="${esc(o.provedor)}">${esc(PROVEDOR[o.provedor])}${o.ambiente === 'teste' ? ' (teste)' : ''}</option>`
          )
          .join('')}</select></label>
        <label>Prazo<select id="ass-prazo">
          <option value="7">7 dias</option><option value="15">15 dias</option>
          <option value="30" selected>30 dias</option><option value="60">60 dias</option></select></label>
      </div>
      <fieldset><legend>Quem assina</legend>
        <p class="ass-dica">Cada pessoa recebe o link no próprio e-mail.</p>
        <div id="ass-lista"></div>
        <button type="button" class="ass-btn" data-acao="assMais">Adicionar pessoa</button>
        <label class="ass-marca"><input type="checkbox" id="ass-ordem"> Assinar na ordem desta lista, um de cada vez</label>
      </fieldset>
      <label>Mensagem no e-mail (opcional)<textarea id="ass-msg" rows="2" maxlength="500"></textarea></label>
      <p id="ass-teste" class="ass-dica" hidden>Esta conta está em ambiente de teste: a assinatura não tem valor legal.</p>
      <p id="ass-erro" class="ass-aviso" role="alert" hidden></p>
    </div>
    <div class="ass-pe">
      <button type="button" class="ass-btn" data-acao="assFechar">Voltar</button>
      <button type="button" class="ass-btn ass-forte" id="ass-ok" data-acao="assEnviar">Enviar</button>
    </div>`;
  // Fechar no meio do envio esconderia o resultado.
  j.addEventListener('cancel', ev => {
    if (/** @type {HTMLButtonElement} */ (document.getElementById('ass-ok')).disabled) ev.preventDefault();
  });
  j.addEventListener('close', () => j.remove());
  document.body.appendChild(j);
  pintarPessoas();
  j.showModal();
  avisarTeste();
}

/** O mesmo que o banco confere, para dizer antes de subir arquivo. @param {Pessoa[]} ps */
export function recusaPessoas(ps) {
  const vistos = new Set();
  for (const [i, p] of ps.entries()) {
    if (!/^[^0-9]+ [^0-9]+$/.test(p.nome.replace(/\s+/g, ' ')))
      return `Pessoa ${i + 1}: escreva nome e sobrenome, sem números. Empresa assina pelo representante.`;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(p.email)) return `Pessoa ${i + 1}: confira o e-mail.`;
    const e = p.email.toLowerCase();
    if (vistos.has(e))
      return `Pessoa ${i + 1}: este e-mail já está na lista. Cada pessoa assina com o próprio e-mail.`;
    vistos.add(e);
  }
  return '';
}

async function enviar() {
  const j = /** @type {HTMLDialogElement} */ (janela());
  const erro = /** @type {HTMLElement} */ (document.getElementById('ass-erro'));
  const ok = /** @type {HTMLButtonElement} */ (document.getElementById('ass-ok'));
  if (ok.disabled) return;
  const d = pedido;
  const lista = lerPessoas();
  const recusa = recusaPessoas(lista) || (val('ass-titulo').length < 3 ? 'Dê um nome ao documento.' : '');
  erro.hidden = !recusa;
  erro.textContent = recusa;
  if (recusa) return;
  const dados = {
    origem: d.origem,
    contrato_id: d.contratoId,
    documento: d.documento,
    provedor: val('ass-prov'),
    titulo: val('ass-titulo'),
    prazo_dias: Number(val('ass-prazo')),
    mensagem: val('ass-msg'),
    em_ordem: /** @type {HTMLInputElement} */ (document.getElementById('ass-ordem')).checked,
    pessoas: lista.map(({ nome, email, papel }) => ({ nome, email, papel }))
  };
  const campos = /** @type {NodeListOf<HTMLButtonElement>} */ (
    j.querySelectorAll('input,select,textarea,button')
  );
  const rotulo = ok.textContent;
  campos.forEach(c => (c.disabled = true));
  ok.textContent = 'Enviando…';
  try {
    const arquivo = d.arquivo ? await d.arquivo(lista) : undefined;
    const r = await funcao('enviar', { ...dados, arquivo });
    j.close();
    d.aoEnviar(
      r.avisado === false
        ? 'Documento criado, mas o e-mail ainda não saiu. Use "Lembrar por e-mail" em um minuto.'
        : 'Enviado para assinatura.'
    );
  } catch (e) {
    campos.forEach(c => (c.disabled = false));
    pessoas = lista;
    pintarPessoas();
    ok.textContent = rotulo;
    erro.textContent = /** @type {Error} */ (e).message;
    erro.hidden = false;
  }
}
