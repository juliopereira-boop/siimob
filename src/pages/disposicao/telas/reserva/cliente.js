// ─── Disposição › Reserva › 1. Cliente ───────────────────────────────────
import { paraNumero } from '../../../../modules/disposicao/dados.js';
import { acoes } from '../../../../shared/ui/acoes.js';
import { esc } from '../../../../shared/utils/texto.js';
import { $, ehGestor, exigePA } from '../../base.js';
import { G } from '../../estado.js';
import { htmlSecaoPA } from './reserva.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  rsEstadoCivil: () => renderPassoCliente(true),
  rsAddAssociado: () => {
    lerPassoCliente();
    G.rs.cliente.associados.push({});
    renderPassoCliente(false);
  },
  rsTirarAssociado: el => {
    lerPassoCliente();
    G.rs.cliente.associados.splice(Number(el.dataset.i), 1);
    renderPassoCliente(false);
  }
});

// ─── Reserva: três passos ────────────────────────────────────────────────────
export const ESTADOS_CIVIS = ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)'];
export const PARENTESCOS = [
  'Cônjuge/companheiro(a)',
  'Pai',
  'Mãe',
  'Filho(a)',
  'Irmão(ã)',
  'Avô/Avó',
  'Tio(a)',
  'Outro'
];
export const comConjuge = (/** @type {string} */ ec) => ec === 'Casado(a)' || ec === 'União estável';

// ── Passo 1: cliente ──
function campo(
  /** @type {string} */ id,
  /** @type {string} */ rot,
  /** @type {any} */ val,
  extra = '',
  tipo = 'text'
) {
  return `<label class="dp-f"><span>${rot}</span><input type="${tipo}" id="${id}" value="${esc(val ?? '')}" ${extra}></label>`;
}
function selectDe(
  /** @type {string} */ id,
  /** @type {string} */ rot,
  /** @type {string[]} */ ops,
  /** @type {any} */ val,
  extra = ''
) {
  return `<label class="dp-f"><span>${rot}</span><select id="${id}" ${extra}>${ops
    .map(o => `<option${o === val ? ' selected' : ''}>${esc(o)}</option>`)
    .join('')}</select></label>`;
}
function blocoPessoa(/** @type {string} */ pre, /** @type {any} */ p, /** @type {boolean} */ obrigatorio) {
  const o = obrigatorio ? ' *' : '';
  return `<div class="dp-fgrid">
    ${campo(pre + '-nome', 'Nome completo' + o, p.nome, 'autocomplete="off"')}
    ${campo(pre + '-cpf', 'CPF' + o, p.cpf, 'inputmode="numeric" placeholder="000.000.000-00"')}
    ${campo(pre + '-nasc', 'Nascimento', p.nascimento, '', 'date')}
    ${campo(pre + '-tel', 'Telefone', p.telefone, 'inputmode="tel"')}
    ${campo(pre + '-email', 'E-mail', p.email, '', 'email')}
    ${campo(pre + '-prof', 'Profissão', p.profissao)}
    ${selectDe(pre + '-tipo-renda', 'Tipo de renda', ['Formal', 'Informal', 'Formal e informal'], p.tipo_renda || 'Formal')}
    ${campo(pre + '-renda', 'Renda mensal (R$)', p.renda != null ? String(p.renda).replace('.', ',') : '', 'inputmode="decimal"')}
  </div>`;
}

export function renderPassoCliente(/** @type {boolean} */ lerAntes) {
  if (lerAntes) lerPassoCliente();
  const c = G.rs.cliente;
  const ec = c.titular.estado_civil || 'Solteiro(a)';
  $('dp-rs-corpo').innerHTML = `
    ${htmlSecaoPA()}
    <div class="dp-rs-sec">Titular</div>
    ${blocoPessoa('t', c.titular, true)}
    <div class="dp-fgrid">
      ${selectDe('t-ec', 'Estado civil', ESTADOS_CIVIS, ec, 'data-acao-change="rsEstadoCivil"')}
      ${ec === 'Casado(a)' ? selectDe('t-regime', 'Regime de bens', ['Comunhão parcial', 'Comunhão universal', 'Separação total', 'Participação final nos aquestos'], c.titular.regime || 'Comunhão parcial') : ''}
    </div>
    ${comConjuge(ec) ? `<div class="dp-rs-sec">${ec === 'União estável' ? 'Companheiro(a)' : 'Cônjuge'}</div>${blocoPessoa('c', c.conjuge || {}, true)}` : ''}
    <div class="dp-rs-sec">Segundo proponente e associados
      <button class="dp-link" data-acao="rsAddAssociado">+ Adicionar</button></div>
    ${c.associados.length ? '' : '<p class="dp-mudo dp-p">Quem compõe renda com o titular: pai, mãe, irmão, filho…</p>'}
    ${c.associados
      .map(
        (/** @type {any} */ a, /** @type {number} */ i) => `<div class="dp-assoc">
          <div class="dp-assoc-cab">Associado ${i + 1}
            <button class="dp-link dp-link-r" data-acao="rsTirarAssociado" data-i="${i}">remover</button></div>
          <div class="dp-fgrid">${selectDe(`a${i}-par`, 'Parentesco', PARENTESCOS, a.parentesco || 'Outro')}</div>
          ${blocoPessoa('a' + i, a, true)}
        </div>`
      )
      .join('')}
    ${
      ehGestor() && G.corretores.length
        ? `<div class="dp-rs-sec">Corretor da reserva</div>
           <div class="dp-fgrid"><label class="dp-f"><span>Em nome de</span><select id="rs-corretor">
             <option value="">Sem corretor (venda direta)</option>
             ${G.corretores
               .filter(x => x.is_active !== false)
               .map(
                 x =>
                   `<option value="${esc(x.id)}"${x.id === G.rs.corretor_id ? ' selected' : ''}>${esc(x.name)}</option>`
               )
               .join('')}
           </select></label></div>`
        : ''
    }`;
  $('dp-rs-pe').innerHTML =
    `<span></span><button class="dp-btn dp-btn-p" data-acao="rsPasso" data-passo="2">Continuar para o fluxo →</button>`;
}

function lerPessoa(/** @type {string} */ pre) {
  const v = (/** @type {string} */ id) => /** @type {any} */ ($(pre + '-' + id)?.value ?? '').trim();
  const renda = paraNumero(v('renda'));
  return {
    nome: v('nome'),
    cpf: v('cpf'),
    nascimento: v('nasc') || null,
    telefone: v('tel'),
    email: v('email'),
    profissao: v('prof'),
    tipo_renda: v('tipo-renda'),
    renda
  };
}
export function lerPassoCliente() {
  if (!G.rs || !$('t-nome')) return;
  const c = G.rs.cliente;
  const ec = /** @type {any} */ ($('t-ec'))?.value || c.titular.estado_civil;
  c.titular = {
    ...lerPessoa('t'),
    estado_civil: ec,
    regime: /** @type {any} */ ($('t-regime'))?.value || null
  };
  if ($('c-nome')) c.conjuge = lerPessoa('c');
  c.associados = c.associados.map((/** @type {any} */ a, /** @type {number} */ i) =>
    $(`a${i}-nome`) ? { ...lerPessoa('a' + i), parentesco: /** @type {any} */ ($(`a${i}-par`)).value } : a
  );
  const cor = /** @type {any} */ ($('rs-corretor'));
  if (cor) G.rs.corretor_id = cor.value;
}

// Dígito verificador do CPF: pega o erro de digitação antes de ele virar
// cadastro. O banco confere só os 11 dígitos.
export function cpfValido(/** @type {string} */ s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (/** @type {number} */ n) => {
    let soma = 0;
    for (let i = 0; i < n; i++) soma += Number(d[i]) * (n + 1 - i);
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

export function validarCliente() {
  const c = G.rs.cliente;
  if (exigePA() && !G.rs.pa_id)
    return 'Escolha a pré-análise aprovada do cliente: nesta conta a reserva começa por ela.';
  if (!c.titular.nome) return 'Informe o nome do titular.';
  if (!cpfValido(c.titular.cpf)) return 'O CPF do titular não confere. Verifique os dígitos.';
  if (comConjuge(c.titular.estado_civil)) {
    if (!c.conjuge || !c.conjuge.nome) return 'Informe o nome do cônjuge ou companheiro(a).';
    if (!cpfValido(c.conjuge.cpf)) return 'O CPF do cônjuge não confere.';
  }
  for (const [i, a] of c.associados.entries()) {
    if (!a.nome) return `Informe o nome do associado ${i + 1}, ou remova-o.`;
    if (!cpfValido(a.cpf)) return `O CPF do associado ${i + 1} não confere.`;
  }
  return '';
}
