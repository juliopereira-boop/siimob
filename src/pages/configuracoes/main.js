import '../../shared/ui/avisos.js';
import '../../shared/ui/cobranca-aviso.js';
import { segurancaMontarConfig } from '../../modules/acesso/equipe-config.js';
import { assinaturaCartaoMontar } from '../../modules/integracoes/assinatura.js';
import { conectoresCarregar, conectoresMontar } from '../../modules/integracoes/conectores.js';
import { pintarSeloDoHub } from '../../modules/integracoes/meta.js';
import { portaisMontar } from '../../modules/integracoes/portais.js';
import { roletaMontarConfig } from '../../modules/leads/roleta-config.js';
import { A1 } from '../../shared/api/config.js';
import {
  a1HasModule,
  a1RefreshPartnerPerms,
  a1RequireAuth,
  a1StartHeartbeat
} from '../../shared/auth/auth.js';
import { acoes } from '../../shared/ui/acoes.js';
import { a1MontarShell } from '../../shared/ui/modulo-shell.js';
import { exporVariavel } from '../../shared/utils/expor.js';
import { closeModal, hasPerm, toast } from './base.js';
import { telaDoEndereco } from './enderecos.js';
import { G } from './estado.js';
import {
  CFG_VIEWS,
  LICENCAS,
  ROTA,
  abrirDoEndereco,
  analistaCartaoConferir,
  cfgDispLiberar,
  cfgModsCartao,
  cfgModsLiberar,
  cfgModsVista
} from './hub.js';
import { excDefConferir } from './telas/exclusao-definitiva.js';
import { PERFIS, perfisRender } from './telas/usuarios/perfis.js';
import { definirPrecadPend, pintarPrecadBadge } from './telas/usuarios/validacao-de-corretores.js';
import { loadFlags } from './telas/workflow/flags.js';
// Telas que ninguém chama pelo nome: carregam para registrar as próprias ações.
import './telas/integracoes/integracoes.js';
import './telas/feedback.js';

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  marcarOpcao: el => {
    const caixa = el.closest('label');
    caixa.style.borderColor = el.checked ? caixa.dataset.cor : 'var(--border)';
    caixa.style.background = el.checked ? el.dataset.fundo : '#F4F6F4';
  },
  realcarBorda: el => {
    el.style.borderColor = el.dataset.cor;
  },
  soltarBordaDaOpcao: el => {
    el.style.borderColor = el.querySelector('input').checked ? el.dataset.cor : 'var(--border)';
  }
});

exporVariavel('CFG_VIEWS', () => CFG_VIEWS);
exporVariavel('G', () => G);

function applyCustomLogo() {
  const logo = localStorage.getItem('a1_platform_logo');
  if (!logo) return;
  document.querySelectorAll('.hdr-logo svg').forEach(svg => {
    const img = document.createElement('img');
    img.src = logo;
    img.style.cssText = 'height:26px;width:auto;object-fit:contain;flex-shrink:0';
    svg.replaceWith(img);
  });
}

async function init() {
  applyCustomLogo();
  // A tela nasce invisível (body.acesso-pendente) e a decisão de rota vem
  // ANTES de qualquer await, de propósito: `role` já está no localStorage e
  // não depende de rede. Se dependesse, uma consulta lenta deixaria o gestor
  // olhando tela em branco, e uma consulta que falha deixaria para sempre.
  try {
    G.user = a1RequireAuth();
  } catch {
    document.body.classList.remove('acesso-pendente');
    return;
  }
  G.slug = A1.slug;

  // O modulo-shell promete no comentário dele que "se forçar o endereço, a
  // própria tela o devolve" — só que a tela não devolvia ninguém: escondia o
  // link e montava tudo para quem digitasse /configuracoes. Esconder link
  // nunca foi autorização.
  //
  // Devolvemos CORRETOR e ANALISTA, que não têm nada a fazer aqui. O
  // correspondente e o despachante seguem entrando de propósito: esta tela
  // tem código dedicado a eles (o `isCCA` mais abaixo fixa a empresa do
  // correspondente no cadastro) e a equipe do correspondente é cadastrada
  // daqui. Barrar os dois junto fecharia o buraco derrubando quem trabalha.
  //
  // A proteção real continua sendo do banco: a1_users e a1_perfis só aceitam
  // escrita de a1_e_gestor(). Isto evita a tela montada, não o acesso.
  const _tipoBarrado =
    G.user.role === 'partner' && (G.user.type === 'corretor' || G.user.type === 'analista');
  if (_tipoBarrado) {
    // Para a Geral, e não para o Repasse. Mandar para um módulo específico
    // encadeava redirecionamento — quem não pode ver o painel do Repasse era
    // desviado de novo para /andamento — e presumia que o Repasse é o módulo
    // dele, o que deixou de ser verdade quando o cliente passou a ter cinco.
    window.location.replace(`/${G.slug}/geral`);
    return;
  }
  // Endereço de uma tela: o hub não pisca antes dela.
  if (ROTA.atual) {
    document.getElementById('cfg-hub').style.display = 'none';
    document.getElementById('cfg-abrindo').hidden = false;
  }
  document.body.classList.remove('acesso-pendente');
  // Permissões vêm do banco a cada carregamento (o localStorage guarda só o
  // retrato do login). Sem isso, mudança de permissão feita pelo gestor só
  // valia depois do usuário deslogar e logar de novo.
  await a1RefreshPartnerPerms();
  G.user = A1.user || G.user;

  // Cadastro de gestor só aparece para gestor. A proteção real é do banco: a
  // política de a1_users só aceita escrita de quem tem papel owner/admin.
  if (G.user.role === 'owner' || G.user.role === 'admin')
    segurancaMontarConfig({ cartao: cfgModsCartao, vista: cfgModsVista, toast });
  else {
    const _cg = document.getElementById('cfg-card-gestores');
    if (_cg) _cg.style.display = 'none';
    // Importar base cria cadastro e processo em massa: só gestor. A página em
    // si também confere, então esconder aqui é conveniência, não a proteção.
    const _ci = document.getElementById('cfg-card-importar');
    if (_ci) _ci.style.display = 'none';
    // Perfis mudam o que TODO mundo do perfil pode fazer. A política de
    // a1_perfis só aceita escrita de a1_e_gestor(), então quem não é gestor
    // veria o cartão, abriria e levaria um erro do banco — a recusa tem de
    // acontecer antes disso.
    const _cp = document.getElementById('cfg-card-perfis');
    if (_cp) _cp.style.display = 'none';
  }

  const roleLabel =
    G.user.role === 'partner'
      ? G.user.type === 'despachante'
        ? 'Despachante'
        : 'Correspondente'
      : G.user.role;
  // O cabeçalho é montado por src/shared/ui/modulo-shell.js: marca, busca, abas de módulo
  // e a sub-barra desta tela. Seis telas tinham a sua cópia da mesma barra, com
  // o mesmo CSS repetido; a correção numa delas nunca chegava nas outras.
  await a1MontarShell(document.getElementById('sb-casco'), { ativo: 'config' });
  // Os links do editor de esteira ficam DENTRO desta tela, não na barra.
  [
    ['link-wf', 'repasse'],
    ['link-wf-groups', 'repasse'],
    ['link-wf-rg', 'registro']
  ].forEach(([id, mod]) => {
    const el = document.getElementById(id);
    if (el) el.href = `/${G.slug}/workflow/${mod}`;
  });

  // Set nav hrefs

  // Load tenant info
  G.tenant = await fetch(
    `${A1.rest('a1_tenants')}?id=eq.${G.user.tenant_id}&select=id,tipo_cliente,max_users`,
    { headers: A1.headers() }
  )
    .then(r => r.json())
    .then(a => a[0] || {})
    .catch(() => ({}));

  // A licença do Registro acende a aba e a seção dele. Perguntar direto à RPC e
  // testar `!!ok` acendia também quando o banco respondia um ERRO: o objeto do
  // erro é "verdadeiro", e quem não comprou o módulo via a aba.
  LICENCAS.push(
    a1HasModule('registro')
      .then(ok => {
        const tem = ok === true;
        G.hasRegistro = tem;
        const _dtReg = document.getElementById('dt-mod-registro');
        if (_dtReg) _dtReg.style.display = tem ? '' : 'none';
        if (!tem) return;
        const tabEl = document.getElementById('tab-registro-group');
        if (tabEl) tabEl.style.display = '';
        const cfgEl = document.getElementById('cfg-section-registro');
        if (cfgEl) cfgEl.style.display = '';
      })
      .catch(() => {})
  );

  // A licença do Repasse nunca precisava ser perguntada aqui — a tela toda
  // nasceu dele. Passou a precisar quando o cadastro de Analista de Crédito
  // virou dependente de módulo: sem Repasse E sem Pré-análise não existe
  // processo para o analista analisar.
  LICENCAS.push(
    a1HasModule('repasse')
      .then(ok => {
        G.temRepasse = ok;
        analistaCartaoConferir();
        excDefConferir();
        if (PERFIS && PERFIS.lista.length) perfisRender();
      })
      .catch(() => {})
  );

  // Assinatura eletrônica, em Integrações: vale para Comercial e Locação. Só o
  // gestor conecta conta; `true` literal pelo mesmo motivo do laço abaixo.
  if (G.user.role !== 'partner')
    LICENCAS.push(
      Promise.all(['COMERCIAL', 'LOCACAO'].map(m => a1HasModule(m)))
        .then(r => {
          if (r.includes(true)) assinaturaCartaoMontar();
        })
        .catch(() => {})
    );

  // Módulos novos: a aba só aparece com a licença liberada. O acesso real aos
  // dados continua barrado por RLS mesmo que alguém force o link na barra.
  // O `ok !== true` é literal de propósito: a1HasModule devolve null quando o
  // servidor não respondeu, e "não consegui perguntar" não pode virar "não tem".
  ['PRE_ANALISE', 'COMERCIAL', 'crm', 'registro'].forEach(mod => {
    LICENCAS.push(
      a1HasModule(mod)
        .then(ok => {
          if (mod === 'PRE_ANALISE') {
            G.temPAResp = ok;
            analistaCartaoConferir();
          }
          // O mesmo tri-estado do PRE_ANALISE, agora também para o COMERCIAL: a
          // Exclusão definitiva precisa saber a diferença entre "não tem" e
          // "ainda não respondeu" para não anunciar cobertura que não existe.
          if (mod === 'COMERCIAL') G.temCOResp = ok;
          if (mod === 'crm') G.temCRM = ok === true;
          if (mod === 'registro') G.temRegistro = ok === true;
          excDefConferir();
          if (ok !== true) return;
          // SÓ estes dois têm aba nesta tela. O laço também percorre `crm` e
          // `registro`, que entram apenas para alimentar o catálogo de permissões
          // — e o ternário abaixo, que só distingue PRE_ANALISE do RESTO, jogava
          // os dois em 'comercial': cliente com licença de CRM ou Registro via a
          // aba VENDA acesa, com link e submenu, sem ter comprado o módulo. O dado
          // seguia protegido pelo RLS; o que vazava era a promessa. Regra do dono:
          // sem licença o elemento não pode nem existir no DOM.
          // Leads e Registro nao ganham ABA nesta tela — mas Leads ganha o grupo de
          // cadastros no hub, e isso acontece ANTES do desvio abaixo. Sem esta
          // linha o grupo nunca era montado: o laco saia fora antes de chegar em
          // cfgModsLiberar, e o cliente licenciava Leads e nao achava nada.
          if (mod === 'crm') {
            cfgModsLiberar('crm');
            // Leads dos portais (ZAP, VivaReal, OLX), em Integrações. Só o gestor.
            if (G.user.role !== 'partner') portaisMontar();
            return;
          }
          if (mod !== 'PRE_ANALISE' && mod !== 'COMERCIAL') return;
          // O menu Andamento/Listagem e o mesmo que Repasse e Registro ja tinham.
          // Sem ele, o modulo novo era um link plano no meio de abas com submenu:
          // a Listagem so se alcancava entrando no Andamento primeiro.
          const alvo = mod === 'PRE_ANALISE' ? 'pre-analise' : 'comercial';
          const pre = mod === 'PRE_ANALISE' ? 'pa' : 'co';
          const base = `/${G.slug}/${alvo}`;
          const grupo = document.getElementById('grupo-' + alvo);
          const liga = (id, href) => {
            const e = document.getElementById(id);
            if (e) e.href = href;
          };
          liga('link-' + alvo, base);
          liga(`link-${pre}-andamento`, base);
          liga(`link-${pre}-listagem`, `${base}-listagem`);
          if (grupo) grupo.style.display = '';
          // A licença é fato do cliente, não do papel de quem está olhando. Estas
          // duas dizem quais permissões o catálogo oferece nos cadastros de gente;
          // ficavam dentro de cfgModsLiberar(), que devolve cedo para parceiro — e
          // aí um correspondente-gerente editava um corretor sem enxergar as
          // permissões dos módulos que o cliente comprou.
          if (mod === 'PRE_ANALISE') G.temPA = true;
          if (mod === 'COMERCIAL') G.temCO = true;
          // CRM e Registro não ganham abas nesta tela, mas precisam alimentar o
          // catálogo de permissões: assim só aparecem nos perfis se licenciados.
          if (mod === 'crm') G.temCRM = true;
          if (mod === 'registro') G.temRegistro = true;
          if (PERFIS && PERFIS.lista.length) perfisRender();
          cfgModsLiberar(mod);
        })
        .catch(() => {})
    );
  });

  // Disposição de unidades: o grupo de cadastros (fichas, mapa de preço,
  // parâmetros de pagamento, regras) só nasce com a licença confirmada E com
  // quem pode configurar. Fica fora do laço acima porque não tem aba nesta
  // tela nem entra no Registro de integrações. Quem barra de verdade é o RLS
  // (a1_disp_pode('disp_configurar')).
  // Financeiro: a permissão gerir_financeiro entra no catálogo com a licença.
  LICENCAS.push(
    a1HasModule('financeiro')
      .then(ok => {
        G.temFin = ok === true;
        if (G.temFin && PERFIS && PERFIS.lista.length) perfisRender();
      })
      .catch(() => {})
  );

  LICENCAS.push(
    a1HasModule('DISPOSICAO')
      .then(ok => {
        // A licença é do cliente: as permissões da Disposição entram no catálogo
        // dos perfis e dos cadastros de gente para qualquer gestor, mesmo quem
        // não configura a Disposição. Sem isto ninguém conseguiria liberar a
        // reserva para um corretor.
        G.temDisp = ok === true;
        if (G.temDisp && PERFIS && PERFIS.lista.length) perfisRender();
        if (ok === true && hasPerm('disp_configurar')) cfgDispLiberar();
      })
      .catch(() => {})
  );

  // Central de atendimento: a roleta de distribuição é do gestor e só existe
  // com a licença (sem ela, nem o cartão nem a sub-tela entram no DOM). Quem
  // barra de verdade é a1_roleta_salvar e a política de a1_lead_roleta.
  if (G.user.role !== 'partner')
    LICENCAS.push(
      a1HasModule('ATENDIMENTO')
        .then(ok => {
          if (ok !== true) return;
          roletaMontarConfig({ cartao: cfgModsCartao, vista: cfgModsVista, toast });
          // OpenAI e WhatsApp fazem parte do pacote da Central.
          conectoresMontar();
          if (G.user.role === 'owner' || G.user.role === 'admin') {
            const eliaLink = /** @type {HTMLAnchorElement} */ (document.getElementById('cfg-elia-link'));
            eliaLink.href = `/${encodeURIComponent(G.slug)}/configuracoes/elia`;
            eliaLink.hidden = false;
            const agenda = new URLSearchParams(location.search).get('elia_google');
            if (agenda === 'conectado' || agenda === 'erro') {
              location.replace(eliaLink.href + '?elia_google=' + agenda);
            }
          }
          conectoresCarregar();
        })
        .catch(() => {})
    );

  // Load stages (needed for regionais sub-view)
  // A coluna chama-se module_key. Com "module" o PostgREST devolvia um objeto
  // de erro, que era gravado em G.stages — verdadeiro, mas sem .map/.forEach,
  // derrubando quem dependesse da lista de etapas.
  G.stages = await fetch(
    `${A1.rest('a1_stages')}?module_key=eq.repasse&select=id,name,color,group_key,is_initial,is_final&order=position.asc`,
    { headers: A1.headers() }
  )
    .then(r => r.json())
    .catch(() => []);
  if (!Array.isArray(G.stages)) G.stages = [];

  // Aviso de cadastros esperando validação já na entrada — senão o corretor
  // fica parado na fila sem ninguém saber.
  fetch(`${A1.rest('a1_partners')}?type=eq.corretor&approved=eq.false&select=id`, { headers: A1.headers() })
    .then(r => r.json())
    .then(list => {
      if (Array.isArray(list)) {
        definirPrecadPend(list);
        pintarPrecadBadge();
      }
    })
    .catch(() => {});

  loadFlags();
  a1StartHeartbeat('configuracoes');
  pintarSeloDoHub();
  // Link antigo, de antes de cada tela ter endereço.
  if (location.hash === '#integracoes') ROTA.trocar('integracoes');
  // As telas dos módulos só existem depois da licença confirmada: quem recarrega
  // em Leads › Origens espera a resposta, em vez de cair no começo.
  const pedida = telaDoEndereco(ROTA.atual);
  if (pedida && !document.getElementById('cfg-view-' + pedida)) await Promise.allSettled(LICENCAS);
  abrirDoEndereco(ROTA.atual);
}

/* ===== PORTADO de repasse.html — loaders/saves/modais dos cadastros ===== */

/* globais de estado usados por alguns loaders (agenda de analistas) */

let _agdCaseId = null;

let _agendaYear = new Date().getFullYear(),
  _agendaMonth = new Date().getMonth();

// Wire up modal backdrop close
document.querySelectorAll('.modal-bg').forEach(bg =>
  bg.addEventListener('click', e => {
    if (e.target === bg) closeModal(bg.id);
  })
);

init();
