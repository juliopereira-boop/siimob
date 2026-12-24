// @ts-check
// ─── Segurança da conta: duas etapas, e-mail de recuperação, esqueci a senha ─
//
// As janelas são as mesmas nos dois logins (/login e /empresa/login) e no menu
// da pessoa. Regra nenhuma mora aqui: quem confere senha, código, prazo e
// limite é o banco (2026-12-24_senha_e_2fa.sql), e quem manda e-mail é a função
// acesso-conta. Sem o SQL ou sem a função, a janela diz que não está disponível
// e o login de sempre segue igual.
import { A1, A1_KEY, A1_URL } from '../api/config.js';
import { acoes } from '../ui/acoes.js';
import { esc } from '../utils/texto.js';
import { a1Login, a1PartnerLogin } from './auth.js';
import './acesso-conta.css';

/** @type {Record<string,string>} */
const RECUSAS = {
  sem_sessao: 'Sua sessão terminou. Entre de novo.',
  sessao_de_suporte: 'No acesso do suporte não dá para mexer na segurança da pessoa.',
  senha_incorreta: 'Senha incorreta.',
  muitas_tentativas: 'Muitas tentativas. Aguarde 15 minutos.',
  '2fa_codigo': 'Código incorreto ou já usado. Aguarde o aplicativo mostrar o próximo.',
  '2fa_bloqueado': 'Muitos códigos errados. Aguarde 15 minutos e tente de novo.',
  comece_de_novo: 'O tempo acabou. Feche e comece de novo.',
  passe_vencido: 'O tempo acabou. Entre de novo com o CPF e a senha.',
  ja_ligado: 'A verificação em duas etapas já está ligada.',
  exigido_pela_empresa: 'Sua empresa exige a verificação em duas etapas.',
  email_invalido: 'Confira o e-mail.',
  limite_de_envios: 'Limite de envios de hoje atingido. Tente amanhã.',
  codigo_errado: 'Código incorreto.',
  codigo_vencido: 'Este código não vale mais. Peça outro.',
  envio_falhou: 'O e-mail não saiu agora. Tente em alguns minutos.',
  link_vencido: 'Este link não vale mais. Peça outro na tela de login.',
  senha_curta: 'Use pelo menos 8 caracteres.',
  senha_igual_cpf: 'A senha não pode ser o seu CPF.',
  sem_permissao: 'Só o dono ou o administrador da conta pode fazer isso.',
  so_o_dono: 'Só o dono da conta pode remover a verificação de outro dono.',
  use_minha_conta: 'A sua é desligada em Segurança da conta, no menu com o seu nome.',
  nao_tem: 'Esta pessoa não tem a verificação ligada.',
  indisponivel: 'Não disponível agora. Tente de novo em alguns minutos.'
};
export const explicar = (/** @type {any} */ d) => RECUSAS[d && d.error] || RECUSAS.indisponivel;

/** @returns {Promise<any>} o json do banco; {error:'indisponivel'} se não respondeu. */
export async function acessoRpc(/** @type {string} */ fn, args = {}) {
  try {
    const r = await fetch(A1.rpc(fn), { method: 'POST', headers: A1.headers(), body: JSON.stringify(args) });
    const d = r.ok ? await r.json() : null;
    return d && typeof d === 'object' ? d : { error: 'indisponivel' };
  } catch {
    return { error: 'indisponivel' };
  }
}

/** A função que manda e-mail. */
export async function acessoFuncao(/** @type {string} */ pedido, dados = {}) {
  /** @type {Record<string,string>} */
  const headers = { 'Content-Type': 'application/json', apikey: A1_KEY, Authorization: `Bearer ${A1_KEY}` };
  if (A1.token && pedido.startsWith('email_')) headers['x-session-token'] = A1.token;
  try {
    const r = await fetch(`${A1_URL}/functions/v1/acesso-conta`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ acao: pedido, ...dados })
    });
    const d = await r.json();
    return r.ok && d && typeof d === 'object' ? d : { error: 'indisponivel' };
  } catch {
    return { error: 'indisponivel' };
  }
}

// ─── A janela ────────────────────────────────────────────────────────────────
/** @type {HTMLDialogElement|null} */
let janela = null;
/** O que o formulário aberto faz. Devolve a mensagem de erro, ou nada se deu certo. */
let aoEnviar = /** @type {(f: HTMLFormElement) => Promise<string|void>} */ (async () => {});

acoes({
  acFechar: () => janela?.close(),
  acEnviar: async (el, ev) => {
    ev.preventDefault();
    const f = /** @type {HTMLFormElement} */ (el);
    const b = /** @type {HTMLButtonElement|null} */ (f.querySelector('button[type=submit]'));
    if (!b || b.disabled) return;
    erro(f, '');
    b.disabled = true;
    const msg = await aoEnviar(f);
    b.disabled = false;
    if (msg) {
      erro(f, msg);
      const c = f.querySelector('input');
      c?.focus();
      c?.select();
    }
  }
});

function erro(/** @type {HTMLElement} */ onde, /** @type {string} */ msg) {
  const e = /** @type {HTMLElement|null} */ (onde.querySelector('.ac-erro'));
  if (!e) return;
  e.textContent = msg;
  e.hidden = !msg;
}

function abrir(/** @type {() => void} */ aoFechar = () => {}) {
  janela?.close();
  const d = document.createElement('dialog');
  d.className = 'ac';
  d.setAttribute('aria-labelledby', 'ac-titulo');
  d.addEventListener('close', () => {
    d.remove();
    if (janela === d) janela = null;
    aoFechar();
  });
  document.body.appendChild(d);
  janela = d;
}

/** @param {string} titulo @param {string} corpo @param {typeof aoEnviar} [enviar] */
function mostrar(titulo, corpo, enviar) {
  if (!janela) return;
  aoEnviar = enviar || (async () => {});
  janela.innerHTML = `<div class="ac-cab"><h2 id="ac-titulo">${esc(titulo)}</h2>
    <button type="button" class="ac-x" data-acao="acFechar" aria-label="Fechar">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>${corpo}`;
  if (!janela.open) janela.showModal();
  /** @type {HTMLElement|null} */ (janela.querySelector('input:not([readonly]), .ac-btn'))?.focus();
}

const form = (/** @type {string} */ miolo, /** @type {string} */ botao) =>
  `<form data-acao-submit="acEnviar" novalidate>${miolo}<div class="ac-erro" role="alert" hidden></div>
    <button class="ac-btn" type="submit">${esc(botao)}</button></form>`;

const CAMPOS = {
  codigo: (rotulo = 'Código', dica = '') => `<label class="ac-rotulo" for="ac-codigo">${esc(rotulo)}</label>
    <input class="ac-campo ac-codigo" id="ac-codigo" name="codigo" autocomplete="one-time-code" autocapitalize="none"
      spellcheck="false" maxlength="14" ${dica ? 'aria-describedby="ac-dica"' : 'inputmode="numeric"'}>
    ${dica ? `<p class="ac-dica" id="ac-dica">${esc(dica)}</p>` : ''}`,
  senha: (rotulo = 'Sua senha atual') => `<label class="ac-rotulo" for="ac-senha">${esc(rotulo)}</label>
    <input class="ac-campo" id="ac-senha" name="senha" type="password" autocomplete="current-password">`,
  email: (/** @type {string} */ v) => `<label class="ac-rotulo" for="ac-email">E-mail</label>
    <input class="ac-campo" id="ac-email" name="email" type="email" autocomplete="email" maxlength="200" value="${esc(v)}">`
};
const valor = (/** @type {HTMLFormElement} */ f, /** @type {string} */ n) =>
  String(new FormData(f).get(n) || '').trim();
// A senha vai como foi digitada: espaço no começo ou no fim faz parte dela.
const senhaDe = (/** @type {HTMLFormElement} */ f) => String(new FormData(f).get('senha') || '');

// ─── Entrar ──────────────────────────────────────────────────────────────────
/**
 * O login, com as duas etapas quando a pessoa ou a empresa usa. Devolve os
 * dados da sessão, ou null se a pessoa fechou a janela. Recusa vira exceção,
 * como sempre foi em a1Login.
 * @param {{slug: string, cpf: string, senha: string, parceiro: boolean}} p
 * @returns {Promise<any>}
 */
export async function entrarNaConta({ slug, cpf, senha, parceiro }) {
  const login = (/** @type {string} */ codigo = '') =>
    (parceiro ? a1PartnerLogin : a1Login)(slug, cpf, senha, codigo);
  try {
    return await login();
  } catch (e) {
    const motivo = /** @type {any} */ (e).codigo;
    if (motivo === '2fa') return pedirCodigo(login);
    if (motivo === '2fa_cadastrar') return cadastrarParaEntrar(/** @type {any} */ (e).passe, login);
    throw e;
  }
}

/** @param {(codigo: string) => Promise<any>} login */
function pedirCodigo(login) {
  return new Promise((ok, falha) => {
    /** @type {any} */
    let sessao = null;
    abrir(() => ok(sessao));
    mostrar(
      'Verificação em duas etapas',
      `<p>Abra o aplicativo autenticador no seu celular e digite o código do SIIMOB.</p>
      ${form(CAMPOS.codigo('Código', 'Sem o celular? Use um dos seus códigos de reserva ou fale com o gestor.'), 'Entrar')}`,
      async f => {
        const codigo = valor(f, 'codigo');
        if (!codigo) return 'Digite o código.';
        try {
          sessao = await login(codigo);
        } catch (e) {
          const x = /** @type {any} */ (e);
          if (String(x.codigo || '').startsWith('2fa')) return x.message;
          falha(e);
        }
        janela?.close();
      }
    );
  });
}

/** A empresa exige e a pessoa ainda não tem: cadastra antes de a sessão nascer. */
function cadastrarParaEntrar(
  /** @type {string} */ passe,
  /** @type {(codigo: string) => Promise<any>} */ login
) {
  return new Promise((ok, falha) => {
    (async () => {
      const d = await acessoRpc('a1_2fa_iniciar', { p_passe: passe });
      if (!d.ok) throw new Error(explicar(d));
      /** @type {any} */
      let sessao = null;
      abrir(() => ok(sessao));
      const { codigo, reserva } = await lerNoCelular(
        d.segredo,
        passe,
        '<p>Sua empresa exige um código do celular para entrar. Leva um minuto, uma vez só.</p>'
      );
      // Entra já: o mesmo código ainda vale, e daqui a pouco não vale mais.
      try {
        sessao = await login(codigo);
      } catch (e) {
        falha(e);
      }
      mostrarReserva(reserva, sessao ? 'Guardei, entrar' : 'Guardei');
    })().catch(falha);
  });
}

// ─── Ligar o autenticador ────────────────────────────────────────────────────
/**
 * Mostra o QR e só resolve quando o banco conferiu o código do aplicativo.
 * @returns {Promise<{codigo: string, reserva: string[]}>}
 */
async function lerNoCelular(/** @type {string} */ segredoHex, passe = '', antes = '') {
  const { base32DeHex, qrSvg, segredoLegivel, uriOtp } = await import('../utils/autenticador.js');
  const seg = base32DeHex(segredoHex);
  return new Promise(ok =>
    mostrar(
      'Ligar a verificação em duas etapas',
      `${antes}<ol class="ac-passos">
        <li>Instale um aplicativo autenticador no celular, como o Google Authenticator ou o Microsoft Authenticator.</li>
        <li>No aplicativo, adicione uma conta e leia este código:
          <div class="ac-qr" role="img" aria-label="Código QR para o aplicativo autenticador">${qrSvg(uriOtp(seg, A1.slug || 'Minha conta'))}</div>
          <details><summary>Não consigo ler o código</summary>
            <p>Escolha digitar a chave no aplicativo e use:</p><code class="ac-chave">${esc(segredoLegivel(seg))}</code></details></li>
        <li>Digite o código de seis números que apareceu:</li></ol>
      ${form(CAMPOS.codigo('Código do aplicativo'), 'Ligar')}`,
      async f => {
        const codigo = valor(f, 'codigo').replace(/\D/g, '');
        if (codigo.length !== 6) return 'O código tem seis números.';
        const r = await acessoRpc('a1_2fa_confirmar', {
          p_codigo: codigo,
          ...(passe ? { p_passe: passe } : {})
        });
        if (!r.ok) return explicar(r);
        ok({ codigo, reserva: r.reserva });
      }
    )
  );
}

function mostrarReserva(
  /** @type {string[]} */ codigos,
  /** @type {string} */ botao,
  aoSair = () => janela?.close()
) {
  const texto = `Códigos de reserva do SIIMOB. Cada um serve uma vez.\r\n\r\n${codigos.join('\r\n')}\r\n`;
  mostrar(
    'Guarde seus códigos de reserva',
    `<p>Se ficar sem o celular, um destes códigos entra no lugar dele. Cada um serve uma vez, e eles
      <b>não aparecem de novo</b>.</p>
    <ul class="ac-reserva">${codigos.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
    <a class="ac-link" download="siimob-codigos-de-reserva.txt" href="data:text/plain;charset=utf-8,${encodeURIComponent(texto)}">Baixar em arquivo</a>
    ${form('', botao)}`,
    async () => aoSair()
  );
}

// ─── Esqueci a senha ─────────────────────────────────────────────────────────
export function esqueciSenha(/** @type {{slug: string, cpf: string}} */ { slug, cpf }) {
  abrir();
  mostrar(
    'Esqueci minha senha',
    `<p>Enviamos um link para o seu e-mail de recuperação. Se você ainda não confirmou um, vai para o e-mail do seu cadastro.</p>
    ${form(
      `<label class="ac-rotulo" for="ac-cpf">CPF</label>
      <input class="ac-campo" id="ac-cpf" name="cpf" inputmode="numeric" autocomplete="username" maxlength="14" value="${esc(cpf)}">`,
      'Enviar o link'
    )}
    <p class="ac-dica">Seu cadastro não tem e-mail? O gestor da sua empresa redefine a senha para você.</p>`,
    async f => {
      const c = valor(f, 'cpf').replace(/\D/g, '');
      if (c.length !== 11) return 'Digite os 11 números do CPF.';
      const d = await acessoFuncao('senha_pedir', { empresa: slug, cpf: c });
      if (!d.ok) return 'Não foi possível pedir agora. Tente de novo ou peça ao gestor da sua empresa.';
      // A mesma frase para todo mundo: dizer "este CPF não tem e-mail" contaria
      // a qualquer um quem usa o sistema.
      mostrar(
        'Confira o seu e-mail',
        `<p>Se este CPF tiver um e-mail no SIIMOB, o link chega em instantes. Ele vale por 30 minutos.</p>
        <p class="ac-dica">Não chegou? Olhe a caixa de spam. Se não estiver lá, o seu cadastro pode estar sem e-mail ou com ele errado: peça ao gestor da sua empresa para redefinir a senha.</p>
        ${form('', 'Entendi')}`,
        async () => janela?.close()
      );
    }
  );
}

// ─── Segurança da conta (menu da pessoa) ─────────────────────────────────────
const dia = (/** @type {string} */ iso) => new Date(iso).toLocaleDateString('pt-BR');

export function segurancaDaConta() {
  abrir();
  return painel();
}

async function painel(aviso = '') {
  mostrar('Segurança da conta', '<p class="ac-dica">Carregando…</p>');
  const d = await acessoRpc('a1_acesso_meu');
  if (!janela) return;
  if (d.error || !('dois_fatores' in d)) {
    mostrar('Segurança da conta', `<p>${esc(explicar(d))}</p>`);
    return;
  }
  const linha = (/** @type {string} */ titulo, /** @type {string} */ texto, /** @type {string} */ botoes) =>
    `<section class="ac-linha"><h3>${titulo}</h3><p>${texto}</p><div class="ac-botoes">${botoes}</div></section>`;
  const b = (/** @type {string} */ acao, /** @type {string} */ rotulo) =>
    `<button type="button" class="ac-sec" data-acao="${acao}">${rotulo}</button>`;
  mostrar(
    'Segurança da conta',
    `${aviso ? `<p class="ac-ok" role="status">${esc(aviso)}</p>` : ''}
    ${linha(
      'E-mail de recuperação',
      d.email
        ? `Se esquecer a senha, o link vai para <b>${esc(d.email)}</b>.`
        : d.link_para
          ? `Se esquecer a senha, o link vai para <b>${esc(d.link_para)}</b>, do seu cadastro. Confirme para garantir que é seu.`
          : 'Sem e-mail confirmado. Se esquecer a senha, só o gestor consegue redefinir.',
      b('acEmail', d.email ? 'Trocar e-mail' : 'Confirmar um e-mail')
    )}
    ${linha(
      'Verificação em duas etapas',
      d.dois_fatores
        ? `Ligada em ${esc(dia(d.desde))}. Restam ${Number(d.reserva)} códigos de reserva.${d.exigido ? ' Sua empresa exige.' : ''}`
        : 'Desligada. Ligando, entrar passa a pedir a senha e um código do seu celular.',
      d.dois_fatores
        ? b('acReserva', 'Novos códigos de reserva') + (d.exigido ? '' : b('acDesligar', 'Desligar'))
        : b('acLigar', 'Ligar')
    )}`
  );
  sugestao = d.email || d.sugestao || '';
}
let sugestao = '';

acoes({
  acEmail: () => pedirEmail(),
  acLigar: () =>
    mostrar(
      'Ligar a verificação em duas etapas',
      `<p>Tenha o celular na mão. Primeiro, confirme que é você.</p>${form(CAMPOS.senha(), 'Continuar')}`,
      async f => {
        const d = await acessoRpc('a1_2fa_iniciar', { p_senha: senhaDe(f) });
        if (!d.ok) return explicar(d);
        lerNoCelular(d.segredo)
          .then(({ reserva }) =>
            mostrarReserva(reserva, 'Guardei os códigos', () => painel('Verificação em duas etapas ligada.'))
          )
          .catch(() => {});
      }
    ),
  acReserva: () =>
    confirmarCom(
      'Novos códigos de reserva',
      'Os códigos antigos deixam de valer.',
      'Gerar',
      'a1_2fa_novos_codigos',
      d => mostrarReserva(d.reserva, 'Guardei os códigos', () => painel('Códigos de reserva trocados.'))
    ),
  acDesligar: () =>
    confirmarCom(
      'Desligar a verificação',
      'Para entrar, vai bastar o CPF e a senha.',
      'Desligar',
      'a1_2fa_desligar',
      () => painel('Verificação em duas etapas desligada.')
    )
});

function confirmarCom(
  /** @type {string} */ titulo,
  /** @type {string} */ texto,
  /** @type {string} */ botao,
  /** @type {string} */ fn,
  /** @type {(d: any) => void} */ depois
) {
  mostrar(
    titulo,
    `<p>${esc(texto)}</p>${form(CAMPOS.senha() + CAMPOS.codigo('Código do aplicativo ou de reserva', 'O código muda a cada 30 segundos.'), botao)}`,
    async f => {
      const d = await acessoRpc(fn, { p_senha: senhaDe(f), p_codigo: valor(f, 'codigo') });
      if (!d.ok) return explicar(d);
      depois(d);
    }
  );
}

function pedirEmail() {
  mostrar(
    'E-mail de recuperação',
    `<p>Use um e-mail só seu. Quem abre esta caixa de entrada consegue trocar a sua senha.</p>
    ${form(CAMPOS.email(sugestao) + CAMPOS.senha(), 'Enviar código')}`,
    async f => {
      const email = valor(f, 'email');
      const d = await acessoFuncao('email_pedir', { email, senha: senhaDe(f) });
      if (!d.ok) return explicar(d);
      mostrar(
        'Digite o código',
        `<p>Enviamos seis números para <b>${esc(email)}</b>. O código vale por 15 minutos.</p>
        ${form(CAMPOS.codigo('Código do e-mail'), 'Confirmar')}`,
        async g => {
          const r = await acessoFuncao('email_confirmar', { codigo: valor(g, 'codigo') });
          if (!r.ok) return explicar(r);
          painel('E-mail de recuperação confirmado.');
        }
      );
    }
  );
}

// ─── O lembrete ──────────────────────────────────────────────────────────────
// Sem e-mail confirmado, "esqueci a senha" não serve para nada, e ninguém
// procura essa tela antes de precisar. Um cartão no canto, no máximo três vezes
// por pessoa e a cada quinze dias; nunca trava nada.
const CHAVE = () => `a1_lembrete_email:${(A1.user || {}).id || ''}`;

export async function lembrarDoEmail() {
  const n = Number((localStorage.getItem(CHAVE()) || '0|0').split('|')[0]) || 0;
  const d = await acessoRpc('a1_acesso_meu');
  if (d.error || !('dois_fatores' in d) || document.querySelector('.ac-lembrete')) return;
  localStorage.setItem(CHAVE(), `${d.email ? 9 : n + 1}|${Date.now()}`);
  if (d.email) return;
  const c = document.createElement('aside');
  c.className = 'ac-lembrete';
  c.setAttribute('aria-label', 'E-mail de recuperação');
  c.innerHTML = `<b>E se você esquecer a senha?</b>
    <p>Confirme um e-mail e troque a senha sozinho, sem depender do gestor.</p>
    <div class="ac-botoes"><button type="button" class="ac-sec" data-acao="acLembreteSim">Confirmar e-mail</button>
    <button type="button" class="ac-link" data-acao="acLembreteNao">Agora não</button></div>`;
  document.body.appendChild(c);
  sugestao = d.sugestao || '';
}
const tirarLembrete = () => document.querySelector('.ac-lembrete')?.remove();
acoes({
  acLembreteNao: tirarLembrete,
  acLembreteSim: () => {
    tirarLembrete();
    abrir();
    pedirEmail();
  }
});
