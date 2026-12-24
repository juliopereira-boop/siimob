// @ts-check
// ─── Locação › Lançamentos à espera do repasse ───────────────────────────
// Despesa ou crédito do proprietário que ainda não entrou num repasse. O
// lançamento era gravado e não aparecia em lugar nenhum: quem errava o valor só
// descobria no repasse pronto. Aparece em Repasses e na ficha do contrato, e dá
// para excluir enquanto espera. Depois disso o banco não deixa mais mexer
// (gatilho a1_lc_lancamento_trava).
import {
  $,
  ERROS,
  G,
  brl,
  contrato,
  data,
  executar,
  idContrato,
  imovel,
  motivo,
  nomeImovel,
  pessoa,
  tabela
} from '../../../modules/locacao/base.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { abrirContrato } from './contratos.js';

acoes({
  lcExcluirLancamento: el => excluir(el.dataset.id || '')
});

const pendentes = () => G.lancamentos.filter(x => !x.repasse_id);
const dono = (/** @type {any} */ x) =>
  x.proprietario_id
    ? (pessoa(x.proprietario_id) || {}).nome || '—'
    : 'Todos os proprietários, pela parte de cada um';
// Positivo é despesa (sai do repasse); negativo é crédito (soma).
const valor = (/** @type {any} */ x) =>
  `${Number(x.valor) >= 0 ? '− ' : '+ '}${brl(Math.abs(Number(x.valor)))}`;
const tipo = (/** @type {any} */ x) => (Number(x.valor) >= 0 ? 'Despesa' : 'Crédito');
const botao = (/** @type {any} */ x) =>
  `<button type="button" class="lc-btn lc-btn-p lc-perigo" data-acao="lcExcluirLancamento" data-id="${esc(x.id)}">Excluir</button>`;

/** O bloco da aba Repasses. Vazio quando nada espera. */
export function lancamentosPendentes() {
  const l = pendentes();
  if (!l.length) return '';
  return `<h3 class="lc-ficha-h">Lançamentos à espera do próximo repasse</h3>${tabela(
    ['Lançado em', 'Contrato', 'Imóvel', 'Descrição', 'De quem', 'Tipo', 'Valor', ''],
    l.map(x => {
      const c = contrato(x.contrato_id);
      return `<tr data-id="${esc(x.id)}">
        <td>${esc(data(x.data || x.criado_em))}</td>
        <td>${esc(idContrato(c))}</td>
        <td>${esc(nomeImovel(imovel(c && c.imovel_id)))}</td>
        <td>${esc(x.descricao)}</td>
        <td>${esc(dono(x))}</td>
        <td>${esc(tipo(x))}</td>
        <td class="lc-num">${esc(valor(x))}</td>
        <td class="lc-acoes">${botao(x)}</td></tr>`;
    })
  )}`;
}

/** O bloco da ficha do contrato, onde se lança. */
export function lancamentosDoContrato(/** @type {string} */ id) {
  const l = pendentes().filter(x => x.contrato_id === id);
  return `<h3 class="lc-ficha-h">Lançamentos à espera do próximo repasse</h3>${
    l.length
      ? `<ul class="lc-lista">${l
          .map(
            x =>
              `<li><span>${esc(tipo(x))} · ${esc(x.descricao)} · ${esc(valor(x))}<small>${esc(dono(x))}</small></span>${botao(x)}</li>`
          )
          .join('')}</ul>`
      : '<p class="lc-dica">Nenhum lançamento à espera.</p>'
  }`;
}

async function excluir(/** @type {string} */ id) {
  const x = G.lancamentos.find(l => l.id === id);
  if (!x) return;
  if (!confirm(`Excluir o lançamento "${x.descricao}" (${valor(x)})? Ele não entra no próximo repasse.`))
    return;
  const naFicha = !$('lc-fundo').hidden;
  await executar(async () => {
    const r = await fetch(
      `${A1.rest('a1_lc_lancamentos')}?id=eq.${encodeURIComponent(id)}&repasse_id=is.null`,
      {
        method: 'DELETE',
        headers: A1.returnHeaders()
      }
    );
    if (!r.ok) throw new Error(await motivo(r));
    // Zero linhas: a cobrança foi baixada neste meio-tempo e o levou.
    const apagadas = await r.json().catch(() => []);
    if (!Array.isArray(apagadas) || !apagadas.length) throw new Error(ERROS.lancamento_ja_repassado);
  }, 'Lançamento excluído.');
  if (naFicha) abrirContrato(x.contrato_id);
}
