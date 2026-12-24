// ─── Venda › Quem pode o quê ─────────────────────────────────────────────
// Permissão, prazo, situação e o que se diz de uma venda.
import { expor } from '../../shared/utils/expor.js';
import { G } from './estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  nivelNaSituacao,
  perm,
  roteamentoDeAnalistasAtivo
});

export function ehGestor() {
  return G.user && G.user.role !== 'partner';
}
export function perm(chave) {
  if (ehGestor()) return true;
  const p = (G.user && G.user.permissions) || {};
  return p.gerente === true || p[chave] === true;
}

export function sla(co) {
  const s = G.situacoes.find(x => x.id === co.situacao_id);
  const horas = s && s.sla_horas;
  const desde = co.situacao_em || co.criado_em;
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

// Tela de recusa do módulo. Diz QUAL permissão falta e ONDE pedi-la — "sem
// acesso" sozinho manda a pessoa abrir chamado para descobrir o óbvio.
export function semAcessoAoModulo() {
  const main = document.querySelector('.main') || document.body;
  main.innerHTML =
    '<div style="max-width:520px;margin:3rem auto;text-align:center;background:#fff;' +
    'border:1px solid #E2E8E5;border-radius:12px;padding:2rem 1.5rem;font-family:inherit">' +
    '<div style="font-size:1rem;font-weight:800;margin-bottom:.5rem">Sem acesso à Venda</div>' +
    '<div style="font-size:.85rem;color:#47615C;line-height:1.55">O seu cadastro não tem a ' +
    'permissão <b>Ver negócios</b>. Peça ao gestor em Configurações (ou no perfil de ' +
    'acesso vinculado a você).</div></div>';
}
export function humano(h) {
  if (h < 1) return Math.max(0, Math.round(h * 60)) + 'min';
  if (h < 48) return Math.round(h) + 'h';
  return Math.round(h / 24) + 'd';
}

// O nome do cliente e os valores vêm do SNAPSHOT gravado quando a Venda
// nasceu — não de uma nova leitura da pré-análise. É essa a diferença entre
// "o que foi aprovado" e "o que está lá agora".
function titularDe(co) {
  const s = co.origem_snapshot || {};
  return (s.participantes || []).find(x => x.papel === 'TITULAR') || (s.participantes || [])[0] || {};
}
export function tituloDe(co) {
  const p = titularDe(co);
  return p.nome || (G.titulares[co.id] && G.titulares[co.id].nome) || 'Sem titular';
}
export function documentoDe(co) {
  const p = titularDe(co);
  return p.documento || (G.titulares[co.id] && G.titulares[co.id].documento) || '';
}
export function valorDe(co) {
  const c = (co.origem_snapshot || {}).credito || {};
  // Reserva direta e venda avulsa não têm crédito aprovado: vale o da proposta.
  return c.valor_total || (co.proposta || {}).valor_venda || 0;
}

// ══════════ ROTEAMENTO DE ANALISTAS ══════════
//
// Ainda NÃO EXISTE — não há tabela, não há tela. Quando existir e estiver
// **ativo e configurado** para o cliente, quem escolhe o analista é ele, e o
// campo fica BLOQUEADO aqui: escolher à mão passaria por cima da distribuição,
// que é justamente o que o roteamento veio impedir.
//
// ONDE LIGAR: troque o `false` abaixo pela leitura do estado do roteamento
// deste cliente (ativo **e** com ao menos uma regra — ativo e vazio não
// distribui nada e travaria o campo à toa). Nada mais precisa mudar: o dossiê
// já pergunta por esta função ao desenhar o campo.
//
// Nasce desligada de propósito. Ligada sem roteamento por trás, o campo ficaria
// morto e ninguém conseguiria atribuir analista a negócio nenhum.
// O mesmo interruptor da Pré-análise: o Roteamento de Analistas, quando vier,
// liga G.roteamentoAnalistas. Até lá ninguém liga, e o resultado é o de sempre
// (falso). Antes esta função devolvia false fixo, e o teste só conseguia ligá-la
// trocando a função pelo window, o que um módulo ES não enxerga.
export function roteamentoDeAnalistasAtivo() {
  return G.roteamentoAnalistas === true;
}
// ─── Acesso por situação ─────────────────────────────────────────────────────
//
// Mesmo modelo do Repasse e da Pré-análise: o gestor marca, no cadastro da
// pessoa, o que ela pode fazer em cada situação — nada, só ver, ou editar. O
// mapa é um só para os três módulos, em permissions.etapas; as chaves são uuid
// e não colidem entre tabelas.
//
// Enquanto o mapa não tiver NENHUMA situação deste módulo, o módulo não é
// restrito. Sem essa regra, todo parceiro de hoje — que tem o mapa preenchido
// só com etapas do Repasse — perderia a Venda inteiro de uma vez.
function etapasDoUsuario() {
  const p = (G.user && G.user.permissions) || {};
  return p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas) ? p.etapas : {};
}
function moduloRestrito() {
  if (ehGestor() || perm('gerente')) return false;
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

// Mexer no negócio — proposta, contrato e mover na esteira — é a MESMA pergunta
// nos quatro lugares em que ela aparece: a chave do módulo mais o nível na
// situação atual. Estava copiada nos quatro; quando o quadro passou a arrastar,
// uma quinta cópia seria a que ficaria para trás na próxima correção.
export function podeEditarNaSituacao(situacaoId) {
  return perm('co_editar') && nivelNaSituacao(situacaoId) === 'editar';
}

// As arestas que a esteira DO CLIENTE permite a partir daqui. A tela não
// inventa caminho: quem desenha o fluxo é o gestor, em a1_co_transicoes, e o
// banco recusa qualquer salto que não esteja lá (transicao_nao_permitida).
// de_id nulo é a aresta "de qualquer situação".
export function destinosDe(situacaoId) {
  return G.transicoes
    .filter(t => t.de_id === null || t.de_id === situacaoId)
    .map(t => G.situacoes.find(s => s.id === t.para_id))
    .filter((s, i, a) => s && a.indexOf(s) === i && s.id !== situacaoId);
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
export function nomeImobiliaria(id) {
  const i = G.imobiliarias.find(x => x.id === id);
  return i ? i.name : '';
}
export function nomeAnalista(id) {
  const a = G.analistas.find(x => x.id === id);
  return a ? a.name : '';
}
export function nomeEmpr(id) {
  const e = G.empreendimentos.find(x => x.id === id);
  return e ? e.name : '—';
}
