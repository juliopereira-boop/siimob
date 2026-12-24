// ─── Venda › Dossiê › Proposta ───────────────────────────────────────────
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import { brl, idOuNulo, mascaraMoeda, mensagemErro, paraCentavos, selVinculo, toast } from '../../base.js';
import { G } from '../../estado.js';
import {
  ehGestor,
  nomeCorretor,
  nomeImobiliaria,
  perm,
  podeEditarNaSituacao,
  roteamentoDeAnalistasAtivo
} from '../../regras.js';
import { renderVistas } from '../listagem.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  salvarProposta
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  adicionarCondicaoProposta: () => adicionarCondicaoProposta(),
  moedaDaCondicao: el => {
    mascaraMoeda(el);
    sincronizarCondicoesProposta();
  },
  moedaDaProposta: el => {
    mascaraMoeda(el);
    conferirProposta();
  },
  removerCondicaoProposta: el => removerCondicaoProposta(Number(el.dataset.indice)),
  salvarProposta: () => salvarProposta(),
  sincronizarCondicoesProposta: () => sincronizarCondicoesProposta()
});

export function dosProposta() {
  const co = G.atual,
    p = co.proposta || {},
    pode = podeEditarNaSituacao(co.situacao_id);
  const cr = (co.origem_snapshot || {}).credito || {};
  const aprovado = cr.valor_total || 0;
  return `
    <div class="fgrid">
      <div class="fg"><label>Valor da venda (R$)</label>
        <input id="p-venda" value="${p.valor_venda != null ? esc((p.valor_venda / 100).toFixed(2).replace('.', ',')) : ''}"
               inputmode="decimal" ${pode ? '' : 'disabled'} data-acao-input="moedaDaProposta"></div>
      <div class="fg"><label>Recursos próprios necessários (R$)</label>
        <input id="p-entrada" value="" inputmode="decimal" disabled></div>
      <div class="fg"><label>Desconto concedido (R$)</label>
        <input id="p-desc" value="${p.desconto != null ? esc((p.desconto / 100).toFixed(2).replace('.', ',')) : ''}"
               inputmode="decimal" ${pode ? '' : 'disabled'} data-acao-input="mascaraMoeda"></div>
      <div class="fg"><label>Comissão (%)</label>
        <input id="p-com" type="number" step="0.01" min="0" max="100" value="${esc(p.comissao_pct != null ? p.comissao_pct : '')}" ${pode ? '' : 'disabled'}></div>
      <div class="fg full"><label>Observações da negociação</label>
        <textarea id="p-obs" rows="3" ${pode ? '' : 'disabled'}>${esc(p.observacoes || '')}</textarea></div>
    </div>
    <div class="sec-title">Condições de pagamento</div>
    <div id="p-condicoes"></div>
    ${pode ? '<button type="button" class="btn btn-ghost btn-sm" style="margin-top:.55rem" data-acao="adicionarCondicaoProposta">+ Adicionar condição</button>' : ''}
    <div id="p-conferencia" style="margin-top:.9rem"></div>
    ${secaoVinculos(co, pode)}
    <div class="sec-title">Crédito aprovado na origem</div>
    <div class="fgrid">
      <div class="fg"><label>Financiado</label><input value="${esc(brl(cr.valor_aprovado))}" disabled></div>
      <div class="fg"><label>Subsídio</label><input value="${esc(brl(cr.valor_subsidio))}" disabled></div>
      <div class="fg"><label>FGTS</label><input value="${esc(brl(cr.valor_fgts))}" disabled></div>
      <div class="fg"><label>Total aprovado</label><input value="${esc(brl(aprovado))}" disabled></div>
    </div>
    ${pode ? `<div style="margin-top:1rem"><button class="btn btn-primary btn-sm" data-acao="salvarProposta">Salvar proposta</button></div>` : ''}`;
}

// Quem responde por este negócio. Três seletores, três colunas de a1_comerciais.
//
// A empresa só o gestor troca: o gatilho a1_comerciais_trava (2026-09-04) recusa
// mudança em corretor_id/empresa_id de quem não é gestor com
// `redistribuir_carteira_e_do_gestor` — redistribuir carteira é decisão de
// gestão, não de quem está no negócio. Desenhar o campo aberto e deixar o banco
// recusar depois seria prometer o que não se cumpre.
function secaoVinculos(co, pode) {
  const podeEmpresa = pode && (ehGestor() || perm('gerente'));
  const roteando = roteamentoDeAnalistasAtivo();
  return `
    <div class="sec-title">Quem responde por este negócio</div>
    <div class="fgrid">
      <div class="fg"><label>Imobiliária</label><input value="${esc(nomeImobiliaria(co.imobiliaria_id) || 'Não informada')}" disabled></div>
      <div class="fg"><label>Corretor</label><input value="${esc(nomeCorretor(co.corretor_id) || 'Não informado')}" disabled></div>
      <div class="fg"><label>Empresa correspondente</label>
        ${selVinculo('p-empresa', G.empresas, co.empresa_id, !podeEmpresa)}
        ${pode && !podeEmpresa ? '<div class="sub" style="margin-top:.25rem">Trocar a empresa é do gestor: é ela que decide quem enxerga o negócio.</div>' : ''}</div>
      <div class="fg"><label>Usuário correspondente</label>
        ${selVinculo('p-correspondente', G.ccas, co.correspondente_id, !pode)}</div>
      <div class="fg"><label>Analista</label>
        ${selVinculo('p-analista', G.analistas, co.analista_id, !pode || roteando)}
        ${roteando ? '<div class="sub" style="margin-top:.25rem">Quem escolhe o analista é o <strong>Roteamento de Analistas</strong>, não este campo.</div>' : ''}</div>
    </div>`;
}

// O aviso mais útil desta tela: a venda passou do que o crédito cobre. Melhor
// descobrir na negociação do que na assinatura.
// As séries que a Disposição grava na proposta quando a venda nasce de uma
// reserva. As quatro primeiras eram as únicas da tela; com só elas, uma venda
// vinda da reserva com Sinal ou Chaves abria com o select em "Ato" e, ao
// salvar, a condição virava Ato sem ninguém pedir.
const TIPOS_CONDICAO = {
  ATO: 'Ato',
  MENSAL: 'Parcelas mensais',
  SEMESTRAL: 'Parcelas semestrais',
  ANUAL: 'Parcelas anuais',
  SINAL: 'Sinal',
  BIMESTRAL: 'Parcelas bimestrais',
  TRIMESTRAL: 'Parcelas trimestrais',
  INTERMEDIARIA: 'Intermediárias',
  CHAVES: 'Chaves',
  A_VISTA: 'À vista'
};
// Tipo fora da lista (um parâmetro próprio da construtora, como Financiamento
// direto pago pelo cliente) ganha a própria opção com o nome que veio da
// reserva, em vez de sumir.
function opcoesCondicao(c) {
  const tipos = { ...TIPOS_CONDICAO };
  if (c.tipo && !tipos[c.tipo]) tipos[c.tipo] = c.nome || c.tipo;
  return Object.entries(tipos)
    .map(([t, rot]) => `<option value="${esc(t)}" ${c.tipo === t ? 'selected' : ''}>${esc(rot)}</option>`)
    .join('');
}
function condicoesPropostaDaTela() {
  return [...document.querySelectorAll('#p-condicoes .condicao-proposta')].map(l => ({
    tipo: l.querySelector('[data-campo="tipo"]').value,
    // O nome do parâmetro só vale enquanto o tipo for o que veio com ele.
    nome: l.querySelector('[data-campo="tipo"]').value === l.dataset.tipo ? l.dataset.nome || null : null,
    quantidade: Math.max(1, parseInt(l.querySelector('[data-campo="quantidade"]').value, 10) || 1),
    valor: paraCentavos(l.querySelector('[data-campo="valor"]').value) || 0,
    vencimento_inicial: l.querySelector('[data-campo="vencimento"]')?.value || null
  }));
}
function condicoesAtuaisProposta() {
  const p = G.atual.proposta || {};
  if (Array.isArray(G.condicoesProposta)) return G.condicoesProposta;
  if (Array.isArray(p.condicoes_pagamento)) return p.condicoes_pagamento;
  return p.valor_entrada ? [{ tipo: 'ATO', quantidade: 1, valor: p.valor_entrada }] : [];
}
function totalCondicoesProposta(condicoes) {
  return condicoes.reduce((total, c) => total + c.quantidade * c.valor, 0);
}
export function renderCondicoesProposta() {
  const area = document.getElementById('p-condicoes');
  if (!area) return;
  const pode = podeEditarNaSituacao(G.atual.situacao_id);
  const condicoes = condicoesAtuaisProposta();
  area.innerHTML =
    condicoes
      .map(
        (c, i) => `
    <div class="fgrid condicao-proposta" data-tipo="${esc(c.tipo || '')}" data-nome="${esc(c.nome || '')}" style="margin:.45rem 0;padding:.55rem;border:1px solid var(--border);border-radius:8px">
      <div class="fg"><label>Condição</label><select data-campo="tipo" ${pode ? '' : 'disabled'} data-acao-change="sincronizarCondicoesProposta">
        ${opcoesCondicao(c)}
      </select></div>
      <div class="fg"><label>Quantidade</label><input data-campo="quantidade" type="number" min="1" value="${esc(c.quantidade || 1)}" ${pode ? '' : 'disabled'} data-acao-input="sincronizarCondicoesProposta"></div>
      <div class="fg"><label>Valor por parcela (R$)</label><input data-campo="valor" inputmode="decimal" value="${esc(c.valor ? (c.valor / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')}" ${pode ? '' : 'disabled'} data-acao-input="moedaDaCondicao"></div>
      <div class="fg"><label>1º vencimento</label><input data-campo="vencimento" type="date" value="${esc(c.vencimento_inicial || '')}" ${pode ? '' : 'disabled'} data-acao-change="sincronizarCondicoesProposta"></div>
      ${pode ? `<div class="fg" style="justify-content:end"><button type="button" class="btn btn-danger btn-sm" data-acao="removerCondicaoProposta" data-indice="${esc(i)}">Remover</button></div>` : ''}
    </div>`
      )
      .join('') || '<div class="sub">Nenhuma condição registrada.</div>';
}
function sincronizarCondicoesProposta() {
  G.condicoesProposta = condicoesPropostaDaTela();
  conferirProposta();
}
function adicionarCondicaoProposta() {
  G.condicoesProposta = condicoesPropostaDaTela();
  G.condicoesProposta.push({ tipo: 'ATO', quantidade: 1, valor: 0, vencimento_inicial: null });
  renderCondicoesProposta();
  conferirProposta();
}
function removerCondicaoProposta(indice) {
  G.condicoesProposta = condicoesPropostaDaTela().filter((_, i) => i !== indice);
  renderCondicoesProposta();
  conferirProposta();
}
export function conferirProposta() {
  const el = document.getElementById('p-conferencia');
  if (!el) return;
  const cr = (G.atual.origem_snapshot || {}).credito || {};
  const aprovado = Number(cr.valor_total) || 0;
  const vendaEl = document.getElementById('p-venda');
  const entradaEl = document.getElementById('p-entrada');
  mascaraMoeda(vendaEl);
  const venda = paraCentavos(vendaEl.value) || 0;
  const esperado = Math.max(0, venda - aprovado);
  const entrada = totalCondicoesProposta(condicoesPropostaDaTela());
  entradaEl.value = venda
    ? (esperado / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '';
  if (!venda || !aprovado) {
    el.innerHTML = '';
    return;
  }
  const diferenca = entrada - esperado;
  el.innerHTML =
    diferenca > 0
      ? `<div class="aviso w">As condições ultrapassam os recursos próprios necessários em <strong>${esc(brl(diferenca))}</strong>.</div>`
      : diferenca < 0
        ? `<div class="aviso w">Faltam <strong>${esc(brl(-diferenca))}</strong> nas condições para completar os recursos próprios.</div>`
        : `<div class="aviso s">Condições de pagamento fecham exatamente os recursos próprios.</div>`;
}

async function salvarProposta() {
  const co = G.atual;
  const condicoes = condicoesPropostaDaTela();
  const proposta = {
    valor_venda: paraCentavos(document.getElementById('p-venda').value),
    valor_entrada: Math.max(
      0,
      (paraCentavos(document.getElementById('p-venda').value) || 0) -
        (Number(((co.origem_snapshot || {}).credito || {}).valor_total) || 0)
    ),
    condicoes_pagamento: condicoes,
    desconto: paraCentavos(document.getElementById('p-desc').value),
    comissao_pct: parseFloat(document.getElementById('p-com').value) || null,
    observacoes: document.getElementById('p-obs').value || null
  };
  // Os três vínculos vão no MESMO salvamento. Botão próprio para eles seria mais
  // um lugar de onde sair sem salvar: o gestor troca o analista, fecha o dossiê
  // e jura que trocou.
  const corpo = {
    proposta,
    empresa_id: idOuNulo('p-empresa'),
    correspondente_id: idOuNulo('p-correspondente'),
    analista_id: idOuNulo('p-analista')
  };
  const res = await fetch(`${A1.rest('a1_comerciais')}?id=eq.${co.id}`, {
    method: 'PATCH',
    headers: A1.headers(),
    body: JSON.stringify(corpo)
  });
  if (!res.ok) {
    toast(await mensagemErro(res, 'Não foi possível salvar a proposta.'), 'error');
    return;
  }
  Object.assign(co, corpo);
  toast('Proposta salva.', 'success');
  renderVistas();
}
