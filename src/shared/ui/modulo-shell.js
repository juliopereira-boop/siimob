// ─── O casco do SIIMOB: busca, cromo, modulos e o cartao de saudacao ─────────
//
// POR QUE ESTE ARQUIVO EXISTE
// A navegacao morava em tres lugares: o cabecalho proprio das telas do Repasse,
// o cabecalho proprio das telas novas e o a1MontarShell do modulo-shell. Tres
// barras diferentes para o mesmo sistema — quem trocava de tela achava que
// tinha trocado de produto.
//
// Aqui a barra e UMA. Acrescentar modulo e acrescentar uma linha em A1_MODULOS;
// a licenca decide se ele aparece, e nenhuma tela precisa saber disso.
//
// O QUE ESTE ARQUIVO NAO FAZ
// Nao decide permissao e nao protege nada. Esconder aba e conveniencia: quem
// forcar o endereco continua barrado pelo RLS, que e onde a regra mora. Nao le
// nem escreve dado de processo — so pergunta licenca e permissao.
//
// Depende de: config.js, auth.js. Substitui src/shared/ui/modulo-shell.js, cujos nomes
// publicos (a1MontarShell, A1_ORDEM_PAINEIS, a1VistaDaURL, a1RotuloPapel)
// continuam valendo para as telas que ja os chamam.

import { A1 } from '../api/config.js';
// LGPD: dado pessoal fosco até o mouse chegar, em toda tela que usa o casco.
import './lgpd.js';
import { a1Acessos, a1HasModule, a1Logout } from '../auth/auth.js';
import { expor, exporVariavel } from '../utils/expor.js';
import { acoes } from './acoes.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({ a1AgendaTipoReal, a1CorDoTipo, a1DesenharCeu, a1PopAbrir, a1ShellVista, a1Svg });
exporVariavel('A1_ORDEM_PAINEIS', () => A1_ORDEM_PAINEIS);

// O que cada data-acao do HTML faz. Ver src/shared/ui/acoes.js.
acoes({
  a1AgendaAbrir: (el, ev) => a1AgendaAbrir(ev, el),
  a1AgendaConcluir: el => a1AgendaConcluir(el.dataset.id, el.dataset.feito === 'true'),
  a1AgendaDesenhar: () => a1AgendaDesenhar(),
  a1AgendaDia: (el, ev) => a1AgendaDia(el.dataset.dia, ev),
  a1AgendaExcluir: el => a1AgendaExcluir(el.dataset.id),
  a1AgendaGravar: (el, ev) => a1AgendaGravar(ev),
  a1AgendaMes: el => a1AgendaMes(Number(el.dataset.passo)),
  a1AgendaNovo: () => a1AgendaNovo(),
  a1AgendaTipo: el => a1AgendaTipo(el),
  a1AvisosAbrir: (el, ev) => a1AvisosAbrir(ev, el),
  a1BuscarNoSistema: () => {
    a1PopFechar();
    a1PaletaAbrir();
  },
  a1BuscaSubmeter: (el, ev) => a1BuscaSubmeter(ev),
  a1MenuPessoa: (el, ev) => a1MenuPessoa(ev, el),
  a1Seguranca: async () => {
    a1PopFechar();
    (await import('../auth/acesso-conta.js')).segurancaDaConta();
  },
  a1MeuCadastro: () => {
    a1PopFechar();
    window.openProfile();
  },
  a1PaletaAbrir: () => a1PaletaAbrir(),
  a1PaletaAbrirItem: (el, ev) => {
    if (a1PaletaAbrirItem(Number(el.dataset.i), ev) === false) ev.preventDefault();
  },
  a1PaletaFecharPeloFundo: (el, ev) => {
    if (ev.target === el) a1PaletaFechar();
  },
  a1PaletaFiltrar: () => a1PaletaFiltrar(),
  a1PaletaTecla: (el, ev) => a1PaletaTecla(ev),
  a1PopFechar: () => a1PopFechar()
});
/* ═══════════════════════════════════════════════════════════════════════════
   1. OS MODULOS
   A ordem e a ordem do PROCESSO: o lead vira pre-analise, que vira venda, que
   vira repasse. Registro fecha a fila porque nao e etapa da mesma jornada — e
   modulo de despachante.
   ═══════════════════════════════════════════════════════════════════════════ */

export const A1_ICONES = {
  geral: '<path d="M3 13h8V3H3v10Zm10 8h8V11h-8v10ZM3 21h8v-6H3v6ZM13 9h8V3h-8v6Z"/>',
  lead: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 11h-6M19 8v6"/>',
  pre: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>',
  venda: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
  disposicao:
    '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M14 17.5h7M17.5 14v7"/>',
  repasse: '<path d="M3 21h18"/><path d="M5 21V8l7-5 7 5v13"/><path d="M10 21v-6h4v6"/>',
  registro: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M8 2v4M16 2v4M3 10h18"/>',
  financeiro: '<path d="M12 2v20"/><path d="M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
  locacao: '<circle cx="8" cy="15" r="4"/><path d="m10.8 12.2 8.7-8.7M17 6l2.5 2.5M14.5 8.5 16 10"/>',
  escudo: '<path d="M12 3l7 3v5c0 4.6-3 8.3-7 10-4-1.7-7-5.4-7-10V6Z"/><path d="m9 12 2 2 4-4"/>',
  config:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6 1.65 1.65 0 0 0 10 3.09V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9c.14.35.44.62.79.75H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/>',
  lupa: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  sino: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  troca:
    '<path d="M16 3h5v5"/><path d="M4 20 21 3"/><path d="M21 16v5h-5"/><path d="m15 15 6 6"/><path d="M4 4l5 5"/>',
  calend: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  pessoa: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  lua: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  fluxo:
    '<rect x="3" y="3" width="6" height="6" rx="1"/><rect x="15" y="15" width="6" height="6" rx="1"/><path d="M6 9v6a3 3 0 0 0 3 3h6"/>',
  whatsapp:
    '<path d="M20.5 11.8a8.4 8.4 0 0 1-12.4 7.4L3 20.5l1.3-4.9a8.4 8.4 0 1 1 16.2-3.8Z"/><path d="M8.2 7.8c.2-.5.4-.5.7-.5h.5c.2 0 .4.1.5.4l.7 1.7c.1.3 0 .5-.2.7l-.6.7c-.2.2-.1.4 0 .6.7 1.2 1.6 2.1 2.8 2.7.2.1.4.2.6 0l.8-1c.2-.2.4-.3.7-.2l1.8.8c.3.1.5.2.5.4 0 .2-.1 1.1-.5 1.6-.5.6-1.3.9-2.1.9-1.1 0-2.7-.5-4.5-2.1-2.1-1.8-3.4-4.1-3.5-5.5 0-.5.1-.9.3-1.2Z"/>'
};

export function a1Svg(nome, tam) {
  const d = A1_ICONES[nome] || '';
  const t = tam || 16;
  return `<svg viewBox="0 0 24 24" width="${t}" height="${t}" fill="none" stroke="currentColor"
    stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
}

// `chave` e a mesma que a licenca usa em a1_tenant_modules. `sempre:true` e so
// para o que nao depende de licenca.
export const A1_MODULOS = [
  {
    chave: 'crm',
    rotulo: 'Leads',
    icone: 'lead',
    vistas: [
      ['Andamento', 'crm'],
      ['Listagem', 'crm/listagem'],
      ['Dashboard', 'crm/dashboard']
    ]
  },
  {
    chave: 'PRE_ANALISE',
    rotulo: 'Pré-análise',
    icone: 'pre',
    vistas: [
      ['Andamento', 'pre-analise'],
      ['Listagem', 'pre-analise/listagem'],
      ['Dashboard', 'pre-analise/dashboard']
    ]
  },
  // A Disposição vem antes da Venda porque é na planta que a venda começa: a
  // reserva da unidade abre a venda já com o cliente e o fluxo de pagamento.
  {
    chave: 'DISPOSICAO',
    rotulo: 'Disposição',
    icone: 'disposicao',
    vistas: [
      ['Mapa', 'disposicao'],
      ['Reservas', 'disposicao/reservas'],
      ['Dashboard', 'disposicao/dashboard']
    ]
  },
  {
    chave: 'COMERCIAL',
    rotulo: 'Venda',
    icone: 'venda',
    vistas: [
      ['Andamento', 'comercial'],
      ['Listagem', 'comercial/listagem'],
      ['Dashboard', 'comercial/dashboard']
    ]
  },
  {
    chave: 'repasse',
    rotulo: 'Repasse',
    icone: 'repasse',
    vistas: [
      ['Andamento', 'repasse/andamento'],
      ['Listagem', 'repasse/listagem']
    ]
  },
  {
    chave: 'registro',
    rotulo: 'Registro',
    icone: 'registro',
    vistas: [
      ['Andamento', 'registro'],
      ['Listagem', 'registro/listagem']
    ]
  },
  // Locação é do gestor (o banco só abre as tabelas para quem não é parceiro):
  // `soGestor` tira a aba da barra do parceiro.
  {
    chave: 'LOCACAO',
    rotulo: 'Locação',
    icone: 'locacao',
    soGestor: true,
    vistas: [
      ['Painel', 'locacao'],
      ['Contratos', 'locacao/contratos'],
      ['Cobranças', 'locacao/cobrancas'],
      ['Repasses', 'locacao/repasses'],
      ['Imóveis', 'locacao/imoveis'],
      ['Pessoas', 'locacao/pessoas']
    ]
  },
  // Financeiro: o gestor vê tudo; o parceiro, só as próprias comissões (a tela
  // decide pelo banco, em a1_fin_iniciar). Por isso não é soGestor.
  {
    chave: 'financeiro',
    rotulo: 'Financeiro',
    icone: 'financeiro',
    vistas: [
      ['Painel', 'financeiro'],
      ['Negócios', 'financeiro/negocios'],
      ['Comissões', 'financeiro/comissoes'],
      ['Carteira', 'financeiro/carteira'],
      ['A receber', 'financeiro/receber'],
      ['A pagar', 'financeiro/pagar'],
      ['Conciliação', 'financeiro/conciliacao'],
      ['Fluxo de caixa', 'financeiro/fluxo'],
      ['DRE', 'financeiro/dre']
    ]
  }
];

export const A1_ORDEM_PAINEIS = ['PRE_ANALISE', 'COMERCIAL', 'repasse'];

export const A1_DASHBOARD_PERMISSOES = {
  crm: 'ver_dashboard_lead',
  PRE_ANALISE: 'ver_dashboard_pre_analise',
  COMERCIAL: 'ver_dashboard_venda',
  DISPOSICAO: 'ver_dashboard_disposicao',
  repasse: 'ver_dashboard_repasse',
  registro: 'ver_dashboard_registro'
};

/* ═══════════════════════════════════════════════════════════════════════════
   2. QUEM E A PESSOA, E O QUE ELA PODE VER
   ═══════════════════════════════════════════════════════════════════════════ */

// Tipo desconhecido vira "Parceiro", nunca "Correspondente": chutar um papel
// que a pessoa nao tem foi um defeito real — o mesmo corretor aparecia como
// Corretor numa tela e Correspondente na outra.
export function a1RotuloPapel(user) {
  try {
    if (sessionStorage.getItem('a1_sa_mode')) return 'Superadmin';
  } catch {}
  if (!user || user.role !== 'partner')
    return user && user.role === 'owner' ? 'Gestor (proprietário)' : 'Gestor';
  return (
    {
      cca: 'Correspondente',
      despachante: 'Despachante',
      corretor: 'Corretor',
      analista: 'Analista',
      coordenador: 'Coordenador'
    }[user.type] || 'Parceiro'
  );
}

// O papel vem gravado junto do evento. Assim, se alguém mudar de Corretor
// para Coordenador amanhã, o histórico de ontem continua dizendo quem ele era
// no momento da ação.
export function a1RotuloPapelHistorico(papel) {
  return (
    {
      superadmin: 'Superadmin',
      owner: 'Gestor (proprietário)',
      admin: 'Gestor',
      manager: 'Gestor',
      user: 'Usuário',
      viewer: 'Consulta',
      partner: 'Parceiro',
      cca: 'Correspondente',
      despachante: 'Despachante',
      corretor: 'Corretor',
      analista: 'Analista',
      coordenador: 'Coordenador',
      imobiliaria: 'Imobiliária'
    }[papel] || String(papel || '')
  );
}
export function a1AtorHistorico(evento) {
  const nome = (evento && (evento.actor_name || evento.ator_nome || evento.criado_por_nome)) || '';
  const papel = a1RotuloPapelHistorico(
    evento && (evento.actor_role || evento.ator_papel || evento.criado_por_papel)
  );
  return [nome, papel].filter(Boolean).join(' · ');
}

// O mesmo escape de src/shared/utils/texto.js (esc), com nome próprio porque o
// casco também roda em telas que ainda não carregam aquele arquivo.
export function a1Esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// As iniciais do avatar. Duas letras, do primeiro e do ultimo nome — "Júlio
// César sousa pereira" vira JP, nao JC, porque e assim que a pessoa assina.
export function a1Iniciais(nome) {
  const p = String(nome || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!p.length) return '?';
  if (p.length === 1) return p[0].slice(0, 2).toUpperCase();
  return (p[0][0] + p[p.length - 1][0]).toUpperCase();
}

// Quais modulos este cliente tem, perguntando todos de uma vez.
// null (servidor fora do ar) NAO vira "nao tem": esconder a aba por causa de
// uma falha de rede seria trancar o cliente fora do proprio sistema — mas
// tambem nao vira "tem", senao a tela promete o que o RLS nao entrega. Fica
// como esta: a aba some, e a tela diz que nao conseguiu perguntar.
// ═══════════════════════════════════════════════════════════════════════════
// MÓDULOS DO CLIENTE — consulta resiliente
// ═══════════════════════════════════════════════════════════════════════════
//
// Uma falha temporária de rede NÃO pode significar "cliente sem módulo".
// Antes, qualquer erro em a1HasModule() virava null e logo depois false.
//
// Agora:
// 1. tenta novamente automaticamente;
// 2. só considera false quando o servidor realmente respondeu false;
// 3. reaproveita a mesma resposta para montar os dashboards;
// 4. guarda por alguns minutos o último módulo confirmado como ativo;
// 5. o usuário não precisa atualizar, limpar cache ou fazer nada.
// ═══════════════════════════════════════════════════════════════════════════

export const A1_MODULO_CACHE_TTL = 10 * 60 * 1000; // 10 minutos

export function a1Esperar(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export function a1ModuloCacheChave(chave) {
  const tenant = (A1.user && A1.user.tenant_id) || A1.slug || 'sem-tenant';

  return `siimob:modulo:${tenant}:${chave}`;
}

export function a1ModuloCacheLer(chave) {
  try {
    const bruto = localStorage.getItem(a1ModuloCacheChave(chave));

    if (!bruto) return null;

    const item = JSON.parse(bruto);

    if (!item || item.valor !== true || !item.em) {
      return null;
    }

    /*
      Cache serve somente para sobreviver
      a uma falha momentânea da consulta.

      Ele não substitui a consulta real.
    */
    if (Date.now() - Number(item.em) > A1_MODULO_CACHE_TTL) {
      localStorage.removeItem(a1ModuloCacheChave(chave));

      return null;
    }

    return true;
  } catch {
    return null;
  }
}

export function a1ModuloCacheSalvar(chave, valor) {
  try {
    /*
      Guardamos somente módulo confirmado como ATIVO.

      Nunca guardamos false como fallback para evitar que
      um módulo recém-liberado fique escondido por cache.
    */
    if (valor === true) {
      localStorage.setItem(
        a1ModuloCacheChave(chave),
        JSON.stringify({
          valor: true,
          em: Date.now()
        })
      );
    } else if (valor === false) {
      /*
        Se o servidor respondeu explicitamente false,
        remove qualquer confirmação antiga.
      */
      localStorage.removeItem(a1ModuloCacheChave(chave));
    }
  } catch {
    // localStorage indisponível não pode quebrar o sistema.
  }
}

export async function a1HasModuleSeguro(chave) {
  const esperas = [0, 250, 650, 1200];

  let ultimoErro = null;

  for (let tentativa = 0; tentativa < esperas.length; tentativa++) {
    if (esperas[tentativa]) {
      await a1Esperar(esperas[tentativa]);
    }

    try {
      const valor = await a1HasModule(chave);

      /*
        Só aceitamos respostas booleanas reais.

        true  = possui
        false = não possui

        Qualquer outra coisa será tratada
        como consulta inconclusiva.
      */
      if (valor === true || valor === false) {
        a1ModuloCacheSalvar(chave, valor);

        return valor;
      }
    } catch (erro) {
      ultimoErro = erro;
    }
  }

  /*
    Todas as tentativas falharam.

    Se este navegador já confirmou recentemente
    que o módulo estava ativo, preservamos a aba.

    A segurança continua no backend/RLS.
  */
  const cache = a1ModuloCacheLer(chave);

  if (cache === true) {
    console.warn(`[SIIMOB] Consulta do módulo "${chave}" falhou. ` + 'Usando última confirmação válida.');

    return true;
  }

  console.error(`[SIIMOB] Não foi possível verificar o módulo "${chave}".`, ultimoErro || '');

  /*
    IMPORTANTE:
    null significa "não consegui verificar".
    Não significa "não possui".
  */
  return null;
}

export async function a1ModulosDoCliente() {
  // A sessão aberta pelo painel do Superadmin é uma sessão de suporte. Ela
  // já passa pelo guard de módulo em auth.js e precisa conservar o mesmo
  // comportamento ao montar o shell; do contrário, o guard liberava a URL,
  // mas o menu e os dashboards concluíam que não havia licença alguma.
  try {
    if (sessionStorage.getItem('a1_sa_mode')) {
      return Object.fromEntries(A1_MODULOS.map(modulo => [modulo.chave, true]));
    }
  } catch {}

  const resultados = await Promise.all(A1_MODULOS.map(modulo => a1HasModuleSeguro(modulo.chave)));

  const tem = {};

  A1_MODULOS.forEach((modulo, i) => {
    tem[modulo.chave] = resultados[i];
  });

  return tem;
}

// ═══════════════════════════════════════════════════════════════════════════
// DASHBOARDS
// ═══════════════════════════════════════════════════════════════════════════
//
// Recebe os módulos JÁ CONSULTADOS.
//
// Antes esta função chamava a1HasModule novamente.
// Isso podia fazer:
//   primeira consulta -> Repasse = true
//   segunda consulta falha -> Repasse = false
//
// e a tela ficava incoerente.
// ═══════════════════════════════════════════════════════════════════════════

// Uma permissão de painel, para usuário interno. A resposta vem de a1Acessos()
// (a mesma pergunta que trouxe os módulos). Num banco sem a função nova, volta à
// pergunta individual. Nos dois casos há novas tentativas: uma oscilação não
// pode tirar a aba Geral. A resposta fica na memória da página, porque o
// Dashboard do Repasse pergunta três vezes (a guarda, o casco e o seletor).
const permissoesDePainel = new Map();
async function a1PermissaoDePainel(chavePermissao) {
  const memo = (A1.token || '') + ':' + chavePermissao;
  if (permissoesDePainel.has(memo)) return permissoesDePainel.get(memo);
  for (const espera of [0, 250, 650]) {
    if (espera) await a1Esperar(espera);
    let resultado = null;
    const a = await a1Acessos();
    if (a && !a.semFuncao) resultado = a.perms[chavePermissao];
    else if (a) {
      try {
        const r = await fetch(A1.rpc('a1_perm'), {
          method: 'POST',
          headers: A1.headers(),
          body: JSON.stringify({ p_chave: chavePermissao })
        });
        if (r.ok) resultado = await r.json();
      } catch {
        // tenta novamente
      }
    }
    if (resultado === true || resultado === false) {
      permissoesDePainel.set(memo, resultado);
      return resultado;
    }
  }
  return false;
}

export async function a1DashboardsDoCliente(modulosJaConsultados) {
  const chaves = Object.keys(A1_DASHBOARD_PERMISSOES);

  // Reaproveita a consulta do shell quando disponível. Algumas telas antigas
  // chamavam esta função sem argumento e acabavam transformando `undefined`
  // em um mapa vazio: todos os dashboards eram negados, inclusive ao suporte.
  const licencas = modulosJaConsultados || A1_SHELL.tem || (await a1ModulosDoCliente());

  const user = A1.user || {};

  // Suporte/Superadmin não é um perfil do cliente e não deve herdar a matriz
  // de permissões do usuário usado para abrir a sessão. O backend continua
  // protegido; este atalho apenas mantém a autorização administrativa que já
  // foi concedida pelo painel com service role.
  try {
    if (sessionStorage.getItem('a1_sa_mode')) {
      return Object.fromEntries(chaves.map(modulo => [modulo, licencas[modulo] === true]));
    }
  } catch {}

  /*
    Parceiros:
    o acesso aos dashboards acompanha
    os módulos efetivamente liberados.
  */
  if (user.role === 'partner') {
    return Object.fromEntries(chaves.map(modulo => [modulo, licencas[modulo] === true]));
  }

  /*
    Usuários internos:
    além do módulo existir, precisa ter
    a permissão de dashboard correspondente.
    Módulo que não existe nem pergunta a permissão.
  */
  const permissoes = await Promise.all(
    chaves.map(modulo =>
      licencas[modulo] === true ? a1PermissaoDePainel(A1_DASHBOARD_PERMISSOES[modulo]) : false
    )
  );

  return Object.fromEntries(chaves.map((modulo, i) => [modulo, permissoes[i] === true]));
}

export function a1PodeVerDashboardModulo(user, modulo, licencas) {
  if (!licencas || licencas[modulo] !== true || !user) return false;
  if (user.role !== 'partner') return true;
  const perms = user.permissions || {};
  return perms.gerente === true || perms[A1_DASHBOARD_PERMISSOES[modulo]] === true;
}

export function a1PodeVerAlgumDashboard(user, licencas) {
  return Object.keys(A1_DASHBOARD_PERMISSOES).some(m => a1PodeVerDashboardModulo(user, m, licencas));
}

/* ═══════════════════════════════════════════════════════════════════════════
   3. A MARCA
   O nome e o elemento tipografico mais forte do sistema. A marca grafica sao
   quatro formas em rotacao — duas barras e dois meios-circulos — que desenham
   a mesma ideia do produto: o processo girando de etapa em etapa.
   ═══════════════════════════════════════════════════════════════════════════ */

// width/height no próprio SVG: se o CSS ainda não chegou, a marca nasce do
// tamanho do cabeçalho em vez de ocupar a tela inteira. O CSS continua mandando.
export const A1_MARCA_SVG = `<svg viewBox="0 0 100 100" width="24" height="24" fill="none" aria-hidden="true">
<defs><linearGradient id="sbm" x1="10" y1="10" x2="90" y2="90" gradientUnits="userSpaceOnUse">
<stop offset="0%" stop-color="#3FB8A6"/><stop offset="100%" stop-color="#0E8C7F"/></linearGradient></defs>
<path d="M36.4 12.9 A22.66 22.66 0 0 0 36.4 58.2 Z" fill="url(#sbm)"/>
<rect x="41.4" y="12.7" width="45.3" height="22.8" rx="11.4" fill="#fff" opacity=".92"/>
<rect x="13.4" y="64.5" width="45.3" height="22.7" rx="11.3" fill="#fff" opacity=".92"/>
<path d="M63.9 41.8 A22.66 22.66 0 0 1 63.9 87.1 Z" fill="url(#sbm)"/></svg>`;

/* ═══════════════════════════════════════════════════════════════════════════
   4. MONTAR O CASCO
   a1MontarShell(alvo, opcoes)
     opcoes.ativo  — chave do modulo desta tela, ou 'geral' | 'config'
     opcoes.vista  — 'andamento' | 'listagem' | 'dashboard'
     opcoes.sub    — [[rotulo, href, ativo?, contagem?], ...] substitui a
                     sub-barra padrao (as vistas do modulo ativo)
     opcoes.acoes  — HTML de botoes extras a direita da sub-barra
   ═══════════════════════════════════════════════════════════════════════════ */

export let A1_SHELL = { tem: null, dash: null, montado: false };

export async function a1MontarShell(alvo, opcoes) {
  const o = opcoes || {};
  const user = A1.user || {};
  const slug = A1.slug || '';
  const ehParceiro = user.role === 'partner';
  let emSuporte = false;
  try {
    emSuporte = sessionStorage.getItem('a1_sa_mode') === '1';
  } catch {}
  const suporteEmContaSuspensa = emSuporte && user.status === 'suspended';
  const url = s => `/${a1Esc(slug)}/${s}`;

  a1ShellGarantirCSS();

  const tem = await a1ModulosDoCliente();

  const dash = await a1DashboardsDoCliente(tem);

  A1_SHELL.tem = tem;
  A1_SHELL.dash = dash;

  // ── As abas de modulo ──
  const abas = [];
  // "Geral" e a tela inicial: o retrato de todos os modulos de uma vez. Ela
  // aparece para quem pode ver o painel de PELO MENOS um modulo — quem nao pode
  // ver painel nenhum entra direto no quadro do modulo dele, e uma aba que so
  // abre uma tela vazia seria pior que aba nenhuma.
  if (a1PodeVerAlgumDashboard(user, dash)) {
    abas.push(`<a class="sb-mod${o.ativo === 'geral' ? ' ativo' : ''}" href="${url('geral')}">
      ${a1Svg('geral')}<span>Geral</span></a>`);
  }
  A1_MODULOS.forEach(m => {
    if (!tem[m.chave] || (m.soGestor && ehParceiro)) return;
    abas.push(`<a class="sb-mod${o.ativo === m.chave ? ' ativo' : ''}" href="${url(a1Esc(m.vistas[0][1]))}">
      ${a1Svg(m.icone)}<span>${a1Esc(m.rotulo)}</span></a>`);
  });
  if (!ehParceiro) {
    abas.push(`<a class="sb-mod${o.ativo === 'config' ? ' ativo' : ''}" href="${url('configuracoes')}"
      title="Configurações">${a1Svg('config')}<span>Configurações</span></a>`);
  }

  // ── A sub-barra: as vistas DENTRO do modulo ativo ──
  let sub = '';
  if (o.sub) {
    // Duas formas, porque ha dois tipos de vista no sistema: a que TROCA DE
    // PAGINA (href) e a que troca de aba dentro da mesma pagina (acao). Forcar
    // as duas a virarem link faria a segunda recarregar a tela inteira para
    // mostrar uma div que ja estava carregada. `acao` e o NOME de uma acao que a
    // tela registra (src/shared/ui/acoes.js); o botao leva a chave da vista em
    // data-vista.
    sub = o.sub
      .map(v => {
        const it = Array.isArray(v) ? { rot: v[0], href: v[1], ativo: v[2], n: v[3] } : v;
        const conta =
          it.n != null
            ? `<span class="sb-sub-conta" ${it.id ? `id="${a1Esc(it.id)}"` : ''}>${a1Esc(String(it.n))}</span>`
            : '';
        const marca = it.ativo ? ' ativo' : '';
        return it.acao
          ? `<button type="button" class="sb-sub-item${marca}" data-vista="${a1Esc(it.chave || it.rot)}"
             data-acao="${a1Esc(it.acao)}">${a1Esc(it.rot)}${conta}</button>`
          : `<a class="sb-sub-item${marca}" href="${a1Esc(it.href || '#')}">${a1Esc(it.rot)}${conta}</a>`;
      })
      .join('');
  } else {
    const mod = A1_MODULOS.find(m => m.chave === o.ativo);
    if (mod && tem[mod.chave]) {
      const vistaAtual = (o.vista || a1VistaDaURL()).toLowerCase();
      sub = mod.vistas
        .filter(([rot]) => rot !== 'Dashboard' || a1PodeVerDashboardModulo(user, mod.chave, dash))
        .map(
          ([rot, rota]) =>
            `<a class="sb-sub-item${vistaAtual === rot.toLowerCase() ? ' ativo' : ''}"
              href="${url(a1Esc(rota))}">${a1Esc(rot)}</a>`
        )
        .join('');
    }
  }

  alvo.innerHTML = `
    <a class="sb-pular" href="#conteudo">Ir para o conteúdo</a>
    <div class="sb-busca-faixa">
      <form class="sb-busca" role="search" data-acao-submit="a1BuscaSubmeter">
        ${a1Svg('lupa', 15)}
        <input id="sb-busca-campo" type="search" autocomplete="off" placeholder="Buscar tela, processo ou pessoa"
               aria-label="Buscar no sistema" data-acao-focus="a1PaletaAbrir">
        <kbd class="sb-atalho">Ctrl K</kbd>
      </form>
    </div>
    <header class="sb-cromo">
      <div class="sb-cromo-linha">
        <a class="sb-marca" href="${url('geral')}" aria-label="SIIMOB, ir para a visão geral">
          ${A1_MARCA_SVG}<span>SIIMOB</span></a>
        <nav class="sb-mods" aria-label="Módulos">${abas.join('')}</nav>
        <div class="sb-cromo-dir">
          ${suporteEmContaSuspensa ? '<span role="status" title="Acesso administrativo em conta suspensa" style="padding:.3rem .65rem;border:1px solid #F59E0B;border-radius:999px;background:#FEF3C7;color:#92400E;font-size:.7rem;font-weight:800;text-transform:uppercase;letter-spacing:.04em">Suspensa</span>' : ''}
          <button class="sb-icone" type="button" title="Minha agenda" data-pop="agenda"
            data-acao="a1AgendaAbrir">${a1Svg('calend', 17)}</button>
          <button class="sb-icone" type="button" title="Avisos" data-pop="avisos"
            data-acao="a1AvisosAbrir">
            ${a1Svg('sino', 17)}<span class="sb-icone-selo" id="sb-avisos-n" data-zero="1" hidden>0</span></button>

          <div class="sb-pessoa">
            <div class="sb-pessoa-txt">
              <div class="sb-pessoa-email">${a1Esc(a1RotuloPapel(user))}</div>
              <div class="sb-pessoa-nome">${a1Esc(user.name || '')}</div>
            </div>
            <button class="sb-avatar" type="button" id="sb-avatar" title="Minha conta"
              aria-haspopup="menu" aria-expanded="false"
              data-acao="a1MenuPessoa">${a1Esc(a1Iniciais(user.name))}</button>
          </div>
        </div>
      </div>
    </header>
    ${
      sub || o.acoes
        ? `<nav class="sb-sub" aria-label="Vistas">${sub}
      ${o.acoes ? `<span style="margin-left:auto;display:flex;align-items:center;gap:.4rem">${o.acoes}</span>` : ''}</nav>`
        : ''
    }
    <div class="sb-paleta" id="sb-paleta" hidden data-acao="a1PaletaFecharPeloFundo">
      <div class="sb-paleta-cx" role="dialog" aria-label="Buscar">
        <div class="sb-paleta-campo">${a1Svg('lupa', 17)}
          <input id="sb-paleta-campo" type="text" placeholder="Tela, nome ou CPF do cliente…" autocomplete="off"
                 data-acao-input="a1PaletaFiltrar" data-acao-keydown="a1PaletaTecla"></div>
        <div class="sb-paleta-lista" id="sb-paleta-lista"></div>
      </div>
    </div>`;

  A1_SHELL.montado = true;
  a1PaletaMontarIndice(tem, dash, user, slug);
  // O contador do sino sai do caminho da tela: se demorar ou falhar, o sistema
  // ja esta montado e utilizavel. Cabecalho que espera por um numero opcional
  // faz todo mundo esperar por ele.
  a1AvisosPrimeiraContagem();
  a1LembrarDoEmail(emSuporte);
  return tem;
}

// Quem não tem e-mail de recuperação é lembrado no máximo três vezes, a cada
// quinze dias (src/shared/auth/acesso-conta.js). A conta é feita aqui para não
// baixar aquele arquivo em toda tela.
function a1LembrarDoEmail(emSuporte) {
  if (emSuporte || !A1.token) return;
  const [n, em] = (localStorage.getItem(`a1_lembrete_email:${(A1.user || {}).id || ''}`) || '0|0')
    .split('|')
    .map(Number);
  if (n >= 3 || Date.now() - em < 15 * 864e5) return;
  setTimeout(() => {
    import('../auth/acesso-conta.js').then(m => m.lembrarDoEmail()).catch(() => {});
  }, 4000);
}

// O CSS do cabeçalho (src/styles/siimob.css) não é mais injetado aqui: ele entra
// pelo index.css de cada tela, no build, DEPOIS do CSS da tela. A injeção antiga
// punha uma segunda cópia no fim do <head>, que era o que fazia o cabeçalho
// ganhar da tela; a ordem do index.css reproduz isso sem a segunda cópia e sem o
// instante em que a tela aparecia sem estilo.
export function a1ShellGarantirCSS() {
  if (!document.getElementById('sb-fonte')) {
    const f = document.createElement('link');
    f.id = 'sb-fonte';
    f.rel = 'stylesheet';
    f.href =
      'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&display=swap';
    document.head.appendChild(f);
  }
}

// Marca qual vista da sub-barra esta ativa. Existe porque as telas que trocam
// de aba SEM recarregar tinham cada uma a sua linha para isso — e o dia em que
// uma esquecesse, a barra ficaria mostrando a aba errada em silencio.
export function a1ShellVista(chave) {
  document
    .querySelectorAll('.sb-sub-item[data-vista]')
    .forEach(el => el.classList.toggle('ativo', el.dataset.vista === chave));
}

// Trocar o nome no cabecalho depois que a pessoa edita o proprio perfil. Antes
// cada tela escrevia direto no #hdr-user dela; agora o nome mora num lugar so,
// e a inicial do avatar acompanha — que era o detalhe que ninguem lembrava de
// atualizar junto.
export function a1ShellNome(nome) {
  const el = document.querySelector('.sb-pessoa-nome');
  if (el) el.textContent = String(nome == null ? '' : nome);
  const av = document.querySelector('.sb-avatar');
  if (av) av.textContent = a1Iniciais(nome);
  const hav = document.querySelector('.sb-hero-av');
  if (hav) hav.textContent = a1Iniciais(nome);
}

export function a1ShellIr(destino) {
  const slug = A1.slug || '';
  if (destino === 'agenda') location.href = `/${slug}/repasse?tab=agenda`;
  if (destino === 'avisos') location.href = `/${slug}/configuracoes?cfg=avisos`;
}

// Qual vista a URL esta pedindo. E o caminho que manda, para o link do menu e o
// botao "voltar" do navegador continuarem valendo.
export function a1VistaDaURL() {
  const q = new URLSearchParams(location.search).get('vista');
  if (q === 'listagem' || q === 'andamento' || q === 'dashboard') return q;
  if (new URLSearchParams(location.search).get('tab') === 'dash') return 'dashboard';
  // /cliente/comercial/dashboard, /cliente/comercial/listagem e o endereço antigo
  // da listagem (/cliente/comercial-listagem).
  if (/\/dashboard\/?$/.test(location.pathname)) return 'dashboard';
  return /[-/]listagem\/?$/.test(location.pathname) ? 'listagem' : 'andamento';
}

/* ═══════════════════════════════════════════════════════════════════════════
   5. A PALETA DE COMANDOS (Ctrl+K)
   Uma lista so, montada da licenca e da permissao. O que a pessoa nao pode
   abrir nao entra no indice — paleta que oferece porta trancada e pior que
   paleta sem a porta.
   ═══════════════════════════════════════════════════════════════════════════ */

export let A1_PALETA = {
  itens: [],
  filtrados: [],
  marcado: 0,
  slug: '',
  processos: [],
  proc: { q: '', itens: [] }
};

// Processos que a paleta procura (nome do cliente ou CPF). Leads, Repasse e
// Registro moram em a1_cases; a busca vai ao banco (o RLS limita ao cliente)
// e abre o processo direto na tela do módulo, por ?abrir=<id>.
// Parceiro (corretor, analista, correspondente) não entra: a carteira dele é
// recortada na tela, e a paleta mostraria nomes que ele não pode ver.
const A1_PALETA_MODULOS = {
  crm: { rotulo: 'Leads', icone: 'lead', rota: 'crm' },
  repasse: { rotulo: 'Repasse', icone: 'repasse', rota: 'repasse/andamento' },
  registro: { rotulo: 'Registro', icone: 'registro', rota: 'registro' }
};

export function a1PaletaMontarIndice(tem, dash, user, slug) {
  const url = s => `/${slug}/${s}`;
  const itens = [];
  if (a1PodeVerAlgumDashboard(user, dash))
    itens.push({ g: 'Geral', r: 'Visão geral', h: url('geral'), i: 'geral' });
  A1_MODULOS.forEach(m => {
    if (!tem[m.chave]) return;
    m.vistas.forEach(([rot, rota]) => {
      if (rot === 'Dashboard' && !a1PodeVerDashboardModulo(user, m.chave, dash)) return;
      itens.push({ g: m.rotulo, r: `${m.rotulo} · ${rot}`, h: url(rota), i: m.icone });
    });
  });
  if (user.role !== 'partner') {
    itens.push({ g: 'Configurações', r: 'Configurações', h: url('configuracoes'), i: 'config' });
    itens.push({ g: 'Configurações', r: 'Editor de esteira', h: url('workflow'), i: 'fluxo' });
    itens.push({ g: 'Configurações', r: 'Importar dados', h: url('importar'), i: 'troca' });
  }
  itens.push({ g: 'Sessão', r: 'Sair do sistema', h: '#sair', i: 'sair' });
  A1_PALETA.itens = itens;
  A1_PALETA.slug = slug;
  A1_PALETA.processos = user.role === 'partner' ? [] : Object.keys(A1_PALETA_MODULOS).filter(m => tem[m]);
}

/** O que buscar nos processos: CPF (só dígitos e pontuação) ou palavras do nome. */
export function a1PaletaTermos(/** @type {string} */ bruto) {
  const s = String(bruto || '');
  const dig = s.replace(/\D/g, '');
  if (dig.length >= 4 && dig.length === s.replace(/[\s.\-/]/g, '').length) return { modo: 'cpf', dig };
  const palavras = a1Normal(s)
    .split(' ')
    .filter(w => w.length >= 2);
  if (palavras.join('').length < 3) return null;
  return { modo: 'nome', palavras };
}

// Acento no banco ("João", "Conceição"): a vogal, o c e o n viram curinga de
// uma letra no ilike, e quem decide de verdade é a conferência sem acento aqui.
// O curinga alarga a consulta; por isso o limite é folgado (300 linhas de cinco
// colunas, poucos KB) e o corte para 12 é feito aqui, depois de conferir.
const a1Curinga = (/** @type {string} */ w) => w.replace(/[aeioucn]/g, '_');

async function a1PaletaBuscarProcessos(/** @type {any} */ t) {
  const mods = A1_PALETA.processos;
  const filtro =
    t.modo === 'cpf'
      ? `client_cpf=ilike.${encodeURIComponent('*' + t.dig.split('').join('*') + '*')}`
      : 'and=' +
        encodeURIComponent('(' + t.palavras.map(w => `client_name.ilike.*${a1Curinga(w)}*`).join(',') + ')');
  let linhas = [];
  try {
    const r = await fetch(
      `${A1.rest('a1_cases')}?module_key=in.(${mods.join(',')})&archived=eq.false&${filtro}` +
        '&select=id,module_key,client_name,client_cpf,stage_name&order=updated_at.desc&limit=300',
      { headers: A1.headers() }
    );
    linhas = r.ok ? await r.json() : [];
  } catch {
    linhas = [];
  }
  if (!Array.isArray(linhas)) linhas = [];
  const confere = (/** @type {any} */ c) =>
    t.modo === 'cpf'
      ? String(c.client_cpf || '')
          .replace(/\D/g, '')
          .includes(t.dig)
      : t.palavras.every((/** @type {string} */ w) => a1Normal(c.client_name).includes(w));
  return linhas
    .filter(confere)
    .slice(0, 12)
    .map(c => {
      const m =
        A1_PALETA_MODULOS[/** @type {'crm'|'repasse'|'registro'} */ (c.module_key)] ||
        A1_PALETA_MODULOS.repasse;
      return {
        g: 'Processos',
        r: [c.client_name || 'Sem nome', m.rotulo, c.stage_name].filter(Boolean).join(' · '),
        h: `/${A1_PALETA.slug}/${m.rota}?abrir=${encodeURIComponent(c.id)}`,
        i: m.icone
      };
    });
}
let a1PaletaSeq = 0;
/** @type {any} */
let a1PaletaTimer = null;

export function a1PaletaAbrir() {
  const p = document.getElementById('sb-paleta');
  if (!p) return;
  p.hidden = false;
  const c = document.getElementById('sb-paleta-campo');
  if (c) {
    c.value = '';
    c.focus();
  }
  a1PaletaFiltrar();
  const b = document.getElementById('sb-busca-campo');
  if (b) b.blur();
}
export function a1PaletaFechar() {
  const p = document.getElementById('sb-paleta');
  if (p) p.hidden = true;
}
export function a1PaletaFiltrar() {
  const c = document.getElementById('sb-paleta-campo');
  const lista = document.getElementById('sb-paleta-lista');
  if (!lista) return;
  const bruto = (c && c.value) || '';
  const q = a1Normal(bruto);
  const telas = q
    ? A1_PALETA.itens.filter(x => a1Normal(x.r).includes(q) || a1Normal(x.g).includes(q))
    : A1_PALETA.itens.slice();
  // Processos: vai ao banco quando a digitação para; o resultado entra embaixo das telas.
  const termos = A1_PALETA.processos.length ? a1PaletaTermos(bruto) : null;
  const chave = termos ? q + '|' + bruto.replace(/\D/g, '') : '';
  const prontos = termos && A1_PALETA.proc.q === chave;
  const buscando = !!termos && !prontos;
  if (buscando) {
    clearTimeout(a1PaletaTimer);
    const seq = ++a1PaletaSeq;
    a1PaletaTimer = setTimeout(async () => {
      const itens = await a1PaletaBuscarProcessos(termos);
      if (seq !== a1PaletaSeq) return;
      A1_PALETA.proc = { q: chave, itens };
      a1PaletaFiltrar();
    }, 250);
  }
  A1_PALETA.filtrados = telas.concat(prontos ? A1_PALETA.proc.itens : []);
  A1_PALETA.marcado = 0;
  if (!A1_PALETA.filtrados.length) {
    lista.innerHTML = buscando
      ? '<div class="sb-vazio"><p>Buscando processos…</p></div>'
      : termos
        ? '<div class="sb-vazio"><p>Nenhuma tela nem processo com esse nome ou CPF.</p></div>'
        : `<div class="sb-vazio"><p>Nada com esse nome. Tente o nome do módulo — Leads, Repasse, Registro${
            A1_PALETA.processos.length ? ' — ou o nome ou CPF do cliente' : ''
          }.</p></div>`;
    return;
  }
  let grupo = '',
    out = '';
  A1_PALETA.filtrados.forEach((x, i) => {
    if (x.g !== grupo) {
      grupo = x.g;
      out += `<div class="sb-paleta-grupo">${a1Esc(grupo)}</div>`;
    }
    out += `<a class="sb-paleta-item${i === 0 ? ' marcado' : ''}" data-i="${i}" href="${a1Esc(x.h)}"
      data-acao="a1PaletaAbrirItem">${a1Svg(x.i, 15)}<span>${a1Esc(x.r)}</span></a>`;
  });
  if (buscando) out += '<div class="sb-paleta-grupo">Buscando processos…</div>';
  lista.innerHTML = out;
}
export function a1PaletaAbrirItem(i, ev) {
  const x = A1_PALETA.filtrados[i];
  if (!x) return false;
  if (x.h === '#sair') {
    if (ev) ev.preventDefault();
    a1Logout();
    return false;
  }
  return true;
}
export function a1PaletaTecla(ev) {
  if (ev.key === 'Escape') {
    a1PaletaFechar();
    return;
  }
  const n = A1_PALETA.filtrados.length;
  if (!n) return;
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    A1_PALETA.marcado = (A1_PALETA.marcado + (ev.key === 'ArrowDown' ? 1 : n - 1)) % n;
    const lista = document.getElementById('sb-paleta-lista');
    [...lista.querySelectorAll('.sb-paleta-item')].forEach((el, i) =>
      el.classList.toggle('marcado', i === A1_PALETA.marcado)
    );
    const el = lista.querySelector('.sb-paleta-item.marcado');
    if (el) el.scrollIntoView({ block: 'nearest' });
  }
  if (ev.key === 'Enter') {
    ev.preventDefault();
    const x = A1_PALETA.filtrados[A1_PALETA.marcado];
    if (!x) return;
    if (x.h === '#sair') a1Logout();
    else location.href = x.h;
  }
}
// Acento nao pode atrapalhar a busca: quem digita "pre analise" tem de achar
// "Pré-análise". Normalizar na entrada e na comparacao, nos dois lados.
export function a1Normal(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
export function a1BuscaSubmeter(ev) {
  ev.preventDefault();
  a1PaletaAbrir();
  const b = document.getElementById('sb-busca-campo');
  const c = document.getElementById('sb-paleta-campo');
  if (b && c && b.value) {
    c.value = b.value;
    a1PaletaFiltrar();
  }
  return false;
}
document.addEventListener('keydown', ev => {
  if ((ev.ctrlKey || ev.metaKey) && (ev.key === 'k' || ev.key === 'K')) {
    ev.preventDefault();
    const p = document.getElementById('sb-paleta');
    if (p) (p.hidden ? a1PaletaAbrir : a1PaletaFechar)();
  }
  if (ev.key === 'Escape') a1PaletaFechar();
});

/* ═══════════════════════════════════════════════════════════════════════════
   6. O CARTAO DE SAUDACAO
   a1Hero(alvo, {hoje:[{n, rotulo, tom}]})
   O ceu muda com a hora e as estrelas saem do apelido do cliente: cada empresa
   tem o SEU ceu, e sempre o mesmo. Nao ha animacao — ceu que pisca em tela de
   trabalho vira ruido, e gasta bateria de quem passa oito horas aqui.
   ═══════════════════════════════════════════════════════════════════════════ */

// Sorteio com semente. Math.random daria um ceu diferente a cada F5, e o que
// muda sozinho o olho le como defeito.
export function a1Semente(txt) {
  let h = 2166136261;
  for (let i = 0; i < String(txt).length; i++) {
    h ^= String(txt).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
export function a1Sorteio(semente) {
  let a = semente >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const A1_CEUS = {
  // [de cima, para baixo, cor da estrela, quantas]
  madrugada: ['#061726', '#0C3A46', '#CFE8F0', 46],
  manha: ['#1B6E7E', '#4FA9A0', '#FFFFFF', 0],
  tarde: ['#0E6A6E', '#1E8C7C', '#FFFFFF', 0],
  entardecer: ['#123E52', '#B06A3C', '#FFE6C2', 10],
  noite: ['#04202C', '#0B5049', '#DCEFEA', 38]
};
export function a1FaseDoDia(h) {
  if (h < 5) return 'madrugada';
  if (h < 11) return 'manha';
  if (h < 17) return 'tarde';
  if (h < 19) return 'entardecer';
  return 'noite';
}
export function a1Saudacao(h) {
  if (h < 5) return ['Boa madrugada', 'lua'];
  if (h < 12) return ['Bom dia', 'sol'];
  if (h < 18) return ['Boa tarde', 'sol'];
  return ['Boa noite', 'lua'];
}

export function a1Hero(alvo, opcoes) {
  const o = opcoes || {};
  const user = A1.user || {};
  const agora = new Date();
  const [saud, icone] = a1Saudacao(agora.getHours());
  const primeiro =
    String(user.name || '')
      .trim()
      .split(/\s+/)[0] || 'Olá';
  // O nome da empresa e gravado no login em a1_user.tenant_name. O login de
  // parceiro pode nao trazer — e ai vale o apelido do cliente, que sempre ha.
  const empresa = o.empresa || user.tenant_name || (A1.slug || '').toUpperCase();

  const hoje = (o.hoje || [])
    .filter(x => x && x.n)
    .map(x => `<span class="${a1Esc(x.tom || '')}"><b>${a1Esc(String(x.n))}</b> ${a1Esc(x.rotulo)}</span>`)
    .join('');

  alvo.innerHTML = `
    <section class="sb-hero" id="sb-hero">
      <canvas class="sb-ceu" id="sb-ceu" aria-hidden="true"></canvas>
      <div class="sb-hero-esq">
        <div class="sb-hero-av">${a1Esc(a1Iniciais(user.name))}</div>
        <div style="min-width:0">
          <div class="sb-hero-saud">${a1Svg(icone, 14)}<span>${a1Esc(saud)}</span></div>
          <h1 class="sb-hero-nome">${a1Esc(primeiro)}</h1>
          ${empresa ? `<span class="sb-hero-emp">${a1Esc(empresa)}</span>` : ''}
        </div>
      </div>
      <div class="sb-hero-dir">
        <div class="sb-relogio" id="sb-relogio">${a1Hora(agora)}</div>
        <div class="sb-hero-data">${a1Esc(a1DataLonga(agora))}</div>
        ${hoje ? `<div class="sb-hero-hoje">${hoje}</div>` : ''}
      </div>
    </section>`;

  a1DesenharCeu();
  a1RelogioLigar();
  // O céu acompanha o tamanho do CARTÃO, não da janela. O cartão muda de altura
  // sem a janela mudar (a fonte da web chega depois do primeiro desenho, a linha
  // do dia aparece), e o canvas desenhado no tamanho antigo ficava esticado.
  // Era isso que reprovava "o céu do cliente é sempre o mesmo" só na CI, onde as
  // fontes do Google carregam de verdade.
  const cartao = document.getElementById('sb-hero');
  if (window.ResizeObserver && cartao) {
    a1Hero._obs = a1Hero._obs || new ResizeObserver(() => a1DesenharCeu());
    a1Hero._obs.disconnect();
    a1Hero._obs.observe(cartao);
  } else if (!a1Hero._resize) {
    a1Hero._resize = true;
    window.addEventListener('resize', () => a1DesenharCeu(), { passive: true });
  }
}

export function a1Hora(d) {
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
export const A1_DIAS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado'
];
export const A1_MESES = [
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
export function a1DataLonga(d) {
  return `${A1_DIAS[d.getDay()]}, ${d.getDate()} de ${A1_MESES[d.getMonth()]} de ${d.getFullYear()}`;
}
// O relogio acerta no virar do minuto, nao de segundo em segundo: o numero so
// muda de minuto em minuto, e acordar o navegador 60 vezes por minuto para
// redesenhar o mesmo texto e gasto puro.
export function a1RelogioLigar() {
  if (a1RelogioLigar._t) clearTimeout(a1RelogioLigar._t);
  const passo = () => {
    const el = document.getElementById('sb-relogio');
    if (!el) return;
    const d = new Date();
    el.textContent = a1Hora(d);
    a1RelogioLigar._t = setTimeout(passo, (60 - d.getSeconds()) * 1000 + 200);
  };
  const d = new Date();
  a1RelogioLigar._t = setTimeout(passo, (60 - d.getSeconds()) * 1000 + 200);
}

export function a1DesenharCeu() {
  const c = document.getElementById('sb-ceu');
  const hero = document.getElementById('sb-hero');
  if (!c || !hero) return;
  const L = hero.clientWidth,
    A = hero.clientHeight;
  if (!L || !A) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  c.width = L * dpr;
  c.height = A * dpr;
  const g = c.getContext('2d');
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);

  const fase = a1FaseDoDia(new Date().getHours());
  const [cima, baixo, corEstrela, nEstrelas] = A1_CEUS[fase];

  const grad = g.createLinearGradient(0, 0, L * 0.75, A);
  grad.addColorStop(0, cima);
  grad.addColorStop(1, baixo);
  g.fillStyle = grad;
  g.fillRect(0, 0, L, A);

  // Um claro difuso no canto direito, atras do relogio: da profundidade sem
  // desenhar nada que precise de explicacao.
  const halo = g.createRadialGradient(L * 0.84, A * 0.28, 0, L * 0.84, A * 0.28, A * 1.5);
  halo.addColorStop(0, 'rgba(255,255,255,.10)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = halo;
  g.fillRect(0, 0, L, A);

  if (!nEstrelas) return;
  const rnd = a1Sorteio(a1Semente((A1.slug || 'siimob') + '|' + fase));
  for (let i = 0; i < nEstrelas; i++) {
    const x = rnd() * L,
      y = rnd() * A * 0.88,
      r = rnd() * 1.1 + 0.35;
    g.globalAlpha = 0.22 + rnd() * 0.55;
    g.fillStyle = corEstrela;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  // Uma estrela maior, com brilho de quatro pontas. E o unico ornamento da
  // tela inteira, e por isso ele pode existir.
  const bx = L * (0.26 + rnd() * 0.34),
    by = A * (0.16 + rnd() * 0.3);
  g.globalAlpha = 1;
  g.fillStyle = corEstrela;
  g.beginPath();
  g.arc(bx, by, 1.5, 0, Math.PI * 2);
  g.fill();
  g.globalAlpha = 0.5;
  g.strokeStyle = corEstrela;
  g.lineWidth = 0.8;
  g.beginPath();
  g.moveTo(bx - 6, by);
  g.lineTo(bx + 6, by);
  g.moveTo(bx, by - 6);
  g.lineTo(bx, by + 6);
  g.stroke();
  g.globalAlpha = 1;
}

/* ═══════════════════════════════════════════════════════════════════════════
   7. INDICADORES E CARTOES — para as telas nao reinventarem o mesmo HTML
   ═══════════════════════════════════════════════════════════════════════════ */

// tom: 'marca' (padrao) | 'atento' | 'atraso' | 'info' | 'neutro'
export function a1Kpi(k) {
  const corpo = `<div class="sb-kpi-valor">${a1Esc(String(k.valor))}</div>
    <div class="sb-kpi-rot">${a1Esc(k.rotulo)}</div>
    ${k.sub ? `<div class="sb-kpi-sub">${a1Esc(k.sub)}</div>` : ''}`;
  const attrs = `class="sb-kpi" data-tom="${a1Esc(k.tom || 'marca')}"${k.titulo ? ` title="${a1Esc(k.titulo)}"` : ''}`;
  return k.href ? `<a ${attrs} href="${a1Esc(k.href)}">${corpo}</a>` : `<div ${attrs}>${corpo}</div>`;
}
export function a1Kpis(lista) {
  return `<div class="sb-kpis">${lista.map(a1Kpi).join('')}</div>`;
}
export function a1Card(o) {
  return `<section class="sb-card">
    <div class="sb-card-cab">
      <div><div class="sb-card-tit">${a1Esc(o.titulo)}</div>
      ${o.sub ? `<div class="sb-card-sub">${a1Esc(o.sub)}</div>` : ''}</div>
      ${o.acao ? `<div class="sb-card-acao">${o.acao}</div>` : ''}
    </div>
    <div class="sb-card-corpo${o.justo ? ' justo' : ''}">${o.corpo || ''}</div>
  </section>`;
}
export function a1Vazio(texto) {
  return `<div class="sb-vazio">${a1Svg('fluxo', 26)}<p>${a1Esc(texto)}</p></div>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   8. OS TRES PAINEIS DO CABECALHO — agenda, avisos e a conta

   POR QUE ESTAO AQUI, E NAO EM CADA TELA
   Sao do CASCO, nao do modulo. A agenda de uma pessoa e a mesma esteja ela no
   Repasse ou no Registro; o aviso de avaliacao vencendo nao muda de texto
   conforme a aba aberta. Cada tela tendo a sua copia foi o que produziu seis
   cabecalhos diferentes — e este arquivo existe para isso nao se repetir.

   O QUE ELES LEEM
   Nada que nao seja da pessoa: as consultas passam pelo RLS como qualquer
   outra, entao o corretor ve a agenda DELE. O recorte e sempre estreito — o
   mes na tela, os proximos 14 dias, os 20 mais recentes — porque painel de
   cabecalho que baixa colecao inteira trava o sistema em TODA tela, e nao so
   numa.
   ═══════════════════════════════════════════════════════════════════════════ */

export const A1_POP = {
  aberto: null,
  agenda: { mes: null, ano: null, dia: null, itens: null },
  avisos: null
};

export function a1PopFechar() {
  document.querySelectorAll('.sb-pop').forEach(el => el.remove());
  const av = document.getElementById('sb-avatar');
  if (av) av.setAttribute('aria-expanded', 'false');
  A1_POP.aberto = null;
}

// Ancora o painel embaixo do botao que o chamou, e nunca para fora da tela: o
// ultimo icone da direita abriria um painel metade fora do monitor.
export function a1PopAbrir(nome, botao, largura, html) {
  const jaEstava = A1_POP.aberto === nome;
  a1PopFechar();
  if (jaEstava) return null;
  const el = document.createElement('div');
  el.className = 'sb-pop';
  el.id = 'sb-pop';
  el.innerHTML = html;
  document.body.appendChild(el);
  const r = botao.getBoundingClientRect();
  const L = Math.min(largura, window.innerWidth - 16);
  let esq = r.right - L;
  if (esq < 8) esq = 8;
  if (esq + L > window.innerWidth - 8) esq = window.innerWidth - 8 - L;
  el.style.width = L + 'px';
  el.style.left = esq + 'px';
  el.style.top = r.bottom + 8 + 'px';
  A1_POP.aberto = nome;
  return el;
}

document.addEventListener('click', ev => {
  if (!A1_POP.aberto) return;
  if (ev.target.closest('.sb-pop') || ev.target.closest('[data-pop]')) return;
  a1PopFechar();
});
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') a1PopFechar();
});
window.addEventListener('resize', () => a1PopFechar(), { passive: true });

/* ── A conta ───────────────────────────────────────────────────────────────
   O avatar encerrava a sessao com um clique. Um clique sem confirmacao, no
   canto onde todo sistema poe o perfil — quem ia ver o proprio cadastro caia
   na tela de login. Agora abre menu, e sair e o ultimo item.                */

export function a1MenuPessoa(ev, bt) {
  ev.preventDefault();
  ev.stopPropagation();
  const user = A1.user || {};
  const slug = A1.slug || '';
  // openProfile() e das telas do Repasse. Onde ela nao existe, o cadastro da
  // pessoa mora em Configuracoes — e o parceiro, que nao entra la, edita o
  // proprio perfil pela mesma funcao quando ela existir.
  const temPerfil = typeof openProfile === 'function';
  const el = a1PopAbrir(
    'pessoa',
    bt,
    262,
    `
    <div class="sb-menu-cab">
      <div class="sb-menu-av">${a1Esc(a1Iniciais(user.name))}</div>
      <div style="min-width:0">
        <div class="sb-menu-nome">${a1Esc(user.name || '')}</div>
        <div class="sb-menu-papel">${a1Esc(a1RotuloPapel(user))}${
          user.tenant_name ? ' · ' + a1Esc(user.tenant_name) : ''
        }</div>
      </div>
    </div>
    ${
      temPerfil
        ? `<button class="sb-menu-item" type="button" data-acao="a1MeuCadastro">
           ${a1Svg('pessoa', 15)} Meu cadastro</button>`
        : `<a class="sb-menu-item" href="/${a1Esc(slug)}/repasse?perfil=1">
           ${a1Svg('pessoa', 15)} Meu cadastro</a>`
    }
    <button class="sb-menu-item" type="button" data-acao="a1Seguranca">
      ${a1Svg('escudo', 15)} Segurança da conta</button>
    <button class="sb-menu-item" type="button" data-acao="a1BuscarNoSistema">
      ${a1Svg('lupa', 15)} Buscar no sistema <small style="margin-left:auto;color:var(--sb-tinta3);font-family:var(--sb-mono);font-size:.68rem">Ctrl K</small></button>
    ${
      user.role !== 'partner'
        ? `<a class="sb-menu-item" href="/${a1Esc(slug)}/configuracoes">${a1Svg('config', 15)} Configurações</a>`
        : ''
    }
    <button class="sb-menu-item saida" type="button" data-acao="a1Logout">
      ${a1Svg('sair', 15)} Sair do sistema</button>`
  );
  if (el) bt.setAttribute('aria-expanded', 'true');
}

/* 
  SUBSTITUA NO modulo-shell.js TODO O BLOCO DA AGENDA,
  começando em:

  /* ── A agenda ──

  e terminando ANTES de:

  /* ── Os avisos ──
*/

/* ── A agenda ──────────────────────────────────────────────────────────────
   Mês na tela, eventos do dia escolhido.

   Tipos:
   - compromisso
   - tarefa
   - avaliacao
   - entrevista

   Todos os dias do calendário são clicáveis.
   Depois de criar/alterar/excluir um evento, a tela Geral é avisada
   imediatamente pelo evento "siimob:agenda-atualizada".
   ═══════════════════════════════════════════════════════════════════════════ */

export async function a1AgendaCarregar(ano, mes) {
  const pad = n => String(n).padStart(2, '0');

  const de = `${ano}-${pad(mes + 1)}-01`;
  const ate = `${ano}-${pad(mes + 1)}-${pad(new Date(ano, mes + 1, 0).getDate())}`;

  const h = {
    headers: A1.headers()
  };

  const base = `${A1.rest('a1_cases')}?module_key=eq.repasse&archived=eq.false`;

  const [venc, ent, meus] = await Promise.all([
    /* Vencimentos de avaliação já existentes no Repasse */
    fetch(
      `${base}` +
        `&evaluation_expiry=gte.${de}` +
        `&evaluation_expiry=lte.${ate}` +
        `&select=id,client_name,evaluation_expiry,stage_name` +
        `&order=evaluation_expiry.asc` +
        `&limit=300`,
      h
    )
      .then(r => (r.ok ? r.json() : []))
      .catch(() => []),

    /* Entrevistas já existentes no Repasse */
    fetch(
      `${base}` +
        `&payload->>agendamento_data=gte.${de}` +
        `&payload->>agendamento_data=lte.${ate}T23:59:59` +
        `&select=id,client_name,stage_name,payload->>agendamento_data` +
        `&order=created_at.desc` +
        `&limit=300`,
      h
    )
      .then(r => (r.ok ? r.json() : []))
      .catch(() => []),

    /* Eventos criados pela agenda */
    fetch(
      `${A1.rest('a1_agenda')}` +
        `?data=gte.${de}` +
        `&data=lte.${ate}` +
        `&select=id,tipo,titulo,descricao,local,data,hora_inicio,hora_fim,caso_id,concluido_em` +
        `&order=data.asc` +
        `&limit=400`,
      h
    )
      .then(r => (r.ok ? r.json() : []))
      .catch(() => [])
  ]);

  const itens = [];

  /* ─────────────────────────────────────────────────────────────
     AVALIAÇÕES DO REPASSE
     ───────────────────────────────────────────────────────────── */

  (Array.isArray(venc) ? venc : []).forEach(c => {
    const data = String(c.evaluation_expiry || '');

    if (data.length < 10) return;

    itens.push({
      dia: data.slice(8, 10),

      tipo: 'avaliacao',

      titulo: c.client_name || 'Sem nome',

      sub: 'Vencimento da avaliação',

      etapa: c.stage_name || '',

      id: c.id,

      hora: '',

      origem: 'repasse'
    });
  });

  /* ─────────────────────────────────────────────────────────────
     ENTREVISTAS DO REPASSE
     ───────────────────────────────────────────────────────────── */

  (Array.isArray(ent) ? ent : []).forEach(c => {
    const d = String(c.agendamento_data || '');

    if (d.length < 10) return;

    itens.push({
      dia: d.slice(8, 10),

      tipo: 'entrevista',

      titulo: c.client_name || 'Sem nome',

      sub: 'Entrevista agendada',

      etapa: c.stage_name || '',

      id: c.id,

      hora: d.slice(11, 16),

      origem: 'repasse'
    });
  });

  /* ─────────────────────────────────────────────────────────────
     EVENTOS CRIADOS MANUALMENTE
     ───────────────────────────────────────────────────────────── */

  (Array.isArray(meus) ? meus : []).forEach(a => {
    const d = String(a.data || '');

    if (d.length < 10) return;

    const tipo = a1AgendaTipoReal(a.tipo);

    itens.push({
      dia: d.slice(8, 10),

      tipo,

      titulo: a.titulo || 'Sem título',

      sub: [a1AgendaRotuloTipo(tipo), a.local, a.descricao].filter(Boolean).join(' · '),

      etapa: '',

      id: a.id,

      agendaId: a.id,

      casoId: a.caso_id || null,

      feito: !!a.concluido_em,

      hora: a.hora_inicio ? String(a.hora_inicio).slice(0, 5) : '',

      origem: 'agenda'
    });
  });

  return itens;
}

/* ═══════════════════════════════════════════════════════════════
   TIPOS DA AGENDA
   ═══════════════════════════════════════════════════════════════ */

export const A1_AGENDA_CORES = {
  compromisso: 'var(--sb-mar)',

  tarefa: 'var(--sb-ametista)',

  avaliacao: 'var(--sb-acafrao)',

  entrevista: 'var(--sb-ardosia)',

  // A visita agendada pelo funil de Leads (selo Agendamento).
  visita: 'var(--sb-petroleo)'
};

/*
  Corrige também os nomes antigos.

  "meu" não pode virar avaliação.
  "meu" = compromisso.
*/

export function a1AgendaTipoReal(tipo) {
  const t = String(tipo || '')
    .trim()
    .toLowerCase();

  if (t === 'venc') {
    return 'avaliacao';
  }

  if (t === 'avaliação') {
    return 'avaliacao';
  }

  if (t === 'ent') {
    return 'entrevista';
  }

  if (t === 'meu') {
    return 'compromisso';
  }

  if (['compromisso', 'tarefa', 'avaliacao', 'entrevista', 'visita'].includes(t)) {
    return t;
  }

  return 'compromisso';
}

export function a1AgendaRotuloTipo(tipo) {
  const real = a1AgendaTipoReal(tipo);

  return (
    {
      compromisso: 'Compromisso',

      tarefa: 'Tarefa',

      avaliacao: 'Avaliação',

      entrevista: 'Entrevista',

      visita: 'Visita'
    }[real] || 'Compromisso'
  );
}

export function a1CorDoTipo(tipo) {
  const real = a1AgendaTipoReal(tipo);

  return A1_AGENDA_CORES[real] || 'var(--sb-linha-forte)';
}

/* ═══════════════════════════════════════════════════════════════
   NOVO EVENTO
   ═══════════════════════════════════════════════════════════════ */

export function a1AgendaGarantirAjustesCSS() {
  if (document.getElementById('sb-agenda-ajustes-css')) return;

  const style = document.createElement('style');
  style.id = 'sb-agenda-ajustes-css';

  style.textContent = `
    /* formulário nunca ultrapassa o popup */
    .sb-ag-form{
      width:100%;
      max-width:100%;
      overflow:hidden;
    }

    /* quatro tipos sem sair do container */
    .sb-ag-tipo{
      display:grid !important;
      grid-template-columns:repeat(2,minmax(0,1fr)) !important;
      gap:.4rem !important;
      width:100% !important;
      max-width:100% !important;
      overflow:visible !important;
    }

    .sb-ag-tipo button{
      width:100% !important;
      min-width:0 !important;
      max-width:100% !important;
      margin:0 !important;
      padding:.55rem .35rem !important;
      white-space:nowrap !important;
      font-size:.76rem !important;
    }

    .sb-ag-linha > div{
      min-width:0;
    }

    .sb-ag-campo{
      width:100%;
      max-width:100%;
    }
  `;

  document.head.appendChild(style);
}

export function a1AgendaNovo() {
  const alvo = document.getElementById('sb-agenda-corpo');

  if (!alvo) return;

  const { ano, mes, dia } = A1_POP.agenda;

  const pad = n => String(n).padStart(2, '0');

  const dataSel = `${ano}-${pad(mes + 1)}-${pad(dia || 1)}`;

  alvo.innerHTML = `

    <form
      class="sb-ag-form"
      data-acao-submit="a1AgendaGravar"
    >

      <div
        class="sb-ag-tipo"
        role="group"
        aria-label="Tipo"
      >

        <button
          type="button"
          class="on"
          data-tipo="compromisso"
          data-acao="a1AgendaTipo"
        >
          Compromisso
        </button>

        <button
          type="button"
          data-tipo="tarefa"
          data-acao="a1AgendaTipo"
        >
          Tarefa
        </button>

        <button
          type="button"
          data-tipo="avaliacao"
          data-acao="a1AgendaTipo"
        >
          Avaliação
        </button>

        <button
          type="button"
          data-tipo="entrevista"
          data-acao="a1AgendaTipo"
        >
          Entrevista
        </button>

      </div>

      <label class="sb-ag-rot">
        Título
      </label>

      <input
        id="ag-titulo"
        class="sb-ag-campo"
        required
        maxlength="120"
        placeholder="Visita ao cliente, ligar para o banco…"
      >

      <div class="sb-ag-linha">

        <div style="flex:1.2">

          <label class="sb-ag-rot">
            Data
          </label>

          <input
            id="ag-data"
            class="sb-ag-campo"
            type="date"
            required
            value="${dataSel}"
          >

        </div>

        <div
          style="flex:1"
          id="ag-hora-wrap"
        >

          <label class="sb-ag-rot">
            Hora
          </label>

          <input
            id="ag-hora"
            class="sb-ag-campo"
            type="time"
          >

        </div>

      </div>

      <label class="sb-ag-rot">

        Local

        <span
          style="
            font-weight:400;
            color:var(--sb-tinta3)
          "
        >
          (opcional)
        </span>

      </label>

      <input
        id="ag-local"
        class="sb-ag-campo"
        maxlength="120"
      >

      <label class="sb-ag-rot">

        Observação

        <span
          style="
            font-weight:400;
            color:var(--sb-tinta3)
          "
        >
          (opcional)
        </span>

      </label>

      <textarea
        id="ag-obs"
        class="sb-ag-campo"
        rows="2"
        maxlength="400"
      ></textarea>

      <div
        class="sb-ag-erro"
        id="ag-erro"
        hidden
      ></div>

      <div class="sb-ag-pe">

        <button
          type="button"
          class="sb-btn sb-btn-p"
          data-acao="a1AgendaDesenhar"
        >
          Cancelar
        </button>

        <button
          type="submit"
          class="sb-btn sb-btn-forte sb-btn-p"
          id="ag-salvar"
        >
          Marcar
        </button>

      </div>

    </form>
  `;

  const titulo = document.getElementById('ag-titulo');

  if (titulo) {
    titulo.focus();
  }
}

/* ═══════════════════════════════════════════════════════════════
   TROCAR TIPO
   ═══════════════════════════════════════════════════════════════ */

export function a1AgendaTipo(bt) {
  document.querySelectorAll('.sb-ag-tipo button').forEach(b => {
    b.classList.toggle('on', b === bt);
  });

  const wrap = document.getElementById('ag-hora-wrap');

  const campoHora = document.getElementById('ag-hora');

  const ehTarefa = bt.dataset.tipo === 'tarefa';

  /*
    Tarefa não precisa de horário.

    Compromisso, Avaliação e Entrevista
    podem ter horário.
  */

  if (wrap) {
    wrap.style.visibility = ehTarefa ? 'hidden' : '';
  }

  if (ehTarefa && campoHora) {
    campoHora.value = '';
  }
}

/* ═══════════════════════════════════════════════════════════════
   SALVAR EVENTO
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaGravar(ev) {
  ev.preventDefault();

  const erro = document.getElementById('ag-erro');

  const bt = document.getElementById('ag-salvar');

  const marcado = document.querySelector('.sb-ag-tipo button.on');

  const tipo = marcado ? marcado.dataset.tipo : 'compromisso';

  const titulo = (document.getElementById('ag-titulo').value || '').trim();

  const data = document.getElementById('ag-data').value;

  if (!titulo || !data) {
    return false;
  }

  const user = A1.user || {};

  const campoHora = document.getElementById('ag-hora');

  const hora = campoHora ? campoHora.value || null : null;

  const corpo = {
    tenant_id: user.tenant_id,

    dono: user.id,

    tipo,

    titulo,

    data,

    hora_inicio: tipo === 'tarefa' ? null : hora,

    local: (document.getElementById('ag-local').value || '').trim() || null,

    descricao: (document.getElementById('ag-obs').value || '').trim() || null
  };

  bt.disabled = true;

  bt.textContent = 'Marcando…';

  try {
    const r = await fetch(
      A1.rest('a1_agenda'),

      {
        method: 'POST',

        headers: A1.headers(),

        body: JSON.stringify(corpo)
      }
    );

    if (!r.ok) {
      const txt = await r.text().catch(() => '');

      erro.hidden = false;

      erro.textContent =
        /a1_agenda/.test(txt) && /does not exist|relation/.test(txt)
          ? 'A agenda ainda não foi criada no banco deste cliente.'
          : 'Não foi possível marcar: ' + txt.slice(0, 160);

      bt.disabled = false;

      bt.textContent = 'Marcar';

      return false;
    }

    /*
      Seleciona automaticamente a data
      do evento que acabou de ser criado.
    */

    A1_POP.agenda.dia = Number(String(data).slice(8, 10));

    const a = Number(data.slice(0, 4));

    const m = Number(data.slice(5, 7)) - 1;

    /*
      Se o usuário escolheu uma data
      de outro mês no campo de data,
      o calendário muda para esse mês.
    */

    if (a !== A1_POP.agenda.ano || m !== A1_POP.agenda.mes) {
      A1_POP.agenda.ano = a;

      A1_POP.agenda.mes = m;
    }

    /*
      Força nova consulta ao banco.
    */

    A1_POP.agenda.itens = null;

    /*
      Redesenha imediatamente o popup.
    */

    await a1AgendaDesenhar();

    /*
      AVISA A TELA GERAL.

      Assim o calendário maior atualiza
      instantaneamente sem precisar dar F5.
    */

    window.dispatchEvent(
      new CustomEvent(
        'siimob:agenda-atualizada',

        {
          detail: {
            tipo,
            data
          }
        }
      )
    );
  } catch (e) {
    erro.hidden = false;

    erro.textContent = 'Não foi possível marcar: ' + String(e.message || e).slice(0, 140);

    bt.disabled = false;

    bt.textContent = 'Marcar';
  }

  return false;
}

/* ═══════════════════════════════════════════════════════════════
   CONCLUIR / REABRIR
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaConcluir(id, feito) {
  try {
    await fetch(
      `${A1.rest('a1_agenda')}?id=eq.${encodeURIComponent(id)}`,

      {
        method: 'PATCH',

        headers: A1.headers(),

        body: JSON.stringify({
          concluido_em: feito ? null : new Date().toISOString()
        })
      }
    );

    A1_POP.agenda.itens = null;

    await a1AgendaDesenhar();

    window.dispatchEvent(new CustomEvent('siimob:agenda-atualizada'));
  } catch {
    /* mantém o estado do banco */
  }
}

/* ═══════════════════════════════════════════════════════════════
   EXCLUIR
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaExcluir(id) {
  if (!confirm('Excluir este item da sua agenda?')) {
    return;
  }

  try {
    await fetch(
      `${A1.rest('a1_agenda')}?id=eq.${encodeURIComponent(id)}`,

      {
        method: 'DELETE',

        headers: A1.headers()
      }
    );

    A1_POP.agenda.itens = null;

    await a1AgendaDesenhar();

    window.dispatchEvent(new CustomEvent('siimob:agenda-atualizada'));
  } catch {
    /* mantém o estado do banco */
  }
}

/* ═══════════════════════════════════════════════════════════════
   ABRIR POPUP
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaAbrir(ev, bt) {
  ev.preventDefault();
  ev.stopPropagation();

  a1AgendaGarantirAjustesCSS();

  const hoje = new Date();

  if (A1_POP.agenda.mes == null) {
    A1_POP.agenda.mes = hoje.getMonth();
    A1_POP.agenda.ano = hoje.getFullYear();
    A1_POP.agenda.dia = hoje.getDate();
  }

  const el = a1PopAbrir(
    'agenda',
    bt,
    330,
    `
    <div class="sb-pop-cab">
      ${a1Svg('calend', 16)}

      <div>
        <div class="sb-pop-tit">Minha agenda</div>
        <div class="sb-pop-sub">
          Compromissos, tarefas, avaliações e entrevistas
        </div>
      </div>

      <button
        class="sb-pop-x"
        type="button"
        data-acao="a1PopFechar"
        aria-label="Fechar"
      >×</button>
    </div>

    <div class="sb-pop-corpo" id="sb-agenda-corpo">
      <div class="sb-vazio">
        <p>Carregando…</p>
      </div>
    </div>

    <div class="sb-pop-pe">
      <button
        class="sb-btn sb-btn-forte sb-btn-p"
        type="button"
        data-acao="a1AgendaNovo"
      >
        + Marcar
      </button>

      <a
        class="sb-btn sb-btn-p"
        style="margin-left:auto"
        href="/${a1Esc(A1.slug || '')}/repasse?tab=agenda"
      >
        Agenda do Repasse
      </a>
    </div>
  `
  );

  if (!el) return;

  A1_POP.agenda.itens = null;

  await a1AgendaDesenhar();
}

/* ═══════════════════════════════════════════════════════════════
   MUDAR MÊS
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaMes(passo) {
  A1_POP.agenda.mes += passo;

  if (A1_POP.agenda.mes < 0) {
    A1_POP.agenda.mes = 11;

    A1_POP.agenda.ano--;
  }

  if (A1_POP.agenda.mes > 11) {
    A1_POP.agenda.mes = 0;

    A1_POP.agenda.ano++;
  }

  A1_POP.agenda.dia = null;

  A1_POP.agenda.itens = null;

  await a1AgendaDesenhar();
}

/* ═══════════════════════════════════════════════════════════════
   SELECIONAR DIA
   ═══════════════════════════════════════════════════════════════ */

export function a1AgendaDia(d, ev) {
  if (ev) {
    ev.preventDefault();
    ev.stopPropagation();
  }

  A1_POP.agenda.dia = Number(d);

  /*
    Espera o clique terminar antes de redesenhar.
    Isso impede o listener externo do popup de interpretar
    o clique como clique "fora" e fechar a agenda.
  */
  setTimeout(() => {
    a1AgendaDesenhar();
  }, 0);

  return false;
}

/* ═══════════════════════════════════════════════════════════════
   DESENHAR CALENDÁRIO
   ═══════════════════════════════════════════════════════════════ */

export async function a1AgendaDesenhar() {
  const alvo = document.getElementById('sb-agenda-corpo');

  if (!alvo) return;

  const { ano, mes } = A1_POP.agenda;

  /*
    Busca os dados somente quando necessário.
  */

  if (A1_POP.agenda.itens == null) {
    A1_POP.agenda.itens = await a1AgendaCarregar(ano, mes).catch(() => []);

    /*
      O popup pode ter sido fechado enquanto
      os dados carregavam.
    */

    if (!document.getElementById('sb-agenda-corpo')) {
      return;
    }
  }

  const itens = A1_POP.agenda.itens || [];

  const porDia = {};

  itens.forEach(i => {
    const dia = Number(i.dia);

    if (!dia) return;

    (porDia[dia] || (porDia[dia] = [])).push(i);
  });

  const hoje = new Date();

  const ehMesAtual = hoje.getMonth() === mes && hoje.getFullYear() === ano;

  /*
    Quando troca de mês:
    - mês atual → seleciona hoje
    - outro mês → seleciona dia 1
  */

  if (A1_POP.agenda.dia == null) {
    A1_POP.agenda.dia = ehMesAtual ? hoje.getDate() : 1;
  }

  const sel = A1_POP.agenda.dia;

  const primeiro = new Date(ano, mes, 1).getDay();

  const nDias = new Date(ano, mes + 1, 0).getDate();

  const nAnt = new Date(ano, mes, 0).getDate();

  const cel = [];

  /*
    Dias do mês anterior.

    Continuam apenas visuais.
  */

  for (let i = primeiro - 1; i >= 0; i--) {
    cel.push(
      `<span class="sb-cal-d fora">
        ${nAnt - i}
      </span>`
    );
  }

  /*
    TODOS OS DIAS DO MÊS ATUAL
    AGORA SÃO BOTÕES.

    Antes:
      - dia com evento = button
      - dia vazio = span

    Agora:
      - todos = button

    Portanto qualquer data pode ser clicada.
  */

  for (let d = 1; d <= nDias; d++) {
    const lista = porDia[d] || [];

    const cls = [
      'sb-cal-d',

      lista.length ? 'tem' : '',

      ehMesAtual && hoje.getDate() === d ? 'hoje' : '',

      sel === d ? 'sel' : ''
    ]
      .filter(Boolean)
      .join(' ');

    /*
      Pontinhos dos tipos presentes no dia.
    */

    const tipos = [...new Set(lista.map(i => a1AgendaTipoReal(i.tipo)))];

    const pts = lista.length
      ? `

          <span class="sb-cal-pt">

            ${tipos
              .slice(0, 4)
              .map(tipo => `<i style="background:${a1CorDoTipo(tipo)}"></i>`)
              .join('')}

          </span>

        `
      : '';

    cel.push(`
  <button
    type="button"
    class="${cls}"
    data-acao="a1AgendaDia" data-dia="${d}"
    aria-label="Selecionar dia ${d}"
  >
    ${d}${pts}
  </button>
`);
  }

  /*
    Completa última semana com dias
    do próximo mês apenas visuais.
  */

  const sobra = (7 - (cel.length % 7)) % 7;

  for (let i = 1; i <= sobra; i++) {
    cel.push(
      `<span class="sb-cal-d fora">
        ${i}
      </span>`
    );
  }

  /*
    EVENTOS DO DIA SELECIONADO
  */

  const doDia = (porDia[sel] || []).slice().sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99'));

  const lista = doDia.length
    ? doDia
        .map(i => {
          const tipoReal = a1AgendaTipoReal(i.tipo);

          /*
              Evento criado manualmente
              na a1_agenda.
            */

          if (i.agendaId) {
            return `

                <div
                  class="sb-item"
                  data-tom="${i.feito ? 'neutro' : 'marca'}"
                >

                  <button
                    class="sb-ag-check${i.feito ? ' on' : ''}"
                    type="button"
                    title="${i.feito ? 'Reabrir' : 'Concluir'}"
                    data-acao="a1AgendaConcluir" data-id="${a1Esc(i.agendaId)}" data-feito="${a1Esc(i.feito ? 'true' : 'false')}"
                    aria-label="${i.feito ? 'Reabrir' : 'Concluir'}"
                  >
                    ${i.feito ? '✓' : ''}
                  </button>

                  <span class="sb-item-pt"
                    style="
                      background:
                      ${a1CorDoTipo(tipoReal)}
                    "
                  ></span>

                  <span class="sb-item-tx">

                    <span
                      class="sb-item-t"
                      ${i.feito ? 'style="text-decoration:line-through;color:var(--sb-tinta3)"' : ''}
                    >
                      ${a1Esc(i.titulo)}
                    </span>

                    <span class="sb-item-s">

                      ${a1Esc(i.sub)}

                    </span>

                  </span>

                  ${
                    i.hora
                      ? `

                        <span class="sb-item-q">

                          ${a1Esc(i.hora)}

                        </span>

                      `
                      : ''
                  }

                  <button
                    class="sb-ag-x"
                    type="button"
                    title="Excluir"
                    data-acao="a1AgendaExcluir" data-id="${a1Esc(i.agendaId)}"
                    aria-label="Excluir"
                  >
                    ×
                  </button>

                </div>

              `;
          }

          /*
              Evento vindo do Repasse.
            */

          return `

              <a
                class="sb-item"
                data-tom="${tipoReal === 'entrevista' ? 'info' : 'atento'}"
                href="/${a1Esc(A1.slug || '')}/repasse/andamento?abrir=${encodeURIComponent(i.id)}"
              >

                <span
                  class="sb-item-pt"
                  style="
                    background:
                    ${a1CorDoTipo(tipoReal)}
                  "
                ></span>

                <span class="sb-item-tx">

                  <span class="sb-item-t">

                    ${a1Esc(i.titulo)}

                  </span>

                  <span class="sb-item-s">

                    ${a1Esc(i.sub)}

                    ${i.etapa ? ' · ' + a1Esc(i.etapa) : ''}

                  </span>

                </span>

                ${
                  i.hora
                    ? `

                      <span class="sb-item-q">

                        ${a1Esc(i.hora)}

                      </span>

                    `
                    : ''
                }

              </a>

            `;
        })
        .join('')
    : `

        <div class="sb-vazio">

          <p>

            Nada marcado neste dia.
            O botão abaixo cria compromisso,
            tarefa, avaliação ou entrevista.

          </p>

        </div>

      `;

  /*
    LEGENDA

    Não chama compromisso de avaliação.
  */

  const legendaTipos = [
    ['avaliacao', 'Avaliação'],

    ['entrevista', 'Entrevista'],

    ['compromisso', 'Compromisso'],

    ['visita', 'Visita'],

    ['tarefa', 'Tarefa']
  ];

  const legenda = legendaTipos

    .filter(([tipo]) => itens.some(item => a1AgendaTipoReal(item.tipo) === tipo))

    .map(
      ([tipo, rotulo]) =>
        `

          <span>

            <i
              style="
                background:
                ${a1CorDoTipo(tipo)}
              "
            ></i>

            ${rotulo}

          </span>

          `
    )
    .join('');

  /*
    Mantém o mesmo layout original.
  */

  alvo.innerHTML = `

    <div class="sb-cal-topo">

      <button
        class="sb-cal-bt"
        type="button"
        data-acao="a1AgendaMes" data-passo="-1"
        aria-label="Mês anterior"
      >
        ‹
      </button>

      <span class="sb-cal-mes">

        ${A1_MESES_L[mes]}
        de
        ${ano}

      </span>

      <button
        class="sb-cal-bt"
        type="button"
        data-acao="a1AgendaMes" data-passo="1"
        aria-label="Próximo mês"
      >
        ›
      </button>

    </div>

    <div class="sb-cal">

      ${['D', 'S', 'T', 'Q', 'Q', 'S', 'S']
        .map(
          d =>
            `<span class="sb-cal-dw">
                ${d}
              </span>`
        )
        .join('')}

      ${cel.join('')}

    </div>

    <div class="sb-cal-legenda">

      ${legenda}

    </div>

    <div class="sb-cal-dia">

      <div class="sb-cal-dia-t">

        ${sel}
        DE
        ${A1_MESES_L[mes].toUpperCase()}

      </div>

      ${lista}

    </div>

  `;
}

export const A1_MESES_L = [
  'Janeiro',

  'Fevereiro',

  'Março',

  'Abril',

  'Maio',

  'Junho',

  'Julho',

  'Agosto',

  'Setembro',

  'Outubro',

  'Novembro',

  'Dezembro'
];

/* ── Os avisos ─────────────────────────────────────────────────────────────
   O sininho tinha um contador e nenhuma lista: clicar levava para outra tela.
   Aqui ele diz o que ha, em ordem de urgencia, e cada linha abre o processo.
   So entra o que EXIGE acao — avaliacao vencida ou vencendo, entrevista de
   hoje, lead novo sem dono. Aviso que nao pede nada e ruido, e sino que toca
   a toa o gestor aprende a ignorar.                                          */

export async function a1AvisosCarregar() {
  const hoje = new Date();
  const iso = d =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hj = iso(hoje);
  const em7 = iso(new Date(Date.now() + 7 * 864e5));
  const h = { headers: A1.headers() };
  const tem = A1_SHELL.tem || {};
  const pedidos = [];

  if (tem.repasse) {
    const base = `${A1.rest('a1_cases')}?module_key=eq.repasse&archived=eq.false`;
    pedidos.push(
      fetch(
        `${base}&evaluation_expiry=not.is.null&evaluation_expiry=lte.${em7}` +
          `&select=id,client_name,evaluation_expiry,stage_name&order=evaluation_expiry.asc&limit=20`,
        h
      )
        .then(r => (r.ok ? r.json() : []))
        .catch(() => [])
        .then(l =>
          (Array.isArray(l) ? l : []).map(c => {
            const d = String(c.evaluation_expiry).slice(0, 10);
            const dias = Math.round((new Date(d + 'T12:00:00') - new Date(hj + 'T12:00:00')) / 864e5);
            return {
              peso: dias < 0 ? 0 : 1,
              tom: dias < 0 ? 'atraso' : 'atento',
              titulo: c.client_name || 'Sem nome',
              sub: 'Avaliação · ' + (c.stage_name || ''),
              quando: dias < 0 ? `venceu há ${-dias}d` : dias === 0 ? 'vence hoje' : `em ${dias}d`,
              href: `/${A1.slug}/repasse/andamento?abrir=${encodeURIComponent(c.id)}`
            };
          })
        )
    );
    pedidos.push(
      fetch(
        `${base}&payload->>agendamento_data=gte.${hj}&payload->>agendamento_data=lte.${hj}T23:59:59` +
          `&select=id,client_name,stage_name,payload->>agendamento_data&limit=20`,
        h
      )
        .then(r => (r.ok ? r.json() : []))
        .catch(() => [])
        .then(l =>
          (Array.isArray(l) ? l : []).map(c => ({
            peso: 0,
            tom: 'atento',
            titulo: c.client_name || 'Sem nome',
            sub: 'Entrevista hoje' + (c.stage_name ? ' · ' + c.stage_name : ''),
            quando: String(c.agendamento_data || '').slice(11, 16),
            href: `/${A1.slug}/repasse/andamento?abrir=${encodeURIComponent(c.id)}`
          }))
        )
    );
  }
  if (tem.crm) {
    const ontem = new Date(Date.now() - 2 * 864e5).toISOString();
    pedidos.push(
      fetch(
        `${A1.rest('a1_cases')}?module_key=eq.crm&archived=eq.false&created_at=gte.${ontem}` +
          `&select=id,client_name,stage_name,created_at&order=created_at.desc&limit=10`,
        h
      )
        .then(r => (r.ok ? r.json() : []))
        .catch(() => [])
        .then(l =>
          (Array.isArray(l) ? l : []).map(c => ({
            peso: 2,
            tom: 'marca',
            titulo: c.client_name || 'Sem nome',
            sub: 'Lead novo' + (c.stage_name ? ' · ' + c.stage_name : ''),
            quando: 'novo',
            href: `/${A1.slug}/crm?abrir=${encodeURIComponent(c.id)}`
          }))
        )
    );
  }
  const partes = await Promise.all(pedidos);
  return partes
    .flat()
    .sort((a, b) => a.peso - b.peso)
    .slice(0, 30);
}

export async function a1AvisosAbrir(ev, bt) {
  ev.preventDefault();
  ev.stopPropagation();
  const el = a1PopAbrir(
    'avisos',
    bt,
    340,
    `
    <div class="sb-pop-cab">${a1Svg('sino', 16)}
      <div><div class="sb-pop-tit">Avisos</div>
        <div class="sb-pop-sub">O que pede ação agora</div></div>
      <button class="sb-pop-x" type="button" data-acao="a1PopFechar" aria-label="Fechar">×</button></div>
    <div class="sb-pop-corpo" id="sb-avisos-corpo">
      <div class="sb-vazio"><p>Carregando…</p></div></div>`
  );
  if (!el) return;
  const lista = await a1AvisosCarregar().catch(() => []);
  A1_POP.avisos = lista;
  const alvo = document.getElementById('sb-avisos-corpo');
  if (!alvo) return;
  alvo.innerHTML = lista.length
    ? lista
        .map(
          a => `<a class="sb-item" data-tom="${a1Esc(a.tom)}" href="${a1Esc(a.href)}">
        <span class="sb-item-pt"></span>
        <span class="sb-item-tx"><span class="sb-item-t">${a1Esc(a.titulo)}</span>
          <span class="sb-item-s">${a1Esc(a.sub)}</span></span>
        <span class="sb-item-q">${a1Esc(a.quando)}</span></a>`
        )
        .join('')
    : `<div class="sb-vazio">${a1Svg('fluxo', 26)}<p>Nada pedindo atenção agora. Vencimentos, entrevistas do dia e leads novos aparecem aqui.</p></div>`;
  a1AvisosContar(lista.filter(a => a.peso === 0).length);
}

// O numero no sininho conta so o que esta VENCIDO ou e de hoje. Contar tudo que
// existe faria o numero nunca zerar, e numero que nunca zera deixa de ser lido.
export function a1AvisosContar(n) {
  const el = document.getElementById('sb-avisos-n');
  if (!el) return;
  el.textContent = String(n);
  el.hidden = !n;
  el.setAttribute('data-zero', n ? '0' : '1');
}

// Ao montar o casco, o contador e calculado uma vez, em segundo plano.
export async function a1AvisosPrimeiraContagem() {
  try {
    const lista = await a1AvisosCarregar();
    a1AvisosContar(lista.filter(a => a.peso === 0).length);
  } catch {
    /* contador e conveniencia: falhar em silencio e melhor que alarmar */
  }
}
