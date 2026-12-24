// ─── Disposição › Reserva ────────────────────────────────────────────────
// A janela em três passos.
import { brl, motivo, preAnalise } from '../../../../modules/disposicao/dados.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import {
  $,
  cpfComMascara,
  exigePA,
  nomeTitularPA,
  podeReservarPelaPA,
  toast,
  unidadePorId
} from '../../base.js';
import { G } from '../../estado.js';
import {
  ESTADOS_CIVIS,
  PARENTESCOS,
  comConjuge,
  lerPassoCliente,
  renderPassoCliente,
  validarCliente
} from './cliente.js';
import { renderPassoConferir } from './conferir.js';
import { lerFluxo, renderPassoFluxo, validarFluxo } from './fluxo.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  iniciarReserva: el => iniciarReserva(el.dataset.id),
  fecharReserva: () => fecharReserva(),
  rsPasso: el => irParaPasso(Number(el.dataset.passo)),
  rsEscolherPA: el => escolherPA(el.value)
});

// O que a reserva aproveita da pré-análise: as pessoas (o cônjuge é o
// associado com parentesco de cônjuge), o corretor e o crédito aprovado, que
// vira as linhas de financiamento, FGTS e subsídio do fluxo.
function aplicarPA(/** @type {any} */ d) {
  const rs = G.rs;
  rs.pa_id = d.id;
  rs.pa = d;
  const pessoas = d.pessoas || [];
  const ehConjuge = (/** @type {any} */ p) => /c[oô]njuge|companheir/i.test(p.parentesco || '');
  const tit = pessoas.find((/** @type {any} */ p) => p.papel === 'TITULAR') || {};
  const conj = pessoas.find((/** @type {any} */ p) => p.papel !== 'TITULAR' && ehConjuge(p)) || null;
  const pessoa = (/** @type {any} */ p) => ({
    nome: p.nome || '',
    cpf: cpfComMascara(p.cpf),
    nascimento: p.nascimento ? String(p.nascimento).slice(0, 10) : '',
    telefone: p.telefone || '',
    email: p.email || '',
    renda: Number(p.renda) > 0 ? Number(p.renda) : null
  });
  let ec = ESTADOS_CIVIS.includes(tit.estado_civil) ? tit.estado_civil : conj ? 'Casado(a)' : 'Solteiro(a)';
  const outros = pessoas.filter((/** @type {any} */ p) => p.papel !== 'TITULAR' && p !== conj);
  // Cônjuge informado com o titular marcado como solteiro: vira associado,
  // para nada se perder sem o corretor ver.
  if (conj && !comConjuge(ec)) outros.unshift(conj);
  rs.cliente = {
    titular: { ...pessoa(tit), estado_civil: ec },
    conjuge: conj && comConjuge(ec) ? pessoa(conj) : {},
    associados: outros.map((/** @type {any} */ p) => ({
      ...pessoa(p),
      parentesco:
        PARENTESCOS.find(x => x.toLowerCase() === String(p.parentesco || '').toLowerCase()) ||
        (ehConjuge(p) ? 'Cônjuge/companheiro(a)' : 'Outro')
    }))
  };
  if (d.corretor_id) rs.corretor_id = d.corretor_id;
  const cr = d.credito;
  const porSerie = (/** @type {string} */ s) => G.parametros.find(p => p.serie === s);
  const linhas = /** @type {any[]} */ ([]);
  // O crédito sem parâmetro da mesma série no cliente não pode entrar no fluxo
  // sozinho, e também não pode sumir calado: o passo do fluxo avisa.
  rs.paSemParametro = /** @type {{rotulo:string, valor:number}[]} */ ([]);
  if (cr)
    /** @type {[string, string, any][]} */ ([
      ['FINANCIAMENTO', 'Financiamento', cr.financiamento],
      ['FGTS', 'FGTS', cr.fgts],
      ['SUBSIDIO', 'Subsídio', cr.subsidio]
    ]).forEach(([serie, rotulo, v]) => {
      if (!(Number(v) > 0)) return;
      const p = porSerie(serie);
      if (p) linhas.push({ parametro_id: p.id, quantidade: 1, valor: Number(v), primeiro_vencimento: '' });
      else rs.paSemParametro.push({ rotulo, valor: Number(v) });
    });
  if (linhas.length) {
    const ato = porSerie('ATO') || G.parametros.find(p => p.quem_paga === 'CLIENTE');
    rs.fluxo = [
      ...(ato ? [{ parametro_id: ato.id, quantidade: 1, valor: null, primeiro_vencimento: '' }] : []),
      ...linhas
    ];
  }
}

// Escolher (ou trocar) a pré-análise no passo do cliente.
async function escolherPA(/** @type {string} */ id) {
  if (!G.rs) return;
  lerPassoCliente();
  if (!id) {
    G.rs.pa_id = null;
    G.rs.pa = null;
    renderPassoCliente(false);
    return;
  }
  const d = await preAnalise.dados(id);
  if (!d || !d.id) {
    mostrarErroRs(motivo(d && d.erro));
    renderPassoCliente(false);
    return;
  }
  if (d.motivo) {
    mostrarErroRs(motivo(d.motivo));
    renderPassoCliente(false);
    return;
  }
  if (d.empreendimento_id !== G.rs.un.empreendimento_id) {
    mostrarErroRs(motivo('pre_analise_de_outro_empreendimento'));
    renderPassoCliente(false);
    return;
  }
  $('dp-rs-erro').hidden = true;
  aplicarPA(d);
  renderPassoCliente(false);
}

export function htmlSecaoPA() {
  const rs = G.rs;
  const obrigatoria = exigePA();
  if (G.temPreAnalise !== true || !podeReservarPelaPA()) return '';
  const lista = (G.paLista || []).filter(x => x.empreendimento_id === rs.un.empreendimento_id);
  const atual = rs.pa;
  const opcoes = [...lista];
  if (atual && !opcoes.some(x => x.id === atual.id))
    opcoes.unshift({ id: atual.id, codigo: atual.codigo, titular: nomeTitularPA() });
  const cr = atual && atual.credito;
  return `<div class="dp-rs-sec">Pré-análise${obrigatoria ? ' *' : ''}</div>
    <div class="dp-pa-escolha${atual ? ' on' : ''}">
      <label class="dp-f"><span>${obrigatoria ? 'Pré-análise aprovada do cliente' : 'Vincular a uma pré-análise aprovada (opcional)'}</span>
        <select id="rs-pa" data-acao-change="rsEscolherPA">
          <option value="">${opcoes.length ? 'Escolha…' : G.paCarregando ? 'Carregando…' : 'Nenhuma pré-análise aprovada deste empreendimento'}</option>
          ${opcoes
            .map(
              x =>
                `<option value="${esc(x.id)}"${atual && x.id === atual.id ? ' selected' : ''}>${esc(x.codigo || 'Pré-análise')}${x.titular ? ' · ' + esc(x.titular) : ''}${x.unidade ? ' · interesse ' + esc(x.unidade) : ''}</option>`
            )
            .join('')}
        </select></label>
      ${
        atual
          ? `<p class="dp-p">Dados do titular, do cônjuge e dos associados vieram da pré-análise${cr ? `; o crédito aprovado (financiamento ${brl(cr.financiamento)}${Number(cr.fgts) ? `, FGTS ${brl(cr.fgts)}` : ''}${Number(cr.subsidio) ? `, subsídio ${brl(cr.subsidio)}` : ''}) já está no fluxo` : ''}. Confira e ajuste o que precisar.</p>`
          : obrigatoria
            ? '<p class="dp-p dp-mudo">Nesta conta a reserva começa por uma pré-análise aprovada (selo Fim positivo), sem venda aberta.</p>'
            : ''
      }
    </div>`;
}

export function linhaNova() {
  const usados = new Set((G.rs ? G.rs.fluxo : []).map((/** @type {any} */ l) => l.parametro_id));
  const p = G.parametros.find(x => !usados.has(x.id)) || G.parametros[0];
  return { parametro_id: p ? p.id : '', quantidade: 1, valor: null, primeiro_vencimento: '' };
}

export function iniciarReserva(/** @type {string} */ id) {
  const u = unidadePorId(id);
  if (!u) return;
  if (!G.parametros.length) {
    toast('Cadastre os parâmetros de pagamento em Configurações antes de reservar.', 'erro');
    return;
  }
  const daPA = G.pa && !G.pa.dados.motivo ? G.pa.dados : null;
  if (daPA && daPA.empreendimento_id !== u.empreendimento_id) {
    toast('A pré-análise é de outro empreendimento. Escolha uma unidade do empreendimento dela.', 'erro');
    return;
  }
  G.rs = {
    un: u,
    versao: u.versao,
    preco: G.preco[u.id] || 0,
    passo: 1,
    cliente: { titular: { estado_civil: 'Solteiro(a)' }, conjuge: {}, associados: [] },
    fluxo: [],
    corretor_id: '',
    observacao: '',
    cronograma: false,
    feito: null,
    pa_id: null,
    pa: null
  };
  G.rs.fluxo.push(linhaNova());
  if (daPA) aplicarPA(daPA);
  // A lista das pré-análises prontas é lida uma vez, quando alguém pode usá-la.
  if (G.paLista === null && G.temPreAnalise === true && podeReservarPelaPA()) {
    G.paLista = [];
    G.paCarregando = true;
    preAnalise
      .aprovadas()
      .then(l => (G.paLista = l))
      .finally(() => {
        G.paCarregando = false;
        if (G.rs && G.rs.passo === 1 && !G.rs.feito) renderPassoCliente(true);
      });
  }
  const emp = G.empreendimentos.find(e => e.id === u.empreendimento_id);
  $('dp-rs-sub').textContent = `${emp ? emp.name + ' · ' : ''}${u.codigo} · ${brl(G.rs.preco)}`;
  $('dp-reserva').hidden = false;
  irParaPasso(1);
}
function fecharReserva() {
  G.rs = null;
  $('dp-reserva').hidden = true;
}

function irParaPasso(/** @type {number} */ n) {
  if (!G.rs || G.rs.feito) return;
  // Avançar só com o passo atual válido; voltar, sempre.
  if (n > G.rs.passo) {
    if (G.rs.passo === 1) {
      lerPassoCliente();
      const e = validarCliente();
      if (e) return mostrarErroRs(e);
    }
    if (G.rs.passo === 2 || n === 3) {
      if (G.rs.passo === 2) lerFluxo();
      const e = validarFluxo();
      if (e) return mostrarErroRs(e);
    }
  } else if (G.rs.passo === 1) lerPassoCliente();
  else if (G.rs.passo === 2) lerFluxo();
  G.rs.passo = n;
  $('dp-rs-erro').hidden = true;
  document.querySelectorAll('#dp-passos li').forEach(li => {
    const p = Number(/** @type {any} */ (li).dataset.passo);
    li.className = p === n ? 'on' : p < n ? 'feito' : '';
  });
  if (n === 1) renderPassoCliente(false);
  if (n === 2) renderPassoFluxo();
  if (n === 3) renderPassoConferir();
}
export function mostrarErroRs(/** @type {string} */ msg) {
  const e = $('dp-rs-erro');
  e.textContent = msg;
  e.hidden = false;
}
