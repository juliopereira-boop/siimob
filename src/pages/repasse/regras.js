// ─── Repasse › Quem pode o quê ───────────────────────────────────────────
// Papel, permissão, nível por etapa e a trava do workflow.
import { a1GeralPermite } from '../../modules/configuracoes/regras-gerais.js';
import { A1 } from '../../shared/api/config.js';
import { a1RefreshPartnerPerms } from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { expor } from '../../shared/utils/expor.js';
import { toast } from './base.js';
import { G } from './estado.js';
import { openCard } from './telas/processo/processo.js';
import { _corretoresDoCoordenador } from './telas/processo/vinculos.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  isMeuProcesso,
  podeCriarRepasse,
  podeEditarProcesso,
  soVeOSeu,
  temVisaoCompleta
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  liberarEdicao: el => liberarEdicao(el.dataset.id)
});

function souGestorUser() {
  return !!G.user && G.user.role !== 'partner';
}
function souCorretor() {
  return !!G.user && G.user.role === 'partner' && G.user.type === 'corretor';
}
// Cadastros novos (corretor, analista) gravam a chave alterar_etapa; os antigos
// não têm, e por isso não são submetidos a essa exigência.
export function usaPermissaoPorEtapa() {
  const p = (G.user && G.user.permissions) || {};
  // O mapa de etapas basta: quem tem etapa marcada está no modelo novo, mesmo
  // que a chave alterar_etapa venha de um perfil que não a declara.
  if (p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas) && Object.keys(p.etapas).length)
    return true;
  return 'alterar_etapa' in p;
}
function meuNome() {
  return ((G.user && G.user.name) || '').trim().toLowerCase();
}

// Corretor e analista enxergam APENAS o que está vinculado a eles. É regra do
// dono, e vale em todo o sistema — não é preferência de cadastro. Por isso vem
// antes de tudo: nem 'gerente' nem 'ver_todos_analistas' abrem a carteira para
// estes dois tipos, venham do cadastro ou de um perfil. O interruptor também
// saiu das telas deles, mas quem impõe a regra é isto aqui, não a ausência do
// campo — um perfil antigo ainda carrega a marca, e ela deixou de valer.
//
// Coordenador e correspondente continuam como eram: o coordenador existe
// justamente para acompanhar a equipe.
function soVeOSeu() {
  const t = G.user && G.user.type;
  return G.user && G.user.role === 'partner' && (t === 'corretor' || t === 'analista');
}

export function temVisaoCompleta() {
  if (souGestorUser()) return true;
  if (soVeOSeu()) return false;
  const p = (G.user && G.user.permissions) || {};
  if (p.gerente) return true;
  if ('ver_todos_analistas' in p) return !!p.ver_todos_analistas;
  // AUSENTE, E É AQUI QUE MORA O CUIDADO.
  //
  // Para quem foi cadastrado antes deste modelo, ausente segue valendo "vê
  // tudo" — mudar isso tiraria acesso, sem aviso, de gente que trabalha hoje.
  //
  // Para quem segue um PERFIL, ausente é "não vê". Um perfil é sempre novo:
  // não existe cadastro antigo para preservar, e o perfil que não fala de
  // visão abria a carteira inteira do cliente em silêncio. É o oposto do que
  // a1_pa_visivel() faz no banco, e das duas quem estava errada era esta.
  return !(G.user && G.user.perfil_id);
}

export function isMeuProcesso(c) {
  if (souGestorUser()) return true;
  const eu = meuNome();
  if (!eu || !c) return false;
  return [c.broker_name, c.manager_name, c.payload && c.payload.usuario_correspondente].some(
    v => (v || '').trim().toLowerCase() === eu
  );
}

// Acesso por etapa do corretor: mapa etapa -> 'ver' | 'editar'.
// null = sem restrição por etapa (gestor, gerente, correspondente comum).
export function etapasDoUsuario() {
  const p = (G.user && G.user.permissions) || {};
  if (p.etapas && typeof p.etapas === 'object' && !Array.isArray(p.etapas)) return p.etapas;
  // Compatibilidade: cadastro antigo guardava só a lista, que valia como editar.
  if (p.ver_somente_etapas && Array.isArray(p.etapas_permitidas)) {
    const m = {};
    p.etapas_permitidas.forEach(id => {
      m[id] = 'editar';
    });
    return m;
  }
  return null;
}
// Nível do usuário naquela etapa: 'editar', 'ver' ou null (não enxerga).
export function nivelNaEtapa(stageId) {
  const m = etapasDoUsuario();
  if (!m) return 'editar';
  return m[stageId] || null;
}

// Cartões que o usuário liberou manualmente para editar nesta sessão.
const _destravados = new Set();
function liberarEdicao(id) {
  _destravados.add(id);
  toast('Edição liberada para este processo.', 'info');
  openCard(id);
}
// "Liberar edição" só resolve quando o que falta é o processo ser da pessoa. Sem a
// permissão, ou em etapa marcada como "ver", o clique não mudava nada.
export function podeLiberarEdicao(c) {
  return hasPerm('editar_repasses') && nivelNaEtapa(c && c.stage_id) === 'editar';
}
/** O aviso de quem tentou e não pode: o que falta, e só oferece "Liberar edição" se ela resolve. */
export function motivoDeNaoEditar(c, fazer = 'editar processos') {
  if (!hasPerm('editar_repasses'))
    return `Sem permissão para ${fazer}. Peça ao gestor a permissão "Editar processos" ou "Gerente".`;
  if (!podeLiberarEdicao(c)) return 'Nesta etapa o seu acesso é só de leitura. Peça ao gestor.';
  return 'Este processo não é seu. Use "Liberar edição" no topo do cartão.';
}
export function podeEditarProcesso(c) {
  // Gestor não tem restrição, ponto — e este teste vem ANTES de qualquer outro
  // para que nenhuma regra criada depois (permissão, etapa, dono do processo)
  // consiga alcançar quem administra o sistema.
  if (souGestorUser()) return true;
  if (((G.user && G.user.permissions) || {}).gerente) return true;
  if (!hasPerm('editar_repasses')) return false;
  // Etapa marcada apenas como "ver" é somente leitura, mesmo sendo processo dele.
  if (nivelNaEtapa(c && c.stage_id) !== 'editar') return false;
  return isMeuProcesso(c) || (c && _destravados.has(c.id));
}

// Como o sistema enxerga quem está logado. Vai escrito na tarja de somente
// leitura: quando o gestor jura que a pessoa está com acesso total e a tarja
// aparece assim mesmo, a resposta quase sempre é que ela entrou por outro
// login. Melhor a tela dizer isso do que virar chamado de suporte.
export function papelLegivel() {
  const u = G.user || {};
  if (u.role !== 'partner') return 'gestor';
  const p = u.permissions || {};
  if (p.gerente) return 'gerente';
  if (u.type === 'corretor') return 'corretor';
  if (u.type === 'analista') return 'analista';
  if (u.type === 'despachante') return 'despachante';
  return 'correspondente';
}

// Antes de dizer a alguém que ele não pode editar, confere a permissão no banco.
// As permissões no navegador são o retrato do login: se o gestor marcou
// "Gerente" ou "Editar processos" depois disso, a pessoa continuava bloqueada
// enquanto o gestor, olhando o cadastro, jurava que tinha liberado. Só custa
// uma consulta, e só no caminho em que a resposta seria "não".
export async function podeEditarConferindo(c) {
  if (podeEditarProcesso(c)) return true;
  if (!G.user || G.user.role !== 'partner') return false;
  try {
    await a1RefreshPartnerPerms();
    G.user = A1.user || G.user;
  } catch {
    /* sem rede: fica com o que tinha */
  }
  return podeEditarProcesso(c);
}

// Sem 'ver_repasses' não há Repasse para esta pessoa: as abas do módulo somem e
// o conteúdo vira um aviso que diz a quem pedir. Não é redirecionamento porque
// ela pode não ter nenhum outro módulo — e mandar para lugar nenhum é como um
// laço de redirect começa.
export function semAcessoAoRepasse() {
  ['link-dashboard', 'link-repasse-andamento', 'link-andamento', 'link-listagem'].forEach(id => {
    const el = document.getElementById(id);
    const g = el && el.closest ? el.closest('.tab-group') : null;
    if (g) g.style.display = 'none';
    else if (el) el.style.display = 'none';
  });
  const main = document.querySelector('.main');
  if (main)
    main.innerHTML =
      '<div style="max-width:520px;margin:3rem auto;text-align:center;background:var(--card);' +
      'border:1px solid var(--border);border-radius:12px;padding:2rem 1.5rem">' +
      '<div style="font-size:1rem;font-weight:800;margin-bottom:.5rem">Sem acesso ao Repasse</div>' +
      '<div style="font-size:.85rem;color:var(--t2);line-height:1.55">O seu cadastro não tem a ' +
      'permissão <b>Ver processos</b> no módulo de Repasse. Peça ao gestor em ' +
      'Configurações › Corretores (ou no perfil de acesso vinculado a você).</div></div>';
}

export function hasPerm(key) {
  if (G.user.role !== 'partner') return true;
  const p = G.user.permissions || {};
  if (p.gerente) return true; // Gerente = acesso total, como o gestor
  // criar_repasses AUSENTE vale NÃO PODE, e isto tem de ser igual nas três telas.
  // A política do banco usa a1_perm(), que trata chave ausente como negativa; se
  // aqui o padrão fosse `true`, um correspondente sem a chave veria o botão,
  // preencheria o formulário inteiro e só então o banco recusaria a gravação.
  // repasse.html já estava assim; andamento e listagem ficaram para trás — a
  // mesma dívida da triplicação que já mordeu em ver_dashboard.
  const defaults = {
    ver_repasses: true,
    criar_repasses: false,
    editar_repasses: false,
    ver_dashboard: false,
    baixar_documentos: false,
    editar_perfil: true,
    ver_todos_repasses: false,
    ver_todos_analistas: true
  };
  return key in p ? !!p[key] : (defaults[key] ?? false);
}

// ── Perfil próprio do usuário correspondente (edita nome/email/cpf/telefone/senha; NÃO mexe em acessos) ──

// ─── "Novo Repasse": quem pode, e quando o botão aparece ─────────────────────
// O botão NASCE OCULTO no HTML e só é revelado depois que a permissão foi
// confirmada. Antes ele nascia visível e era escondido em
// applyPartnerRestrictions(), que só roda depois do loadData() — as catorze
// consultas do carregamento inteiro. Não era um piscar de milissegundos: o
// corretor com a criação desabilitada via o botão por segundos, e clicar nele
// funcionava. Foi relatado em produção.
//
// A proteção de verdade é do banco (política a1_cases_repasse_create_capability,
// em sql/2026-09-10_criar_repasse_trava.sql). Esconder botão é conveniência;
// a recusa que vale é a que a API dá.
export function podeCriarRepasse() {
  // A REGRA DO CLIENTE VEM ANTES DE TUDO, inclusive do gestor. Se a operação
  // decidiu que repasse não nasce solto, ninguém cria manualmente — ele passa a
  // vir só do selo VENDIDO da esteira da Venda. Regra-mãe que o gestor pudesse
  // furar não seria regra, seria sugestão.
  if (!a1GeralPermite(G.geral, 'criar_repasse_avulso')) return false;
  // Gestor não depende de consulta nenhuma.
  if (!G.user || G.user.role !== 'partner') return true;
  // A criação manual é operação da retaguarda: somente Analista e
  // Correspondente (CCA), sempre com a permissão marcada positivamente.
  //
  // Esta linha faltava aqui e em listagem.html — estava só em repasse.html. É a
  // dívida da triplicação: a política do banco
  // (a1_cases_repasse_create_capability) exige o tipo desde 2026-09-13, e sem
  // ela estas duas telas ofereceriam o botão a um corretor com a chave marcada
  // para o banco recusar a gravação depois. Botão que mente é pior que botão
  // ausente: a pessoa preenche o formulário inteiro antes de descobrir.
  const tipo = String(G.user.type || '').toLowerCase();
  if (!['analista', 'cca'].includes(tipo)) return false;
  // Rede fora não é autorização — e o localStorage guarda o retrato do login,
  // que é justamente o que fica velho quando o gestor tira o acesso.
  if (!G.permsConfirmadas) return false;
  return hasPerm('criar_repasses');
}

export function aplicarBotaoNovoRepasse() {
  const pode = podeCriarRepasse();
  document.querySelectorAll('[data-acao="openNewCase"]').forEach(el => {
    el.hidden = !pode;
  });
}

// Para o usuário CCA: a empresa dele e os colegas com visibilidade compartilhada.
export async function empresaDoCorrespondente() {
  if (G.user.role !== 'partner' || G.user.type !== 'cca') return;
  // Só a empresa: as permissões já vieram do a1RefreshPartnerPerms no início do
  // boot, que é o único lugar que lê, normaliza e grava. Buscar de novo aqui
  // criaria um segundo dono da mesma informação.
  const pr = await fetch(`${A1.rest('a1_partners')}?id=eq.${G.user.id}&select=empresa_id`, {
    headers: A1.headers()
  })
    .then(r => r.json())
    .then(a => a[0] || null)
    .catch(() => null);
  if (!pr?.empresa_id) return;
  const [emp, colegas] = await Promise.all([
    fetch(`${A1.rest('a1_corr_empresas')}?id=eq.${pr.empresa_id}&select=name`, { headers: A1.headers() })
      .then(r => r.json())
      .then(a => a[0] || {})
      .catch(() => ({})),
    // colegas da mesma empresa que habilitaram visibilidade geral
    fetch(`${A1.rest('a1_partners')}?empresa_id=eq.${pr.empresa_id}&type=eq.cca&select=name,permissions`, {
      headers: A1.headers()
    })
      .then(r => r.json())
      .catch(() => [])
  ]);
  G.user.empresa_name = emp.name || '';
  G.user.shared_managers = (Array.isArray(colegas) ? colegas : [])
    .filter(c => c.name !== G.user.name && c.permissions?.ver_todos_repasses === true)
    .map(c => c.name);
}

// Bloqueio do workflow: com a trava ligada, o processo só anda para uma etapa
// ligada por uma seta saindo da etapa atual. Se o workflow tiver 1>2>3, não dá
// para pular do 1 ao 3; mas se existir a ligação 1>3 desenhada, pode.
export function wfLocked() {
  return G.wfLock === true;
}
export function podeMover(fromId, toId) {
  if (!wfLocked()) return true;
  if (!fromId || fromId === toId) return true;
  return (G.edges[fromId] || []).includes(toId);
}
export function avisoBloqueio(fromId) {
  const nomes = (G.edges[fromId] || [])
    .map(id => (G.stages.find(s => s.id === id) || {}).name)
    .filter(Boolean);
  toast(
    nomes.length
      ? 'Workflow bloqueado. Desta etapa só é possível ir para: ' + nomes.join(', ') + '.'
      : 'Workflow bloqueado e esta etapa não tem saída desenhada. Ajuste o workflow.',
    'error'
  );
}

// Cache por nome: a lista de corretores só muda quando a página recarrega, e
// sem isto a conta seria refeita para cada processo, a cada tecla do filtro.
const _EQUIPE = {};
export function _souDaEquipe(c, nomeCoord) {
  if (!(nomeCoord in _EQUIPE)) _EQUIPE[nomeCoord] = _corretoresDoCoordenador(nomeCoord);
  const equipe = _EQUIPE[nomeCoord];
  if (!equipe) return false; // coordenador que não existe mais
  return equipe.has(c.broker_name);
}
