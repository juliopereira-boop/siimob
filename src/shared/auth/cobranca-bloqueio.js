// @ts-check
// ─── Login de cliente suspenso pela cobrança ─────────────────────────────────
//
// O a1_login recusa conta suspensa ANTES de olhar a senha (e continua assim).
// Quando a recusa é 'tenant_suspended', a tela pergunta ao banco, com o mesmo
// CPF e senha, se a suspensão foi da cobrança (a1_cob_pagar_bloqueado):
//   * gestor (owner/admin): recebe as faturas vencidas com o link de pagamento
//     do Asaas. Pagou, o acesso volta sozinho em alguns minutos;
//   * corretor/parceiro: só o aviso para falar com o responsável;
//   * suspensão feita à mão pelo suporte: a mensagem de sempre.
// O banco limita as tentativas de senha desta consulta (10 em 15 min).
// Ver database/migrations/2026-12-15_cobranca_asaas.sql.
import { A1, A1_KEY } from '../api/config.js';
import { esc } from '../utils/texto.js';

/**
 * @param {string} slug @param {string} cpf @param {string} senha
 * @returns {Promise<any|null>} null quando não é suspensão da cobrança
 */
export async function a1CobrancaBloqueio(slug, cpf, senha) {
  try {
    const r = await fetch(A1.rpc('a1_cob_pagar_bloqueado'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: A1_KEY, Authorization: `Bearer ${A1_KEY}` },
      body: JSON.stringify({
        p_tenant_slug: slug,
        p_cpf: String(cpf || '').replace(/\D/g, ''),
        p_password: senha
      })
    });
    if (!r.ok) return null;
    const d = await r.json();
    return d && d.motivo === 'cobranca' ? d : null;
  } catch {
    return null;
  }
}

/** O erro que a tela de login mostra, com os dados da cobrança pendurados. */
export function erroDeCobranca(/** @type {any} */ c) {
  const e = /** @type {Error & {cobranca?: any}} */ (
    new Error(
      c.gestor
        ? 'Acesso suspenso por fatura em aberto. Pague abaixo: o acesso volta sozinho em alguns minutos depois da confirmação.'
        : 'O acesso da empresa está suspenso por pendência financeira. Avise o responsável pela conta.'
    )
  );
  e.cobranca = c;
  return e;
}

const brl = (/** @type {any} */ v) =>
  Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const data = (/** @type {string} */ iso) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
/** Só link https vira botão; qualquer outra coisa é descartada. */
export const linkSeguro = (/** @type {any} */ u) =>
  /^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '';

function estilo() {
  if (document.getElementById('a1-cob-login-css')) return;
  const st = document.createElement('style');
  st.id = 'a1-cob-login-css';
  st.textContent = `
    .a1-cob-pagar{margin-top:.75rem;border:1px solid #F3C9C4;background:#FFF7F6;border-radius:10px;
      padding:.75rem .85rem;font-size:.82rem;color:#5B1F1A;text-align:left}
    .a1-cob-pagar h4{margin:0 0 .45rem;font-size:.85rem}
    .a1-cob-pagar ul{list-style:none;margin:0;padding:0;display:grid;gap:.4rem}
    .a1-cob-pagar li{display:flex;align-items:center;justify-content:space-between;gap:.6rem;
      background:#fff;border:1px solid #F3C9C4;border-radius:8px;padding:.45rem .6rem}
    .a1-cob-pagar li small{display:block;color:#8A4A44;font-size:.72rem}
    .a1-cob-pagar a{background:#B8433A;color:#fff;border-radius:7px;padding:.4rem .7rem;
      font-weight:700;text-decoration:none;white-space:nowrap}
    .a1-cob-pagar a:hover{background:#9C372F}
    .a1-cob-pagar p{margin:.5rem 0 0;font-size:.74rem;color:#8A4A44}
  `;
  document.head.appendChild(st);
}

/**
 * Mostra (ou limpa) as faturas logo depois da caixa de erro do login.
 * @param {HTMLElement|null} depoisDe a caixa de erro
 * @param {any} c o que a1CobrancaBloqueio devolveu (ou null para limpar)
 */
export function mostrarPagamentoNoLogin(depoisDe, c) {
  const velho = document.getElementById('a1-cob-pagar');
  if (velho) velho.remove();
  if (!depoisDe || !c || !c.gestor) return;
  estilo();
  const faturas = Array.isArray(c.faturas) ? c.faturas : [];
  const box = document.createElement('div');
  box.id = 'a1-cob-pagar';
  box.className = 'a1-cob-pagar';
  box.innerHTML =
    `<h4>Faturas vencidas${c.dias_atraso ? ` (a mais antiga há ${esc(String(c.dias_atraso))} dias)` : ''}</h4>` +
    (faturas.length
      ? `<ul>${faturas
          .map(f => {
            const link = linkSeguro(f.link);
            return `<li><span><b>${esc(brl(f.valor))}</b><small>Venceu em ${esc(data(f.vencimento))}${
              f.descricao ? ' · ' + esc(f.descricao) : ''
            }</small></span>${
              link ? `<a href="${esc(link)}" target="_blank" rel="noopener noreferrer">Pagar</a>` : ''
            }</li>`;
          })
          .join('')}</ul>`
      : '<p>Nenhuma fatura vencida encontrada. Se você acabou de pagar, aguarde alguns minutos e entre de novo.</p>') +
    '<p>Pix, boleto ou cartão, na página da fatura. Já pagou? A confirmação libera o acesso automaticamente.</p>';
  depoisDe.insertAdjacentElement('afterend', box);
}
