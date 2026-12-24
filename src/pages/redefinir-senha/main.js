// @ts-check
// ─── /redefinir-senha: a pessoa chega pelo link do e-mail ────────────────────
//
// O segredo vem depois do #, que o navegador não manda a servidor nenhum, e sai
// da barra de endereço assim que é lido: não fica no histórico de um computador
// compartilhado. Quem confere tudo é o banco (a1_senha_link e a1_senha_trocar).
import { acessoFuncao, acessoRpc, explicar } from '../../shared/auth/acesso-conta.js';
import { acoes } from '../../shared/ui/acoes.js';
import { marcaSvg } from '../../modules/site/marca.js';

const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
const input = (/** @type {string} */ id) => /** @type {HTMLInputElement} */ (document.getElementById(id));

$('rs-logo').innerHTML = marcaSvg({ id: 'rsl', tamanho: 30 });
const token = location.hash.slice(1);
history.replaceState(null, '', location.pathname);
let pedeCodigo = false;

const etapa = (/** @type {string} */ qual) =>
  ['carregando', 'form', 'fim'].forEach(e => ($(`rs-${e}`).hidden = e !== qual));

function fim(/** @type {string} */ titulo, /** @type {string} */ texto, slug = '') {
  $('rs-fim-titulo').textContent = titulo;
  $('rs-fim-texto').textContent = texto;
  if (/^[a-z0-9-]+$/.test(slug))
    /** @type {HTMLAnchorElement} */ ($('rs-ir')).href = `/login?empresa=${slug}`;
  etapa('fim');
  $('rs-ir').focus();
}
function erro(/** @type {string} */ msg) {
  $('rs-erro').textContent = msg;
  $('rs-erro').hidden = !msg;
}

acoes({
  rsOlho: el => {
    const mostrar = input('rs-senha').type === 'password';
    ['rs-senha', 'rs-repete'].forEach(id => (input(id).type = mostrar ? 'text' : 'password'));
    el.setAttribute('aria-pressed', String(mostrar));
    el.setAttribute('aria-label', mostrar ? 'Esconder senha' : 'Mostrar senha');
    el.classList.toggle('on', mostrar);
  },
  rsTrocar: async (_el, ev) => {
    ev.preventDefault();
    const b = /** @type {HTMLButtonElement} */ ($('rs-btn'));
    const senha = input('rs-senha').value;
    if (b.disabled) return;
    if (senha.length < 8) return erro('Use pelo menos 8 caracteres.');
    if (senha !== input('rs-repete').value) return erro('As duas senhas estão diferentes.');
    if (pedeCodigo && !input('rs-codigo').value.trim()) return erro('Digite o código do aplicativo.');
    erro('');
    b.disabled = true;
    b.textContent = 'Salvando';
    const d = await acessoFuncao('senha_trocar', {
      token,
      senha,
      codigo: input('rs-codigo').value.trim()
    });
    b.disabled = false;
    b.textContent = 'Salvar senha nova';
    if (d.error === 'link_vencido') return fim('Este link não vale mais', explicar(d));
    if (!d.ok) return erro(explicar(d));
    // As sessões da pessoa caíram no banco; a que estiver neste aparelho também.
    ['a1_token', 'a1_user'].forEach(k => localStorage.removeItem(k));
    fim('Senha trocada', 'Entre com a senha nova. As outras sessões abertas foram encerradas.', d.empresa);
  }
});

(async () => {
  const d = token ? await acessoRpc('a1_senha_link', { p_token: token }) : { error: 'link_vencido' };
  if (d.error === 'indisponivel') return fim('Não foi possível abrir o link', explicar(d));
  if (!d.ok || !d.nome) return fim('Este link não vale mais', explicar({ error: 'link_vencido' }));
  $('rs-quem').textContent = `${d.nome}, em ${d.empresa}.`;
  pedeCodigo = d.dois_fatores === true;
  $('rs-2fa').hidden = !pedeCodigo;
  etapa('form');
  input('rs-senha').focus();
})();
