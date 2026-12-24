// ─── Pré-análise › Nova pré-análise ──────────────────────────────────────
// O assistente em passos.
import { a1GeralPermite } from '../../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../../shared/api/config.js';
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { esc } from '../../../shared/utils/texto.js';
import { cpfValido, fecharModal, mensagemErro, moedaBR, paraCentavos, soDigitos, toast } from '../base.js';
import { carregar } from '../dados.js';
import { G } from '../estado.js';
import {
  PARENTESCOS_PA,
  comConjugeNoCadastro,
  corretoresDaImobiliaria,
  ehCasado,
  mandaNaCarteira,
  minhaImobiliaria,
  nomeImobiliaria,
  regra
} from '../regras.js';
import { opcoesDe, roteamentoDeAnalistasAtivo } from './dossie/dados.js';
import { abrirDossie } from './dossie/dossie.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  abrirAssistente,
  addAssociado,
  buscarPessoa,
  passoSeguinte
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  abrirAssistente: () => abrirAssistente(),
  addAssociado: () => addAssociado(),
  buscarPessoa: () => buscarPessoa(),
  corretorDoPasso1: () => corretorDoPasso1(),
  imobiliariaDoPasso1: () => imobiliariaDoPasso1(),
  empreendimentoDoPasso1: () => empreendimentoDoPasso1(),
  blocoDoPasso1: () => blocoDoPasso1(),
  unidadeDoPasso1: () => unidadeDoPasso1(),
  estadoCivilDoPasso2: () => {
    guardarPasso();
    renderPasso();
  },
  addSegundoAssociado: () => {
    guardarPasso();
    G.rascunho.segundo = { parentesco: 'Pai', documento: '', nome: '', nascimento: '', renda: '' };
    renderPasso();
  },
  remSegundoAssociado: () => {
    guardarPasso();
    G.rascunho.segundo = null;
    renderPasso();
  },
  passoAnterior: () => passoAnterior(),
  passoSeguinte: () => passoSeguinte(),
  remAssociado: el => remAssociado(Number(el.dataset.i))
});

// A vista de painel saiu daqui: os números da Pré-análise passaram a viver no
// Dashboard central, junto com os dos outros módulos. Manter uma cópia nesta
// tela era garantir dois lugares mostrando totais diferentes do mesmo dado.

// ══════════ ASSISTENTE ══════════
function abrirAssistente() {
  // O console e o atalho não passam por botão. A mesma regra vale aqui, senão
  // esconder o botão seria decoração.
  if (!a1GeralPermite(G.geral, 'criar_pre_analise_avulsa')) {
    toast('A criação avulsa de pré-análise está desligada em Configurações › Configurações Gerais.', 'error');
    return;
  }
  G.passo = 1;
  // O corretor já entra com a imobiliária dele preenchida: é a única que faz
  // sentido, e deixá-la em branco fazia o processo nascer sem imobiliária.
  G.rascunho = {
    empreendimento_id: '',
    unidade: '',
    valor_avaliacao_inicial: '',
    imobiliaria_id: mandaNaCarteira() ? '' : minhaImobiliaria(),
    corretor_id: '',
    titular: { documento: '', nome: '', nascimento: '', telefone: '', email: '', estado_civil: '' },
    unidade_id: '',
    bloco: '',
    conjuge: { documento: '', nome: '', nascimento: '', telefone: '', renda: '' },
    segundo: null,
    pessoaExistente: null,
    renda_declarada: '',
    fonte_renda: '',
    associados: []
  };
  aproveitarLead();
  document.getElementById('modal-nova').classList.remove('hidden');
  renderPasso();
}

// UM LEAD VIRANDO PRE-ANALISE.
// O corretor esta com o lead aberto e clica em "Criar pre-analise". Em vez de
// duplicar aqui a criacao — com as regras de permissao, regra-mae e esteira que
// esta tela ja sabe aplicar —, o Leads manda a pessoa para ca com o que ja
// sabe no endereco, e o assistente de sempre faz o resto. Um caminho so para
// nascer pre-analise, que e o que evita duas verdades sobre o mesmo cadastro.
//
// O vinculo com o lead fica no rascunho e e gravado no processo: sem ele,
// ninguem descobre depois de onde aquele negocio veio.
function aproveitarLead() {
  const q = new URLSearchParams(location.search);
  if (!q.get('lead')) return;
  const t = G.rascunho.titular;
  t.nome = q.get('nome') || '';
  t.telefone = q.get('tel') || '';
  t.email = q.get('email') || '';
  t.documento = q.get('cpf') || '';
  G.rascunho.lead_id = q.get('lead');
  G.rascunho.unidade = q.get('unidade') || '';
  G.rascunho.unidadeDoLead = G.rascunho.unidade;
  G.rascunho.corretor_id = q.get('corretor') || G.rascunho.corretor_id || null;
  G.rascunho.imobiliaria_id = q.get('imobiliaria') || G.rascunho.imobiliaria_id || null;
  // O assistente comeca no passo 2 quando ja ha nome: o passo 1 e o negocio, e
  // o que veio do lead e a PESSOA. Mandar para o passo 1 faria o corretor
  // passar por uma tela vazia antes de ver o que ele acabou de trazer.
  if (t.nome) G.passo = 1;
}

// O assistente abre sozinho quando a pessoa chega por "Criar pre-analise".
// Sem isto, ela cairia na fila e teria de procurar o botao — tendo clicado
// num botao que prometia justamente abrir o cadastro.
export function abrirDoLeadSeVeio() {
  const q = new URLSearchParams(location.search);
  if (!q.get('lead')) return;
  setTimeout(() => {
    try {
      abrirAssistente();
    } catch {}
  }, 250);
}

function renderPasso() {
  const n = G.passo;
  [1, 2, 3].forEach(i => {
    const el = document.getElementById('passo-' + i);
    el.className = 'passo' + (i === n ? ' on' : i < n ? ' ok' : '');
  });
  document.getElementById('nova-sub').textContent =
    `Passo ${n} de 3 — ` + ['o negócio e quem atende', 'quem é o titular', 'renda e associados'][n - 1];
  document.getElementById('nova-voltar').style.visibility = n === 1 ? 'hidden' : 'visible';
  document.getElementById('nova-avancar').textContent = n === 3 ? 'Criar pré-análise' : 'Avançar';
  document.getElementById('nova-body').innerHTML = [passo1, passo2, passo3][n - 1]();
  if (n === 3) renderAssociados();
}

function passo1() {
  const r = G.rascunho;
  return `
    <div class="aviso i">A unidade aqui é <strong>referência de interesse</strong> e não reserva estoque.
    ${G.temDisposicao ? 'A reserva acontece depois da aprovação, pelo botão <strong>Reservar unidade</strong>.' : 'A reserva acontece na Venda, depois da aprovação.'}</div>
    <div class="fgrid">
      <div class="fg full"><label>Empreendimento *</label>
        <select id="w-empr" data-acao-change="empreendimentoDoPasso1">${
          G.empreendimentos.length
            ? '<option value="">Selecione…</option>' +
              G.empreendimentos
                .map(
                  e =>
                    `<option value="${esc(e.id)}" ${e.id === r.empreendimento_id ? 'selected' : ''}>${esc(e.name)}</option>`
                )
                .join('')
            : '<option value="">Nenhum empreendimento cadastrado</option>'
        }</select></div>
      ${camposUnidade(r)}
      ${campoImobiliaria(r)}
      ${campoCorretor(r)}
      ${camposDeGenteNoAssistente(r)}
    </div>`;
}
/** @type {Record<string, Promise<void>>} */
const unidadesCadPedido = {};
// Uma ida ao banco por empreendimento: quem pede de novo enquanto ela corre
// recebe a mesma promessa (e não um "pronto" falso que redesenharia a tela
// ainda carregando).
export function carregarUnidadesCad(/** @type {string} */ empId) {
  if (!empId || !G.temDisposicao) return Promise.resolve();
  if (!unidadesCadPedido[empId]) unidadesCadPedido[empId] = buscarUnidadesCad(empId);
  return unidadesCadPedido[empId];
}
async function buscarUnidadesCad(/** @type {string} */ empId) {
  G.unidadesCad[empId] = 'carregando';
  try {
    const r = await fetch(A1.rpc('a1_pa_unidades_para_cadastro'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_empreendimento: empId })
    });
    const j = r.ok ? await r.json() : [];
    G.unidadesCad[empId] = Array.isArray(j) ? j : [];
  } catch {
    G.unidadesCad[empId] = [];
  }
}
// A unidade que veio do lead em texto vira a ficha de mesmo código.
function casarUnidadeDoLead(/** @type {string} */ empId) {
  const ra = G.rascunho;
  if (
    ra &&
    ra.empreendimento_id === empId &&
    !ra.unidade_id &&
    ra.unidade &&
    Array.isArray(G.unidadesCad[empId])
  ) {
    const u = G.unidadesCad[empId].find(
      (/** @type {any} */ x) => String(x.codigo).toLowerCase() === String(ra.unidade).trim().toLowerCase()
    );
    if (u) {
      ra.unidade_id = u.id;
      ra.bloco = u.bloco || '';
      aplicarAvaliacaoDaUnidade(u);
    }
  }
}
function unidadeCad(/** @type {string} */ id) {
  const l = G.rascunho && G.unidadesCad[G.rascunho.empreendimento_id];
  return Array.isArray(l) ? l.find((/** @type {any} */ u) => u.id === id) || null : null;
}
function aplicarAvaliacaoDaUnidade(/** @type {any} */ u) {
  if (u && Number(u.valor_avaliacao) > 0) G.rascunho.valor_avaliacao_inicial = moedaBR(u.valor_avaliacao);
}
export const ROT_SITUACAO_UN = {
  disponivel: 'disponível',
  reservado: 'reservada',
  vendido: 'vendida',
  bloqueado: 'bloqueada'
};

function camposUnidade(/** @type {any} */ r) {
  const reqU = regra('exige_unidade') ? ' *' : '';
  const reqA = regra('exige_valor_avaliacao') ? ' *' : '';
  const lista = G.temDisposicao ? G.unidadesCad[r.empreendimento_id] : null;
  const selUn = r.unidade_id ? unidadeCad(r.unidade_id) : null;
  const campoAval = `<div class="fg"><label>Valor de avaliação (R$)${reqA}</label>
    <input id="w-aval" value="${esc(r.valor_avaliacao_inicial)}" placeholder="ex.: 250.000,00" inputmode="decimal" data-acao-input="mascaraMoeda">
    ${selUn && Number(selUn.valor_avaliacao) > 0 ? '<div class="sub" style="margin-top:.25rem">do mapa de preço da unidade</div>' : ''}</div>`;
  const texto = (/** @type {string} */ nota) => `<div class="fg"><label>Unidade de interesse${reqU}</label>
      <input id="w-unidade" value="${esc(r.unidade)}" placeholder="ex.: 101 — Torre A">
      ${nota ? `<div class="sub" style="margin-top:.25rem">${nota}</div>` : ''}</div>`;
  if (!G.temDisposicao) return texto('') + campoAval;
  if (!r.empreendimento_id)
    return `<div class="fg"><label>Bloco / quadra${reqU}</label><select disabled><option>escolha o empreendimento</option></select></div>
      <div class="fg"><label>Unidade${reqU}</label><select disabled><option>—</option></select></div>${campoAval}`;
  if (!Array.isArray(lista))
    return `<div class="fg"><label>Bloco / quadra${reqU}</label><select disabled><option>carregando unidades…</option></select></div>
      <div class="fg"><label>Unidade${reqU}</label><select disabled><option>—</option></select></div>${campoAval}`;
  if (!lista.length)
    return texto('este empreendimento ainda não tem fichas de unidade na Disposição') + campoAval;
  const natural = (/** @type {any} */ a, /** @type {any} */ b) =>
    String(a ?? '').localeCompare(String(b ?? ''), 'pt-BR', { numeric: true });
  const blocos = [...new Set(lista.map((/** @type {any} */ u) => u.bloco || ''))].sort(natural);
  const soUmBloco = blocos.length === 1;
  const bloco = soUmBloco ? blocos[0] : r.bloco;
  const doBloco = lista.filter((/** @type {any} */ u) => (u.bloco || '') === bloco);
  return `${
    soUmBloco
      ? ''
      : `<div class="fg"><label>Bloco / quadra${reqU}</label>
        <select id="w-bloco" data-acao-change="blocoDoPasso1"><option value="">Escolha…</option>${blocos
          .map(
            b =>
              `<option value="${esc(b)}"${b === bloco ? ' selected' : ''}>${esc(b || 'Sem bloco')}</option>`
          )
          .join('')}</select></div>`
  }
    <div class="fg"><label>Unidade${reqU}</label>
      <select id="w-unidade-id" data-acao-change="unidadeDoPasso1" ${!soUmBloco && !bloco ? 'disabled' : ''}>
        <option value="">${!soUmBloco && !bloco ? 'escolha o bloco' : 'Escolha…'}</option>${doBloco
          .map((/** @type {any} */ u) => {
            const livre = u.status === 'disponivel' || u.id === r.unidade_id;
            const st =
              u.status !== 'disponivel'
                ? ' · ' + /** @type {any} */ (ROT_SITUACAO_UN[u.status] || u.status)
                : '';
            const preco = Number(u.valor) > 0 ? ' · R$ ' + moedaBR(u.valor) : '';
            return `<option value="${esc(u.id)}"${u.id === r.unidade_id ? ' selected' : ''}${livre ? '' : ' disabled'}>${esc(u.codigo)}${u.tipologia ? ' · ' + esc(u.tipologia) : ''}${esc(livre ? preco : '')}${esc(st)}</option>`;
          })
          .join('')}</select>
      ${r.unidadeDoLead && !r.unidade_id ? `<div class="sub" style="margin-top:.25rem">O lead indicou “${esc(r.unidadeDoLead)}”: escolha a ficha correspondente.</div>` : ''}</div>
    ${campoAval}`;
}
async function empreendimentoDoPasso1() {
  guardarPasso();
  const r = G.rascunho;
  r.unidade_id = '';
  r.bloco = '';
  if (G.temDisposicao) {
    // O texto que veio do lead fica guardado para casar com a ficha; o que a
    // pessoa digitou para outro empreendimento, não.
    r.unidade = r.lead_id ? r.unidadeDoLead || '' : '';
    renderPasso();
    await carregarUnidadesCad(r.empreendimento_id);
    casarUnidadeDoLead(r.empreendimento_id);
    if (G.passo === 1 && G.rascunho === r) renderPasso();
  }
}
function blocoDoPasso1() {
  guardarPasso();
  G.rascunho.unidade_id = '';
  G.rascunho.unidade = '';
  renderPasso();
}
function unidadeDoPasso1() {
  guardarPasso();
  aplicarAvaliacaoDaUnidade(unidadeCad(G.rascunho.unidade_id));
  renderPasso();
}

// Imobiliária: o gestor escolhe, o corretor não. O vínculo dele está no
// cadastro (extra.imobiliaria_id) e o banco o reforça na inserção — deixar o
// seletor aberto era convidar a gravar a imobiliária de outra pessoa.
function campoImobiliaria(r) {
  if (!mandaNaCarteira()) {
    const id = minhaImobiliaria();
    if (id) {
      const nome = nomeImobiliaria(id) || 'Sua imobiliária';
      return `<div class="fg"><label>Imobiliária</label>
        <select id="w-imob" disabled><option value="${esc(id)}">${esc(nome)}</option></select>
        <div class="sub" style="margin-top:.25rem">vem do seu cadastro</div></div>`;
    }
    // Sem vínculo no cadastro o campo continua aberto: travar um seletor vazio
    // impediria o corretor de trabalhar por causa de um cadastro incompleto.
    return `<div class="fg"><label>Imobiliária</label>
      <select id="w-imob"><option value="">—</option>${G.imobiliarias
        .map(
          i =>
            `<option value="${esc(i.id)}" ${i.id === r.imobiliaria_id ? 'selected' : ''}>${esc(i.name)}</option>`
        )
        .join('')}</select>
      <div class="sub" style="margin-top:.25rem">seu cadastro não tem imobiliária — peça ao gestor para vincular</div></div>`;
  }
  return `<div class="fg"><label>Imobiliária</label>
    <select id="w-imob" data-acao-change="imobiliariaDoPasso1"><option value="">—</option>${G.imobiliarias
      .map(
        i =>
          `<option value="${esc(i.id)}" ${i.id === r.imobiliaria_id ? 'selected' : ''}>${esc(i.name)}</option>`
      )
      .join('')}</select></div>`;
}

// Corretor: só para quem manda na carteira. Este campo não existia, e por isso
// a pré-análise aberta pelo gestor nascia sem corretor nenhum — sumindo do
// filtro por corretor e da carteira de quem de fato atendeu o cliente.
function campoCorretor(r) {
  if (!mandaNaCarteira()) return '';
  return `<div class="fg"><label>Corretor</label>
    <select id="w-corretor" data-acao-change="corretorDoPasso1">${opcoesCorretor(
      corretoresDaImobiliaria(r.imobiliaria_id),
      r.corretor_id
    )}</select></div>`;
}

// Empresa correspondente, usuário correspondente e analista já no cadastro: é
// onde o gestor sabe para quem está mandando. Preenchidos aqui, chegam gravados
// na criação; deixados em branco, ficam para o dossiê — ou para o Roteamento.
//
// A mesma regra do dossiê vale aqui: campo que o banco deste cliente não tem
// não é desenhado, e campo que o Roteamento decide nasce bloqueado. Melhor
// campo ausente do que campo que derruba a criação inteira.
function camposDeGenteNoAssistente(r) {
  const roteia = roteamentoDeAnalistasAtivo();
  let html = `<div class="fg"><label>Empresa correspondente</label>
    <select id="w-empresa" ${roteia ? 'disabled' : ''}>${opcoesDe(G.empresasCorr, r.empresa_id, '— sem empresa —')}</select></div>
    <div class="fg"><label>Usuário correspondente</label>
    <select id="w-correspondente" ${roteia ? 'disabled' : ''}>${opcoesDe(
      G.correspondentes,
      r.correspondente_id,
      '— sem correspondente —'
    )}</select></div>`;
  if (G.temColunaAnalista) {
    html += `<div class="fg"><label>Analista</label>
      <select id="w-analista" ${roteia ? 'disabled' : ''}>${opcoesDe(
        G.analistas,
        r.analista_id,
        '— sem analista —'
      )}</select>
      ${roteia ? '<div class="sub" style="margin-top:.25rem">Responsável definido automaticamente pelo Ciclo de Distribuição.</div>' : ''}</div>`;
  }
  return html;
}

export function opcoesCorretor(lista, escolhido) {
  return (
    '<option value="">— sem corretor definido —</option>' +
    lista
      .map(
        c => `<option value="${esc(c.id)}" ${c.id === escolhido ? ' selected' : ''}>${esc(c.name)}</option>`
      )
      .join('')
  );
}

// Os dois campos se ajudam, sem que nenhum mande no outro: escolher a
// imobiliária encurta a lista de corretores, e escolher um corretor com vínculo
// acerta a imobiliária. Sem o segundo caminho o processo nasceria com o par
// errado — corretor de uma imobiliária gravado na conta de outra.
function imobiliariaDoPasso1() {
  const si = document.getElementById('w-imob'),
    sc = document.getElementById('w-corretor');
  G.rascunho.imobiliaria_id = si ? si.value : '';
  if (!sc) return;
  sc.innerHTML = opcoesCorretor(corretoresDaImobiliaria(G.rascunho.imobiliaria_id), sc.value);
  G.rascunho.corretor_id = sc.value;
}
function corretorDoPasso1() {
  const si = document.getElementById('w-imob'),
    sc = document.getElementById('w-corretor');
  if (!sc) return;
  G.rascunho.corretor_id = sc.value;
  const c = G.corretores.find(x => x.id === sc.value);
  const v = c && c.extra && c.extra.imobiliaria_id;
  if (si && !si.disabled && v && si.value !== v) {
    si.value = v;
    imobiliariaDoPasso1();
    sc.value = c.id;
    G.rascunho.corretor_id = c.id;
  }
}

function passo2() {
  const t = G.rascunho.titular;
  return `
    <div class="aviso i">Digite o CPF e clique em <strong>Buscar</strong>: se a pessoa já existe no cadastro,
    os dados vêm preenchidos e nenhuma duplicata é criada.</div>
    <div class="fgrid">
      <div class="fg"><label>CPF do titular *</label>
        <div style="display:flex;gap:.4rem">
          <input id="w-doc" value="${esc(t.documento)}" placeholder="000.000.000-00" style="flex:1"
            data-acao-input="documentoMudou">
          <button class="btn btn-ghost btn-sm" type="button" data-acao="buscarPessoa">Buscar</button>
        </div>
        <div id="w-doc-msg" style="font-size:.7rem;margin-top:.25rem;color:var(--t3)"></div></div>
      <div class="fg"><label>Nome completo *</label><input id="w-nome" value="${esc(t.nome)}"></div>
      <div class="fg"><label>Nascimento</label><input id="w-nasc" type="date" value="${esc(t.nascimento)}"></div>
      <div class="fg"><label>Estado civil</label>
        <select id="w-ec"${comConjugeNoCadastro() ? ' data-acao-change="estadoCivilDoPasso2"' : ''}>${[
          '',
          'Solteiro(a)',
          'Casado(a)',
          'União estável',
          'Divorciado(a)',
          'Viúvo(a)'
        ]
          .map(o => `<option ${o === t.estado_civil ? 'selected' : ''}>${esc(o)}</option>`)
          .join('')}</select></div>
      <div class="fg"><label>Telefone</label><input id="w-tel" value="${esc(t.telefone)}"></div>
      <div class="fg"><label>E-mail</label><input id="w-mail" type="email" value="${esc(t.email)}"></div>
    </div>
    ${comConjugeNoCadastro() ? blocoSegundaPessoa() : ''}`;
}

// Casado(a) ou em união estável: o cônjuge abre logo abaixo, obrigatório quando
// a regra pede (padrão do perfil construtora). Fora disso, o segundo associado
// é opcional. Os dois entram na pré-análise como ASSOCIADO, com o parentesco.
function blocoSegundaPessoa() {
  const r = G.rascunho;
  const casado = ehCasado(r.titular.estado_civil);
  if (casado) {
    const c = r.conjuge;
    const o = regra('exige_conjuge') ? ' *' : '';
    return `<div class="sec-title">${r.titular.estado_civil === 'União estável' ? 'Companheiro(a)' : 'Cônjuge'}${regra('exige_conjuge') ? '' : ' (opcional)'}</div>
      <div class="fgrid">
        <div class="fg"><label>CPF${o}</label><input id="w-cj-doc" value="${esc(c.documento)}" placeholder="000.000.000-00" inputmode="numeric"></div>
        <div class="fg"><label>Nome completo${o}</label><input id="w-cj-nome" value="${esc(c.nome)}"></div>
        <div class="fg"><label>Nascimento</label><input id="w-cj-nasc" type="date" value="${esc(c.nascimento)}"></div>
        <div class="fg"><label>Telefone</label><input id="w-cj-tel" value="${esc(c.telefone)}"></div>
        <div class="fg"><label>Renda (R$)</label><input id="w-cj-renda" value="${esc(c.renda)}" inputmode="decimal" data-acao-input="mascaraMoeda" placeholder="0,00"></div>
      </div>`;
  }
  const sg = r.segundo;
  if (!sg)
    return `<div class="sec-title">Segundo associado</div>
      <button class="btn btn-ghost btn-sm" type="button" data-acao="addSegundoAssociado">+ Adicionar segundo associado</button>
      <div class="sub" style="margin-top:.35rem">Opcional: quem compõe renda com o titular (pai, mãe, irmão…).</div>`;
  return `<div class="sec-title com-acao">Segundo associado
      <button class="btn btn-danger btn-sm" type="button" data-acao="remSegundoAssociado">Remover</button></div>
    <div class="fgrid">
      <div class="fg"><label>Parentesco</label><select id="w-sg-par">${PARENTESCOS_PA.map(x => `<option${x === sg.parentesco ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      <div class="fg"><label>CPF *</label><input id="w-sg-doc" value="${esc(sg.documento)}" placeholder="000.000.000-00" inputmode="numeric"></div>
      <div class="fg"><label>Nome completo *</label><input id="w-sg-nome" value="${esc(sg.nome)}"></div>
      <div class="fg"><label>Nascimento</label><input id="w-sg-nasc" type="date" value="${esc(sg.nascimento)}"></div>
      <div class="fg"><label>Renda (R$)</label><input id="w-sg-renda" value="${esc(sg.renda)}" inputmode="decimal" data-acao-input="mascaraMoeda" placeholder="0,00"></div>
    </div>`;
}

function passo3() {
  const r = G.rascunho;
  return `
    <div class="fgrid">
      <div class="fg"><label>Renda declarada do titular (R$)</label>
        <input id="w-renda" value="${esc(r.renda_declarada)}" placeholder="3.500,00" inputmode="decimal" data-acao-input="mascaraMoeda"></div>
      <div class="fg"><label>Fonte da renda</label>
        <select id="w-fonte">${[
          '',
          'CLT',
          'Autônomo',
          'Servidor público',
          'Aposentado',
          'Empresário',
          'Informal'
        ]
          .map(o => `<option ${o === r.fonte_renda ? 'selected' : ''}>${esc(o)}</option>`)
          .join('')}</select></div>
    </div>
    <div class="sec-title">Associados (composição de renda)</div>
    <div id="w-assoc"></div>
    <button class="btn btn-ghost btn-sm" type="button" data-acao="addAssociado">+ Adicionar associado</button>
    <div class="aviso w" style="margin-top:1rem">A decisão de crédito é registrada depois, por quem tem
    permissão para analisar. Quem cria a pré-análise não aprova o próprio crédito.</div>`;
}

function renderAssociados() {
  const el = document.getElementById('w-assoc');
  if (!el) return;
  const as = G.rascunho.associados;
  el.innerHTML = as.length
    ? as
        .map(
          (a, i) => `
    <div class="fgrid" style="margin-bottom:.5rem;padding:.6rem;border:1px solid var(--border);border-radius:8px">
      <div class="fg"><label>CPF</label><input value="${esc(a.documento)}" data-acao-input="associadoCampo" data-i="${i}" data-campo="documento"></div>
      <div class="fg"><label>Nome</label><input value="${esc(a.nome)}" data-acao-input="associadoCampo" data-i="${i}" data-campo="nome"></div>
      <div class="fg"><label>Renda (R$)</label><input value="${esc(a.renda)}" inputmode="decimal" data-acao-input="associadoCampo" data-i="${i}" data-campo="renda"></div>
      <div class="fg"><label>&nbsp;</label><button class="btn btn-danger btn-sm" type="button" data-acao="remAssociado" data-i="${esc(i)}">Remover</button></div>
    </div>`
        )
        .join('')
    : '<div class="sub" style="margin-bottom:.5rem">Nenhum associado.</div>';
}
function addAssociado() {
  guardarPasso();
  G.rascunho.associados.push({ documento: '', nome: '', renda: '' });
  renderPasso();
}
function remAssociado(i) {
  guardarPasso();
  G.rascunho.associados.splice(i, 1);
  renderPasso();
}

function guardarPasso() {
  const v = id => {
    const e = document.getElementById(id);
    return e ? e.value : undefined;
  };
  const r = G.rascunho;
  if (G.passo === 1) {
    if (v('w-empr') !== undefined) r.empreendimento_id = v('w-empr');
    if (v('w-bloco') !== undefined) r.bloco = v('w-bloco');
    // Com a lista de fichas na tela, o texto é sempre o código da ficha (ou
    // nada): um texto que ninguém vê não pode ir para o banco.
    const su = /** @type {HTMLSelectElement|null} */ (document.getElementById('w-unidade-id'));
    if (su) {
      if (!su.disabled) r.unidade_id = su.value;
      const u = unidadeCad(r.unidade_id);
      r.unidade = u ? u.codigo : '';
    }
    if (v('w-unidade') !== undefined) {
      r.unidade = v('w-unidade');
      r.unidade_id = '';
    }
    if (v('w-aval') !== undefined) r.valor_avaliacao_inicial = v('w-aval');
    if (v('w-imob') !== undefined) r.imobiliaria_id = v('w-imob');
    if (v('w-corretor') !== undefined) r.corretor_id = v('w-corretor');
    // Só recolhe o que está na tela e habilitado — ver camposDeGenteNoAssistente.
    [
      ['w-empresa', 'empresa_id'],
      ['w-correspondente', 'correspondente_id'],
      ['w-analista', 'analista_id']
    ].forEach(([id, coluna]) => {
      const el = document.getElementById(id);
      if (el && !el.disabled) r[coluna] = el.value || null;
    });
  }
  if (G.passo === 2) {
    const t = r.titular;
    if (v('w-doc') !== undefined) t.documento = v('w-doc');
    if (v('w-nome') !== undefined) t.nome = v('w-nome');
    if (v('w-nasc') !== undefined) t.nascimento = v('w-nasc');
    if (v('w-ec') !== undefined) t.estado_civil = v('w-ec');
    if (v('w-tel') !== undefined) t.telefone = v('w-tel');
    if (v('w-mail') !== undefined) t.email = v('w-mail');
    if (v('w-cj-nome') !== undefined)
      r.conjuge = {
        documento: v('w-cj-doc') || '',
        nome: v('w-cj-nome') || '',
        nascimento: v('w-cj-nasc') || '',
        telefone: v('w-cj-tel') || '',
        renda: v('w-cj-renda') || ''
      };
    if (r.segundo && v('w-sg-nome') !== undefined)
      r.segundo = {
        parentesco: v('w-sg-par') || 'Outro',
        documento: v('w-sg-doc') || '',
        nome: v('w-sg-nome') || '',
        nascimento: v('w-sg-nasc') || '',
        renda: v('w-sg-renda') || ''
      };
  }
  if (G.passo === 3) {
    if (v('w-renda') !== undefined) r.renda_declarada = v('w-renda');
    if (v('w-fonte') !== undefined) r.fonte_renda = v('w-fonte');
  }
}

async function buscarPessoa() {
  const doc = soDigitos(document.getElementById('w-doc').value);
  const msg = document.getElementById('w-doc-msg');
  if (doc.length !== 11 && doc.length !== 14) {
    msg.textContent = 'Informe um CPF ou CNPJ completo.';
    return;
  }
  if (doc.length === 11 && !cpfValido(doc)) {
    msg.style.color = 'var(--red)';
    msg.textContent = 'CPF inválido — confira os dígitos.';
    return;
  }
  msg.style.color = 'var(--t3)';
  msg.textContent = 'buscando…';
  const achou = await fetch(`${A1.rest('a1_pa_pessoas')}?documento=eq.${doc}&select=*`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .catch(() => []);
  if (Array.isArray(achou) && achou[0]) {
    const p = achou[0];
    const permiteDuplicado = a1GeralPermite(G.geral, 'permitir_cpf_duplicado');
    G.rascunho.pessoaExistente = null;
    G.rascunho.cpfDuplicadoBloqueado = !permiteDuplicado;
    G.rascunho.titular = {
      documento: p.documento || '',
      nome: p.nome || '',
      nascimento: (p.nascimento || '').slice(0, 10),
      telefone: p.telefone || '',
      email: p.email || '',
      estado_civil: p.estado_civil || ''
    };
    renderPasso();
    const m2 = document.getElementById('w-doc-msg');
    m2.style.color = permiteDuplicado ? 'var(--t3)' : 'var(--red)';
    m2.textContent = permiteDuplicado
      ? 'CPF já cadastrado — duplicidade habilitada; será criada uma nova pessoa.'
      : 'CPF já cadastrado. A configuração atual não permite duplicidade.';
  } else {
    G.rascunho.pessoaExistente = null;
    G.rascunho.cpfDuplicadoBloqueado = false;
    msg.style.color = 'var(--t3)';
    msg.textContent = 'Não encontrado no cadastro. Preencha os dados ao lado.';
  }
}

function passoAnterior() {
  guardarPasso();
  G.passo = Math.max(1, G.passo - 1);
  renderPasso();
}

async function passoSeguinte() {
  guardarPasso();
  const r = G.rascunho;
  if (G.passo === 1) {
    if (!r.empreendimento_id) {
      toast('Escolha o empreendimento.', 'error');
      return;
    }
    const falta = faltaPelaRegra(r);
    if (falta) {
      toast(falta, 'error');
      return;
    }
    G.passo = 2;
    renderPasso();
    return;
  }
  if (G.passo === 2) {
    const doc = soDigitos(r.titular.documento);
    if (r.cpfDuplicadoBloqueado && !a1GeralPermite(G.geral, 'permitir_cpf_duplicado')) {
      toast('Este CPF já está cadastrado e a duplicidade está desativada.', 'error');
      return;
    }
    if (!r.titular.nome.trim()) {
      toast('O nome do titular é obrigatório.', 'error');
      return;
    }
    if (doc.length === 11 && !cpfValido(doc)) {
      toast('CPF do titular inválido.', 'error');
      return;
    }
    if (!doc) {
      toast('Informe o CPF ou CNPJ do titular.', 'error');
      return;
    }
    const faltaPessoa = comConjugeNoCadastro() ? faltaNaSegundaPessoa(r, doc) : '';
    if (faltaPessoa) {
      toast(faltaPessoa, 'error');
      return;
    }
    G.passo = 3;
    renderPasso();
    return;
  }
  await criarPreAnalise();
}

// As regras da pré-análise (Configurações), conferidas antes de ir ao banco,
// que confere de novo. Analista, empresa e correspondente não são cobrados
// quando o Ciclo de Distribuição decide: é ele quem preenche.
function faltaPelaRegra(/** @type {any} */ r) {
  if (regra('exige_unidade') && !r.unidade_id && !String(r.unidade || '').trim())
    return 'Escolha a unidade de interesse.';
  if (regra('exige_valor_avaliacao') && !(paraCentavos(r.valor_avaliacao_inicial) > 0))
    return 'Informe o valor de avaliação.';
  if (regra('exige_imobiliaria') && !r.imobiliaria_id && mandaNaCarteira()) return 'Escolha a imobiliária.';
  if (regra('exige_corretor') && mandaNaCarteira() && !r.corretor_id) return 'Escolha o corretor.';
  if (!roteamentoDeAnalistasAtivo()) {
    const aberto = (/** @type {string} */ id) => {
      const el = document.getElementById(id);
      return !!el && !el.disabled;
    };
    if (regra('exige_empresa') && aberto('w-empresa') && !r.empresa_id)
      return 'Escolha a empresa correspondente.';
    if (regra('exige_correspondente') && aberto('w-correspondente') && !r.correspondente_id)
      return 'Escolha o usuário correspondente.';
    if (regra('exige_analista') && aberto('w-analista') && !r.analista_id) return 'Escolha o analista.';
  }
  return '';
}
function faltaNaSegundaPessoa(/** @type {any} */ r, /** @type {string} */ docTitular) {
  if (ehCasado(r.titular.estado_civil)) {
    const c = r.conjuge;
    const dc = soDigitos(c.documento);
    const algo = c.nome.trim() || dc;
    if (regra('exige_conjuge') || algo) {
      if (!c.nome.trim()) return 'Informe o nome do cônjuge.';
      if (dc.length !== 11 || !cpfValido(dc)) return 'O CPF do cônjuge não confere.';
      if (dc === docTitular) return 'O CPF do cônjuge é o mesmo do titular.';
    }
    return '';
  }
  const sg = r.segundo;
  if (sg) {
    const ds = soDigitos(sg.documento);
    if (!sg.nome.trim()) return 'Informe o nome do segundo associado, ou remova-o.';
    if (ds.length !== 11 || !cpfValido(ds)) return 'O CPF do segundo associado não confere.';
    if (ds === docTitular) return 'O CPF do segundo associado é o mesmo do titular.';
  }
  return '';
}

async function criarPreAnalise() {
  const btn = document.getElementById('nova-avancar');
  btn.disabled = true;
  btn.textContent = 'Criando…';
  try {
    const r = G.rascunho,
      tid = G.user.tenant_id;

    // 1. Pessoa titular — reaproveita a existente em vez de duplicar.
    let pessoaId = r.pessoaExistente;
    if (!pessoaId) {
      const corpo = {
        tenant_id: tid,
        tipo: soDigitos(r.titular.documento).length === 14 ? 'PJ' : 'PF',
        documento: soDigitos(r.titular.documento),
        nome: r.titular.nome.trim(),
        nascimento: r.titular.nascimento || null,
        estado_civil: r.titular.estado_civil || null,
        telefone: r.titular.telefone || null,
        email: r.titular.email || null
      };
      const res = await fetch(A1.rest('a1_pa_pessoas'), {
        method: 'POST',
        headers: A1.returnHeaders(),
        body: JSON.stringify(corpo)
      });
      if (!res.ok)
        throw new Error(await mensagemErro(res, 'Não foi possível cadastrar a pessoa.', 'pa_criar'));
      pessoaId = ((await res.json())[0] || {}).id;
    }
    if (!pessoaId) throw new Error('Não foi possível identificar o titular.');

    // 2. A pré-análise. Cliente e situação inicial quem decide é o banco.
    // corretor_id vai junto só quando quem cria manda na carteira: para o
    // corretor, o gatilho reescreve com a1_ator() de qualquer jeito, e mandar
    // um id seria sugerir uma escolha que ele não tem.
    const corpoPa = {
      tenant_id: tid,
      empreendimento_id: r.empreendimento_id,
      unidade: r.unidade || null,
      imobiliaria_id: r.imobiliaria_id || null,
      valor_avaliacao_inicial: r.valor_avaliacao_inicial ? paraCentavos(r.valor_avaliacao_inicial) : null
    };
    // A ficha da unidade (perfil construtora). O banco confere que ela é do
    // empreendimento e grava o código dela no texto.
    if (G.temDisposicao && r.unidade_id) corpoPa.unidade_id = r.unidade_id;
    if (mandaNaCarteira()) corpoPa.corretor_id = r.corretor_id || null;
    // Os três campos de gente entram só se o assistente os ofereceu — o
    // rascunho só tem a chave quando o campo existia e estava habilitado.
    // Assim a criação continua funcionando no cliente cujo banco ainda não
    // ganhou a coluna do analista, e o Roteamento não é atropelado.
    if (!roteamentoDeAnalistasAtivo()) {
      ['empresa_id', 'correspondente_id', 'analista_id'].forEach(coluna => {
        if (coluna in r) corpoPa[coluna] = r[coluna] || null;
      });
    }
    const resPa = await fetch(A1.rest('a1_pre_analises'), {
      method: 'POST',
      headers: A1.returnHeaders(),
      body: JSON.stringify(corpoPa)
    });
    if (!resPa.ok)
      throw new Error(await mensagemErro(resPa, 'Não foi possível criar a pré-análise.', 'pa_criar'));
    const pa = (await resPa.json())[0];

    // 3. Participantes.
    const participantes = [
      {
        tenant_id: tid,
        pre_analise_id: pa.id,
        pessoa_id: pessoaId,
        papel: 'TITULAR',
        renda_declarada: paraCentavos(r.renda_declarada),
        fonte_renda: r.fonte_renda || null
      }
    ];
    // Cônjuge (casado ou união estável) ou segundo associado: ASSOCIADO com o
    // parentesco. A pessoa é reaproveitada pelo CPF quando a duplicidade está
    // desligada, como nos associados.
    const segunda = comConjugeNoCadastro()
      ? ehCasado(r.titular.estado_civil)
        ? r.conjuge && r.conjuge.nome.trim()
          ? { ...r.conjuge, parentesco: 'Cônjuge/companheiro(a)' }
          : null
        : r.segundo && r.segundo.nome.trim()
          ? r.segundo
          : null
      : null;
    if (segunda) {
      const docS = soDigitos(segunda.documento);
      let idS = null;
      if (docS && !a1GeralPermite(G.geral, 'permitir_cpf_duplicado')) {
        const ex = await fetch(`${A1.rest('a1_pa_pessoas')}?documento=eq.${docS}&select=id`, {
          headers: A1.headers()
        })
          .then(x => x.json())
          .catch(() => []);
        idS = Array.isArray(ex) && ex[0] ? ex[0].id : null;
      }
      if (!idS) {
        const criada = await fetch(A1.rest('a1_pa_pessoas'), {
          method: 'POST',
          headers: A1.returnHeaders(),
          body: JSON.stringify({
            tenant_id: tid,
            tipo: 'PF',
            documento: docS || null,
            nome: segunda.nome.trim(),
            nascimento: segunda.nascimento || null,
            telefone: segunda.telefone || null
          })
        })
          .then(x => (x.ok ? x.json() : []))
          .catch(() => []);
        idS = (criada[0] || {}).id;
      }
      if (idS)
        participantes.push({
          tenant_id: tid,
          pre_analise_id: pa.id,
          pessoa_id: idS,
          papel: 'ASSOCIADO',
          parentesco: segunda.parentesco || null,
          renda_declarada: paraCentavos(segunda.renda)
        });
    }
    for (const a of r.associados) {
      if (!a.nome.trim()) continue;
      const docA = soDigitos(a.documento);
      let idA = null;
      if (docA && !a1GeralPermite(G.geral, 'permitir_cpf_duplicado')) {
        const ex = await fetch(`${A1.rest('a1_pa_pessoas')}?documento=eq.${docA}&select=id`, {
          headers: A1.headers()
        })
          .then(x => x.json())
          .catch(() => []);
        idA = Array.isArray(ex) && ex[0] ? ex[0].id : null;
      }
      if (!idA) {
        const criada = await fetch(A1.rest('a1_pa_pessoas'), {
          method: 'POST',
          headers: A1.returnHeaders(),
          body: JSON.stringify({ tenant_id: tid, documento: docA || null, nome: a.nome.trim() })
        })
          .then(x => (x.ok ? x.json() : []))
          .catch(() => []);
        idA = (criada[0] || {}).id;
      }
      if (idA)
        participantes.push({
          tenant_id: tid,
          pre_analise_id: pa.id,
          pessoa_id: idA,
          papel: 'ASSOCIADO',
          renda_declarada: paraCentavos(a.renda)
        });
    }
    // Inserção em lote pede as mesmas chaves em todas as linhas. Igualar só o
    // parentesco deixava a fonte_renda de fora: com cônjuge ou associado o banco
    // recusava o lote e a pré-análise nascia sem ninguém, nem o titular.
    const chaves = new Set(participantes.flatMap(x => Object.keys(x)));
    for (const x of participantes) for (const k of chaves) if (!(k in x)) /** @type {any} */ (x)[k] = null;
    const resPart = await fetch(A1.rest('a1_pa_participantes'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify(participantes)
    });
    // Pré-análise sem titular é uma casca: não tem nome de cliente na fila e
    // trava o checklist mais adiante. Se esta parte falhar, o aviso tem de dizer
    // que o processo existe e onde terminar o serviço — não "houve erro".
    if (!resPart.ok)
      toast(
        await mensagemErro(
          resPart,
          'A pré-análise foi criada, mas o titular não foi gravado. Abra o dossiê e confira a aba Pessoas.'
        ),
        'error'
      );

    fecharModal('modal-nova');
    toast('Pré-análise criada.', 'success');
    await carregar();
    abrirDossie(pa.id);
  } catch (e) {
    toast(e.message || 'Erro ao criar a pré-análise.', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Criar pré-análise';
  }
}
