// ─── auth.js — depends on config.js ─────────────────────────────────────────

import { A1, A1_KEY } from '../api/config.js';
import { acoes } from '../ui/acoes.js';
import { a1CobrancaBloqueio, erroDeCobranca } from './cobranca-bloqueio.js';

// O que cada data-acao do HTML faz. Ver src/shared/ui/acoes.js.
acoes({
  a1Logout: () => a1Logout()
});
export async function hashPassword(plain) {
  const enc = new TextEncoder().encode(plain + '::a1');
  const buf = await crypto.subtle.digest('SHA-256', enc);
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

// As recusas de login, iguais para gestor e parceiro. Uma tabela só: a do parceiro
// já ficou para trás uma vez, e a tela mostrava 'invalid_credentials' cru.
const RECUSAS_LOGIN = {
  tenant_not_found: 'Empresa não encontrada.',
  tenant_suspended: 'Conta suspensa. Contate o suporte.',
  tenant_cancelled: 'Conta cancelada.',
  invalid_credentials: 'CPF ou senha incorretos.',
  // Dez erros em 15 minutos: o banco para de conferir a senha, certa ou errada.
  muitas_tentativas: 'Muitas tentativas. Aguarde 15 minutos ou peça ao gestor para redefinir a senha.',
  '2fa': 'Digite o código do aplicativo autenticador.',
  '2fa_cadastrar': 'Sua empresa exige a verificação em duas etapas.',
  '2fa_codigo': 'Código incorreto ou já usado. Aguarde o aplicativo mostrar o próximo.',
  '2fa_bloqueado': 'Muitos códigos errados. Aguarde 15 minutos e tente de novo.'
};

// A recusa leva o motivo junto: é por ele que a tela pede o código das duas
// etapas (src/shared/auth/acesso-conta.js).
const recusaDeLogin = data =>
  Object.assign(new Error(RECUSAS_LOGIN[data.error] || data.error), {
    codigo: data.error,
    passe: data.passe
  });

// Com código, a mesma conferência de senha passa por a1_login_2fa.
const chamadaDeLogin = (slug, cpf, password, codigo, parceiro) => ({
  url: A1.rpc(codigo ? 'a1_login_2fa' : parceiro ? 'a1_partner_login' : 'a1_login'),
  corpo: JSON.stringify({
    p_tenant_slug: slug,
    p_cpf: cpf.replace(/\D/g, ''),
    p_password: password,
    ...(codigo ? { p_codigo: codigo, p_parceiro: parceiro } : {})
  })
});

// Login: returns session object or throws
export async function a1Login(slug, cpf, password, codigo) {
  a1ClearModuleCache();
  const chamada = chamadaDeLogin(slug, cpf, password, codigo, false);
  const res = await fetch(chamada.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: A1_KEY,
      Authorization: `Bearer ${A1_KEY}`
    },
    body: chamada.corpo
  });

  const data = await res.json();
  if (data.error) {
    if (data.error === 'max_concurrent') {
      throw new Error(
        `Limite de ${data.limit || ''} acesso(s) simultâneo(s) atingido. Aguarde alguém sair e tente novamente.`
      );
    }
    if (data.error === 'em_manutencao') throw new Error(a1MsgManutencao(data));
    // Suspensa pela cobrança? Quem acertar a senha vê como pagar.
    if (data.error === 'tenant_suspended') {
      const cob = await a1CobrancaBloqueio(slug, cpf, password);
      if (cob) throw erroDeCobranca(cob);
    }
    throw recusaDeLogin(data);
  }

  localStorage.setItem('a1_token', data.token);
  localStorage.setItem('a1_slug', slug);

  // O limite de acessos simultâneos é decidido pelo servidor, dentro de
  // a1_login (erro 'max_concurrent', tratado acima). A conferência que existia
  // aqui contava a tabela de presença — escrita pelo próprio navegador — e por
  // isso não segurava nada; além de poder barrar quem tinha direito à vaga.

  localStorage.setItem(
    'a1_user',
    JSON.stringify({
      id: data.user_id,
      name: data.name,
      role: data.role,
      plan: data.plan,
      max_users: data.max_users,
      status: data.status,
      trial_ends_at: data.trial_ends_at,
      tenant_id: data.tenant_id,
      tenant_name: data.tenant_name
    })
  );

  a1Heartbeat(null); // reserva o slot imediatamente
  return data;
}

// Partner login (external brokers/dispatchers)
export async function a1PartnerLogin(slug, cpf, password, codigo) {
  a1ClearModuleCache();
  const chamada = chamadaDeLogin(slug, cpf, password, codigo, true);
  const res = await fetch(chamada.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: A1_KEY,
      Authorization: `Bearer ${A1_KEY}`
    },
    body: chamada.corpo
  });

  const data = await res.json();
  if (data.error) {
    if (data.error === 'max_concurrent') {
      throw new Error(
        `Limite de ${data.limit || ''} acesso(s) simultâneo(s) atingido. Aguarde alguém sair e tente novamente.`
      );
    }
    if (data.error === 'em_manutencao') throw new Error(a1MsgManutencao(data));
    if (data.error === 'tenant_suspended') {
      const cob = await a1CobrancaBloqueio(slug, cpf, password);
      if (cob) throw erroDeCobranca(cob);
    }
    throw recusaDeLogin(data);
  }

  localStorage.setItem('a1_token', data.token);
  localStorage.setItem('a1_slug', slug);

  // Idem: o teto de acessos simultâneos é imposto pelo servidor em
  // a1_partner_login, que devolve 'max_concurrent' quando não há vaga.

  localStorage.setItem(
    'a1_user',
    JSON.stringify({
      id: data.partner_id,
      name: data.name,
      role: 'partner',
      type: data.type,
      permissions: data.permissions,
      developments: data.developments,
      region: data.region,
      tenant_id: data.tenant_id
    })
  );

  a1Heartbeat(null); // reserva o slot imediatamente
  return data;
}

export async function a1Logout() {
  try {
    // libera o slot de acesso simultâneo imediatamente
    const u = A1.user;
    if (u && u.tenant_id && u.id) {
      await fetch(`${A1.rest('a1_presence')}?user_key=eq.${encodeURIComponent(`${u.tenant_id}::${u.id}`)}`, {
        method: 'DELETE',
        headers: A1.headers()
      }).catch(() => {});
    }
    await fetch(A1.rpc('a1_logout'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({})
    });
  } finally {
    a1ClearModuleCache();
    localStorage.removeItem('a1_token');
    localStorage.removeItem('a1_slug');
    localStorage.removeItem('a1_user');
    const slug = A1.slug || '';
    window.location.href = slug ? `/${slug}/login` : '/login';
  }
}

// Call at top of every protected page
// redirects to login if no valid session; returns user object
export function a1RequireAuth(allowedRoles = null) {
  const token = A1.token;
  const user = A1.user;
  const slug = A1.slug;

  if (!token || !user) {
    window.location.href = slug ? `/${slug}/login` : '/login';
    throw new Error('not_authenticated');
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    window.location.href = slug ? `/${slug}/dashboard` : '/login';
    throw new Error('insufficient_role');
  }

  return user;
}

// Recarrega as permissões do parceiro direto do banco.
// As permissões guardadas em localStorage são um RETRATO DO MOMENTO DO LOGIN.
// Se o gestor alterar as permissões (ex.: marcar "Gerente") enquanto o usuário
// está logado, ele continuava com as permissões antigas até deslogar e logar de
// novo — na prática, o gestor liberava o acesso e o usuário seguia bloqueado.
// Chamado no boot de cada página: agora basta atualizar a página (F5).
// Vale para QUALQUER parceiro; a versão anterior só atualizava type==='cca'.
export async function a1RefreshPartnerPerms() {
  const u = A1.user;
  if (!u || u.role !== 'partner' || !u.id) return null;
  try {
    const res = await fetch(`${A1.rest('a1_partners')}?id=eq.${u.id}&select=permissions,type,perfil_id`, {
      headers: A1.headers()
    });
    if (!res.ok) return null; // servidor fora: mantém o que já tem
    const row = (await res.json())[0];
    if (!row) return null;

    // jsonb costuma chegar como objeto; se vier texto, virar objeto aqui evita
    // que todo `permissions.gerente` do sistema dê undefined.
    const objeto = v => {
      if (typeof v === 'string') {
        try {
          v = JSON.parse(v);
        } catch {
          return null;
        }
      }
      return v && typeof v === 'object' ? v : null;
    };
    let perms = objeto(row.permissions);
    let veioDoPerfil = false;

    // O PERFIL MANDA, QUANDO EXISTE — e a tradução acontece só aqui.
    //
    // Sem este ponto único, cada uma das telas teria de saber que perfis
    // existem, e bastaria uma esquecer para a mesma pessoa ter permissões
    // diferentes em duas abas do mesmo sistema. Daqui para a frente,
    // A1.user.permissions já é a permissão EFETIVA, e nenhum hasPerm() do
    // sistema precisou mudar.
    //
    // A mesma resolução existe no banco, em a1_perm(). As duas precisam
    // concordar: esta decide o que a tela mostra, aquela decide o que a API
    // entrega — e é aquela que protege.
    if (row.perfil_id) {
      try {
        const rp = await fetch(`${A1.rest('a1_perfis')}?id=eq.${row.perfil_id}&select=permissions,ativo`, {
          headers: A1.headers()
        });
        if (rp.ok) {
          const perfil = (await rp.json())[0];
          // Perfil desativado devolve a pessoa às marcas soltas dela, igual ao
          // que a1_perm() faz. Divergir aqui daria tela e API discordando.
          if (perfil && perfil.ativo !== false) {
            const pp = objeto(perfil.permissions);
            if (pp) {
              perms = pp;
              veioDoPerfil = true;
            }
          }
        }
      } catch {} // rede fora: fica com o que veio da pessoa
    }

    if (!perms) return null;

    // O PERFIL DIZ O QUE A PESSOA PODE FAZER. NÃO DIZ ONDE.
    //
    // O mapa de etapas (`etapas` / `etapas_permitidas`) é da PESSOA: é o gestor
    // dizendo em quais etapas aquele corretor atua. Perfil nenhum carrega isso —
    // ele descreve um tipo de gente, não a carteira de alguém.
    //
    // Trocar o objeto inteiro pelo do perfil jogava esse mapa fora, e a tela
    // lia "sem mapa" como "sem restrição": um corretor limitado a cinco etapas
    // passava a enxergar TODAS no instante em que ganhava um perfil. Foi
    // relatado em produção, com o corretor vendo cartão que não era dele.
    if (veioDoPerfil) {
      const doPessoa = objeto(row.permissions) || {};
      if (doPessoa.etapas !== undefined) perms.etapas = doPessoa.etapas;
      if (doPessoa.etapas_permitidas !== undefined) perms.etapas_permitidas = doPessoa.etapas_permitidas;
    }

    u.permissions = perms;
    u.perfil_id = row.perfil_id || null;
    if (row.type) u.type = row.type;
    try {
      localStorage.setItem('a1_user', JSON.stringify(u));
    } catch {}
    return u.permissions;
  } catch {
    return null;
  } // erro de rede: mantém o que já tem
}

// Cache de módulos por sessão — evita 1 round-trip a cada página/navegação.
// É limpo no login/logout para refletir mudanças de plano/liberação.
export const _a1ModMemo = {};
// Prefixo v2: invalida de uma vez as entradas "não liberado" que ficaram
// gravadas por engano nos navegadores (ver a1HasModule). Sem isso, quem já
// tinha o cache envenenado continuaria trancado até limpar o navegador.
export const _A1_MOD_PREFIX = 'a1_mod2_';
export function a1ClearModuleCache() {
  for (const k in _a1ModMemo) delete _a1ModMemo[k];
  acessosMemo = null;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (key && (key.indexOf(_A1_MOD_PREFIX) === 0 || key.indexOf('a1_mod_') === 0)) {
        sessionStorage.removeItem(key);
      }
    }
  } catch {}
}

// ═══ Módulos e permissões, numa pergunta só ═════════════════════════════════
//
// POR QUE ISTO EXISTE
// Abrir uma tela fazia uma pergunta ao banco por módulo (nove) e outra por
// painel (seis), em ondas que esperavam uma pela outra; no Dashboard do Repasse
// eram 27 das 47 requisições. Com o servidor longe, cada onda custa ~130 ms de
// viagem antes de qualquer dado. a1_acessos_tela responde tudo de uma vez, com
// as MESMAS funções (a1_has_module e a1_perm) que respondiam uma a uma.
//
// A regra "não consegui perguntar" continua inteira: valor que não veio como
// true ou false é null, null não é guardado, e quem lê decide o que fazer.
//
// Banco sem a função (404: o SQL ainda não rodou) cai no caminho de antes.
export const A1_ACESSOS_MODULOS = [
  'crm',
  'PRE_ANALISE',
  'DISPOSICAO',
  'COMERCIAL',
  'repasse',
  'registro',
  'LOCACAO',
  'financeiro',
  'ATENDIMENTO'
];
export const A1_ACESSOS_PERMS = [
  'ver_dashboard_lead',
  'ver_dashboard_pre_analise',
  'ver_dashboard_venda',
  'ver_dashboard_disposicao',
  'ver_dashboard_repasse',
  'ver_dashboard_registro'
];
// Um minuto: navegar entre telas não pergunta de novo, e módulo ligado (ou
// revogado) no superadmin aparece logo. O cache antigo guardava o "sim" até a
// aba fechar e perguntava o "não" em toda página.
export const A1_ACESSOS_VALE = 60_000;
const ACESSOS_GUARDA = _A1_MOD_PREFIX + 'acessos';
/** @type {{chave: string, em: number, pedido: Promise<any>}|null} */
let acessosMemo = null;

/** Só o que é booleano de verdade; o resto não foi respondido. */
function soBooleanos(o) {
  const r = {};
  if (o && typeof o === 'object') for (const k in o) if (o[k] === true || o[k] === false) r[k] = o[k];
  return r;
}
function acessosGuardados(chave) {
  try {
    const g = JSON.parse(sessionStorage.getItem(ACESSOS_GUARDA) || 'null');
    const idade = g ? Date.now() - g.em : -1;
    if (g && g.chave === chave && idade >= 0 && idade < A1_ACESSOS_VALE) return g;
  } catch {}
  return null;
}
async function perguntarAcessos(chave) {
  try {
    const res = await fetch(A1.rpc('a1_acessos_tela'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_modulos: A1_ACESSOS_MODULOS, p_perms: A1_ACESSOS_PERMS })
    });
    if (res.status === 404) return { semFuncao: true };
    if (!res.ok) return null;
    const j = await res.json();
    if (!j || typeof j !== 'object' || !j.modulos || !j.perms) return { semFuncao: true };
    const r = { chave, em: Date.now(), modulos: soBooleanos(j.modulos), perms: soBooleanos(j.perms) };
    // Resposta incompleta não é guardada: o que faltou precisa ser perguntado
    // de novo na próxima tela, e não virar "não" por um minuto.
    if (
      A1_ACESSOS_MODULOS.every(k => k in r.modulos) &&
      A1_ACESSOS_PERMS.every(k => k in r.perms) &&
      A1.token === chave
    ) {
      try {
        sessionStorage.setItem(ACESSOS_GUARDA, JSON.stringify(r));
      } catch {}
    }
    return r;
  } catch {
    return null; // rede fora: não perguntei
  }
}

/**
 * {modulos, perms}; {semFuncao:true} quando o banco ainda não tem a função; null
 * quando não deu para perguntar. Quem chama junto recebe a mesma resposta, sem
 * outra ida ao banco; pergunta que falhou não fica na memória.
 */
export function a1Acessos() {
  const chave = A1.token || '';
  if (acessosMemo && acessosMemo.chave === chave) return acessosMemo.pedido;
  const g = acessosGuardados(chave);
  const pedido = g ? Promise.resolve(g) : perguntarAcessos(chave);
  const meu = { chave, em: Date.now(), pedido };
  acessosMemo = meu;
  pedido.then(r => {
    if (!r && acessosMemo === meu) acessosMemo = null;
  });
  return pedido;
}

// Verifica se o tenant possui um módulo.
// Retorna true | false | null — null = o servidor NÃO respondeu (rede/instabilidade).
// Distinguir "o servidor disse que não" de "não consegui perguntar" é essencial:
// tratar os dois como false trancava o cliente fora do sistema por uma falha
// passageira. Só resultado POSITIVO é persistido no caminho antigo; negativo
// fica só em memória (revalidado no próximo carregamento, que é barato).
export async function a1HasModule(moduleKey) {
  const ck = `${A1.slug || ''}:${moduleKey}`;
  if (ck in _a1ModMemo) return _a1ModMemo[ck];
  if (A1_ACESSOS_MODULOS.includes(moduleKey)) {
    const a = await a1Acessos();
    if (!a) return null;
    if (!a.semFuncao) {
      const v = a.modulos[moduleKey];
      if (v !== true && v !== false) return null;
      _a1ModMemo[ck] = v;
      return v;
    }
  }
  try {
    if (sessionStorage.getItem(_A1_MOD_PREFIX + ck) === '1') {
      _a1ModMemo[ck] = true;
      return true;
    }
  } catch {}
  try {
    const res = await fetch(A1.rpc('a1_has_module'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_module_key: moduleKey })
    });
    if (!res.ok) return null; // servidor indisponível — indeterminado, não cacheia
    const v = (await res.json()) === true;
    _a1ModMemo[ck] = v;
    if (v) {
      try {
        sessionStorage.setItem(_A1_MOD_PREFIX + ck, '1');
      } catch {}
    }
    return v;
  } catch {
    return null;
  } // erro de rede — indeterminado, não cacheia
}

// Resolve a "home" do cliente: o primeiro módulo que ele realmente possui.
// Ordem de preferência — CRM (início da jornada) antes de repasse/registro.
// As sondagens rodam em paralelo (memoizadas) para não empilhar round-trips.
export async function a1ModuleHome() {
  const slug = A1.slug || '';
  const order = ['crm', 'repasse', 'registro'];
  const have = await Promise.all(order.map(m => a1HasModule(m)));
  const idx = have.findIndex(v => v === true);
  return idx >= 0 ? `/${slug}/${order[idx]}` : `/${slug}/repasse`;
}

// Module guard — se o cliente não tem o módulo, redireciona para o módulo que ele
// possui (ex.: imobiliária cai no /crm em vez de ver o repasse). Só mostra a tela
// bloqueada quando o cliente não tem nenhum módulo.
export async function a1RequireModule(moduleKey) {
  if (sessionStorage.getItem('a1_sa_mode')) return; // SA impersonation bypasses module check
  const has = await a1HasModule(moduleKey);
  if (has === true) return;
  // Indeterminado (servidor fora do ar): libera a passagem em vez de trancar o
  // cliente fora. O acesso real aos dados continua protegido por RLS no banco.
  if (has === null) return;

  const home = await a1ModuleHome();
  const here = window.location.pathname.replace(/\/$/, '');
  if (home && !here.endsWith(home)) {
    window.location.href = home;
    throw new Error('redirecting_to_home');
  }

  document.body.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:center;height:100vh;background:#09201D;color:#6B827D;font-family:system-ui">
      <div style="text-align:center">
        <div style="font-size:3rem;margin-bottom:1rem">🔒</div>
        <h2 style="color:#f1f5f9;margin:0 0 .5rem">Nenhum módulo liberado</h2>
        <p style="margin:0 0 1.5rem">Contate o administrador para liberar um módulo.</p>
        <button data-acao="a1Logout" style="color:#6366f1;background:none;cursor:pointer;border:1px solid #6366f1;padding:.5rem 1.25rem;border-radius:.5rem">Sair</button>
      </div>
    </div>`;
  throw new Error('module_locked');
}

// OBSOLETA para controle de cota. O limite de acessos simultâneos passou a ser
// imposto DENTRO de a1_login/a1_partner_login, sobre a tabela de sessões — que o
// navegador não alcança. Contar por a1_presence era furável: essa tabela é
// escrita pelo próprio cliente, então bastava não bater (ou apagar a linha) para
// sumir da contagem. Mantida apenas para exibição de "quem está online".
export async function a1ActiveCount(tenantId, excludeKey) {
  const since = new Date(Date.now() - 90_000).toISOString();
  const url = `${A1.rest('a1_presence')}?tenant_id=eq.${tenantId}&last_seen=gte.${encodeURIComponent(since)}&select=user_key`;
  const rows = await fetch(url, { headers: A1.headers() })
    .then(r => r.json())
    .catch(() => []);
  if (!Array.isArray(rows)) return 0;
  const keys = new Set(rows.map(r => r.user_key).filter(k => k && k !== excludeKey));
  return keys.size;
}

// Confirma no servidor que esta sessão ainda é a sessão válida daquele login.
// FALSE = a conta entrou em outro aparelho (sessão única) ou a vaga foi perdida:
// o servidor já encerrou a sessão e o usuário precisa entrar de novo.
// Falha de rede NÃO derruba ninguém — só a recusa explícita do servidor.
export async function a1TouchSession() {
  if (!A1.token) return true;
  try {
    const res = await fetch(A1.rpc('a1_touch_session'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({})
    });
    if (!res.ok) return true;
    // O banco responde pela sessão E pela conta: a1_touch_session devolve false
    // também para cliente suspenso ou cancelado (2026-09-19_suspensao_conta_imediata),
    // e poupa a sessão de suporte. A segunda pergunta que havia aqui, sobre o
    // status do cliente, custava uma ida a mais por batida, em toda aba aberta.
    return (await res.json()) !== false;
  } catch {
    return true;
  }
}

export async function a1TenantStatusAtual() {
  const u = A1.user;
  if (!u || !u.tenant_id) return null;
  try {
    const res = await fetch(
      `${A1.rest('a1_tenants')}?id=eq.${encodeURIComponent(u.tenant_id)}&select=status&limit=1`,
      { headers: A1.headers() }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) && rows[0] ? rows[0].status || null : null;
  } catch {
    return null;
  }
}

// Encerra a sessão local e manda para o login explicando o motivo.
export function a1SessionEnded(motivo) {
  const slug = A1.slug || '';
  a1ClearModuleCache();
  ['a1_token', 'a1_user', 'a1_slug'].forEach(k => {
    try {
      localStorage.removeItem(k);
    } catch {}
  });
  window.location.href =
    (slug ? `/${slug}/login` : '/') + '?motivo=' + encodeURIComponent(motivo || 'encerrada');
}

// So e chamado depois de o banco recusar a sessao. Evita dizer "outro acesso"
// quando a causa real foi a suspensao administrativa da conta.
export async function a1MotivoSessaoEncerrada() {
  try {
    const res = await fetch(A1.rpc('a1_tenant_status_publico'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({ p_tenant_slug: A1.slug })
    });
    if (res.ok && (await res.json()) === 'suspended') return 'conta_suspensa';
  } catch {}
  // Bancos que ainda nao receberam a migration nao possuem o RPC acima, mas a
  // sessao antiga ainda consegue ler o status do proprio tenant.
  if ((await a1TenantStatusAtual()) === 'suspended') return 'conta_suspensa';
  return 'outro_acesso';
}

// Presence heartbeat. Retorna true/false (sucesso) — usado por a1StartHeartbeat
// para parar de tentar quando a sessão está claramente inválida/expirada.
export async function a1Heartbeat(moduleName) {
  const user = A1.user;
  if (!user || !A1.token) return true; // nada a fazer, não é falha
  try {
    const res = await fetch(A1.rest('a1_presence'), {
      method: 'POST',
      headers: A1.upsertHeaders(),
      body: JSON.stringify({
        // Sem tenant_id o RLS recusa a linha (401), e a tela nunca via: nenhuma
        // presença era gravada pelo batimento.
        tenant_id: user.tenant_id,
        user_key: `${user.tenant_id}::${user.id}`,
        name: user.name,
        role: user.role,
        module: moduleName,
        last_seen: new Date().toISOString()
      })
    });
    return res.ok;
  } catch {
    return false;
  }
}

// ═══ Modo manutenção ════════════════════════════════════════════════════════
// A tranca de verdade está no banco: a1_login e a1_partner_login recusam
// entrada nova enquanto a chave estiver ligada. O que está aqui cuida de quem
// JÁ estava dentro — a tela cobre o sistema com o aviso, para que ninguém salve
// por cima do que está sendo mexido.
//
// Por que a trava para sessão viva não está no banco: ela teria que morar em
// a1_sessao(), chamada por TODA política em TODA consulta. Custo alto e
// permanente para uma janela que dura duas horas por mês.

export function a1MsgManutencao(data) {
  const base = (data && data.mensagem) || 'O sistema está em manutenção no momento.';
  if (!data || !data.ate) return base;
  const d = new Date(data.ate);
  if (isNaN(d)) return base;
  return `${base} Previsão de volta: ${d.toLocaleString('pt-BR')}.`;
}

// Devolve o estado, ou NULL quando não deu para perguntar. A diferença importa:
// "não consegui perguntar" não é "não tem manutenção", e muito menos "tem" —
// uma falha de rede não pode nem cobrir a tela de quem está trabalhando, nem
// descobrir a tela de quem deveria estar parado. Null = não mexe em nada.
// Banco sem a função (SQL ainda não rodado) cai aqui também, e o sistema segue
// funcionando como antes.
export async function a1ManutencaoEstado() {
  try {
    const res = await fetch(A1.rpc('a1_manutencao_estado'), {
      method: 'POST',
      headers: A1.headers(),
      body: JSON.stringify({})
    });
    if (!res.ok) return null;
    const d = await res.json();
    return d && typeof d === 'object' ? d : null;
  } catch {
    return null;
  }
}

export function a1TelaManutencao(estado) {
  if (document.getElementById('a1-manutencao')) return;
  const msg = (estado && estado.mensagem) || 'Estamos fazendo uma manutenção preventiva no sistema.';
  let volta = '';
  if (estado && estado.ate) {
    const d = new Date(estado.ate);
    if (!isNaN(d)) volta = `Previsão de volta: <b>${d.toLocaleString('pt-BR')}</b>`;
  }
  const el = document.createElement('div');
  el.id = 'a1-manutencao';
  el.setAttribute(
    'style',
    'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;' +
      'justify-content:center;padding:1.5rem;background:#06322F;color:#EAFBF8;' +
      "font-family:system-ui,-apple-system,'Segoe UI',sans-serif;text-align:center"
  );
  el.innerHTML =
    '<div style="max-width:520px">' +
    '<div style="font-size:.7rem;font-weight:700;letter-spacing:.35em;color:#3BF0DE;' +
    'text-transform:uppercase;margin-bottom:1.5rem">Manutenção</div>' +
    '<div style="font-size:1.55rem;line-height:1.35;margin-bottom:1rem">' +
    a1EscapaTexto(msg) +
    '</div>' +
    (volta ? `<div style="font-size:.95rem;color:#8FDDD3;margin-bottom:1.5rem">${volta}</div>` : '') +
    '<div style="font-size:.85rem;line-height:1.6;color:rgba(143,221,211,.75)">' +
    'Nenhum dado é perdido — tudo volta exatamente como você deixou.<br>' +
    'Esta tela se atualiza sozinha assim que o sistema voltar.</div>' +
    '</div>';
  document.body.appendChild(el);
}

// Escapa aqui dentro porque auth.js não tem acesso ao esc() das telas, e a
// mensagem vem do banco: texto de terceiro entrando em innerHTML é injeção.
export function a1EscapaTexto(t) {
  return String(t == null ? '' : t).replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  );
}

export let A1_EM_MANUTENCAO = false;

export async function a1ConferirManutencao() {
  const est = await a1ManutencaoEstado();
  if (!est) return; // não perguntei: não mexo
  if (est.ativa && !A1_EM_MANUTENCAO) {
    A1_EM_MANUTENCAO = true;
    a1TelaManutencao(est);
    return;
  }
  // Acabou a manutenção: recarrega em vez de só tirar a cobertura. O que estava
  // na tela foi carregado antes da manutenção e provavelmente está velho.
  if (!est.ativa && A1_EM_MANUTENCAO) window.location.reload();
}

// Para as telas que não têm heartbeat (tenant-admin, workflow). Onde há
// heartbeat, a conferência já anda junto com ele.
export function a1VigiarManutencao() {
  a1ConferirManutencao();
  return setInterval(a1ConferirManutencao, 50_000);
}

// O batimento. A cada ciclo confirma a sessão no banco (é ela que segura a vaga
// de acesso simultâneo e que descobre o login em outro aparelho); com a aba à
// vista, também confere a manutenção e registra a presença ("quem está online").
//
// ABA ESCONDIDA SÓ TOCA A SESSÃO. Presença e manutenção não servem a quem não
// está olhando, e uma pessoa com seis abas esquecidas gastava 24 idas ao banco
// por ciclo. Ao voltar para a aba, a conferência roda na hora.
//
// O batimento inteiro parava depois de três presenças recusadas, para uma aba
// com sessão vencida não martelar o banco para sempre. Como a presença era
// SEMPRE recusada (faltava o tenant_id), ele parava em dois minutos e meio para
// todo mundo, e com ele a conferência da sessão. Hoje quem encerra o ciclo é a
// resposta do banco sobre a sessão; três recusas desligam só a presença.
export function a1StartHeartbeat(moduleName) {
  let fails = 0,
    id = null,
    encerrada = false;
  const bater = async () => {
    if (encerrada) return;
    const aVista = !document.hidden;
    // A chave geral do superadmin. Vai junto do heartbeat porque a batida já
    // existe: quem está dentro descobre a manutenção em até um ciclo (~50s),
    // sem um segundo temporizador só para isso.
    if (aVista) a1ConferirManutencao();

    // Se outra pessoa entrou com este mesmo login, o servidor já encerrou esta
    // sessão: quem estava logado cai aqui, em até um ciclo (~50s).
    if (!(await a1TouchSession())) {
      encerrada = true;
      if (id) clearInterval(id);
      a1SessionEnded(await a1MotivoSessaoEncerrada());
      return;
    }
    if (!aVista || fails >= 3) return;
    fails = (await a1Heartbeat(moduleName)) ? 0 : fails + 1;
  };
  id = setInterval(bater, 50_000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !encerrada) a1ConferirManutencao();
  });
  bater();
  return id;
}

// User creation with limit check
export async function a1CreateUser({ name, cpf, password, role = 'user', email = '' }) {
  const canAdd = await fetch(A1.rpc('a1_can_add_user'), {
    method: 'POST',
    headers: A1.headers(),
    body: JSON.stringify({})
  }).then(r => r.json());

  if (!canAdd) throw new Error('Limite de usuários atingido. Contrate mais slots.');

  const password_hash = await hashPassword(password);

  // `select=` explícito: com return=representation o PostgREST devolve a linha
  // inteira, e a coluna da senha não é legível por ninguém. Sem ele, o banco
  // recusava a criação toda.
  const res = await fetch(`${A1.rest('a1_users')}?select=id,name,cpf,email,role,is_active,created_at`, {
    method: 'POST',
    headers: A1.returnHeaders(),
    body: JSON.stringify({
      name,
      email,
      cpf: cpf.replace(/\D/g, ''),
      password_hash,
      role
    })
  });

  if (!res.ok) {
    const err = await res.json();
    const msg = err?.message || '';
    if (msg.includes('unique')) throw new Error('Já existe um usuário com este CPF.');
    throw new Error('Erro ao criar usuário.');
  }

  return res.json();
}
