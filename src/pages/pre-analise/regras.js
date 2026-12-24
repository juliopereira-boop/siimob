// ─── Pré-análise › Quem pode o quê ───────────────────────────────────────
// Permissão, carteira, prazo e o selo de cada situação.
import { expor } from '../../shared/utils/expor.js';
import { G } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  nivelNaSituacao,
  perm
});

function ehGestor() {
  return G.user && G.user.role !== 'partner';
}
export function perm(chave) {
  if (ehGestor()) return true;
  const p = (G.user && G.user.permissions) || {};
  return p.gerente === true || p[chave] === true;
}

// Tela de recusa do módulo. Diz QUAL permissão falta e ONDE pedi-la — "sem
// acesso" sozinho manda a pessoa abrir chamado para descobrir o óbvio.
export function semAcessoAoModulo() {
  const main = document.querySelector('.main') || document.body;
  main.innerHTML =
    '<div style="max-width:520px;margin:3rem auto;text-align:center;background:#fff;' +
    'border:1px solid #E2E8E5;border-radius:12px;padding:2rem 1.5rem;font-family:inherit">' +
    '<div style="font-size:1rem;font-weight:800;margin-bottom:.5rem">Sem acesso à Pré-análise</div>' +
    '<div style="font-size:.85rem;color:#47615C;line-height:1.55">O seu cadastro não tem a ' +
    'permissão <b>Ver pré-análises</b>. Peça ao gestor em Configurações (ou no perfil de ' +
    'acesso vinculado a você).</div></div>';
}

// ─── SLA ─────────────────────────────────────────────────────────────────────
// O relógio conta a partir de quando o processo ENTROU na situação atual, não
// de quando foi criado. Um processo pode estar há 40 dias na esteira e há duas
// horas na etapa que está travando — é a segunda informação que resolve o dia.
export function sla(pa) {
  const s = G.situacoes.find(x => x.id === pa.situacao_id);
  const horas = s && s.sla_horas;
  const desde = pa.situacao_em || pa.criado_em;
  const decorridas = desde ? (Date.now() - new Date(desde).getTime()) / 3600000 : 0;
  if (!horas || horas <= 0) return { cls: 'sla-nd', pct: 0, txt: humano(decorridas), nivel: 'nd' };
  const pct = Math.min(100, (decorridas / horas) * 100);
  const nivel = pct >= 100 ? 'ex' : pct >= 75 ? 'at' : 'ok';
  const restam = horas - decorridas;
  return {
    cls: 'sla-' + nivel,
    pct,
    nivel,
    txt: restam >= 0 ? 'faltam ' + humano(restam) : 'há ' + humano(-restam)
  };
}
export function humano(h) {
  if (h < 1) return Math.max(0, Math.round(h * 60)) + 'min';
  if (h < 48) return Math.round(h) + 'h';
  return Math.round(h / 24) + 'd';
}
export const regra = (/** @type {string} */ k) => !!(G.regras && G.regras[k] === true);
// O passo 2 com cônjuge e segundo associado é do perfil construtora (ou de
// quem ligou a regra do cônjuge). Os demais clientes seguem com a tela de antes.
export const comConjugeNoCadastro = () => G.temDisposicao || regra('exige_conjuge');
export const ehCasado = (/** @type {string} */ ec) => ec === 'Casado(a)' || ec === 'União estável';
export const PARENTESCOS_PA = ['Pai', 'Mãe', 'Filho(a)', 'Irmão(ã)', 'Avô/Avó', 'Tio(a)', 'Outro'];

// ─── Acesso por situação ─────────────────────────────────────────────────────
//
// O gestor marca, no cadastro do corretor ou do analista, o que a pessoa pode
// fazer em cada situação: nada, só ver, ou editar. O mapa é um só para os três
// módulos (as chaves são uuid, não colidem) e mora em permissions.etapas.
//
// A REGRA DE COMPATIBILIDADE, que é o que impede uma regressão: enquanto o mapa
// não tiver NENHUMA situação DESTE módulo, o módulo não é restrito. Todo
// parceiro de hoje tem o mapa preenchido só com etapas do Repasse — e passar a
// exigir marcação aqui tiraria a Pré-análise de todos eles de uma vez. A
// restrição começa a valer no momento em que o gestor marca a primeira situação
// da Pré-análise, que é quando ele de fato pediu por ela.
function etapasDoUsuario() {
  const p = (G.user && G.user.permissions) || {};
  return p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas) ? p.etapas : {};
}
function moduloRestrito() {
  if (ehGestor()) return false;
  if (perm('gerente')) return false;
  const mapa = etapasDoUsuario();
  return G.situacoes.some(s => mapa[s.id] === 'ver' || mapa[s.id] === 'editar');
}
export function nivelNaSituacao(id) {
  if (!moduloRestrito()) return 'editar';
  const n = etapasDoUsuario()[id];
  return n === 'ver' || n === 'editar' ? n : null;
}
export function podeVerSituacao(id) {
  return nivelNaSituacao(id) !== null;
}

// ─── De quem é o processo ────────────────────────────────────────────────────
//
// Quem manda na carteira escolhe o dono do processo; quem não manda é o dono.
// É a mesma divisão que o banco faz em a1_pa_guarda_insert: para gestor e
// gerente, corretor_id é o que a tela mandar; para os demais, o gatilho
// reescreve com a1_ator(). Oferecer o campo a um corretor seria oferecer uma
// escolha que o banco desfaz no instante seguinte.
export function mandaNaCarteira() {
  return ehGestor() || perm('gerente');
}

// A imobiliária do corretor mora em extra.imobiliaria_id — o mesmo lugar em que
// o pré-cadastro por link sempre a gravou e que o cadastro em Configurações
// deixa editar. Sem ela, o campo do assistente nascia em branco e o corretor
// escolhia (ou esquecia) a imobiliária dele mesmo.
export function minhaImobiliaria() {
  const e = G.meuParceiro && G.meuParceiro.extra;
  return (e && e.imobiliaria_id) || '';
}
export function nomeImobiliaria(id) {
  const i = G.imobiliarias.find(x => x.id === id);
  return i ? i.name : '';
}
export function nomeAnalista(id) {
  const a = G.analistas.find(x => x.id === id);
  return a ? a.name : '';
}

// Corretor SEM imobiliária no cadastro aparece em qualquer imobiliária, de
// propósito: hoje quase nenhum tem o vínculo preenchido, e um filtro estrito
// esvaziaria o seletor no primeiro dia — o gestor concluiria que o sistema
// quebrou. Quem TEM vínculo só aparece na imobiliária dele.
export function corretoresDaImobiliaria(imobId) {
  if (!imobId) return G.corretores;
  return G.corretores.filter(c => {
    const v = c.extra && c.extra.imobiliaria_id;
    return !v || v === imobId;
  });
}

// ─── O SELO DA SITUAÇÃO — onde a esteira começa e onde ela termina ──────────
//
// O GATILHO É O SELO, E NUNCA O NOME NEM A FLAG. Cada cliente desenha a própria
// esteira no Editor de Workflow: renomeia etapa, apaga etapa, cria outra. Uma
// regra escrita como "a etapa chamada Aprovada libera a venda" — ou, o que dá
// no mesmo, "a flag APROVADO libera a venda" — morre em silêncio no dia em que
// alguém renomeia a coluna do quadro. Ninguém vê erro: o botão simplesmente
// nunca mais aparece, e o fluxo inteiro para sem uma linha de log.
//
// Por isso o contrato é estrutural. O gestor marca no editor o que a etapa É:
//
//   INICIO         a esteira começa aqui
//   FIM_POSITIVO   a esteira termina BEM aqui — o processo segue para o
//                  próximo módulo (é este selo que acende "Iniciar venda")
//   FIM_NEGATIVO   a esteira termina aqui e o processo encerra
//   (sem selo)     etapa do meio
//
// "Fim" sozinho não serviria: reprovar também é fim de esteira, e reprovada não
// abre venda nenhuma. É o desfecho que diz o que o fim significa.
//
// O SELO NÃO SUBSTITUI A AÇÃO DA TRANSIÇÃO. Quem cria o Comercial continua
// sendo a ação ENABLE_COMMERCIAL de a1_pa_transicoes — em AUTO, quando a
// transição entra na etapa; por este botão, quando o modo é CONFIRMAR. O selo
// responde a outra pergunta: ONDE, na esteira deste cliente, faz sentido
// oferecer o botão. Ação é efeito e mora na aresta; selo é estrutura e mora no
// nó. Misturar os dois é o que faz um "status" criar registro em outro módulo
// sem ninguém pedir.
const SELO_FIM_POSITIVO = 'FIM_POSITIVO';
const SELO_FIM_NEGATIVO = 'FIM_NEGATIVO';

// PONTE DE MIGRAÇÃO, COM PRAZO DE VALIDADE. A coluna `selo` está sendo criada;
// até ela existir no banco do cliente, a esteira antiga só tem a flag. Este
// mapa é exatamente a carga inicial que o SQL vai gravar — mantê-lo aqui evita
// que o dia entre a tela subir e o SQL rodar seja um dia sem botão nenhum.
// APAGAR quando todos os clientes tiverem o selo gravado.
const SELO_DA_FLAG_LEGADA = {
  INICIAL: 'INICIO',
  APROVADO: SELO_FIM_POSITIVO,
  REPROVADO: SELO_FIM_NEGATIVO,
  CANCELADO: SELO_FIM_NEGATIVO,
  VENCIDO: SELO_FIM_NEGATIVO,
  ENCERRADO: SELO_FIM_NEGATIVO
};

function seloDaSituacao(id) {
  const s = G.situacoes.find(x => x.id === id);
  if (!s) return null;
  if (s.selo) return s.selo;
  // A coluna existe e esta etapa está sem selo: é etapa do meio, de propósito.
  // Cair na ponte aqui reintroduziria a fragilidade que ela veio consertar.
  if (G.temSelo) return null;
  return SELO_DA_FLAG_LEGADA[s.flag] || null;
}
export function situacaoAbreVenda(id) {
  return seloDaSituacao(id) === SELO_FIM_POSITIVO;
}
export function situacaoEncerra(id) {
  return seloDaSituacao(id) === SELO_FIM_NEGATIVO;
}

export function nomeSituacao(id) {
  const s = G.situacoes.find(x => x.id === id);
  return s ? s.nome : '—';
}
export function corSituacao(id) {
  const s = G.situacoes.find(x => x.id === id);
  return (s && s.cor) || '#64748b';
}
export function nomeCorretor(id) {
  const c = G.corretores.find(x => x.id === id);
  return c ? c.name : '—';
}
export function nomeEmpr(id) {
  const e = G.empreendimentos.find(x => x.id === id);
  return e ? e.name : '—';
}
