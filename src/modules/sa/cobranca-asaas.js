// ─── Superadmin › Financeiro: assinaturas e recebimentos dos clientes ────────
//
// O PEDIDO DO DONO
//   "vincular o siimob a uma plataforma financeira, para quem quiser pagar por
//   cartao, pix, que ele faça o controle automatico de quem nao pagar,
//   bloquear". Depois: "transforme essa tela na minha gestao financeira
//   tambem, receitas, totais, receitas mensais, quantidade de assinaturas, um
//   controle completo financeiro e de assinatura".
//
// O QUE ESTA ABA FAZ (quatro visões)
//   - Visão geral: receita recorrente (MRR), recebido no mês e no ano (bruto,
//     líquido e taxas do Asaas), a receber, em atraso e inadimplência; receita
//     mensal de 12 meses (faturado x recebido); assinaturas por situação;
//     quem precisa de atenção e os próximos vencimentos.
//   - Clientes: a situação de cada um, com busca e filtros.
//   - Faturas: o extrato de todas as cobranças, com filtro por mês, situação e
//     cliente, totais e exportação CSV.
//   - Régua e Asaas: dias de aviso/alerta/bloqueio, conferência com o Asaas,
//     cadastro do aviso (webhook) e eventos que chegaram com erro.
//   - Ficha do cliente: dados de cobrança, valor sugerido (plano + módulos) e
//     negociado, 1ª fatura, ligar/atualizar/desligar no Asaas, prazo extra,
//     isenção, cobrança avulsa, faturas e histórico.
//
// DE ONDE VEM
//   Banco: a1_cob_* (database/migrations/2026-12-15_cobranca_asaas.sql), pela
//   sa-proxy. Asaas: função cobranca (supabase/functions/cobranca), chamada com
//   a sessão do autenticador. As contas: ./cobranca-metricas.js. Nada aqui
//   cobra ninguém sem o botão "Ligar".
import { esc } from '../../shared/utils/texto.js';
import { acoes } from '../../shared/ui/acoes.js';
import {
  PERIODOS,
  csvFaturas,
  filtrarFaturas,
  hojeBr,
  mesesEntre,
  periodoDoAtalho,
  resumo,
  situacaoDe,
  situacaoFatura
} from './cobranca-metricas.js';

/** @type {{saRest:(t:string)=>string, saHeaders:(e?:any)=>any, toast:(m:string,t?:string)=>void,
 *          chamar:(nome:string, corpo:any)=>Promise<{status:number, corpo:any}>, aoTrocarVista?:()=>void}|null} */
let D = null;
let LISTA = /** @type {any} */ (null);
let FATURAS = /** @type {any[]} */ ([]);
let ERROS = /** @type {any[]} */ ([]);
let VISTA = 'geral';
let FILTRO = 'todos';
let BUSCA = '';
let FFAT = { mes: '', situacao: '', tenant: '' };
let FICHA = /** @type {any} */ (null);
// Período da visão geral: atalho + meses. Lembrado só neste navegador.
const GUARDA_PERIODO = 'a1_sa_fin_periodo';
let PERIODO = (() => {
  try {
    const p = JSON.parse(localStorage.getItem(GUARDA_PERIODO) || 'null');
    if (p && typeof p.atalho === 'string') return p;
  } catch {
    /* sem armazenamento: começa no mês atual */
  }
  return { atalho: 'mes', de: '', ate: '' };
})();
function periodoAtual() {
  const hoje = hojeBr();
  if (PERIODO.atalho !== 'personalizado') return periodoDoAtalho(PERIODO.atalho, hoje);
  return mesesEntre(PERIODO.de, PERIODO.ate).length
    ? { de: PERIODO.de, ate: PERIODO.ate }
    : periodoDoAtalho('mes', hoje);
}
function guardarPeriodo() {
  try {
    localStorage.setItem(GUARDA_PERIODO, JSON.stringify(PERIODO));
  } catch {
    /* segue sem lembrar */
  }
}

const $ = id => /** @type {HTMLInputElement} */ (document.getElementById(id));
const brl = v => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const brlCurto = v => {
  const n = Number(v || 0);
  if (Math.abs(n) >= 1e6)
    return 'R$ ' + (n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mi';
  if (Math.abs(n) >= 1e3)
    return 'R$ ' + (n / 1e3).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil';
  return 'R$ ' + n.toLocaleString('pt-BR', { maximumFractionDigits: 0 });
};
const dataBr = iso => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
// ─── Contagem para o bloqueio ───────────────────────────────────────────────
// A mesma conta de a1_cob_reavaliar: bloqueia quando a fatura mais antiga em
// aberto completa dias_bloqueio de atraso; com prazo extra, só depois dele.
// A régua roda todo dia às 07:47 (Brasília) e a cada aviso do Asaas.
const DIA_MS = 864e5;
const isoMais = (/** @type {string} */ iso, /** @type {number} */ n) =>
  new Date(Date.parse(iso + 'T00:00:00Z') + n * DIA_MS).toISOString().slice(0, 10);
const diasEntre = (/** @type {string} */ de, /** @type {string} */ ate) =>
  Math.round((Date.parse(ate + 'T00:00:00Z') - Date.parse(de + 'T00:00:00Z')) / DIA_MS);

/** Quantos dias faltam para o bloqueio, ou null (em dia, isento, já bloqueado, sem cobrança). */
export function prazoBloqueio(/** @type {any} */ a, /** @type {any} */ cfg, /** @type {string} */ hoje) {
  if (!a || !a.ativa || a.isento || a.bloqueado_pela_cobranca || !a.vencida_desde || !cfg) return null;
  const venc = String(a.vencida_desde).slice(0, 10);
  const padrao = isoMais(venc, Number(cfg.dias_bloqueio) || 0);
  let data = padrao;
  const carencia = a.carencia_ate ? String(a.carencia_ate).slice(0, 10) : '';
  if (carencia && carencia >= hoje && isoMais(carencia, 1) > data) data = isoMais(carencia, 1);
  // Data marcada pelo superadmin (antecipa ou adia) vale acima da régua e do prazo extra.
  const marcada = a.bloquear_em ? String(a.bloquear_em).slice(0, 10) : '';
  if (marcada) data = marcada;
  return {
    dias: Math.max(0, diasEntre(hoje, data)),
    data,
    padrao,
    marcada,
    vencida: venc,
    carencia: !marcada && carencia >= hoje ? carencia : ''
  };
}

/** O selo "9 dias para o bloqueio" (HTML escapado). Editável: vira botão (ficha). */
export function seloPrazo(/** @type {any} */ p, editavel = false) {
  if (!p) return '';
  const txt = p.dias === 0 ? 'Bloqueio hoje' : `${p.dias} dia${p.dias === 1 ? '' : 's'} para o bloqueio`;
  const titulo =
    `Fatura vencida desde ${dataBr(p.vencida)}.` +
    (p.carencia ? ` Prazo extra até ${dataBr(p.carencia)}.` : '') +
    (p.marcada ? ` Data marcada à mão (pela régua seria ${dataBr(p.padrao)}).` : '') +
    ` Se não pagar, bloqueia em ${dataBr(p.data)} (régua das 07:47).`;
  const icone =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>';
  const classe = `cb-prazo${p.dias <= 3 ? ' cb-prazo-perto' : ''}`;
  const miolo = `${icone}${esc(txt)}<small>${esc(dataBr(p.data).slice(0, 5))}</small>`;
  if (editavel)
    return `<button type="button" class="${classe} cb-prazo-btn" data-acao="cbPrazoEditar" aria-expanded="false" aria-controls="cb-prazo-edit" title="${esc(titulo + ' Clique para mudar o prazo deste cliente.')}">${miolo}<svg class="cb-prazo-lapis" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></button>`;
  return `<span class="${classe}" title="${esc(titulo)}">${miolo}</span>`;
}

/** Prazo de cada cliente (tenant_id -> prazo) para a lista de clientes do superadmin. */
export async function cobrancaPrazos() {
  const l = await rpc('a1_cob_sa_lista');
  const hoje = hojeIso();
  const m = new Map();
  for (const c of (l && l.clientes) || []) {
    const p = prazoBloqueio(c.assinatura, l.config, hoje);
    if (p) m.set(c.tenant_id, p);
  }
  return m;
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGOS = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro'
];
const mesCurto = am => `${MESES[Number(am.slice(5, 7)) - 1]}/${am.slice(2, 4)}`;
const mesLongo = am => `${MESES_LONGOS[Number(am.slice(5, 7)) - 1]} de ${am.slice(0, 4)}`;
const quando = iso => (iso ? new Date(iso).toLocaleString('pt-BR') : 'nunca');
// "1.500,50" (com vírgula: ponto é milhar) ou "1500.5" (sem vírgula: ponto é decimal)
const num = s => {
  const t = String(s == null ? '' : s).trim();
  if (!t) return null;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return Number.isFinite(n) ? n : NaN;
};
const hojeIso = () => hojeBr();
const linkSeguro = u => (/^https:\/\/[^\s"'<>]+$/.test(String(u || '')) ? String(u) : '');

const ERROS_TXT = {
  precisa_sessao: 'Entre pelo código do autenticador para falar com o Asaas (a chave colada não serve aqui).',
  nao_autorizado: 'Sessão do superadmin vencida. Entre de novo.',
  sem_conexao: 'Sem conexão com a função de cobrança.',
  sem_dados_de_cobranca: 'Salve os dados de cobrança antes.',
  ja_ligada: 'A cobrança deste cliente já está ligada.',
  cliente_isento: 'Cliente marcado como isento: tire a isenção para ligar.',
  valor_obrigatorio: 'Informe o valor cobrado.',
  primeira_fatura_invalida: 'A data da 1ª fatura precisa ser hoje ou depois.',
  cpf_cnpj_obrigatorio: 'Informe um CPF ou CNPJ válido.',
  cpf_cnpj_invalido: 'CPF/CNPJ inválido.',
  nome_obrigatorio: 'Informe o nome para a cobrança.',
  nao_ligada: 'A cobrança deste cliente não está ligada.',
  sem_cliente_asaas: 'Este cliente ainda não existe no Asaas: ligue a cobrança antes.',
  vencimento_invalido: 'O vencimento precisa ser hoje ou depois.',
  descricao_obrigatoria: 'Descreva a cobrança (até 200 caracteres).',
  webhook_token_invalido: 'Falta o segredo ASAAS_WEBHOOK_TOKEN (32 a 255 caracteres) na função.',
  email_invalido: 'E-mail inválido.',
  dia_invalido: 'O vencimento precisa cair entre os dias 1 e 28.',
  data_bloqueio_invalida: 'A data do bloqueio precisa ser hoje ou depois.',
  limite_asaas: 'O Asaas pediu para esperar (limite de requisições). Tente em alguns minutos.',
  chave_ausente: 'Falta o segredo ASAAS_API_KEY na função cobranca.'
};
const msgErro = c => {
  const k =
    (c && (c.codigo === 'chave_ausente' || c.codigo === 'limite_asaas' ? c.codigo : c.erro)) || 'falha';
  if (ERROS_TXT[k]) return ERROS_TXT[k];
  if (c && c.erro === 'asaas') return `O Asaas recusou: ${c.mensagem || c.codigo}`;
  return (c && (c.mensagem || c.message || c.erro)) || 'Não foi possível concluir.';
};

// Situação: rótulo, cor do texto, fundo. Sempre com o texto (nunca só a cor).
const SITUACAO = {
  em_dia: ['Em dia', '#15803d', '#dcfce7'],
  aviso: ['Aviso', '#92400e', '#fef3c7'],
  alerta: ['Alerta', '#c2410c', '#ffedd5'],
  bloqueado: ['Bloqueado', '#ffffff', '#b8433a'],
  isento: ['Isento', '#1d4ed8', '#dbeafe'],
  desligada: ['Sem cobrança', '#475569', '#f1f5f9']
};
const FATURA_SIT = {
  paga: ['Paga', '#15803d', '#dcfce7'],
  aberta: ['Em aberto', '#475569', '#f1f5f9'],
  vencida: ['Vencida', '#b91c1c', '#fee2e2'],
  estornada: ['Estornada', '#92400e', '#fef3c7'],
  removida: ['Removida', '#64748b', '#f1f5f9'],
  outra: ['Em análise', '#475569', '#f1f5f9']
};
const FORMA = { PIX: 'Pix', BOLETO: 'Boleto', CREDIT_CARD: 'Cartão', DEBIT_CARD: 'Débito', UNDEFINED: '' };
const HISTORICO = {
  dados_salvos: 'Dados de cobrança salvos',
  cliente_asaas: 'Cliente criado no Asaas',
  ligou: 'Cobrança ligada',
  desligou: 'Cobrança desligada',
  bloqueou: 'Acesso bloqueado pela cobrança',
  desbloqueou: 'Acesso liberado',
  asaas_subscription_created: 'Asaas: assinatura criada',
  asaas_subscription_updated: 'Asaas: assinatura alterada',
  asaas_subscription_inactivated: 'Asaas: assinatura inativada',
  asaas_subscription_deleted: 'Asaas: assinatura removida'
};
const selo = ([rot, cor, fundo]) =>
  `<span class="cb-selo" style="color:${cor};background:${fundo}">${esc(rot)}</span>`;
const nomeDe = t => {
  const c = ((LISTA && LISTA.clientes) || []).find(x => x.tenant_id === t);
  return c ? c.nome : '';
};

acoes({
  cbVista: el => {
    VISTA = el.dataset.vista || 'geral';
    trocouVista();
  },
  cbFiltro: el => {
    FILTRO = el.dataset.filtro || 'todos';
    VISTA = 'clientes';
    trocouVista();
  },
  cbVerFaturas: el => {
    FFAT = {
      mes: el.dataset.mes || '',
      situacao: el.dataset.situacao || '',
      tenant: el.dataset.tenant || ''
    };
    VISTA = 'faturas';
    trocouVista();
  },
  cbCsv: () => baixarCsv(),
  cbPeriodo: el => {
    const atalho = el.dataset.atalho || 'mes';
    const atual = periodoAtual();
    PERIODO =
      atalho === 'personalizado' ? { atalho, de: atual.de, ate: atual.ate } : { atalho, de: '', ate: '' };
    guardarPeriodo();
    desenhar();
  },
  cbAbrir: el => abrirFicha(el.dataset.tenant || ''),
  cbFechar: () => fecharFicha(),
  cbSalvarRegua: () => salvarRegua(),
  cbConferirTodos: () => conferir(null),
  cbConferirUm: () => conferir(FICHA && FICHA.tenant_id),
  cbWebhook: () => webhook(),
  cbUsarSugerido: () => {
    if (FICHA && FICHA.sugerido) $('cb-valor').value = String(FICHA.sugerido.total).replace('.', ',');
  },
  cbSalvar: () => salvarDados(),
  cbLigar: () => ligar(),
  cbDesligar: () => desligar(),
  cbPrazo: () => prazo(),
  cbPrazoEditar: el => {
    const caixa = $('cb-prazo-edit');
    if (!caixa) return;
    caixa.hidden = !caixa.hidden;
    el.setAttribute('aria-expanded', String(!caixa.hidden));
    if (!caixa.hidden) $('cb-bloq-data').focus();
  },
  cbPrazoSalvar: () => salvarPrazoBloqueio(false),
  cbPrazoPadrao: () => salvarPrazoBloqueio(true),
  cbIsento: () => isento(),
  cbAvulsa: () => avulsa()
});

/** Liga o módulo ao painel (chamar uma vez). */
export function cobrancaConfigurar(deps) {
  D = deps;
}

async function rpc(nome, corpo) {
  const r = await fetch(D.saRest('rpc/' + nome), {
    method: 'POST',
    headers: D.saHeaders(),
    body: JSON.stringify(corpo || {})
  });
  const txt = await r.text();
  let j = null;
  try {
    j = txt ? JSON.parse(txt) : null;
  } catch {
    j = null;
  }
  if (!r.ok) {
    const e = new Error((j && (j.message || j.hint)) || `HTTP ${r.status}`);
    /** @type {any} */ (e).status = r.status;
    throw e;
  }
  return j;
}
async function ler(caminho) {
  const r = await fetch(D.saRest(caminho), { headers: D.saHeaders() });
  return r.ok ? r.json() : [];
}
// O nome da ação vai em `acao` no corpo do pedido à função cobranca (não é
// uma data-acao desta tela).
async function funcao(nome, extra) {
  const r = await D.chamar('cobranca', { ...(extra || {}), acao: nome });
  if (r.status >= 200 && r.status < 300 && r.corpo && !r.corpo.erro) return r.corpo;
  throw Object.assign(new Error(msgErro(r.corpo)), { corpo: r.corpo });
}
function falhou(e) {
  const m = String((e && e.message) || e);
  // Erro do banco vem com o código na mensagem (raise exception 'x').
  D.toast(ERROS_TXT[m] || m, 'error');
}

/** A visão aberta, como aparece no endereço ('' é a Visão geral). Com texto, troca. */
export function cobrancaVista(/** @type {string=} */ nova) {
  if (nova !== undefined) VISTA = ['clientes', 'faturas', 'regua'].includes(nova) ? nova : 'geral';
  return VISTA === 'geral' ? '' : VISTA;
}
function trocouVista() {
  desenhar();
  if (D && D.aoTrocarVista) D.aoTrocarVista();
}

/** Lê tudo e desenha a aba. */
export async function cobrancaCarregar() {
  const alvo = document.getElementById('cb-aba');
  if (!alvo || !D) return;
  try {
    const [lista, faturas, erros] = await Promise.all([
      rpc('a1_cob_sa_lista'),
      ler(
        'a1_cob_faturas?select=tenant_id,asaas_id,avulsa,descricao,valor,valor_liquido,vencimento,status,forma,pago_em,link_fatura,removida&order=vencimento.desc&limit=5000'
      ),
      ler('a1_cob_eventos?erro=not.is.null&order=recebido_em.desc&limit=10&select=id,evento,erro,recebido_em')
    ]);
    LISTA = lista;
    FATURAS = Array.isArray(faturas) ? faturas : [];
    ERROS = Array.isArray(erros) ? erros : [];
  } catch (e) {
    alvo.innerHTML = `<div class="panel cb-vazio">${
      e && e.status === 404
        ? 'A cobrança automática ainda não foi instalada no banco (database/migrations/2026-12-15_cobranca_asaas.sql).'
        : 'Não foi possível ler as assinaturas: ' + esc(String((e && e.message) || e))
    }</div>`;
    return;
  }
  desenhar();
}

// ─── Moldura: título, conferência e as quatro visões ─────────────────────────
function desenhar() {
  const alvo = document.getElementById('cb-aba');
  if (!alvo || !LISTA) return;
  const cfg = LISTA.config || {};
  const clientes = Array.isArray(LISTA.clientes) ? LISTA.clientes : [];
  const conf = cfg.ultima_sincronizacao ? new Date(cfg.ultima_sincronizacao).getTime() : 0;
  const confVelha = !conf || Date.now() - conf > 36 * 3600 * 1000;
  const r = resumo(clientes, FATURAS, hojeIso(), periodoAtual());
  const vistas = [
    ['geral', 'Visão geral', ''],
    ['clientes', 'Clientes', String(clientes.length)],
    ['faturas', 'Faturas', String(FATURAS.filter(f => !f.removida).length)],
    ['regua', 'Régua e Asaas', ERROS.length ? '!' : '']
  ];
  const corpo =
    VISTA === 'clientes'
      ? vistaClientes(clientes)
      : VISTA === 'faturas'
        ? vistaFaturas()
        : VISTA === 'regua'
          ? vistaRegua(cfg, confVelha)
          : vistaGeral(r);

  alvo.innerHTML = `
  <div class="cb-topo">
    <div>
      <h2 class="cb-h">Financeiro SIIMOB</h2>
      <p class="cb-sub">Assinaturas e recebimentos dos clientes, cobrados pelo Asaas (Pix, boleto ou cartão).</p>
    </div>
    <div class="cb-topo-acoes">
      <span class="cb-conf-pill ${confVelha ? 'cb-conf-velha' : ''}" title="${
        confVelha ? 'Sem conferência nas últimas 36 h ninguém é bloqueado (aviso e alerta continuam).' : ''
      }"><i aria-hidden="true"></i>Conferido com o Asaas: <b>${esc(quando(cfg.ultima_sincronizacao))}</b></span>
      <button type="button" class="btn btn-ghost btn-sm" data-acao="cbConferirTodos">Conferir agora</button>
    </div>
  </div>
  <nav class="cb-vistas" aria-label="Visões do financeiro">${vistas
    .map(
      ([k, rot, n]) =>
        `<button type="button" class="cb-vista${VISTA === k ? ' on' : ''}" data-acao="cbVista" data-vista="${k}"${
          VISTA === k ? ' aria-current="page"' : ''
        }>${esc(rot)}${n ? ` <span class="cb-vista-n${n === '!' ? ' cb-alerta-n' : ''}">${esc(n)}</span>` : ''}</button>`
    )
    .join('')}</nav>
  <div class="cb-corpo">${corpo}</div>`;
  if (VISTA === 'geral') ligarGrafico(r);
  ULTIMO = r;
}

// Tela mudou de largura: redesenha só as barras, na largura nova.
let ULTIMO = /** @type {any} */ (null);
let espera = 0;
window.addEventListener('resize', () => {
  clearTimeout(espera);
  espera = window.setTimeout(() => {
    const caixa = document.getElementById('cb-graf');
    const svg = document.getElementById('cb-graf-svg');
    if (ULTIMO && caixa && svg && caixa.clientWidth)
      svg.innerHTML = graficoSvg(ULTIMO.meses, caixa.clientWidth);
  }, 150);
});

// ─── Visão geral ─────────────────────────────────────────────────────────────
function tile(rotulo, valor, detalhe, tom = '') {
  return `<div class="cb-tile${tom ? ' cb-tile-' + tom : ''}">
    <div class="cb-tile-rot">${rotulo}</div>
    <div class="cb-tile-val">${valor}</div>
    <div class="cb-tile-det">${detalhe}</div>
  </div>`;
}

// Filtro de período: atalhos e, em "Escolher meses", de/até. Vale para a
// receita líquida, recebido, faturado, inadimplência e o gráfico.
function barraPeriodo(r) {
  const hoje = hojeIso();
  const primeiro = FATURAS.reduce(
    (m, f) => {
      const k = String(f.pago_em || f.vencimento || '').slice(0, 7);
      return k && k < m ? k : m;
    },
    hoje.slice(0, 7)
  );
  const desde = [primeiro, periodoDoAtalho('ano_passado', hoje).de].sort()[0];
  const opcoes = mesesEntre(desde, hoje.slice(0, 7)).reverse();
  const sel = (id, val) =>
    `<select id="${id}" class="cb-in" aria-label="${id === 'cb-p-de' ? 'Mês inicial' : 'Mês final'}">${opcoes
      .map(m => `<option value="${m}"${m === val ? ' selected' : ''}>${esc(mesLongo(m))}</option>`)
      .join('')}</select>`;
  setTimeout(ligarPeriodo, 0);
  return `<div class="cb-periodo">
    <span class="cb-periodo-rot">Período</span>
    <div class="cb-periodo-atalhos" role="group" aria-label="Período">${PERIODOS.map(
      ([k, rot]) =>
        `<button type="button" class="cb-chip${PERIODO.atalho === k ? ' on' : ''}" data-acao="cbPeriodo" data-atalho="${k}"${
          PERIODO.atalho === k ? ' aria-pressed="true"' : ' aria-pressed="false"'
        }>${esc(rot)}</button>`
    ).join('')}</div>
    <div class="cb-periodo-meses${PERIODO.atalho === 'personalizado' ? '' : ' cb-periodo-fixo'}">
      <label>De ${sel('cb-p-de', r.periodo.de)}</label>
      <label>até ${sel('cb-p-ate', r.periodo.ate)}</label>
    </div>
  </div>`;
}
function ligarPeriodo() {
  ['cb-p-de', 'cb-p-ate'].forEach(id => {
    const el = $(id);
    if (!el || el.dataset.ligado) return;
    el.dataset.ligado = '1';
    el.addEventListener('change', () => {
      let de = $('cb-p-de').value;
      let ate = $('cb-p-ate').value;
      if (de > ate) [de, ate] = id === 'cb-p-de' ? [de, de] : [ate, ate];
      PERIODO = { atalho: 'personalizado', de, ate };
      guardarPeriodo();
      desenhar();
    });
  });
}

function vistaGeral(r) {
  const atencao = (LISTA.clientes || [])
    .filter(c => ['aviso', 'alerta', 'bloqueado'].includes(situacaoDe(c)))
    .sort((a, b) => (b.assinatura.dias_atraso || 0) - (a.assinatura.dias_atraso || 0));
  const limite = new Date(Date.parse(r.hoje) + 30 * 864e5).toISOString().slice(0, 10);
  const proximos = FATURAS.filter(
    f => situacaoFatura(f, r.hoje) === 'aberta' && String(f.vencimento) <= limite
  ).sort((a, b) => String(a.vencimento).localeCompare(String(b.vencimento)));
  const c = r.contagem;
  // A bolinha usa a cor do selo; o nome vem sempre ao lado (nunca só a cor).
  const linhaSit = (k, n) =>
    `<li><span class="cb-dot" style="background:${k === 'bloqueado' ? SITUACAO[k][2] : SITUACAO[k][1]}"></span>${esc(
      SITUACAO[k][0]
    )}<b>${n}</b></li>`;

  const per = r.periodo;
  const nomePer = per.de === per.ate ? mesLongo(per.de) : `${mesCurto(per.de)} a ${mesCurto(per.ate)}`;
  const pct = n => esc(String(n).replace('.', ',')) + '%';
  return `
  ${barraPeriodo(r)}
  <div class="cb-tiles">
    ${tile(
      'Receita recorrente (MRR)',
      esc(brl(r.mrr)),
      `${r.ativas} assinatura${r.ativas === 1 ? '' : 's'} ativa${r.ativas === 1 ? '' : 's'} · ${esc(brl(r.arr))} por ano${
        r.mrrLiquido != null ? ` · ≈ ${esc(brl(r.mrrLiquido))} líquidos/mês` : ''
      }`,
      'destaque'
    )}
    ${tile(
      `Receita líquida · ${esc(nomePer)}`,
      esc(brl(r.liquido)),
      `o que caiu na conta Asaas · ${r.pagas} pagamento${r.pagas === 1 ? '' : 's'}`,
      'liquida'
    )}
    ${tile(
      `Recebido bruto · ${esc(nomePer)}`,
      esc(brl(r.recebido)),
      `taxas do Asaas ${esc(brl(r.taxas))}${r.recebido ? ` (${pct(Math.round((r.taxas / r.recebido) * 1000) / 10)})` : ''}`
    )}
    ${tile(
      `Faturado · ${esc(nomePer)}`,
      esc(brl(r.faturado)),
      `${r.qtdFaturado} fatura${r.qtdFaturado === 1 ? '' : 's'} · a receber no prazo ${esc(brl(r.aReceber))}`
    )}
    ${tile(
      'Em atraso hoje',
      esc(brl(r.emAtraso)),
      `${r.qtdEmAtraso} fatura${r.qtdEmAtraso === 1 ? '' : 's'} de ${r.clientesEmAtraso} cliente${
        r.clientesEmAtraso === 1 ? '' : 's'
      } · inadimplência no período ${pct(r.inadimplencia)}`,
      r.emAtraso ? 'perigo' : ''
    )}
    ${tile('Ticket médio', esc(brl(r.ticket)), 'valor mensal por assinatura ativa')}
  </div>

  <div class="panel cb-bloco">
    <div class="cb-graf-cab">
      <div><div class="section-title">Receita mensal</div>
        <p class="cb-sub">${
          per.meses >= 2 ? esc(nomePer) : `12 meses até ${esc(mesLongo(per.ate))} (em destaque)`
        }. Faturado: cobranças com vencimento no mês. Recebido: pagamentos confirmados no mês. Líquido: o que caiu na conta.</p></div>
      <div class="cb-legenda" aria-hidden="true">
        <span><i style="background:#257de0"></i>Faturado</span>
        <span><i style="background:#00a888"></i>Recebido</span>
        <span><i style="background:#6a4ce2"></i>Líquido</span>
      </div>
    </div>
    <div class="cb-graf" id="cb-graf"><div id="cb-graf-svg">${graficoSvg(r.meses)}</div><div class="cb-tip" id="cb-tip" hidden></div></div>
    <details class="cb-tabela-graf"><summary>Ver em tabela</summary>
      <div class="tbl-wrap"><table>
        <thead><tr><th>Mês</th><th class="cb-num">Faturado</th><th class="cb-num">Recebido</th><th class="cb-num">Taxas</th><th class="cb-num">Líquido</th><th class="cb-num">Pagamentos</th><th></th></tr></thead>
        <tbody>${r.meses
          .slice()
          .reverse()
          .map(
            m => `<tr${m.noPeriodo ? ' class="cb-no-periodo"' : ''}><td>${esc(mesLongo(m.mes))}</td><td class="cb-num">${esc(brl(m.faturado))}</td><td class="cb-num">${esc(
              brl(m.recebido)
            )}</td><td class="cb-num">${esc(brl(Math.round((m.recebido - m.liquido) * 100) / 100))}</td><td class="cb-num">${esc(brl(m.liquido))}</td><td class="cb-num">${m.pagas}</td>
              <td><button type="button" class="cb-link" data-acao="cbVerFaturas" data-mes="${esc(m.mes)}">ver faturas</button></td></tr>`
          )
          .join('')}</tbody></table></div>
    </details>
  </div>

  <div class="cb-duas">
    <div class="panel cb-bloco">
      <div class="section-title">Assinaturas</div>
      <ul class="cb-sits">
        ${linhaSit('em_dia', c.em_dia)}${linhaSit('aviso', c.aviso)}${linhaSit('alerta', c.alerta)}${linhaSit(
          'bloqueado',
          c.bloqueado
        )}${linhaSit('isento', c.isento)}${linhaSit('desligada', c.desligada)}
      </ul>
      <div class="cb-sits-total">${c.ativas} de ${c.total} clientes com cobrança ativa</div>
    </div>
    <div class="panel cb-bloco">
      <div class="section-title">Precisam de atenção</div>
      ${
        atencao.length
          ? `<ul class="cb-lista">${atencao
              .map(
                x => `<li><div><b>${esc(x.nome)}</b><small>${selo(SITUACAO[situacaoDe(x)])} ${esc(
                  String(x.assinatura.dias_atraso || 0)
                )} dia(s) de atraso · ${esc(brl(x.valor_aberto))} em aberto</small></div>
                <button type="button" class="btn btn-ghost btn-xs" data-acao="cbAbrir" data-tenant="${esc(x.tenant_id)}">Abrir</button></li>`
              )
              .join('')}</ul>`
          : '<p class="cb-vazio-p">Ninguém em atraso.</p>'
      }
    </div>
    <div class="panel cb-bloco">
      <div class="section-title">Próximos 30 dias</div>
      ${
        proximos.length
          ? `<ul class="cb-lista">${proximos
              .slice(0, 8)
              .map(
                f =>
                  `<li><div><b>${esc(nomeDe(f.tenant_id))}</b><small>${esc(dataBr(f.vencimento))} · ${esc(
                    f.avulsa ? f.descricao || 'Avulsa' : 'Mensalidade'
                  )}</small></div><span class="cb-valor">${esc(brl(f.valor))}</span></li>`
              )
              .join('')}</ul>`
          : '<p class="cb-vazio-p">Nenhuma fatura a vencer.</p>'
      }
    </div>
  </div>`;
}

// Barras agrupadas (Faturado | Recebido), um eixo em reais, topo arredondado.
const G = { w: 760, h: 260, esq: 68, dir: 8, topo: 14, base: 30 };
function topoRedondo(x, y, w, h, r) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
function graficoSvg(meses, largura0 = G.w) {
  G.w = Math.max(320, Math.round(largura0));
  const max = Math.max(1, ...meses.map(m => Math.max(m.faturado, m.recebido, m.liquido)));
  // Escala "redonda" para as linhas de grade.
  const passo = (() => {
    const bruto = max / 4;
    const p = Math.pow(10, Math.floor(Math.log10(bruto)));
    return [1, 2, 2.5, 5, 10].map(k => k * p).find(k => k >= bruto) || bruto;
  })();
  const topoEscala = passo * 4;
  const altura = G.h - G.topo - G.base;
  const largura = G.w - G.esq - G.dir;
  const y = v => G.topo + altura - (v / topoEscala) * altura;
  const grupo = largura / meses.length;
  const bw = Math.max(3, Math.min(18, (grupo - 18) / 3));
  const foco = meses.some(m => !m.noPeriodo);
  const grade = [0, 1, 2, 3, 4]
    .map(i => {
      const v = passo * i;
      return `<line x1="${G.esq}" x2="${G.w - G.dir}" y1="${y(v)}" y2="${y(v)}" class="cb-grade-l${i === 0 ? ' cb-base-l' : ''}"/>
      <text x="${G.esq - 8}" y="${y(v) + 4}" text-anchor="end" class="cb-eixo">${esc(brlCurto(v))}</text>`;
    })
    .join('');
  const barras = meses
    .map((m, i) => {
      const cx = G.esq + grupo * i + grupo / 2;
      // Três barras com 2px de folga entre elas.
      const x0 = cx - bw * 1.5 - 2;
      const alt = val => G.topo + altura - y(val);
      return `<g class="cb-grupo${foco && !m.noPeriodo ? ' cb-fora' : ''}" data-i="${i}">
        <rect x="${G.esq + grupo * i}" y="${G.topo}" width="${grupo}" height="${altura}" class="cb-alvo"/>
        <path d="${topoRedondo(x0, y(m.faturado), bw, alt(m.faturado), 4)}" fill="#257de0"/>
        <path d="${topoRedondo(x0 + bw + 2, y(m.recebido), bw, alt(m.recebido), 4)}" fill="#00a888"/>
        <path d="${topoRedondo(x0 + 2 * (bw + 2), y(m.liquido), bw, alt(m.liquido), 4)}" fill="#6a4ce2"/>
        <text x="${cx}" y="${G.h - 8}" text-anchor="middle" class="cb-eixo">${esc(mesCurto(m.mes))}</text>
      </g>`;
    })
    .join('');
  return `<svg viewBox="0 0 ${G.w} ${G.h}" width="${G.w}" height="${G.h}" role="img" aria-label="Receita mensal: faturado, recebido e líquido por mês">${grade}${barras}</svg>`;
}
function ligarGrafico(r) {
  const caixa = document.getElementById('cb-graf');
  const tip = document.getElementById('cb-tip');
  const svg = document.getElementById('cb-graf-svg');
  if (!caixa || !tip || !svg) return;
  // Desenha na largura real: o texto do eixo não cresce junto com a tela.
  if (caixa.clientWidth) svg.innerHTML = graficoSvg(r.meses, caixa.clientWidth);
  const sair = () => {
    tip.hidden = true;
    caixa.classList.remove('cb-foco');
    caixa.querySelectorAll('.cb-grupo.on').forEach(g => g.classList.remove('on'));
  };
  caixa.addEventListener('mouseleave', sair);
  caixa.addEventListener('mousemove', ev => {
    const g =
      /** @type {HTMLElement} */ (ev.target).closest &&
      /** @type {HTMLElement} */ (ev.target).closest('.cb-grupo');
    if (!g) return sair();
    const m = r.meses[Number(g.getAttribute('data-i'))];
    if (!m) return sair();
    caixa.querySelectorAll('.cb-grupo.on').forEach(x => x !== g && x.classList.remove('on'));
    g.classList.add('on');
    caixa.classList.add('cb-foco');
    tip.innerHTML = `<b>${esc(mesLongo(m.mes))}</b>
      <span><i style="background:#257de0"></i>Faturado <em>${esc(brl(m.faturado))}</em></span>
      <span><i style="background:#00a888"></i>Recebido <em>${esc(brl(m.recebido))}</em></span>
      <span><i style="background:#6a4ce2"></i>Líquido <em>${esc(brl(m.liquido))}</em></span>
      <span class="cb-tip-sub">Taxas ${esc(brl(Math.round((m.recebido - m.liquido) * 100) / 100))} · ${m.pagas} pagamento(s)</span>`;
    tip.hidden = false;
    const caixaR = caixa.getBoundingClientRect();
    const gR = g.getBoundingClientRect();
    let x = gR.left - caixaR.left + gR.width / 2 + 12;
    if (x + 200 > caixaR.width) x = gR.left - caixaR.left + gR.width / 2 - 212;
    tip.style.left = Math.max(0, x) + 'px';
    tip.style.top = '8px';
  });
}

// ─── Clientes ────────────────────────────────────────────────────────────────
function vistaClientes(clientes) {
  const hoje = hojeIso();
  const conta = k => clientes.filter(c => k(situacaoDe(c))).length;
  const filtros = {
    todos: () => true,
    ligados: s => s !== 'desligada',
    inadimplentes: s => ['aviso', 'alerta', 'bloqueado'].includes(s),
    bloqueados: s => s === 'bloqueado',
    desligados: s => s === 'desligada'
  };
  const busca = BUSCA.trim().toLowerCase();
  const visiveis = clientes.filter(
    c =>
      filtros[FILTRO](situacaoDe(c)) &&
      (!busca ||
        String(c.nome || '')
          .toLowerCase()
          .includes(busca) ||
        String(c.slug || '').includes(busca))
  );
  setTimeout(ligarBusca, 0);
  return `<div class="panel cb-bloco">
    <div class="cb-barra">
      <div class="cb-filtros">${[
        ['todos', 'Todos', clientes.length],
        ['ligados', 'Cobrança ligada', conta(filtros.ligados)],
        ['inadimplentes', 'Inadimplentes', conta(filtros.inadimplentes)],
        ['bloqueados', 'Bloqueados', conta(filtros.bloqueados)],
        ['desligados', 'Sem cobrança automática', conta(filtros.desligados)]
      ]
        .map(
          ([k, rot, n]) =>
            `<button type="button" class="cb-chip${FILTRO === k ? ' on' : ''}" data-acao="cbFiltro" data-filtro="${esc(String(k))}">${esc(String(rot))} <b>${esc(String(n))}</b></button>`
        )
        .join('')}</div>
      <input id="cb-busca" class="cb-in cb-busca" type="search" placeholder="Buscar cliente" value="${esc(BUSCA)}" aria-label="Buscar cliente">
    </div>
    <div class="tbl-wrap"><table class="cb-tab">
      <thead><tr><th>Cliente</th><th>Cobrança</th><th>Conta</th><th class="cb-num">Valor / mês</th><th class="cb-num">Em aberto</th><th>Próx. vencimento</th><th>Último pagamento</th><th></th></tr></thead>
      <tbody>${
        visiveis.length
          ? visiveis
              .map(c => {
                const a = c.assinatura || {};
                const s = situacaoDe(c);
                return `<tr>
                  <td><b>${esc(c.nome || '')}</b><div class="cb-slug mono">${esc(c.slug || '')}</div></td>
                  <td>${selo(SITUACAO[s] || SITUACAO.em_dia)}${
                    a.dias_atraso ? ` <small class="cb-dias">${esc(String(a.dias_atraso))} d</small>` : ''
                  }${seloPrazo(prazoBloqueio(a, LISTA.config, hoje))}</td>
                  <td>${c.status === 'active' ? 'Ativa' : c.status === 'suspended' ? 'Suspensa' : c.status === 'trial' ? 'Em teste' : esc(c.status || '')}${
                    a.bloqueado_pela_cobranca ? ' <small class="cb-dias">pela cobrança</small>' : ''
                  }</td>
                  <td class="cb-num">${a.valor != null ? esc(brl(a.valor)) : '-'}</td>
                  <td class="cb-num">${c.abertas ? `${esc(brl(c.valor_aberto))} <small class="cb-dias">(${esc(String(c.abertas))})</small>` : '-'}</td>
                  <td>${esc(dataBr(c.proximo_vencimento)) || '-'}</td>
                  <td>${esc(dataBr(c.ultimo_pagamento)) || '-'}</td>
                  <td class="cb-num"><button type="button" class="btn btn-ghost btn-sm" data-acao="cbAbrir" data-tenant="${esc(c.tenant_id)}">Abrir</button></td>
                </tr>`;
              })
              .join('')
          : '<tr><td colspan="8" class="cb-vazio">Nenhum cliente neste filtro.</td></tr>'
      }</tbody></table></div>
  </div>`;
}
function ligarBusca() {
  const el = $('cb-busca');
  if (!el || el.dataset.ligado) return;
  el.dataset.ligado = '1';
  el.addEventListener('input', () => {
    BUSCA = el.value;
    const pos = el.selectionStart;
    desenhar();
    const novo = $('cb-busca');
    if (novo) {
      novo.focus();
      if (pos != null) novo.setSelectionRange(pos, pos);
    }
  });
}

// ─── Faturas (extrato) ───────────────────────────────────────────────────────
function faturasFiltradas() {
  return filtrarFaturas(FATURAS, FFAT, hojeIso());
}
function vistaFaturas() {
  const hoje = hojeIso();
  const lista = faturasFiltradas();
  const meses = [...new Set(FATURAS.map(f => String(f.vencimento || '').slice(0, 7)).filter(Boolean))]
    .sort()
    .reverse();
  const tot = k =>
    lista.filter(f => situacaoFatura(f, hoje) === k).reduce((s, f) => s + Number(f.valor || 0), 0);
  const liquido = lista
    .filter(f => situacaoFatura(f, hoje) === 'paga')
    .reduce((s, f) => s + Number(f.valor_liquido || 0), 0);
  const clientes = (LISTA.clientes || []).filter(c => FATURAS.some(f => f.tenant_id === c.tenant_id));
  setTimeout(ligarFiltrosFaturas, 0);
  return `<div class="panel cb-bloco">
    <div class="cb-barra">
      <div class="cb-filtros-f">
        <label>Mês<select id="cb-f-mes" class="cb-in"><option value="">Todos</option>${meses
          .map(
            m => `<option value="${esc(m)}"${FFAT.mes === m ? ' selected' : ''}>${esc(mesLongo(m))}</option>`
          )
          .join('')}</select></label>
        <label>Situação<select id="cb-f-sit" class="cb-in"><option value="">Todas</option>${Object.keys(
          FATURA_SIT
        )
          .filter(k => k !== 'outra')
          .map(
            k =>
              `<option value="${k}"${FFAT.situacao === k ? ' selected' : ''}>${esc(FATURA_SIT[k][0])}</option>`
          )
          .join('')}</select></label>
        <label>Cliente<select id="cb-f-cli" class="cb-in"><option value="">Todos</option>${clientes
          .map(
            c =>
              `<option value="${esc(c.tenant_id)}"${FFAT.tenant === c.tenant_id ? ' selected' : ''}>${esc(c.nome)}</option>`
          )
          .join('')}</select></label>
      </div>
      <button type="button" class="btn btn-ghost btn-sm" data-acao="cbCsv"${lista.length ? '' : ' disabled'}>Baixar CSV</button>
    </div>
    <div class="cb-totais">
      <span>${lista.length} fatura(s)</span>
      <span>Pagas <b>${esc(brl(tot('paga')))}</b> <small>líquido ${esc(brl(liquido))}</small></span>
      <span>Em aberto <b>${esc(brl(tot('aberta')))}</b></span>
      <span class="${tot('vencida') ? 'cb-perigo-t' : ''}">Vencidas <b>${esc(brl(tot('vencida')))}</b></span>
    </div>
    <div class="tbl-wrap"><table class="cb-tab">
      <thead><tr><th>Vencimento</th><th>Cliente</th><th>Referente</th><th class="cb-num">Valor</th><th class="cb-num">Líquido</th><th>Situação</th><th>Forma</th><th>Pago em</th><th></th></tr></thead>
      <tbody>${
        lista.length
          ? lista
              .slice(0, 500)
              .map(f => {
                const link = linkSeguro(f.link_fatura);
                return `<tr${f.removida ? ' class="cb-removida"' : ''}>
                <td>${esc(dataBr(f.vencimento))}</td>
                <td>${esc(nomeDe(f.tenant_id))}</td>
                <td>${esc(f.avulsa ? f.descricao || 'Avulsa' : 'Mensalidade')}</td>
                <td class="cb-num">${esc(brl(f.valor))}</td>
                <td class="cb-num">${f.valor_liquido != null ? esc(brl(f.valor_liquido)) : '-'}</td>
                <td>${selo(FATURA_SIT[situacaoFatura(f, hoje)])}</td>
                <td>${esc(FORMA[f.forma] ?? f.forma ?? '') || '-'}</td>
                <td>${esc(dataBr(f.pago_em)) || '-'}</td>
                <td class="cb-num">${link ? `<a class="cb-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</td></tr>`;
              })
              .join('')
          : '<tr><td colspan="9" class="cb-vazio">Nenhuma fatura neste filtro.</td></tr>'
      }</tbody></table></div>
    ${lista.length > 500 ? '<p class="cb-sub">Mostrando as 500 mais recentes; o CSV leva todas.</p>' : ''}
  </div>`;
}
function ligarFiltrosFaturas() {
  [
    ['cb-f-mes', 'mes'],
    ['cb-f-sit', 'situacao'],
    ['cb-f-cli', 'tenant']
  ].forEach(([id, k]) => {
    const el = $(id);
    if (!el || el.dataset.ligado) return;
    el.dataset.ligado = '1';
    el.addEventListener('change', () => {
      FFAT = { ...FFAT, [k]: el.value };
      desenhar();
    });
  });
}
function baixarCsv() {
  const nomes = {};
  (LISTA.clientes || []).forEach(c => (nomes[c.tenant_id] = c.nome));
  const blob = new Blob([csvFaturas(faturasFiltradas(), nomes, hojeIso())], {
    type: 'text/csv;charset=utf-8'
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `siimob-faturas-${hojeIso()}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1000);
}

// ─── Régua e Asaas ───────────────────────────────────────────────────────────
function vistaRegua(cfg, confVelha) {
  return `<div class="panel cb-bloco">
    <div class="section-title">Régua de cobrança</div>
    <p class="cb-sub">Dias de atraso da fatura mais antiga em aberto. No aviso, o gestor do cliente vê uma faixa amarela;
      no alerta, faixa vermelha e um aviso no meio da tela; no bloqueio, a conta é suspensa e volta sozinha quando o
      pagamento é confirmado. Só o gestor do cliente vê valores e links.</p>
    <div class="cb-regua">
      ${[
        ['cb-d-aviso', 'Aviso', cfg.dias_aviso ?? 3, '#92400e', '#fef3c7', 60],
        ['cb-d-alerta', 'Alerta', cfg.dias_alerta ?? 7, '#c2410c', '#ffedd5', 90],
        ['cb-d-bloqueio', 'Bloqueio', cfg.dias_bloqueio ?? 10, '#ffffff', '#b8433a', 120]
      ]
        .map(
          ([id, rot, val, cor, fundo, max]) => `<label class="cb-degrau">
          <span class="cb-selo" style="color:${cor};background:${fundo}">${rot}</span>
          <span class="cb-degrau-in">a partir de <input id="${id}" class="cb-in cb-in-dias" type="number" min="1" max="${max}" value="${esc(String(val))}"> dias</span>
        </label>`
        )
        .join('<span class="cb-seta" aria-hidden="true">→</span>')}
      <button type="button" class="btn btn-primary btn-sm" data-acao="cbSalvarRegua">Salvar régua</button>
    </div>
  </div>
  <div class="panel cb-bloco">
    <div class="section-title">Asaas</div>
    <div class="cb-conf ${confVelha ? 'cb-conf-velha' : ''}">
      <span>Última conferência: <b>${esc(quando(cfg.ultima_sincronizacao))}</b>${
        confVelha ? ' · sem conferência nas últimas 36 h, ninguém é bloqueado (aviso e alerta continuam)' : ''
      }</span>
      <span class="cb-conf-acoes">
        <button type="button" class="btn btn-ghost btn-sm" data-acao="cbConferirTodos">Conferir agora</button>
        <button type="button" class="btn btn-ghost btn-sm" data-acao="cbWebhook">Cadastrar aviso no Asaas</button>
      </span>
    </div>
    <p class="cb-sub">A conferência roda sozinha todo dia às 7h17. O aviso (webhook) faz o pagamento aparecer aqui em minutos.</p>
    ${
      ERROS.length
        ? `<details class="cb-erros" open><summary>${ERROS.length} aviso(s) do Asaas com erro</summary><ul>${ERROS.map(
            e =>
              `<li><span class="mono">${esc(e.evento)}</span> · ${esc(e.erro)} · ${esc(quando(e.recebido_em))}</li>`
          ).join('')}</ul></details>`
        : '<p class="cb-vazio-p">Nenhum aviso do Asaas com erro.</p>'
    }
  </div>`;
}

async function salvarRegua() {
  const p = {
    dias_aviso: Number($('cb-d-aviso').value),
    dias_alerta: Number($('cb-d-alerta').value),
    dias_bloqueio: Number($('cb-d-bloqueio').value)
  };
  if (!(p.dias_aviso <= p.dias_alerta && p.dias_alerta <= p.dias_bloqueio) || !(p.dias_aviso >= 1)) {
    D.toast('Os dias precisam crescer: aviso ≤ alerta ≤ bloqueio.', 'error');
    return;
  }
  try {
    await rpc('a1_cob_config_salvar', { p });
    D.toast('Régua salva. Todos os clientes foram reavaliados.', 'success');
    await cobrancaCarregar();
  } catch (e) {
    falhou(e);
  }
}

async function conferir(tenant) {
  try {
    const r = await funcao('sincronizar', tenant ? { tenant } : {});
    D.toast(
      tenant
        ? `Conferido: ${r.cobrancas ?? 0} cobrança(s) no Asaas.`
        : r.falhas
          ? `Conferência com ${r.falhas} falha(s): o bloqueio automático segue parado até uma conferência sem falha.`
          : `Conferidos ${r.clientes} cliente(s).`,
      r.falhas ? 'error' : 'success'
    );
  } catch (e) {
    falhou(e);
  }
  await cobrancaCarregar();
  if (tenant) await abrirFicha(tenant);
}

async function webhook() {
  try {
    const r = await funcao('webhook');
    D.toast(
      r.ja_existe
        ? `O aviso já estava cadastrado no Asaas${r.interrompido ? ' (FILA PARADA: reative no painel do Asaas)' : ''}.`
        : 'Aviso cadastrado no Asaas.',
      r.interrompido ? 'error' : 'success'
    );
  } catch (e) {
    falhou(e);
  }
}

// ─── Ficha do cliente ────────────────────────────────────────────────────────
async function sugerido(tenantId, planKey) {
  const [planos, precos, licencas] = await Promise.all([
    ler('a1_plans?select=key,name,price_brl'),
    ler('a1_precos?tipo=eq.modulo&select=nome,modulo_key,preco_brl,status'),
    ler(`a1_tenant_modules?tenant_id=eq.${encodeURIComponent(tenantId)}&select=module_key,expires_at`)
  ]);
  const plano = (planos || []).find(p => p.key === planKey);
  const vale = (licencas || []).filter(l => !l.expires_at || new Date(l.expires_at).getTime() > Date.now());
  const mods = vale
    .map(l => (precos || []).find(p => p.modulo_key === l.module_key && p.status === 'disponivel'))
    .filter(Boolean);
  const base = plano ? Number(plano.price_brl) : 0;
  const soma = mods.reduce((s, m) => s + Number(m.preco_brl), 0);
  return {
    plano: plano ? plano.name : planKey || 'sem plano',
    base,
    modulos: mods.map(m => ({ nome: m.nome, preco: Number(m.preco_brl) })),
    total: Math.round((base + soma) * 100) / 100
  };
}

async function abrirFicha(tenantId) {
  if (!LISTA) return;
  const c = (LISTA.clientes || []).find(x => x.tenant_id === tenantId);
  if (!c) return;
  const [faturas, historico, sug] = await Promise.all([
    ler(`a1_cob_faturas?tenant_id=eq.${encodeURIComponent(tenantId)}&order=vencimento.desc&limit=36`),
    ler(`a1_cob_historico?tenant_id=eq.${encodeURIComponent(tenantId)}&order=em.desc&limit=20`),
    sugerido(tenantId, c.plano).catch(() => null)
  ]);
  FICHA = { tenant_id: tenantId, cliente: c, a: c.assinatura || {}, sugerido: sug, faturas, historico };
  desenharFicha();
}

function fecharFicha() {
  const d = /** @type {HTMLDialogElement|null} */ (document.getElementById('cb-ficha'));
  if (d) d.close();
  FICHA = null;
}

const campo = (rot, html, larga = false) =>
  `<label class="cb-campo${larga ? ' cb-larga' : ''}"><span>${rot}</span>${html}</label>`;

function desenharFicha() {
  const { cliente: c, a, sugerido: sug, faturas, historico } = FICHA;
  const hoje = hojeIso();
  let d = /** @type {HTMLDialogElement|null} */ (document.getElementById('cb-ficha'));
  if (!d) {
    d = document.createElement('dialog');
    d.id = 'cb-ficha';
    d.className = 'cb-ficha';
    document.body.appendChild(d);
  }
  const ligada = !!(a.ativa && a.asaas_subscription_id);
  const s = situacaoDe(c);
  const pagas = (faturas || []).filter(f => situacaoFatura(f, hoje) === 'paga');
  const recebidoTotal = pagas.reduce((t, f) => t + Number(f.valor || 0), 0);

  d.innerHTML = `
  <header class="cb-f-cab">
    <div class="cb-f-id">
      <div class="cb-f-titulo">${esc(c.nome || '')}</div>
      <div class="cb-f-selos">${selo(SITUACAO[s])}${
        a.dias_atraso ? `<span class="cb-f-info">${esc(String(a.dias_atraso))} dia(s) de atraso</span>` : ''
      }<span class="cb-f-info">Conta ${
        c.status === 'active'
          ? 'ativa'
          : c.status === 'suspended'
            ? 'suspensa'
            : c.status === 'trial'
              ? 'em teste'
              : esc(c.status || '')
      }${a.bloqueado_pela_cobranca ? ' pela cobrança' : ''}</span><span class="cb-f-info mono">${esc(c.slug || '')}</span></div>
    </div>
    <button type="button" class="modal-close" data-acao="cbFechar" aria-label="Fechar">&#x2715;</button>
  </header>

  <div class="cb-f-resumo">
    <div><span>Valor mensal</span><b>${a.valor != null ? esc(brl(a.valor)) : '-'}</b></div>
    <div><span>Em aberto</span><b class="${c.abertas ? 'cb-perigo-t' : ''}">${esc(brl(c.valor_aberto || 0))}</b></div>
    <div><span>Próximo vencimento</span><b>${esc(dataBr(c.proximo_vencimento)) || '-'}</b>${editorPrazo(prazoBloqueio(a, LISTA.config, hojeIso()))}${bloqueioMarcado(a)}</div>
    <div><span>Recebido (últimas 36)</span><b>${esc(brl(recebidoTotal))}</b></div>
  </div>

  <div class="cb-f-corpo">
    <section class="cb-card">
      <h4>Dados de cobrança</h4>
      <div class="cb-grade">
        ${campo('Nome ou razão social', `<input id="cb-nome" class="cb-in" maxlength="120" value="${esc(a.nome || c.nome || '')}">`, true)}
        ${campo('CPF ou CNPJ', `<input id="cb-doc" class="cb-in" inputmode="numeric" maxlength="18" value="${esc(a.cpf_cnpj || c.cnpj || '')}">`)}
        ${campo('Celular', `<input id="cb-fone" class="cb-in" inputmode="tel" maxlength="20" value="${esc(a.telefone || c.telefone || '')}">`)}
        ${campo('E-mail do financeiro', `<input id="cb-email" class="cb-in" type="email" maxlength="120" value="${esc(a.email || c.email || '')}">`, true)}
      </div>
    </section>

    <section class="cb-card">
      <h4>Plano e valor</h4>
      ${
        sug
          ? `<div class="cb-sug"><div><span>Pela tabela de preços</span><b>${esc(brl(sug.total))}</b>
              <small>${esc(sug.plano)} ${esc(brl(sug.base))}${
                sug.modulos.length
                  ? ' + ' + sug.modulos.map(m => `${esc(m.nome)} ${esc(brl(m.preco))}`).join(' + ')
                  : ''
              }</small></div>
              <button type="button" class="btn btn-ghost btn-xs" data-acao="cbUsarSugerido">Usar este valor</button></div>`
          : '<p class="cb-sub">Não foi possível calcular o valor da tabela.</p>'
      }
      <div class="cb-grade">
        ${campo('Valor cobrado por mês (R$)', `<input id="cb-valor" class="cb-in cb-in-forte" inputmode="decimal" placeholder="0,00" value="${a.valor != null ? esc(String(a.valor).replace('.', ',')) : ''}">`)}
        ${campo(
          ligada ? '1ª fatura (já emitida)' : 'Vencimento da 1ª fatura',
          `<input id="cb-primeira" class="cb-in" type="date" min="${esc(hoje)}" value="${esc(a.primeira_fatura || '')}"${ligada ? ' disabled' : ''}>`
        )}
        ${
          ligada
            ? campo(
                'Mudar o próximo vencimento',
                `<input id="cb-novo-venc" class="cb-in" type="date" min="${esc(hoje)}" aria-describedby="cb-novo-venc-dica">`
              )
            : ''
        }
        ${campo('Negociação ou desconto (anotação interna)', `<input id="cb-obs" class="cb-in" maxlength="300" placeholder="Ex.: 10% nos 3 primeiros meses" value="${esc(a.observacao || '')}">`, true)}
      </div>
      ${
        ligada
          ? `<p class="cb-dica" id="cb-novo-venc-dica">${a.dia_vencimento ? `Hoje vence todo dia ${esc(String(a.dia_vencimento))}. ` : ''}Para mudar, escolha a data do próximo vencimento (dia 1 a 28): daí em diante vence todo mês nesse dia, e as faturas em aberto acompanham.</p>`
          : '<p class="cb-dica">Depois da 1ª, as faturas vencem todo mês no mesmo dia (entre 1 e 28).</p>'
      }
    </section>

    <section class="cb-card">
      <h4>Exceções</h4>
      <div class="cb-grade">
        ${campo('Prazo extra até', `<div class="cb-junto"><input id="cb-carencia" class="cb-in" type="date" value="${esc(a.carencia_ate || '')}"><button type="button" class="btn btn-ghost btn-sm" data-acao="cbPrazo">Salvar</button></div>`)}
        <div class="cb-campo"><span>Isenção</span><div class="cb-junto">
          <label class="cb-check"><input id="cb-isento" type="checkbox"${a.isento ? ' checked' : ''}> Cliente isento</label>
          <button type="button" class="btn btn-ghost btn-sm" data-acao="cbIsento">Salvar</button></div></div>
      </div>
      <p class="cb-dica">Com prazo extra, o cliente vê o aviso, mas não chega ao alerta nem ao bloqueio até a data. Isento fica fora da régua.</p>
    </section>

    <section class="cb-card">
      <h4>Cobrança avulsa</h4>
      <div class="cb-grade">
        ${campo('Valor (R$)', `<input id="cb-av-valor" class="cb-in" inputmode="decimal" placeholder="0,00">`)}
        ${campo('Vencimento', `<input id="cb-av-venc" class="cb-in" type="date" min="${esc(hoje)}">`)}
        ${campo('Descrição', `<input id="cb-av-desc" class="cb-in" maxlength="200" placeholder="Ex.: Implantação e treinamento">`, true)}
      </div>
      <div class="cb-botoes"><button type="button" class="btn btn-ghost btn-sm" data-acao="cbAvulsa"${a.asaas_customer_id ? '' : ' disabled'}>Gerar cobrança avulsa</button>
        ${a.asaas_customer_id ? '' : '<span class="cb-dica">Disponível depois de ligar a cobrança.</span>'}</div>
    </section>

    <section class="cb-card cb-larga">
      <h4>Faturas <button type="button" class="btn btn-ghost btn-xs" data-acao="cbConferirUm"${a.asaas_customer_id ? '' : ' disabled'}>Conferir com o Asaas</button></h4>
      ${
        faturas && faturas.length
          ? `<div class="tbl-wrap"><table class="cb-tab"><thead><tr><th>Vencimento</th><th>Referente</th><th class="cb-num">Valor</th><th>Situação</th><th>Forma</th><th>Pago em</th><th></th></tr></thead><tbody>${faturas
              .map(f => {
                const link = linkSeguro(f.link_fatura);
                return `<tr${f.removida ? ' class="cb-removida"' : ''}>
                <td>${esc(dataBr(f.vencimento))}</td>
                <td>${esc(f.avulsa ? f.descricao || 'Avulsa' : 'Mensalidade')}</td>
                <td class="cb-num">${esc(brl(f.valor))}</td>
                <td>${selo(FATURA_SIT[situacaoFatura(f, hoje)])}</td>
                <td>${esc(FORMA[f.forma] ?? f.forma ?? '') || '-'}</td>
                <td>${esc(dataBr(f.pago_em)) || '-'}</td>
                <td class="cb-num">${link ? `<a class="cb-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">abrir</a>` : ''}</td></tr>`;
              })
              .join('')}</tbody></table></div>`
          : '<p class="cb-vazio-p">Nenhuma fatura ainda.</p>'
      }
    </section>

    <section class="cb-card cb-larga">
      <h4>Histórico</h4>
      ${
        historico && historico.length
          ? `<ol class="cb-hist">${historico
              .map(
                h => `<li><b>${esc(HISTORICO[h.acao] || h.acao)}</b><span>${esc(quando(h.em))}</span></li>`
              )
              .join('')}</ol>`
          : '<p class="cb-vazio-p">Sem histórico.</p>'
      }
    </section>
  </div>

  <footer class="cb-f-rodape">
    ${ligada ? '<button type="button" class="btn btn-ghost cb-perigo" data-acao="cbDesligar">Desligar cobrança</button>' : '<span></span>'}
    <div class="cb-botoes">
      <button type="button" class="btn btn-ghost" data-acao="cbSalvar">${ligada ? 'Salvar e atualizar no Asaas' : 'Salvar dados'}</button>
      ${ligada ? '' : '<button type="button" class="btn btn-primary" data-acao="cbLigar">Ligar cobrança no Asaas</button>'}
    </div>
  </footer>`;
  if (!d.open) d.showModal();
}

function dadosDaFicha() {
  const primeira = $('cb-primeira').value || null;
  // Ligada: o dia só muda pelo "Mudar o próximo vencimento", depois do Asaas aceitar.
  const dia = FICHA.a.ativa
    ? FICHA.a.dia_vencimento || null
    : primeira
      ? Number(primeira.slice(8, 10))
      : null;
  return {
    nome: $('cb-nome').value.trim(),
    cpf_cnpj: $('cb-doc').value.replace(/\D/g, ''),
    email: $('cb-email').value.trim(),
    telefone: $('cb-fone').value.replace(/\D/g, ''),
    valor: $('cb-valor').value,
    observacao: $('cb-obs').value.trim(),
    primeira_fatura: primeira,
    dia_vencimento: dia,
    valor_tabela: FICHA.sugerido ? FICHA.sugerido.total : null
  };
}

async function salvarLocal(extra) {
  const f = dadosDaFicha();
  const valor = num(f.valor);
  if (Number.isNaN(valor)) throw new Error('Valor cobrado inválido.');
  if (f.dia_vencimento && f.dia_vencimento > 28) throw new Error(ERROS_TXT.dia_invalido);
  const p = { ...f, valor: valor == null ? '' : String(valor), ...(extra || {}) };
  if (FICHA.a.ativa) delete p.primeira_fatura; // já ligada: a 1ª fatura é história
  return rpc('a1_cob_sa_salvar', { p_tenant: FICHA.tenant_id, p });
}

async function recarregar() {
  const t = FICHA && FICHA.tenant_id;
  await cobrancaCarregar();
  if (t) await abrirFicha(t);
}

async function salvarDados() {
  try {
    const antes = Number(FICHA.a.valor);
    const ligada = !!(FICHA.a.ativa && FICHA.a.asaas_subscription_id);
    const novoVenc = ligada ? ($('cb-novo-venc') || { value: '' }).value : '';
    const novoDia = novoVenc ? Number(novoVenc.slice(8, 10)) : null;
    if (novoVenc && novoVenc < hojeIso()) throw new Error(ERROS_TXT.vencimento_invalido);
    if (novoDia && novoDia > 28) throw new Error(ERROS_TXT.dia_invalido);
    await salvarLocal();
    if (ligada) {
      const depois = num($('cb-valor').value);
      const mudancas = [
        depois !== antes ? `o valor para ${brl(depois)}` : '',
        novoVenc ? `o próximo vencimento para ${dataBr(novoVenc)} (depois, todo dia ${novoDia})` : ''
      ].filter(Boolean);
      if (
        mudancas.length &&
        !confirm(`Mudar ${mudancas.join(' e ')}? Vale também para as faturas em aberto.`)
      ) {
        D.toast('Dados salvos aqui; o Asaas não foi alterado.', 'success');
        return recarregar();
      }
      await funcao('atualizar', {
        tenant: FICHA.tenant_id,
        ...(novoVenc ? { proximo_vencimento: novoVenc } : {})
      });
      // Só depois do Asaas aceitar: o dia de vencimento daqui acompanha.
      if (novoDia) await salvarLocal({ dia_vencimento: novoDia });
      D.toast(
        novoVenc
          ? `Atualizado no Asaas: próximo vencimento em ${dataBr(novoVenc)}.`
          : 'Dados salvos e atualizados no Asaas.',
        'success'
      );
    } else D.toast('Dados de cobrança salvos.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function ligar() {
  const f = dadosDaFicha();
  const valor = num(f.valor);
  if (!(valor > 0)) return D.toast(ERROS_TXT.valor_obrigatorio, 'error');
  if (!f.primeira_fatura || f.primeira_fatura < hojeIso())
    return D.toast(ERROS_TXT.primeira_fatura_invalida, 'error');
  if (f.dia_vencimento > 28) return D.toast(ERROS_TXT.dia_invalido, 'error');
  if (
    !confirm(
      `Ligar a cobrança de ${FICHA.cliente.nome}?\n\n` +
        `Assinatura mensal de ${brl(valor)}, 1ª fatura em ${dataBr(f.primeira_fatura)} e depois todo dia ${f.dia_vencimento}.\n` +
        `O cliente recebe a fatura do Asaas (Pix, boleto ou cartão) e entra na régua de cobrança.`
    )
  )
    return;
  try {
    await salvarLocal();
    const r = await funcao('ligar', { tenant: FICHA.tenant_id });
    D.toast(
      `Cobrança ligada${r.ambiente === 'sandbox' ? ' (ASAAS SANDBOX, ambiente de teste)' : ''}.`,
      'success'
    );
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function desligar() {
  if (
    !confirm(
      `Desligar a cobrança de ${FICHA.cliente.nome}?\n\nA assinatura é removida no Asaas (sem novas faturas) e, se a conta estiver bloqueada pela cobrança, ela é liberada.`
    )
  )
    return;
  try {
    await funcao('desligar', { tenant: FICHA.tenant_id });
    D.toast('Cobrança desligada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

// ─── Prazo para o bloqueio (ficha) ───────────────────────────────────────────
// Data de bloqueio deste cliente (a1_cob_assinaturas.bloquear_em): antecipa ou
// adia, só para a fatura vencida atual (pagou, a data cai). Hoje = bloqueia na
// hora, se a conferência com o Asaas for recente (a trava de sempre da régua).
function editorPrazo(/** @type {any} */ p) {
  if (!p) return '';
  const hoje = hojeIso();
  return `${seloPrazo(p, true)}
    <div class="cb-prazo-edit" id="cb-prazo-edit" hidden>
      <label for="cb-bloq-data">Bloquear em</label>
      <div class="cb-junto">
        <input id="cb-bloq-data" class="cb-in" type="date" min="${esc(hoje)}" value="${esc(p.data)}">
        <button type="button" class="btn btn-primary btn-xs" data-acao="cbPrazoSalvar">Salvar</button>
      </div>
      <p class="cb-dica">Pela régua: ${esc(dataBr(p.padrao))}. Antes ou depois disso; hoje bloqueia na hora.${
        p.marcada
          ? ' <button type="button" class="cb-link-btn" data-acao="cbPrazoPadrao">Voltar ao prazo da régua</button>'
          : ''
      }</p>
    </div>`;
}

/** Bloqueado por data marcada: mostra e deixa desfazer (volta à régua). */
function bloqueioMarcado(/** @type {any} */ a) {
  if (!a || !a.bloqueado_pela_cobranca || !a.bloquear_em) return '';
  return `<div class="cb-prazo-marcado">Bloqueado pela data marcada (${esc(dataBr(a.bloquear_em))}).
    <button type="button" class="cb-link-btn" data-acao="cbPrazoPadrao">Desfazer e voltar à régua</button></div>`;
}

async function salvarPrazoBloqueio(/** @type {boolean} */ voltar) {
  if (!FICHA) return;
  const hoje = hojeIso();
  const p = prazoBloqueio(FICHA.a, LISTA.config, hoje);
  const data = voltar ? '' : ($('cb-bloq-data') || { value: '' }).value;
  if (!voltar && !data) return D.toast('Escolha a data do bloqueio.', 'error');
  if (!voltar && data < hoje) return D.toast(ERROS_TXT.data_bloqueio_invalida, 'error');
  if (
    !voltar &&
    data === hoje &&
    !confirm(`Bloquear ${(FICHA.cliente && FICHA.cliente.nome) || 'este cliente'} agora?`)
  )
    return;
  // A data da régua não precisa ser marcada: sem data, a régua decide.
  const marcar = voltar || (p && data === p.padrao) ? null : data;
  try {
    const r = await rpc('a1_cob_sa_salvar', { p_tenant: FICHA.tenant_id, p: { bloquear_em: marcar } });
    if (voltar) D.toast('Voltou ao prazo da régua.', 'success');
    else if (data === hoje && r && r.bloqueado_pela_cobranca) D.toast('Cliente bloqueado agora.', 'success');
    else if (data === hoje)
      D.toast(
        'Marcado para hoje, mas não bloqueou: a conferência com o Asaas tem mais de 36 h. Use "Conferir agora" e salve de novo.',
        'error'
      );
    else D.toast(`Bloqueio marcado para ${dataBr(data)}.`, 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function prazo() {
  try {
    await rpc('a1_cob_sa_salvar', {
      p_tenant: FICHA.tenant_id,
      p: { carencia_ate: $('cb-carencia').value || null }
    });
    D.toast(
      $('cb-carencia').value
        ? 'Prazo extra salvo: até lá o cliente não passa do aviso.'
        : 'Prazo extra removido.',
      'success'
    );
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function isento() {
  const v = $('cb-isento').checked;
  try {
    await rpc('a1_cob_sa_salvar', { p_tenant: FICHA.tenant_id, p: { isento: v } });
    D.toast(v ? 'Cliente isento: fora da régua.' : 'Isenção retirada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}

async function avulsa() {
  const valor = num($('cb-av-valor').value);
  const vencimento = $('cb-av-venc').value;
  const descricao = $('cb-av-desc').value.trim();
  if (!(valor > 0)) return D.toast(ERROS_TXT.valor_obrigatorio, 'error');
  if (!vencimento || vencimento < hojeIso()) return D.toast(ERROS_TXT.vencimento_invalido, 'error');
  if (!descricao) return D.toast(ERROS_TXT.descricao_obrigatoria, 'error');
  if (!confirm(`Gerar cobrança avulsa de ${brl(valor)} para ${dataBr(vencimento)}?`)) return;
  try {
    await funcao('avulsa', { tenant: FICHA.tenant_id, valor, vencimento, descricao });
    D.toast('Cobrança avulsa gerada.', 'success');
  } catch (e) {
    falhou(e);
  }
  await recarregar();
}
