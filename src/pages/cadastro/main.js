// @ts-check
// ─── /cadastro: depois de pagar a 1ª mensalidade ────────────────────────────
//
// O Asaas devolve o lead para /cadastro?pedido=<token> depois do pagamento
// (sem o retorno automático, o token guardado no navegador também serve).
//   aguardando: espera a confirmação (o webhook marca o pedido pago); "Já
//               paguei" confere direto no Asaas; link para pagar de novo.
//   pago:       o cadastro inicial da empresa, conforme o tipo (imobiliária,
//               construtora e correspondente pedem CNPJ; corretor pede CRECI),
//               mais o responsável, o CPF de acesso e a senha.
//   cadastrado: a conta já existe; botão para entrar.
// Ao cadastrar, entra sozinho no SIIMOB (mesmo login da tela /login).
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import { montarCasca } from '../../modules/site/casca.js';
import { a1Login } from '../../shared/auth/auth.js';
import { destinoDepoisDoLogin } from '../../shared/auth/paineis.js';
import {
  brl,
  checkout,
  docValido,
  erroTxt,
  lerPedido,
  mascaraDoc,
  mascaraFone
} from '../../modules/site/planos.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));
const GUARDA = 'a1_pedido_site';
const TOKEN = /^[0-9a-f]{48}$/;
const UFS = 'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' ');

let token = new URLSearchParams(location.search).get('pedido') || '';
if (!TOKEN.test(token)) {
  try {
    token = localStorage.getItem(GUARDA) || '';
  } catch {
    token = '';
  }
}
/** @type {any} */
let P = null;
let espera = 0;
let tentativas = 0;

acoes({
  cdConferir: () => conferir(),
  cdMascaraDoc: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = mascaraDoc(i.value);
  },
  cdMascaraFone: el => {
    const i = /** @type {HTMLInputElement} */ (el);
    i.value = mascaraFone(i.value);
  },
  cdVerSenha: () => {
    const i = $('cd-senha');
    i.type = i.type === 'password' ? 'text' : 'password';
  }
});

const card = () => $('cd-card');

function estado(/** @type {string} */ html) {
  card().innerHTML = html;
}

async function carregar() {
  if (!TOKEN.test(token)) {
    estado(`<div class="cd-estado"><h1>Não encontramos a sua assinatura</h1>
      <p>Se você acabou de pagar, abra o link de retorno que aparece na página de pagamento. Ou escolha um plano para começar.</p>
      <a class="pl-btn pl-btn-forte cd-btn-auto" href="/planos">Ver os planos</a></div>`);
    return;
  }
  try {
    P = await lerPedido(token);
  } catch {
    estado(
      `<div class="cd-estado"><h1>Sem conexão agora</h1><p>Confira a internet e atualize a página.</p></div>`
    );
    return;
  }
  if (!P || P.erro) {
    estado(
      `<div class="cd-estado"><h1>Não encontramos a sua assinatura</h1><p>Confira o link ou <a href="/contato">fale com a gente</a>.</p></div>`
    );
    return;
  }
  if (P.status === 'aguardando_pagamento') return aguardando();
  if (P.status === 'pago') return formulario();
  if (P.status === 'cadastrado') return pronto();
  estado(
    `<div class="cd-estado"><h1>Esta assinatura foi cancelada</h1><p><a href="/planos">Escolha um plano</a> para começar de novo.</p></div>`
  );
}

function resumo() {
  return `<div class="cd-resumo"><span class="cd-resumo-tag">${esc(P.tipo_nome || '')}</span>
    <b>${esc(P.descricao || '')}</b><span>${esc(brl(P.valor))}/mês</span></div>`;
}

// ─── Aguardando o pagamento ──────────────────────────────────────────────────
function aguardando() {
  const link = /^https:\/\//.test(String(P.link || '')) ? P.link : '';
  estado(`<div class="cd-estado">
    <span class="cd-giro" aria-hidden="true"></span>
    <h1>Aguardando a confirmação do pagamento</h1>
    <p>Pix e cartão confirmam em instantes; boleto, em até 3 dias úteis. Esta página continua sozinha assim que o pagamento chegar.</p>
    ${resumo()}
    <div class="cd-acoes">
      <button type="button" class="pl-btn pl-btn-forte" data-acao="cdConferir" id="cd-conferir">Já paguei</button>
      ${link ? `<a class="pl-btn pl-btn-linha" href="${esc(link)}">Abrir o pagamento</a>` : ''}
    </div>
    <p class="cd-msg" id="cd-msg" role="status"></p>
  </div>`);
  clearTimeout(espera);
  // Confere a cada 4 s nos primeiros 3 minutos, depois a cada 20 s.
  espera = window.setTimeout(
    async () => {
      tentativas++;
      const n = await lerPedido(token).catch(() => null);
      if (n && n.status && n.status !== 'aguardando_pagamento') {
        P = n;
        carregar();
      } else aguardando();
    },
    tentativas < 45 ? 4000 : 20000
  );
}

async function conferir() {
  const b = $('cd-conferir');
  if (b) {
    b.disabled = true;
    b.textContent = 'Conferindo...';
  }
  const r = await checkout('conferir', { token });
  if (r.status === 200 && r.corpo && r.corpo.situacao && r.corpo.situacao !== 'aguardando_pagamento') {
    P = await lerPedido(token).catch(() => P);
    return carregar();
  }
  if (b) {
    b.disabled = false;
    b.textContent = 'Já paguei';
  }
  const m = $('cd-msg');
  if (m)
    m.textContent =
      r.status === 200
        ? 'O pagamento ainda não apareceu. Se pagou por boleto, a confirmação pode levar até 3 dias úteis.'
        : erroTxt(r.corpo && r.corpo.erro);
}

// ─── Cadastro ────────────────────────────────────────────────────────────────
const COM_CNPJ = ['imobiliaria', 'construtora', 'correspondente_bancario'];
const ROTULO_EMPRESA = {
  corretor: 'Seu nome profissional',
  imobiliaria: 'Nome da imobiliária',
  correspondente_bancario: 'Nome do correspondente',
  despachante: 'Nome do escritório',
  construtora: 'Nome da construtora'
};

const campo = (
  /** @type {string} */ rot,
  /** @type {string} */ html,
  /** @type {boolean=} */ largo,
  /** @type {string=} */ dica
) =>
  `<label class="pl-campo${largo ? ' pl-largo' : ''}"><span>${rot}</span>${html}${dica ? `<small class="cd-dica">${dica}</small>` : ''}</label>`;

function formulario() {
  clearTimeout(espera);
  const doc = String(P.cpf_cnpj || '');
  const ehCnpj = doc.length === 14;
  const tipo = P.tipo;
  const empresa = /** @type {any} */ (ROTULO_EMPRESA)[tipo] || 'Nome da empresa';
  estado(`
  <div class="cd-topo">
    <span class="cd-ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span>
    <div><h1>Pagamento confirmado!</h1><p>Agora é só o cadastro inicial. Em seguida você já entra no SIIMOB.</p></div>
  </div>
  ${resumo()}
  <form id="cd-form" novalidate>
    <fieldset class="cd-bloco"><legend>${tipo === 'corretor' ? 'Seus dados profissionais' : 'A empresa'}</legend>
      <div class="pl-campos cd-campos">
        ${campo(empresa, `<input id="cd-empresa" maxlength="120" required value="${esc(ehCnpj || tipo === 'corretor' ? P.nome : '')}">`, true)}
        ${tipo === 'corretor' ? '' : campo('Razão social', `<input id="cd-razao" maxlength="160" value="${esc(ehCnpj ? P.nome : '')}">`, true)}
        ${campo(
          COM_CNPJ.includes(tipo) ? 'CNPJ' : 'CNPJ (se tiver)',
          `<input id="cd-cnpj" inputmode="numeric" maxlength="18" data-acao-input="cdMascaraDoc" value="${esc(ehCnpj ? mascaraDoc(doc) : '')}"${COM_CNPJ.includes(tipo) ? ' required' : ''}>`
        )}
        ${
          tipo === 'corretor' || tipo === 'imobiliaria'
            ? campo(tipo === 'corretor' ? 'CRECI' : 'CRECI jurídico', '<input id="cd-creci" maxlength="20">')
            : '<span></span>'
        }
        ${campo('Cidade', '<input id="cd-cidade" maxlength="80" autocomplete="address-level2">')}
        ${campo('UF', `<select id="cd-uf" class="cd-select"><option value="">Selecione</option>${UFS.map(u => `<option>${u}</option>`).join('')}</select>`)}
      </div>
    </fieldset>
    <fieldset class="cd-bloco"><legend>Responsável e acesso</legend>
      <div class="pl-campos cd-campos">
        ${campo('Nome do responsável', `<input id="cd-resp" maxlength="120" autocomplete="name" required value="${esc(!ehCnpj ? P.nome : '')}">`, true)}
        ${campo('CPF do responsável', `<input id="cd-cpf" inputmode="numeric" maxlength="14" data-acao-input="cdMascaraDoc" required value="${esc(!ehCnpj ? mascaraDoc(doc) : '')}">`, false, 'É com ele que você entra no sistema.')}
        ${campo('Celular / WhatsApp', `<input id="cd-fone" inputmode="tel" maxlength="16" data-acao-input="cdMascaraFone" value="${esc(mascaraFone(P.telefone || ''))}">`)}
        ${campo('E-mail', `<input id="cd-email" type="email" maxlength="160" autocomplete="email" required value="${esc(P.email || '')}">`, true)}
        ${campo(
          'Crie uma senha',
          `<span class="cd-senha"><input id="cd-senha" type="password" minlength="8" maxlength="72" autocomplete="new-password" required><button type="button" data-acao="cdVerSenha" aria-label="Mostrar senha">ver</button></span>`,
          false,
          'Pelo menos 8 caracteres.'
        )}
        ${campo('Repita a senha', '<input id="cd-senha2" type="password" maxlength="72" autocomplete="new-password" required>')}
      </div>
    </fieldset>
    <p class="pl-erro" id="cd-erro" role="alert" hidden></p>
    <button type="submit" class="pl-btn pl-btn-forte cd-enviar" id="cd-enviar">Criar minha conta e entrar</button>
  </form>`);
  $('cd-form').addEventListener('submit', cadastrar);
}

function erro(/** @type {string} */ m) {
  const e = $('cd-erro');
  e.textContent = m;
  e.hidden = !m;
  if (m) e.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

let enviando = false;
async function cadastrar(/** @type {Event} */ ev) {
  ev.preventDefault();
  if (enviando) return;
  const v = (/** @type {string} */ id) => ($(id) ? $(id).value.trim() : '');
  const cnpj = v('cd-cnpj').replace(/\D/g, '');
  const cpf = v('cd-cpf').replace(/\D/g, '');
  const senha = $('cd-senha').value;
  if (v('cd-empresa').length < 3) return erro('Informe o nome.');
  if (COM_CNPJ.includes(P.tipo) && !cnpj) return erro('Informe o CNPJ da empresa.');
  if (cnpj && (cnpj.length !== 14 || !docValido(cnpj))) return erro('CNPJ inválido.');
  if (v('cd-resp').length < 3) return erro('Informe o nome do responsável.');
  if (cpf.length !== 11 || !docValido(cpf)) return erro('CPF do responsável inválido.');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v('cd-email'))) return erro('Confira o e-mail.');
  if (senha.length < 8) return erro('A senha precisa ter pelo menos 8 caracteres.');
  if (senha !== $('cd-senha2').value) return erro('As senhas não conferem.');
  erro('');
  enviando = true;
  const btn = $('cd-enviar');
  btn.disabled = true;
  btn.textContent = 'Criando a sua conta...';
  const dados = {
    empresa: v('cd-empresa'),
    razao_social: v('cd-razao'),
    cnpj,
    creci: v('cd-creci'),
    cidade: v('cd-cidade'),
    uf: v('cd-uf'),
    responsavel: v('cd-resp'),
    responsavel_cpf: cpf,
    email: v('cd-email'),
    telefone: v('cd-fone').replace(/\D/g, ''),
    senha
  };
  const r = await checkout('cadastrar', { token, dados });
  if (r.status !== 200 || !r.corpo || !r.corpo.slug) {
    enviando = false;
    btn.disabled = false;
    btn.textContent = 'Criar minha conta e entrar';
    return erro(erroTxt(r.corpo && r.corpo.erro));
  }
  try {
    localStorage.removeItem(GUARDA);
  } catch {
    /* nada */
  }
  btn.textContent = 'Entrando...';
  try {
    await a1Login(r.corpo.slug, cpf, senha);
    window.location.href = destinoDepoisDoLogin(
      JSON.parse(localStorage.getItem('a1_user') || '{}'),
      r.corpo.slug
    );
  } catch {
    P = { ...P, status: 'cadastrado', slug: r.corpo.slug };
    pronto();
  }
}

// ─── Pronto ──────────────────────────────────────────────────────────────────
function pronto() {
  clearTimeout(espera);
  const slug = String(P.slug || '');
  estado(`<div class="cd-estado">
    <span class="cd-ok" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span>
    <h1>Sua conta está pronta</h1>
    <p>Entre com o CPF do responsável e a senha que você criou.${slug ? ` O endereço da sua empresa é <b>siimob.com/${esc(slug)}</b>.` : ''}</p>
    <a class="pl-btn pl-btn-forte cd-btn-auto" href="/login${slug ? `?empresa=${encodeURIComponent(slug)}` : ''}">Entrar no SIIMOB</a>
  </div>`);
}

montarCasca({ ativo: 'planos' });
carregar();
