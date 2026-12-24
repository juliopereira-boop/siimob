// @ts-check
// ─── Financeiro › Regras de comissão ─────────────────────────────────────
// /financeiro/regras
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { esc } from '../../../shared/utils/texto.js';
import { gravar } from '../banco.js';
import {
  $,
  abrirModal,
  aviso,
  brl,
  campo,
  marcado,
  num,
  opcoes,
  opcoesLista,
  pct,
  selo,
  tabela
} from '../base.js';
import { BASES, G, LIBERACAO, ORIGENS, PAPEIS } from '../estado.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnNovaRegra: () => formRegra(null),
  fnEditarRegra: el => formRegra(el.dataset.id || null),
  fnRegraCalculo: () => mostrarCalculo()
});

export function regras() {
  const linha = (/** @type {any} */ r) => `<tr data-id="${esc(r.id)}">
      <td>${esc(r.nome)}${r.ativo ? '' : ` ${selo('off', 'Inativa')}`}</td>
      <td>${r.direcao === 'receber' ? selo('ok', 'Empresa recebe') : selo('info', `Paga ${PAPEIS[r.papel] || r.papel}`)}</td>
      <td>${esc(r.tipo_calculo === 'fixo' ? brl(r.valor_fixo) : pct(r.percentual))}<small>${r.tipo_calculo === 'fixo' ? 'valor fixo' : `de ${esc((BASES[r.base] || r.base).toLowerCase())}`}${Number(r.imposto_pct) ? ` · −${esc(pct(r.imposto_pct))} imposto` : ''}</small></td>
      <td>${esc(LIBERACAO[r.liberacao] || r.liberacao)}</td>
      <td>${esc([r.origem !== 'todas' ? ORIGENS[r.origem] : '', r.empreendimento || '', r.partner_id ? (G.parceiros.find(p => p.id === r.partner_id) || {}).name || 'parceiro' : ''].filter(Boolean).join(' · ') || 'Geral')}</td>
      <td class="lc-num">${esc(String(r.prioridade))}</td>
      <td class="lc-acoes"><button class="lc-btn lc-btn-p" data-acao="fnEditarRegra" data-id="${esc(r.id)}">Editar</button>
        <button class="lc-btn lc-btn-p lc-perigo" data-acao="fnExcluirRegra" data-id="${esc(r.id)}">Excluir</button></td></tr>`;
  return `<p class="lc-dica">Para cada papel vale <b>uma</b> regra por negócio: a mais específica (parceiro &gt; empreendimento &gt; origem &gt; geral) e, entre iguais, a de maior prioridade. "Ao receber" libera na proporção do que a empresa já recebeu daquele negócio. Mudar uma regra não mexe nas comissões já calculadas: use "Recalcular" no negócio.</p>
    ${tabela(
      ['Regra', 'Direção', 'Cálculo', 'Liberação', 'Vale para', 'Prioridade', ''],
      G.regras.map(linha),
      'Nenhuma regra. Use as regras-modelo do seu tipo de empresa como ponto de partida.'
    )}`;
}

// ─── Regras ──────────────────────────────────────────────────────────────────
function formRegra(/** @type {string|null} */ id) {
  const r = G.regras.find(x => x.id === id) || {
    direcao: 'pagar',
    papel: 'corretor',
    base: 'comissao_empresa',
    tipo_calculo: 'percentual',
    liberacao: 'recebimento',
    origem: 'todas',
    prioridade: 0,
    imposto_pct: 0,
    ativo: true
  };
  abrirModal(
    id ? 'Editar regra' : 'Nova regra de comissão',
    `<div class="lc-form">
      <label class="lc-largo">Nome *<input id="fr-nome" maxlength="120" value="${esc(r.nome || '')}" placeholder="Ex.: Corretor 40% da comissão"></label>
      <label>Quem<select id="fr-papel" data-acao-change="fnRegraCalculo">${opcoes(
        {
          empresa: 'Empresa (o que ela recebe)',
          ...Object.fromEntries(
            Object.entries(PAPEIS)
              .filter(([k]) => k !== 'empresa')
              .map(([k, v]) => [k, `Pagar: ${v}`])
          )
        },
        r.direcao === 'receber' ? 'empresa' : r.papel
      )}</select></label>
      <label>Base<select id="fr-base" data-acao-change="fnRegraCalculo">${opcoes(BASES, r.base)}</select></label>
      <label>Cálculo<select id="fr-calc" data-acao-change="fnRegraCalculo">${opcoes({ percentual: 'Percentual', fixo: 'Valor fixo' }, r.tipo_calculo)}</select></label>
      <label id="fr-pct-w">Percentual (%)<input id="fr-pct" inputmode="decimal" value="${esc(r.percentual ?? '')}"></label>
      <label id="fr-fixo-w">Valor fixo (R$)<input id="fr-fixo" inputmode="decimal" value="${esc(r.valor_fixo ?? '')}"></label>
      <label>Imposto descontado antes (%)<input id="fr-imp" inputmode="decimal" value="${esc(r.imposto_pct ?? 0)}"></label>
      <label>Libera<select id="fr-lib">${opcoes(LIBERACAO, r.liberacao)}</select></label>
      <label id="fr-pag-w">Quem paga a empresa<input id="fr-pag" maxlength="120" value="${esc(r.pagador || '')}" placeholder="Ex.: Construtora, Banco, Cliente"></label>
      <fieldset class="lc-largo"><legend>Vale para (deixe em branco para todos)</legend><div class="lc-form">
        <label>Origem<select id="fr-origem">${opcoes({ todas: 'Todas', ...ORIGENS }, r.origem)}</select></label>
        <label>Empreendimento<input id="fr-emp" maxlength="160" value="${esc(r.empreendimento || '')}"></label>
        <label id="fr-par-w">Só este parceiro<select id="fr-par">${opcoesLista(G.parceiros, r.partner_id || null, '— qualquer um —')}</select></label>
      </div></fieldset>
      <label>Prioridade<input id="fr-prio" type="number" value="${esc(r.prioridade ?? 0)}"></label>
      <label class="lc-check"><input type="checkbox" id="fr-ativo"${r.ativo !== false ? ' checked' : ''}> Ativa</label>
      <p class="lc-largo lc-dica" id="fr-dica"></p>
    </div>`,
    async () => {
      const papel = campo('fr-papel');
      const direcao = papel === 'empresa' ? 'receber' : 'pagar';
      const tipo = campo('fr-calc');
      const n = (/** @type {string} */ k) => (campo(k) ? num(campo(k)) : null);
      const pctV = n('fr-pct');
      const fixo = n('fr-fixo');
      const imp = n('fr-imp') ?? 0;
      if (campo('fr-nome').length < 2) throw new Error('Informe o nome da regra.');
      if (tipo === 'percentual' && (pctV == null || !Number.isFinite(pctV) || pctV < 0 || pctV > 100))
        throw new Error('Percentual de 0 a 100.');
      if (tipo === 'fixo' && (fixo == null || !Number.isFinite(fixo) || fixo < 0))
        throw new Error('Informe o valor fixo.');
      if (!Number.isFinite(imp) || imp < 0 || imp > 100) throw new Error('Imposto de 0 a 100%.');
      if (direcao === 'receber' && campo('fr-base') === 'comissao_empresa')
        throw new Error('O que a empresa recebe não pode ter como base a própria comissão.');
      await gravar(
        'a1_fin_regras',
        {
          ...(id ? {} : { tenant_id: (A1.user || {}).tenant_id }),
          nome: campo('fr-nome'),
          direcao,
          papel,
          base: campo('fr-base'),
          tipo_calculo: tipo,
          percentual: tipo === 'percentual' ? pctV : null,
          valor_fixo: tipo === 'fixo' ? fixo : null,
          imposto_pct: imp,
          liberacao: campo('fr-lib'),
          pagador: direcao === 'receber' ? campo('fr-pag') || null : null,
          origem: campo('fr-origem'),
          empreendimento: campo('fr-emp') || null,
          partner_id: direcao === 'pagar' ? campo('fr-par') || null : null,
          prioridade: Math.round(Number(campo('fr-prio')) || 0),
          ativo: marcado('fr-ativo'),
          atualizado_em: new Date().toISOString()
        },
        id
      );
      aviso('Regra salva. Use "Recalcular" nos negócios que já existiam, se quiser aplicá-la a eles.');
    }
  );
  mostrarCalculo();
}
function mostrarCalculo() {
  const p = document.getElementById('fr-papel');
  if (!p) return;
  const receber = /** @type {HTMLSelectElement} */ (p).value === 'empresa';
  const fixo = campo('fr-calc') === 'fixo';
  $('fr-pct-w').hidden = fixo;
  $('fr-fixo-w').hidden = !fixo;
  $('fr-pag-w').hidden = !receber;
  $('fr-par-w').hidden = receber;
  const base = /** @type {HTMLSelectElement} */ ($('fr-base'));
  const opcaoEmpresa = /** @type {HTMLOptionElement|null} */ (
    base.querySelector('option[value="comissao_empresa"]')
  );
  if (opcaoEmpresa) opcaoEmpresa.disabled = receber;
  if (receber && base.value === 'comissao_empresa') base.value = 'valor';
  $('fr-dica').textContent = receber
    ? 'O que a empresa ganha no negócio. Vira uma conta a receber; quando ela recebe, libera as comissões "ao receber" na mesma proporção.'
    : base.value === 'comissao_empresa'
      ? 'Percentual sobre o que a empresa recebe no negócio (ex.: corretor fica com 40% da comissão da imobiliária).'
      : 'Percentual sobre o valor do negócio (ou do financiado), mesmo sem comissão da empresa (ex.: construtora paga 4% à imobiliária).';
}
