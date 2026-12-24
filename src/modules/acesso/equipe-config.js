// @ts-check
// ─── Configurações › Segurança de acesso ─────────────────────────────────────
//
// O dono e o administrador decidem quem precisa da verificação em duas etapas e
// socorrem quem perdeu o celular. Nasce em "opcional": nada muda para ninguém
// até o gestor escolher. Quem barra é o banco (a1_acesso_regra_salvar e
// a1_2fa_remover, em 2026-12-24_senha_e_2fa.sql).
import { acessoRpc, explicar } from '../../shared/auth/acesso-conta.js';
import { acoes } from '../../shared/ui/acoes.js';
import { esc } from '../../shared/utils/texto.js';

/** @type {(m: string, t?: string) => void} */
let toast = () => {};
/** @type {{cpf: string, nome: string, tipo: string, email: boolean, dois_fatores: boolean}[]} */
let pessoas = [];
let exigir = 'ninguem';
const $ = (/** @type {string} */ id) => document.getElementById(id);

const ICONE = `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#0B7568" stroke-width="2"
  stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2"/></svg>`;
const REGRAS = [
  ['ninguem', 'Opcional', 'Cada pessoa decide se liga.'],
  ['gestores', 'Obrigatória para gestores', 'Donos e administradores precisam dela para entrar.'],
  ['todos', 'Obrigatória para todos', 'Gestores, correspondentes, analistas e corretores.']
];
/** @type {Record<string, string>} */
const TIPOS = {
  owner: 'dono',
  admin: 'administrador',
  cca: 'correspondente',
  analista: 'analista',
  corretor: 'corretor',
  despachante: 'despachante',
  imobiliaria: 'imobiliária'
};

export function segurancaMontarConfig(/** @type {any} */ f) {
  toast = f.toast || toast;
  f.cartao({
    id: 'cfg-card-seguranca',
    modulo: '',
    grade: 'cfg-cards-pessoas',
    view: 'seguranca',
    rotulo: 'Segurança de acesso',
    fundo: '#E6F4F1',
    icone: ICONE
  });
  f.vista(
    'seguranca',
    'Segurança de acesso',
    `<div class="cfg-explica" style="max-width:900px">
      Na verificação em duas etapas, a pessoa entra com a senha e um código do celular dela. Assim, descobrir a
      senha não basta para entrar. Quem ainda não tem cadastra no próximo login; quem está usando o sistema agora
      não é desconectado.
    </div>
    <div id="seguranca-corpo"><div class="cfg-explica">Carregando…</div></div>`
  );
}

export async function segurancaAbrir() {
  const d = await acessoRpc('a1_acesso_equipe');
  const corpo = $('seguranca-corpo');
  if (!corpo) return;
  if (!Array.isArray(d.pessoas)) {
    corpo.innerHTML = `<div class="cfg-explica">${esc(explicar(d))}</div>`;
    return;
  }
  pessoas = d.pessoas;
  exigir = d.exigir;
  const selo = (/** @type {boolean} */ sim, /** @type {string} */ s, /** @type {string} */ n) =>
    `<span class="seg-selo${sim ? ' sim' : ''}">${sim ? s : n}</span>`;
  corpo.innerHTML = `
    <fieldset class="seg-regra"><legend>Quem precisa da verificação em duas etapas</legend>
      ${REGRAS.map(
        ([
          v,
          r,
          t
        ]) => `<label><input type="radio" name="seg-exigir" value="${v}"${v === exigir ? ' checked' : ''}
          data-acao-change="segRegra"><span><b>${r}</b><small>${t}</small></span></label>`
      ).join('')}
    </fieldset>
    <p class="seg-resumo">${pessoas.filter(p => p.dois_fatores).length} de ${pessoas.length} pessoas com a
      verificação ligada. ${pessoas.filter(p => p.email).length} com e-mail de recuperação.</p>
    <div class="tbl-wrap"><table>
      <thead><tr><th>Nome</th><th>Tipo</th><th>Duas etapas</th><th>E-mail de recuperação</th><th>Ações</th></tr></thead>
      <tbody>${pessoas
        .map(
          (
            p,
            i
          ) => `<tr><td style="font-weight:600">${esc(p.nome)}</td><td>${esc(TIPOS[p.tipo] || p.tipo)}</td>
          <td>${selo(p.dois_fatores, 'Ligada', 'Desligada')}</td><td>${selo(p.email, 'Confirmado', 'Sem e-mail')}</td>
          <td>${
            p.dois_fatores
              ? `<button class="btn btn-ghost btn-sm" data-acao="segRemover" data-i="${i}">Remover duas etapas</button>`
              : ''
          }</td></tr>`
        )
        .join('')}</tbody></table></div>`;
}

acoes({
  segRegra: async el => {
    const novo = /** @type {HTMLInputElement} */ (el).value;
    const quantos = pessoas.filter(
      p => !p.dois_fatores && (novo === 'todos' || ['owner', 'admin'].includes(p.tipo))
    ).length;
    if (
      novo !== 'ninguem' &&
      !confirm(
        `${quantos} pessoa(s) sem a verificação vão precisar de um aplicativo autenticador no celular para entrar da próxima vez. Continuar?`
      )
    )
      return segurancaAbrir();
    const d = await acessoRpc('a1_acesso_regra_salvar', { p_exigir: novo });
    toast(d.ok ? 'Regra salva.' : explicar(d), d.ok ? 'success' : 'error');
    segurancaAbrir();
  },
  segRemover: async el => {
    const p = pessoas[Number(el.dataset.i)];
    if (
      !p ||
      !confirm(
        `Remover a verificação em duas etapas de ${p.nome}? Confirme antes que foi essa pessoa que pediu: sem ela, basta a senha para entrar.`
      )
    )
      return;
    const d = await acessoRpc('a1_2fa_remover', { p_cpf: p.cpf });
    toast(d.ok ? 'Verificação removida.' : explicar(d), d.ok ? 'success' : 'error');
    segurancaAbrir();
  }
});
