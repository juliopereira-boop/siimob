// ─── Pré-análise › Dossiê › Venda ────────────────────────────────────────
// A reserva da unidade e o início da venda.
import { A1 } from '../../../../shared/api/config.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { expor } from '../../../../shared/utils/expor.js';
import { esc } from '../../../../shared/utils/texto.js';
import {
  brl,
  dataHoraBR,
  fecharModal,
  mascaraMoeda,
  mensagemErro,
  paraCentavos,
  toast,
  traduzErro
} from '../../base.js';
import { carregar } from '../../dados.js';
import { G } from '../../estado.js';
import { nomeEmpr, nomeSituacao, perm, situacaoAbreVenda, situacaoEncerra } from '../../regras.js';
import { checklist } from './checklist.js';
import { abrirDossie, montarRodapeDossie, trocarAbaDossie } from './dossie.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  adicionarCondicaoVenda,
  conferirVenda,
  confirmarIniciarVenda,
  iniciarVenda,
  sincronizarCondicoesVenda
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  adicionarCondicaoVenda: () => adicionarCondicaoVenda(),
  conferirVenda: () => conferirVenda(),
  confirmarIniciarVenda: () => confirmarIniciarVenda(),
  iniciarVenda: () => iniciarVenda(),
  reservarUnidadeDaPA: () => reservarUnidadeDaPA(),
  moedaDaCondicao: el => {
    mascaraMoeda(el);
    sincronizarCondicoesVenda();
  },
  removerCondicaoVenda: el => removerCondicaoVenda(Number(el.dataset.indice)),
  sincronizarCondicoesVenda: () => sincronizarCondicoesVenda()
});

export function dosComercial() {
  if (!G.atualCo) {
    const p = G.atual;
    const abre = situacaoAbreVenda(p.situacao_id);
    const c = checklist();
    const faltando = c.filter(i => !i.ok && /titular|crédito/i.test(i.txt));
    // Onde o botão está, e por que ele não está aqui. Dizer só "ainda não
    // existe uma Venda" deixa o gestor adivinhando se falta configuração,
    // permissão ou etapa — três lugares diferentes para procurar.
    // Com a Disposição contratada o botão muda de nome: a venda nasce da reserva.
    const botao = G.temDisposicao ? 'Reservar unidade' : 'Iniciar venda';
    const ondeEstaOBotao = abre
      ? G.podeVender && G.podeVender.ok === false
        ? `<div class="aviso w">O banco ainda não libera: <strong>${esc(G.podeVender.motivo)}</strong>.</div>`
        : `<div class="aviso s">Esta etapa é o <strong>fim positivo</strong> da esteira: o botão verde
             <strong>${botao}</strong> está aqui embaixo.</div>`
      : situacaoEncerra(p.situacao_id)
        ? `<div class="aviso w">Esta etapa <strong>encerra</strong> o processo: a esteira termina aqui e
             não segue para a Venda.</div>`
        : `<div class="aviso i">O botão <strong>${botao}</strong> aparece quando o processo chega a
             uma etapa marcada como <strong>fim positivo</strong> no Editor de Workflow — a etapa em que a
             análise termina bem. Hoje ele está em <strong>${esc(nomeSituacao(p.situacao_id))}</strong>.</div>`;
    return `${ondeEstaOBotao}
      ${abre && faltando.length ? `<div class="aviso w">Falta: ${esc(faltando.map(f => f.txt).join(', '))}.</div>` : ''}
      <p style="font-size:.82rem;line-height:1.5;color:var(--t2)">A Venda nasce por
      <strong>ação da esteira</strong> — nunca por um cadastro paralelo. É isso que garante que ninguém
      pule a aprovação de crédito. E, quando ela nascer, <strong>esta pré-análise continua aqui</strong>:
      o cartão não se muda de módulo, ele fica como registro de por onde o lead passou.</p>`;
  }
  const co = G.atualCo,
    snap = co.origem_snapshot || {};
  const cr = snap.credito || {};
  return `
    <div class="aviso s">Venda criada em ${esc(dataHoraBR(co.criado_em))}.
      <strong>Esta pré-análise continua na esteira</strong> — é o registro de por onde o lead passou.</div>
    <div class="sec-title" style="margin-top:0">Fotografia do que foi aprovado</div>
    <div class="fgrid">
      <div class="fg"><label>Financiado</label><input value="${esc(brl(cr.valor_aprovado))}" disabled></div>
      <div class="fg"><label>Subsídio</label><input value="${esc(brl(cr.valor_subsidio))}" disabled></div>
      <div class="fg"><label>FGTS</label><input value="${esc(brl(cr.valor_fgts))}" disabled></div>
      <div class="fg"><label>Total</label><input value="${esc(brl(cr.valor_total))}" disabled></div>
    </div>
    <div class="aviso i" style="margin-top:.9rem">Esta fotografia não muda se a pré-análise mudar depois.
      O que entrou em negociação foi isto, e é isto que o histórico vai mostrar.</div>
    <div style="margin-top:1rem"><a class="btn btn-primary btn-sm" href="/${esc(G.slug)}/comercial?id=${esc(co.id)}">Abrir na Venda ↗</a></div>`;
}

// ─── O botão verde ───────────────────────────────────────────────────────────
//
// Ele aparece quando três coisas são verdade ao mesmo tempo, e cada uma responde
// a uma pergunta diferente:
//
//   1. o cliente TEM o módulo Venda            (licença — senão nem no DOM entra)
//   2. a situação atual é o FIM POSITIVO       (estrutura da esteira — o selo)
//   3. o banco diz que pode                    (regra de negócio — e quando diz
//                                               que não, devolve a frase pronta)
//
// A terceira não é enfeite: a1_pa_pode_criar_comercial é a mesma função que
// a1_pa_executar_acao consulta antes de criar. Perguntar antes serve para
// explicar; quem tranca continua sendo o banco.
export function montarBotaoVenda() {
  const acoes = document.getElementById('dos-acoes');
  if (!acoes) return;
  const p = G.atual;

  if (G.atualCo) {
    acoes.innerHTML = `<span class="sub">Venda já criada — veja na aba Venda.</span>`;
    return;
  }
  // Sem licença e fora do fim positivo o botão não existe. Não nasce escondido:
  // o que não está no DOM ninguém acha com o inspetor nem com a busca.
  // Com a Disposição (perfil construtora), o caminho é a reserva da unidade.
  if ((!G.temComercial && !G.temDisposicao) || !situacaoAbreVenda(p.situacao_id)) {
    acoes.innerHTML = '';
    return;
  }

  // Iniciar venda é uma capacidade separada de editar e mover. A mesma
  // regra é aplicada pela função SQL; esta checagem só evita oferecer um botão
  // que o banco necessariamente recusará.
  if (!perm('pa_iniciar_venda')) {
    acoes.innerHTML = '';
    return;
  }

  const v = G.podeVender;
  // v === null é "ainda não perguntei" ou "não deu para perguntar" — e isso
  // NÃO é "não pode". A mesma lição de a1HasModule: quando o servidor não
  // respondeu, o botão continua de pé e quem recusa é a chamada de verdade.
  const barrado = v && v.ok === false;
  acoes.innerHTML =
    (G.temDisposicao
      ? `<button class="btn btn-venda btn-sm" id="btn-reservar-unidade" ${barrado ? 'disabled' : ''}
             data-acao="reservarUnidadeDaPA" title="Abre o mapa da Disposição com o cliente e o crédito desta pré-análise">Reservar unidade</button>`
      : `<button class="btn btn-venda btn-sm" id="btn-iniciar-venda" ${barrado ? 'disabled' : ''}
             data-acao="iniciarVenda">Iniciar venda</button>`) +
    (barrado ? `<span class="recusa">Ainda não dá: ${esc(v.motivo)}.</span>` : '');
}

// Perfil construtora: a venda nasce da reserva da unidade. O mapa abre no
// empreendimento da pré-análise, na unidade de interesse, com o cliente e o
// crédito já no formulário da reserva.
function reservarUnidadeDaPA() {
  const p = G.atual;
  if (!p) return;
  if (!perm('pa_iniciar_venda')) {
    toast('Você não tem a permissão "Iniciar venda".', 'error');
    return;
  }
  location.href = `/${encodeURIComponent(G.slug)}/disposicao?pa=${encodeURIComponent(p.id)}`;
}

// Os códigos de a1_pa_pronta_para_reserva; o resto já vem em frase.
const MOTIVO_RESERVA_PA = /** @type {Record<string,string>} */ ({
  pre_analise_nao_encontrada: 'a pré-análise não está visível para você',
  modulo_pre_analise_desabilitado: 'o módulo Pré-análise está desligado',
  pre_analise_nao_aprovada: 'a pré-análise não está na etapa de aprovação',
  pre_analise_ja_tem_venda: 'esta pré-análise já tem venda',
  pre_analise_ja_tem_reserva: 'esta pré-análise já tem uma reserva ativa'
});

// O veredito do banco, perguntado uma vez por abertura de dossiê e de novo
// sempre que algo que ele considera mudar (uma decisão de crédito registrada).
export async function conferirPodeVender() {
  const p = G.atual;
  G.podeVender = null;
  if (!p || (!G.temComercial && !G.temDisposicao) || G.atualCo || !situacaoAbreVenda(p.situacao_id)) return;
  // Com a Disposição a pergunta é se a unidade pode ser reservada por esta
  // pré-análise: a mesma função que a1_unidade_reservar consulta.
  const fn = G.temDisposicao ? 'a1_pa_pronta_para_reserva' : 'a1_pa_pode_criar_comercial';
  try {
    const res = await fetch(A1.rpc(fn), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_pre_analise: p.id })
    });
    if (!res.ok) return; // não deu para perguntar: segue em branco
    const j = await res.json().catch(() => null);
    // A função devolve TEXT: null quando pode, a frase do que falta quando não.
    const motivo = typeof j === 'string' && j.trim() ? j.trim() : null;
    G.podeVender = motivo ? { ok: false, motivo: MOTIVO_RESERVA_PA[motivo] || motivo } : { ok: true };
  } catch {
    /* idem: silêncio vira "não sei", nunca "não pode" */
  }
}

// A mudança de etapa da Pré-análise acontece SÓ no quadro, arrastando o cartão
// (moverCartao). A função moverSituacao() que existia aqui lia um seletor
// #dos-mover que saiu do rodapé do dossiê: ficou lendo null, e um botão morto
// que estoura é pior que um botão ausente. Se um dia voltar uma segunda porta,
// ela tem de nascer junto com o controle no HTML.

// ══════════ INICIAR VENDA ══════════
//
// O QUE ESTE PASSO PERGUNTA, E POR QUE SÓ ISTO
// a1_criar_comercial recebe um id e mais nada — todo o resto do cartão da Venda
// ela copia da pré-análise e da decisão de crédito. Então a pergunta que sobra é
// estreita: o que a tela da Venda mostra e que a pré-análise NÃO tem como saber?
// Conferindo dosProposta() do comercial.html, a proposta tem cinco campos, e só
// estes três se decidem no momento de abrir o negócio:
//
//   unidade         a pré-análise guarda "unidade de INTERESSE", que por
//                   desenho não reserva estoque; a unidade vendida é outra
//                   decisão, e é a que segue para o cartão do Repasse
//   valor_venda     o número pelo qual o negócio existe
//   condições       ato, parcelas mensais, semestrais e anuais. São elas que a
//                   pessoa negocia; os recursos próprios NECESSÁRIOS não se
//                   digitam — são venda menos crédito aprovado, conta que a
//                   tela faz e grava em valor_entrada. Perguntar a entrada
//                   separada das condições deixava as duas discordarem, e era
//                   a soma das condições que ia para a cobrança.
//
// Desconto e comissão ficaram de fora de propósito: nenhuma regra os lê, eles se
// negociam depois, e um campo a mais no caminho de quem só quer abrir a venda é
// um campo que vai ser preenchido errado com pressa.
function iniciarVenda() {
  const p = G.atual;
  if (!p || !perm('pa_iniciar_venda')) {
    toast('Você não tem a permissão "Iniciar venda".', 'error');
    return;
  }
  const cr = ultimoCreditoAprovado();
  G.rascunhoVenda = { unidade: p.unidade || '', venda: '', entrada: '', obs: '', condicoes: [] };
  document.getElementById('venda-sub').textContent =
    `${nomeEmpr(p.empreendimento_id)} · ${G.titulares[p.id] ? G.titulares[p.id].nome : 'sem titular'}`;
  document.getElementById('venda-body').innerHTML = `
    <div class="aviso i">O cartão nasce na Venda com a fotografia do crédito aprovado.
      Aqui entram só as informações do negócio que a pré-análise não tem como saber.</div>
    <div class="fgrid">
      <div class="fg full"><label>Unidade negociada</label>
        <input id="v-unidade" value="${esc(G.rascunhoVenda.unidade)}" placeholder="ex.: 101 — Torre A">
        <div class="sub" style="margin-top:.25rem">na pré-análise a unidade era só interesse; aqui ela é a que vai para o contrato</div></div>
      <div class="fg"><label>Valor da venda (R$) *</label>
        <input id="v-venda" inputmode="decimal" data-acao-input="conferirVenda"></div>
      <div class="fg"><label>Recursos próprios necessários (R$)</label>
        <input id="v-entrada" inputmode="decimal" disabled></div>
      <div class="fg full"><label>Condições de pagamento</label>
        <div id="v-condicoes"></div>
        <button type="button" class="btn btn-ghost btn-sm" style="margin-top:.55rem" data-acao="adicionarCondicaoVenda">+ Adicionar condição</button>
        <div class="sub" style="margin-top:.35rem">Ato, parcelas mensais, semestrais e anuais formam os recursos próprios da proposta.</div></div>
      <div class="fg full"><label>Observações da negociação</label>
        <textarea id="v-obs" rows="2"></textarea></div>
    </div>
    <div id="v-conferencia" style="margin-top:.9rem"></div>
    <div class="sec-title">Crédito aprovado nesta pré-análise</div>
    <div class="fgrid">
      <div class="fg"><label>Financiado</label><input value="${esc(brl(cr.valor_aprovado))}" disabled></div>
      <div class="fg"><label>Subsídio</label><input value="${esc(brl(cr.valor_subsidio))}" disabled></div>
      <div class="fg"><label>FGTS</label><input value="${esc(brl(cr.valor_fgts))}" disabled></div>
      <div class="fg"><label>Total aprovado</label><input value="${esc(brl(cr.valor_total))}" disabled></div>
    </div>`;
  document.getElementById('modal-venda').classList.remove('hidden');
  renderCondicoesVenda();
  conferirVenda();
}

function ultimoCreditoAprovado() {
  return (G.atualCred || []).find(c => c.status === 'APROVADO') || {};
}

// A mesma conta que conferirProposta() faz em comercial.html, dada aqui ANTES
// de o cartão nascer. É repetição, e é consciente: sem passo de build não há
// como as duas telas compartilharem uma função, e descobrir que a venda não
// cabe no crédito na hora de abrir vale mais do que descobrir na assinatura.
function condicoesVendaDaTela() {
  return [...document.querySelectorAll('#v-condicoes .condicao-venda')].map(l => ({
    tipo: l.querySelector('[data-campo="tipo"]').value,
    quantidade: Math.max(1, parseInt(l.querySelector('[data-campo="quantidade"]').value, 10) || 1),
    valor: paraCentavos(l.querySelector('[data-campo="valor"]').value) || 0,
    vencimento_inicial: l.querySelector('[data-campo="vencimento"]')?.value || null
  }));
}
function totalCondicoesVenda(condicoes) {
  return condicoes.reduce((total, c) => total + c.quantidade * c.valor, 0);
}
function renderCondicoesVenda() {
  const area = document.getElementById('v-condicoes');
  if (!area) return;
  const condicoes = G.rascunhoVenda.condicoes || [];
  area.innerHTML =
    condicoes
      .map(
        (c, i) => `
    <div class="fgrid condicao-venda" style="margin:.45rem 0;padding:.55rem;border:1px solid var(--border);border-radius:8px">
      <div class="fg"><label>Condição</label><select data-campo="tipo" data-acao-change="sincronizarCondicoesVenda">
        ${['ATO', 'MENSAL', 'SEMESTRAL', 'ANUAL'].map(t => `<option value="${t}" ${c.tipo === t ? 'selected' : ''}>${{ ATO: 'Ato', MENSAL: 'Parcelas mensais', SEMESTRAL: 'Parcelas semestrais', ANUAL: 'Parcelas anuais' }[t]}</option>`).join('')}
      </select></div>
      <div class="fg"><label>Quantidade</label><input data-campo="quantidade" type="number" min="1" value="${esc(c.quantidade || 1)}" data-acao-input="sincronizarCondicoesVenda"></div>
      <div class="fg"><label>Valor por parcela (R$)</label><input data-campo="valor" inputmode="decimal" value="${esc(c.valor ? (c.valor / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '')}" data-acao-input="moedaDaCondicao"></div>
      <div class="fg"><label>1º vencimento</label><input data-campo="vencimento" type="date" value="${esc(c.vencimento_inicial || '')}" data-acao-change="sincronizarCondicoesVenda"></div>
      <div class="fg" style="justify-content:end"><button type="button" class="btn btn-danger btn-sm" data-acao="removerCondicaoVenda" data-indice="${esc(i)}">Remover</button></div>
    </div>`
      )
      .join('') ||
    '<div class="sub">Nenhuma condição adicionada. Use o botão + para montar a proposta.</div>';
}
function sincronizarCondicoesVenda() {
  G.rascunhoVenda.condicoes = condicoesVendaDaTela();
  conferirVenda();
}
function adicionarCondicaoVenda() {
  G.rascunhoVenda.condicoes = condicoesVendaDaTela();
  G.rascunhoVenda.condicoes.push({ tipo: 'ATO', quantidade: 1, valor: 0 });
  renderCondicoesVenda();
  conferirVenda();
}
function removerCondicaoVenda(indice) {
  G.rascunhoVenda.condicoes = condicoesVendaDaTela().filter((_, i) => i !== indice);
  renderCondicoesVenda();
  conferirVenda();
}
function conferirVenda() {
  const el = document.getElementById('v-conferencia');
  if (!el) return;
  const aprovado = Number(ultimoCreditoAprovado().valor_total) || 0;
  const vendaEl = document.getElementById('v-venda');
  const entradaEl = document.getElementById('v-entrada');
  mascaraMoeda(vendaEl);
  const venda = paraCentavos(vendaEl.value) || 0;
  const esperado = Math.max(0, venda - aprovado);
  const entrada = totalCondicoesVenda(condicoesVendaDaTela());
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

async function confirmarIniciarVenda() {
  const p = G.atual;
  const unidade = (document.getElementById('v-unidade').value || '').trim();
  const venda = paraCentavos(document.getElementById('v-venda').value);
  const condicoes = condicoesVendaDaTela();
  const entrada = Math.max(0, venda - (Number(ultimoCreditoAprovado().valor_total) || 0));
  const obs = (document.getElementById('v-obs').value || '').trim();
  if (!venda) {
    toast('Informe o valor da venda — é por ele que o cartão existe na esteira da Venda.', 'error');
    return;
  }

  const btn = document.getElementById('venda-confirmar');
  btn.disabled = true;
  btn.textContent = 'Criando…';
  try {
    // 1. O motor que já existe. Ele valida de novo tudo o que o botão checou na
    //    tela, cria o Comercial e NÃO encosta na pré-análise — que é o pedido
    //    central do dono: o cartão fica onde está, como registro do caminho.
    const res = await fetch(A1.rpc('a1_pa_executar_acao'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_pre_analise: p.id, p_acao: 'ENABLE_COMMERCIAL' })
    });
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      toast(traduzErro(j), 'error');
      return;
    }
    // 200 com ok:false é o orquestrador dizendo "não" com o motivo na mão. A
    // frase dele é a informação inteira — trocá-la por "não foi possível"
    // apagaria justamente o que resolve.
    if (j && j.ok === false) {
      toast('A venda não foi aberta: ' + (j.erro || 'a esteira barrou a ação.'), 'error');
      G.podeVender = j.erro ? { ok: false, motivo: j.erro } : null;
      montarRodapeDossie();
      return;
    }
    const comercialId = j && j.comercial_id;
    fecharModal('modal-venda');

    // 2. As informações do passo, gravadas no cartão que acabou de nascer.
    //    Separado de propósito: a função do banco não recebe proposta, e
    //    inventar um parâmetro nela seria mexer no motor para não mexer na tela.
    if (comercialId) {
      const corpo = {
        unidade: unidade || null,
        proposta: {
          valor_venda: venda,
          valor_entrada: entrada,
          condicoes_pagamento: condicoes,
          observacoes: obs || null
        }
      };
      const rp = await fetch(`${A1.rest('a1_comerciais')}?id=eq.${comercialId}`, {
        method: 'PATCH',
        headers: A1.headers(),
        body: JSON.stringify(corpo)
      });
      // O cartão EXISTE mesmo que isto falhe. Dizer "erro ao iniciar a venda"
      // mandaria o corretor clicar de novo num botão que já não está mais lá —
      // e procurar um problema que não é o dele.
      if (!rp.ok) {
        toast(
          'A venda foi criada, mas a proposta não foi gravada: ' +
            (await mensagemErro(rp, 'abra a Venda e preencha valor e unidade por lá.', 'co_editar')),
          'error'
        );
        await carregar();
        await abrirDossie(p.id);
        return;
      }
    }

    toast('Venda criada. A pré-análise continua na esteira.', 'success');
    // Recarrega a fila: é o que mostra, na própria tela, que o processo não
    // sumiu de onde estava.
    await carregar();
    await abrirDossie(p.id);
    trocarAbaDossie('comercial', document.querySelector('#dos-tabs [data-dt="comercial"]'));
  } finally {
    const b = document.getElementById('venda-confirmar');
    if (b) {
      b.disabled = false;
      b.textContent = 'Criar cartão na Venda';
    }
  }
}
