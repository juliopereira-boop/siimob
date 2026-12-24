// @ts-check
// ─── Financeiro › A receber, a pagar e fluxo ─────────────────────────────
// /financeiro/{receber,pagar,fluxo}
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { hojeISO } from '../../../shared/utils/datas.js';
import { esc } from '../../../shared/utils/texto.js';
import { gravar, rpc } from '../banco.js';
import {
  abrirModal,
  aviso,
  brl,
  campo,
  categoria,
  conta,
  data,
  idNeg,
  mes,
  motivo,
  negocio,
  num,
  opcoes,
  opcoesLista,
  selo,
  seloLanc,
  somaMes,
  somaMesData,
  stLanc,
  tabela,
  vencido
} from '../base.js';
import { FORMAS, G, TIPOS_CONTA } from '../estado.js';
import { emInativas, saldos, somaSaldos } from './painel.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  fnNovoLanc: el => formLancamento(null, el.dataset.tipo || 'pagar'),
  fnEditarLanc: el => formLancamento(el.dataset.id || null, ''),
  fnBaixar: el => formBaixa(el.dataset.id || '')
});

function lancamentos(/** @type {string} */ tipo) {
  const q = G.filtro.busca;
  const st = G.filtro.status;
  const l = G.lancamentos.filter(x => {
    if (x.tipo !== tipo) return false;
    const ref = x.status === 'pago' ? x.pago_em : x.vencimento;
    // vencido aparece em qualquer mês até ser resolvido
    if (
      !(
        String(ref).slice(0, 7) === G.filtro.mes ||
        (vencido(x) && G.filtro.mes >= String(x.vencimento).slice(0, 7))
      )
    )
      return false;
    if (st !== 'todas' && stLanc(x) !== st) return false;
    if (!q) return true;
    return `${x.descricao} ${x.pessoa || ''}`.toLowerCase().includes(q);
  });
  const total = l.filter(x => x.status !== 'cancelado').reduce((s, x) => s + Number(x.valor), 0);
  const feito = l.filter(x => x.status === 'pago').reduce((s, x) => s + Number(x.valor_pago), 0);
  return `<p class="lc-resumo">${esc(String(l.length))} lançamento(s) · total ${esc(brl(total))} · ${tipo === 'receber' ? 'recebido' : 'pago'} ${esc(brl(feito))}</p>${tabela(
    ['Vencimento', 'Descrição', 'Categoria', 'Pessoa', 'Valor', 'Situação', 'Baixa', ''],
    l.map(x => {
      const manual = x.origem === 'manual';
      const acoesL =
        x.status === 'aberto'
          ? `<button class="lc-btn lc-btn-p lc-btn-forte" data-acao="fnBaixar" data-id="${esc(x.id)}">${tipo === 'receber' ? 'Receber' : 'Pagar'}</button>${
              manual
                ? ` <button class="lc-btn lc-btn-p" data-acao="fnEditarLanc" data-id="${esc(x.id)}">Editar</button>
                    <button class="lc-btn lc-btn-p lc-perigo" data-acao="fnCancelarLanc" data-id="${esc(x.id)}">Cancelar</button>`
                : ''
            }`
          : x.status === 'pago' && x.origem !== 'locacao'
            ? `<button class="lc-btn lc-btn-p" data-acao="fnEstornar" data-id="${esc(x.id)}">Estornar</button>`
            : '';
      const n = negocio(x.negocio_id);
      return `<tr data-id="${esc(x.id)}">
        <td>${esc(data(x.vencimento))}</td>
        <td>${esc(x.descricao)}<small>${x.origem === 'comissao' ? `comissão${n ? ` · ${esc(idNeg(n))}` : ''}` : x.origem === 'locacao' ? 'Locação' : ''}${x.parcelas > 1 ? ` · parcela ${esc(String(x.parcela))}/${esc(String(x.parcelas))}` : ''}</small></td>
        <td>${esc((categoria(x.categoria_id) || {}).nome || '—')}</td>
        <td>${esc(x.pessoa || '')}</td>
        <td class="lc-num"><b>${esc(brl(x.valor))}</b></td>
        <td>${seloLanc(x)}</td>
        <td>${x.status === 'pago' ? `${esc(data(x.pago_em))}<small>${esc((conta(x.conta_id) || {}).nome || '')}${x.forma ? ` · ${esc(FORMAS[x.forma] || x.forma)}` : ''}</small>` : ''}</td>
        <td class="lc-acoes">${acoesL}</td></tr>`;
    }),
    `Nada ${tipo === 'receber' ? 'a receber' : 'a pagar'} em ${mes(G.filtro.mes)} com este filtro.`
  )}`;
}
export const receber = () => lancamentos('receber');
export const pagar = () => lancamentos('pagar');

export function fluxo() {
  const base = G.filtro.mes;
  const meses = Array.from({ length: 12 }, (_, i) => somaMes(base, i - 5));
  const atual = hojeISO().slice(0, 7);
  const sal = saldos();
  // Parte do mesmo "Saldo em contas" do Painel: só as ativas.
  let saldo = somaSaldos(sal.filter(c => c.ativo));
  const parado = emInativas(sal);
  // previsto: em aberto pelo vencimento; o atrasado entra no mês atual, e só nele.
  // Mês que passou não tem previsão: mostrar o atrasado lá e aqui repetia a conta.
  const previsto = (/** @type {any} */ x, /** @type {string} */ m) => {
    const v = String(x.vencimento).slice(0, 7);
    return m === atual ? v <= atual : m > atual && v === m;
  };
  const somaValor = (/** @type {any[]} */ l) => l.reduce((s, x) => s + Number(x.valor), 0);
  const parcelas = G.parcelasAbertas || [];
  const linhas = meses.map(m => {
    const real = G.lancamentos.filter(l => l.status === 'pago' && String(l.pago_em).slice(0, 7) === m);
    const ent = real.filter(l => l.tipo === 'receber').reduce((s, l) => s + Number(l.valor_pago), 0);
    const sai = real.filter(l => l.tipo === 'pagar').reduce((s, l) => s + Number(l.valor_pago), 0);
    const prev = G.lancamentos.filter(l => l.status === 'aberto' && previsto(l, m));
    // A parcela da carteira só vira lançamento quando é recebida: até lá, a
    // previsão dela vem da própria parcela.
    const cart = somaValor(parcelas.filter(p => previsto(p, m)));
    const pe = somaValor(prev.filter(l => l.tipo === 'receber')) + cart;
    const ps = somaValor(prev.filter(l => l.tipo === 'pagar'));
    let proj = '';
    if (m >= atual) {
      saldo += pe - ps;
      proj = brl(saldo);
    }
    return `<tr${m === atual ? ' class="fn-mes-atual"' : ''}><td><b>${esc(mes(m + '-01'))}</b></td>
      <td class="lc-num fn-entrada">${ent ? esc(brl(ent)) : '—'}</td><td class="lc-num fn-saida">${sai ? esc(brl(sai)) : '—'}</td>
      <td class="lc-num">${ent || sai ? esc(brl(ent - sai)) : '—'}</td>
      <td class="lc-num fn-entrada">${pe ? esc(brl(pe)) : '—'}${cart ? `<small>${esc(brl(cart))} da Carteira</small>` : ''}</td><td class="lc-num fn-saida">${ps ? esc(brl(ps)) : '—'}</td>
      <td class="lc-num"><b>${esc(proj || '—')}</b></td></tr>`;
  });
  const falhou = G.parcelasAbertas
    ? ''
    : '<p class="lc-previa fn-aviso">Não deu para ler as parcelas da Carteira agora: elas estão fora do A receber e do saldo projetado abaixo. Atualize a página para tentar de novo.</p>';
  return `${falhou}<div class="lc-tbl"><table><thead><tr><th>Mês</th><th>Entrou</th><th>Saiu</th><th>Resultado</th><th>A receber</th><th>A pagar</th><th>Saldo projetado</th></tr></thead>
    <tbody>${linhas.join('')}</tbody></table></div>
    <p class="lc-dica">Realizado pela data da baixa; previsto pelo vencimento (o que está atrasado conta no mês atual). O saldo projetado parte do saldo de hoje nas contas ativas${parado ? ` (${esc(brl(parado))} em conta inativa ficam de fora)` : ''}. As parcelas em aberto da Carteira entram pelo valor original, sem a correção futura.</p>
    <h3 class="lc-ficha-h">Saldo das contas</h3>${tabela(
      ['Conta', 'Tipo', 'Saldo inicial', 'Saldo hoje'],
      sal.map(
        c => `<tr><td>${esc(c.nome)}${c.ativo ? '' : ` ${selo('off', 'Inativa')}`}</td><td>${esc(TIPOS_CONTA[c.tipo] || c.tipo)}</td>
          <td class="lc-num">${esc(brl(c.saldo_inicial))}<small>em ${esc(data(c.saldo_inicial_em))}</small></td><td class="lc-num"><b>${esc(brl(c.saldo))}</b></td></tr>`
      )
    )}`;
}

// ─── Lançamentos ─────────────────────────────────────────────────────────────
function formLancamento(/** @type {string|null} */ id, /** @type {string} */ tipoNovo) {
  const l = G.lancamentos.find(x => x.id === id) || { tipo: tipoNovo, vencimento: hojeISO() };
  const tipo = l.tipo;
  const cats = G.categorias.filter(c => c.ativo && c.tipo === (tipo === 'receber' ? 'receita' : 'despesa'));
  abrirModal(
    id ? 'Editar lançamento' : tipo === 'receber' ? 'Nova conta a receber' : 'Nova conta a pagar',
    `<div class="lc-form">
      <label class="lc-largo">Descrição *<input id="fl-desc" maxlength="200" value="${esc(l.descricao || '')}"></label>
      <label>Categoria<select id="fl-cat">${opcoesLista(cats, l.categoria_id || null, '— sem categoria —')}</select></label>
      <label>Valor (R$) *<input id="fl-valor" inputmode="decimal" value="${esc(l.valor ?? '')}"></label>
      <label>Vencimento *<input id="fl-venc" type="date" value="${esc(l.vencimento || hojeISO())}"></label>
      <label>${tipo === 'receber' ? 'De quem' : 'Para quem'}<input id="fl-pessoa" maxlength="160" value="${esc(l.pessoa || '')}"></label>
      ${
        G.centros.length
          ? `<label>Centro de custo<select id="fl-centro">${opcoesLista(
              G.centros.filter(c => c.ativo || c.id === l.centro_id),
              l.centro_id || null,
              '— nenhum —'
            )}</select></label>`
          : ''
      }
      ${
        id
          ? ''
          : `<label>Repetir<select id="fl-modo">${opcoes({ uma: 'Uma vez', parcelado: 'Parcelado (divide o valor)', recorrente: 'Todo mês (mesmo valor)' }, 'uma')}</select></label>
             <label>Quantidade<input id="fl-qtd" type="number" min="1" max="60" value="1"></label>`
      }
      <label class="lc-largo">Observação<input id="fl-obs" maxlength="1000" value="${esc(l.observacao || '')}"></label>
    </div>`,
    async () => {
      const valor = num(campo('fl-valor'));
      if (campo('fl-desc').length < 2) throw new Error('Informe a descrição.');
      if (!Number.isFinite(valor) || valor <= 0) throw new Error('Informe o valor.');
      if (!campo('fl-venc')) throw new Error('Informe o vencimento.');
      const base = {
        descricao: campo('fl-desc'),
        categoria_id: campo('fl-cat') || null,
        pessoa: campo('fl-pessoa') || null,
        observacao: campo('fl-obs') || null,
        ...(document.getElementById('fl-centro') ? { centro_id: campo('fl-centro') || null } : {})
      };
      if (id) {
        await gravar(
          'a1_fin_lancamentos',
          { ...base, valor, vencimento: campo('fl-venc'), atualizado_em: new Date().toISOString() },
          id
        );
        aviso('Lançamento salvo.');
        return;
      }
      const modo = campo('fl-modo');
      const qtd = modo === 'uma' ? 1 : Number(campo('fl-qtd'));
      if (!Number.isInteger(qtd) || qtd < 1 || qtd > 60) throw new Error('Quantidade de 1 a 60.');
      const grupo = qtd > 1 ? (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : null) : null;
      const cent = Math.round(valor * 100);
      const linhas = Array.from({ length: qtd }, (_, i) => {
        // parcelado: divide em centavos e joga a sobra na primeira
        const v =
          modo === 'parcelado'
            ? (Math.floor(cent / qtd) + (i === 0 ? cent - Math.floor(cent / qtd) * qtd : 0)) / 100
            : valor;
        const venc = somaMesData(campo('fl-venc'), i);
        return {
          ...base,
          tenant_id: (A1.user || {}).tenant_id,
          tipo,
          valor: v,
          vencimento: venc,
          competencia: venc.slice(0, 7) + '-01',
          grupo_id: grupo,
          parcela: qtd > 1 ? i + 1 : null,
          parcelas: qtd > 1 ? qtd : null
        };
      });
      const r = await fetch(A1.rest('a1_fin_lancamentos'), {
        method: 'POST',
        headers: A1.headers({ Prefer: 'return=minimal' }),
        body: JSON.stringify(linhas)
      });
      if (!r.ok) throw new Error(await motivo(r));
      aviso(qtd > 1 ? `${qtd} lançamentos criados.` : 'Lançamento criado.');
    }
  );
}

function formBaixa(/** @type {string} */ id) {
  const l = G.lancamentos.find(x => x.id === id);
  if (!l) return;
  abrirModal(
    l.tipo === 'receber' ? 'Receber' : 'Pagar',
    `<div class="lc-form">
      <p class="lc-largo"><b>${esc(l.descricao)}</b> · vence ${esc(data(l.vencimento))} · ${esc(brl(l.valor))}</p>
      <label>Data *<input type="date" id="fb-data" value="${esc(hojeISO())}"></label>
      <label>Valor (R$) *<input id="fb-valor" inputmode="decimal" value="${esc(String(l.valor))}"></label>
      <label>Conta<select id="fb-conta">${opcoesLista(
        G.contas.filter(c => c.ativo),
        G.config.conta_padrao || null,
        '— conta padrão —'
      )}</select></label>
      <label>Forma<select id="fb-forma">${opcoes(FORMAS, 'pix')}</select></label>
      <p class="lc-largo lc-dica">Valor menor que o do lançamento: baixa parcial, e o restante continua em aberto.${l.origem === 'comissao' && l.tipo === 'receber' ? ' Receber esta comissão libera, na mesma proporção, as comissões "ao receber" deste negócio.' : ''}</p>
    </div>`,
    async () => {
      const v = num(campo('fb-valor'));
      if (!Number.isFinite(v) || v <= 0 || v > Number(l.valor))
        throw new Error('Valor de 0,01 até o valor do lançamento.');
      await rpc('a1_fin_baixar', {
        p_lancamento: l.id,
        p_pago_em: campo('fb-data'),
        p_valor: v,
        p_conta: campo('fb-conta') || null,
        p_forma: campo('fb-forma'),
        p_versao: l.versao
      });
      aviso(
        v < Number(l.valor) ? `Baixa parcial de ${brl(v)}; o resto continua em aberto.` : 'Baixa registrada.'
      );
    },
    l.tipo === 'receber' ? 'Receber' : 'Pagar'
  );
}
