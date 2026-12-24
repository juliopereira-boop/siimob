// @ts-check
// ─── Financeiro › Contas e categorias ────────────────────────────────────
// /financeiro/cadastros
import { cadastrosCarteira } from '../../../modules/financeiro/carteira.js';
import { GRUPOS, cadastrosCentros, grupoPadrao } from '../../../modules/financeiro/dre.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { gravar } from '../banco.js';
import {
  abrirModal,
  aviso,
  brl,
  campo,
  categoria,
  conta,
  data,
  num,
  opcoes,
  opcoesLista,
  selo,
  tabela
} from '../base.js';
import { G, TIPOS_CONTA } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnNovaConta: () => formConta(null),
  fnEditarConta: el => formConta(el.dataset.id || null),
  fnNovaCategoria: () => formCategoria(null),
  fnEditarCategoria: el => formCategoria(el.dataset.id || null)
});

export function cadastros() {
  const etapas = (/** @type {string} */ m) =>
    G.etapas.filter(e => e.module_key === m).map(e => ({ id: e.id, nome: e.name }));
  const cfg = G.config || {};
  return `<section class="lc-bloco fn-sec"><h3>Ligação com os outros módulos</h3>
      <div class="lc-form">
        <label>Etapa do Repasse que marca "contrato assinado"<select id="fc-repasse">${opcoesLista(etapas('repasse'), cfg.etapa_repasse || null)}</select></label>
        <label>Etapa do Registro que marca "serviço concluído"<select id="fc-registro">${opcoesLista(etapas('registro'), cfg.etapa_registro || null)}</select></label>
        <label>Prazo para receber a comissão (dias)<input id="fc-prazo" type="number" min="0" max="365" value="${esc(cfg.prazo_receber_dias ?? 30)}"></label>
        <label>Conta padrão das baixas<select id="fc-conta">${opcoesLista(
          G.contas.filter(c => c.ativo),
          cfg.conta_padrao || null
        )}</select></label>
      </div>
      <p class="lc-dica">Leads: o lead que entra na etapa com o selo <b>Ganho</b> vira negócio (se a empresa não tem o módulo Venda; com ele, quem gera é a venda no <b>Vendido</b>). Repasse: na etapa escolhida, a venda ligada ao processo libera as comissões "na assinatura"; sem venda, o processo vira negócio (correspondente). Registro: a etapa escolhida gera o negócio do despachante.</p>
      <button type="button" class="lc-btn lc-btn-forte" data-acao="fnSalvarConfig">Salvar</button>
    </section>
    <section class="lc-bloco fn-sec"><h3>Contas <button type="button" class="lc-btn lc-btn-p" data-acao="fnNovaConta">+ Conta</button></h3>
      ${tabela(
        ['Conta', 'Tipo', 'Banco', 'Saldo inicial', ''],
        G.contas.map(
          c => `<tr><td>${esc(c.nome)}${c.ativo ? '' : ` ${selo('off', 'Inativa')}`}</td><td>${esc(TIPOS_CONTA[c.tipo] || c.tipo)}</td>
            <td>${esc([c.banco, c.agencia, c.conta].filter(Boolean).join(' · '))}</td>
            <td class="lc-num">${esc(brl(c.saldo_inicial))}<small>em ${esc(data(c.saldo_inicial_em))}</small></td>
            <td class="lc-acoes"><button class="lc-btn lc-btn-p" data-acao="fnEditarConta" data-id="${esc(c.id)}">Editar</button></td></tr>`
        )
      )}</section>
    <section class="lc-bloco fn-sec"><h3>Categorias <button type="button" class="lc-btn lc-btn-p" data-acao="fnNovaCategoria">+ Categoria</button></h3>
      ${tabela(
        ['Categoria', 'Tipo', 'Grupo no DRE', ''],
        G.categorias.map(
          c => `<tr><td>${esc(c.nome)}${c.chave ? ` ${selo('info', 'do sistema')}` : ''}${c.ativo ? '' : ` ${selo('off', 'Inativa')}`}</td>
            <td>${c.tipo === 'receita' ? selo('ok', 'Receita') : selo('erro', 'Despesa')}</td>
            <td>${esc(GRUPOS[grupoPadrao(c)] || '')}${c.grupo_dre ? '' : '<small>padrão</small>'}</td>
            <td class="lc-acoes"><button class="lc-btn lc-btn-p" data-acao="fnEditarCategoria" data-id="${esc(c.id)}">Editar</button></td></tr>`
        )
      )}</section>
    ${cadastrosCentros()}
    ${cadastrosCarteira()}`;
}

// ─── Cadastros ───────────────────────────────────────────────────────────────
function formConta(/** @type {string|null} */ id) {
  const c = conta(id) || { tipo: 'banco', saldo_inicial: 0, saldo_inicial_em: hojeISO(), ativo: true };
  abrirModal(
    id ? 'Editar conta' : 'Nova conta',
    `<div class="lc-form">
      <label class="lc-largo">Nome *<input id="fo-nome" maxlength="80" value="${esc(c.nome || '')}" placeholder="Ex.: Banco do Brasil PJ"></label>
      <label>Tipo<select id="fo-tipo">${opcoes(TIPOS_CONTA, c.tipo)}</select></label>
      <label>Banco<input id="fo-banco" maxlength="80" value="${esc(c.banco || '')}"></label>
      <label>Agência<input id="fo-ag" maxlength="20" value="${esc(c.agencia || '')}"></label>
      <label>Conta<input id="fo-conta" maxlength="30" value="${esc(c.conta || '')}"></label>
      <label>Saldo inicial (R$)<input id="fo-saldo" inputmode="decimal" value="${esc(c.saldo_inicial ?? 0)}"></label>
      <label>Saldo em<input id="fo-saldo-em" type="date" value="${esc(c.saldo_inicial_em || hojeISO())}"></label>
      ${id ? `<label class="lc-check"><input type="checkbox" id="fo-ativo"${c.ativo ? ' checked' : ''}> Ativa</label>` : ''}
    </div>`,
    async () => {
      const saldo = num(campo('fo-saldo') || '0');
      if (campo('fo-nome').length < 2) throw new Error('Informe o nome.');
      if (!Number.isFinite(saldo)) throw new Error('Saldo inicial inválido.');
      const ativo = document.getElementById('fo-ativo');
      await gravar(
        'a1_fin_contas',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id }),
          nome: campo('fo-nome'),
          tipo: campo('fo-tipo'),
          banco: campo('fo-banco') || null,
          agencia: campo('fo-ag') || null,
          conta: campo('fo-conta') || null,
          saldo_inicial: saldo,
          saldo_inicial_em: campo('fo-saldo-em') || hojeISO(),
          ativo: ativo ? /** @type {HTMLInputElement} */ (ativo).checked : true
        },
        id
      );
      aviso('Conta salva.');
    }
  );
}

function formCategoria(/** @type {string|null} */ id) {
  const c = categoria(id) || { tipo: 'despesa', ativo: true };
  abrirModal(
    id ? 'Editar categoria' : 'Nova categoria',
    `<div class="lc-form">
      <label class="lc-largo">Nome *<input id="fa-nome" maxlength="80" value="${esc(c.nome || '')}"></label>
      <label>Tipo<select id="fa-tipo"${c.chave ? ' disabled' : ''}>${opcoes({ receita: 'Receita', despesa: 'Despesa' }, c.tipo)}</select></label>
      <label>Grupo no DRE<select id="fa-grupo">${opcoes({ '': 'Automático (pelo tipo)', ...GRUPOS }, c.grupo_dre || '')}</select></label>
      ${id ? `<label class="lc-check"><input type="checkbox" id="fa-ativo"${c.ativo ? ' checked' : ''}> Ativa</label>` : ''}
      ${c.chave ? '<p class="lc-largo lc-dica">Categoria do sistema: o nome pode mudar, o tipo não (os lançamentos automáticos usam ela).</p>' : ''}
    </div>`,
    async () => {
      if (campo('fa-nome').length < 2) throw new Error('Informe o nome.');
      const ativo = document.getElementById('fa-ativo');
      await gravar(
        'a1_fin_categorias',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id }),
          nome: campo('fa-nome'),
          ...(c.chave ? {} : { tipo: campo('fa-tipo') }),
          grupo_dre: campo('fa-grupo') || null,
          ativo: ativo ? /** @type {HTMLInputElement} */ (ativo).checked : true
        },
        id
      );
      aviso('Categoria salva.');
    }
  );
}
