// ─── Superadmin › Acessar como ───────────────────────────────────────────
// Abre o sistema na conta do cliente, com sessão marcada.
import { acoes } from '../../../shared/ui/acoes.js';
import { expor } from '../../../shared/utils/expor.js';
import { saHeaders, saRest, toast } from '../base.js';
import { TENANTS } from '../estado.js';

// Alcançáveis pela suíte de testes e por sondas typeof. Ver src/shared/utils/expor.js.
expor({
  acessarComo
});

// O que cada data-acao desta tela faz. Ver src/shared/ui/acoes.js.
acoes({
  accessTenant: el => accessTenant(el.dataset.tenantId, el.dataset.slug, el.dataset.tenantName),
  acessarComo: el =>
    acessarComo(
      el.dataset.tenantId,
      el.dataset.slug,
      el.dataset.tenantName,
      el.dataset.userId,
      el.dataset.papel,
      el.dataset.nome
    )
});

// ─── Superadmin Impersonation ─────────────────────────────────────────────────
// Cria a sessão diretamente com a Service Role Key (ignora RLS por natureza) em
// vez de fingir um login real via a1_login. Isso evita dois problemas do método
// antigo: (1) a1_login aplica o limite de acessos simultâneos do PLANO do
// cliente — suporte nunca deveria ficar bloqueado pela própria licença do
// cliente; (2) a troca temporária de senha do usuário, que se algo falhasse no
// meio do caminho arriscava deixar a senha do cliente trocada.
// Entrar como o gestor do cliente. É o atalho do dia a dia; para entrar como
// uma pessoa específica, o botão "Acessar" de cada linha na janela de usuários.
async function accessTenant(tenantId, slug, tenantName) {
  const users = await fetch(
    `${saRest('a1_users')}?tenant_id=eq.${tenantId}&is_active=eq.true&order=created_at.asc&limit=10`,
    { headers: saHeaders() }
  )
    .then(r => r.json())
    .catch(() => []);
  const owner = users.find(u => u.role === 'owner') || users.find(u => u.role === 'admin') || users[0];
  if (!owner) {
    toast('Nenhum usuário ativo encontrado neste cliente.', 'error');
    return;
  }
  return acessarComo(tenantId, slug, tenantName, owner.id, owner.role, owner.name);
}

// Abre uma sessão como QUALQUER pessoa do cliente — gestor, correspondente,
// analista ou corretor. Problema de cliente quase nunca é do sistema inteiro:
// é daquele usuário, com aquelas permissões, naquela tela. Entrar como o gestor
// para investigar o corretor mostra justamente o que não se quer ver.
//
// papel === 'partner' significa que o id é de a1_partners, e aí a sessão do
// navegador precisa carregar type/permissions — sem isso a pessoa entraria com
// permissão vazia e a investigação diria a coisa errada.
async function acessarComo(tenantId, slug, tenantName, userId, papel, nome) {
  toast(`Abrindo "${tenantName}" como ${nome}...`, 'info');
  try {
    let extra = {};
    // O id que vai para a SESSÃO nem sempre é o id que veio da lista.
    //
    // a1_sessions.user_id tem chave estrangeira para a1_users. Um corretor ou
    // correspondente NÃO tem linha lá: ele vive em a1_partners. Mandar o id de
    // parceiro direto era o que devolvia 409 Conflict — o Postgres recusando
    // uma referência que não existe do outro lado.
    //
    // O login de verdade resolve isso criando um "usuário-sombra" em a1_users
    // com o mesmo CPF, e é o id DELE que vai para a sessão (ver
    // a1_partner_login em sql/2026-08-24_sessao_unica_e_limite.sql). Aqui se
    // faz o mesmo, para a sessão de suporte ser idêntica à que a pessoa teria.
    let idSessao = userId;
    if (papel === 'partner') {
      const [pt] = await fetch(
        `${saRest('a1_partners')}?id=eq.${userId}&select=name,type,permissions,developments,region,cpf,password_hash,tenant_id`,
        { headers: saHeaders() }
      )
        .then(r => r.json())
        .catch(() => []);
      if (!pt) throw new Error('Usuário não encontrado em a1_partners.');
      extra = {
        type: pt.type,
        permissions: pt.permissions || {},
        developments: pt.developments,
        region: pt.region
      };

      const cpf = String(pt.cpf || '').replace(/\D/g, '');
      if (!cpf) {
        // Não é limitação do suporte: é que a1_partner_login procura o parceiro
        // PELO CPF. Sem CPF esta pessoa não consegue entrar no sistema de jeito
        // nenhum, e não há sessão dela para reproduzir.
        throw new Error(
          'Este cadastro não tem CPF, então não tem login. ' +
            'Cadastre o CPF em Configurações › Corretores para que ele possa entrar.'
        );
      }

      const [sombra] = await fetch(
        `${saRest('a1_users')}?tenant_id=eq.${pt.tenant_id || tenantId}&cpf=eq.${cpf}&select=id`,
        { headers: saHeaders() }
      )
        .then(r => r.json())
        .catch(() => []);

      if (sombra) {
        idSessao = sombra.id;
      } else {
        // Parceiro que nunca entrou ainda não tem sombra. Cria igual ao login,
        // inclusive o hash: assim, quando ele entrar de verdade, encontra a
        // mesma linha em vez de uma duplicada.
        const criado = await fetch(saRest('a1_users'), {
          method: 'POST',
          headers: { ...saHeaders(), Prefer: 'return=representation' },
          body: JSON.stringify({
            tenant_id: pt.tenant_id || tenantId,
            name: pt.name,
            cpf,
            password_hash: pt.password_hash || '',
            role: 'partner',
            is_active: true
          })
        })
          .then(r => (r.ok ? r.json() : []))
          .catch(() => []);
        if (!criado[0]) throw new Error('Não foi possível preparar a sessão deste parceiro.');
        idSessao = criado[0].id;
      }
    }

    const res = await fetch(saRest('a1_sessions'), {
      method: 'POST',
      headers: { ...saHeaders(), Prefer: 'return=representation' },
      // origem 'suporte' tira esta visita da conta de acessos do cliente no
      // Monitor E do teto de acessos simultâneos. Sem isso, o nosso próprio
      // suporte ocuparia uma vaga paga e poderia trancar um usuário de verdade
      // para fora — ver a1_ativos em sql/2026-09-08_suporte_nao_ocupa_vaga.sql.
      body: JSON.stringify({ tenant_id: tenantId, user_id: idSessao, role: papel, origem: 'suporte' })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `Falha ao criar sessão (HTTP ${res.status})`);
    }
    const [session] = await res.json();
    if (!session || !session.token) throw new Error('Sessão criada sem token.');

    localStorage.setItem('a1_token', session.token);
    localStorage.setItem('a1_slug', slug);
    localStorage.setItem(
      'a1_user',
      JSON.stringify({
        id: userId,
        name: nome,
        role: papel,
        tenant_id: tenantId,
        tenant_name: tenantName,
        plan: 'enterprise',
        max_users: 9999,
        status: (TENANTS.find(t => t.id === tenantId) || {}).status || 'active',
        trial_ends_at: null,
        ...extra
      })
    );
    // Pop-up de aviso não pode atrapalhar quem entrou para investigar.
    try {
      localStorage.removeItem('a1_avisos_vistos');
    } catch {}

    // Marca a aba como sessão de suporte. auth.js já tinha o bypass do guard de
    // módulo ("a1_sa_mode"), mas NADA no sistema definia essa chave — o bypass
    // nascera morto, e o superadmin era barrado como um usuário comum. A aba
    // aberta por window.open herda uma cópia deste sessionStorage.
    try {
      sessionStorage.setItem('a1_sa_mode', '1');
      // limpa cache de módulo herdado (evita levar estado velho para a nova aba)
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i);
        if (k && (k.indexOf('a1_mod2_') === 0 || k.indexOf('a1_mod_') === 0)) sessionStorage.removeItem(k);
      }
    } catch {}

    // ABRE PELA GERAL, como qualquer login. Aqui havia uma escolha própria — o
    // primeiro módulo licenciado, na ordem do tipo de cliente — e era ela que
    // fazia o superadmin cair sempre no Repasse ao acessar um cliente. Duas
    // regras para a mesma pergunta ("por onde o sistema abre?") divergem no
    // primeiro ajuste, e foi o que aconteceu: o login passou a abrir na Geral e
    // este ficou para trás. A regra é uma só, e é a do login.
    //
    // O despachante continua sendo a exceção, pelo mesmo motivo de lá: o
    // Registro é o único módulo dele.
    // `extra.type` já foi lido de a1_partners logo acima, nesta mesma função —
    // é o tipo REAL da pessoa, e não um palpite a partir da lista da tela.
    const _home = extra && extra.type === 'despachante' ? 'registro' : 'geral';
    abrirSemSessaoSa(`/${slug}/${_home}`);
    toast(`Sessão aberta como ${nome} (${tenantName}).`, 'success');
  } catch (e) {
    toast('Erro ao acessar cliente: ' + (e.message || 'desconhecido'), 'error');
  }
}

// Abre a aba do cliente SEM a sessão do superadmin. O navegador copia o
// sessionStorage inteiro para a aba que nasce de window.open, e o token do
// superadmin ia junto: qualquer script plantado nos dados do cliente
// (`sessionStorage.a1_sa_sessao`) virava superadmin de todos os clientes. A
// chave sai antes da cópia e volta logo depois; esta aba não percebe.
//
// `noopener` não serve: a aba nova não herdaria nada, nem o a1_sa_mode, e a
// sessão de suporte seria barrada como um usuário comum. Por isso o opener é
// cortado à mão, logo depois de abrir.
function abrirSemSessaoSa(endereco) {
  const sessao = sessionStorage.getItem('a1_sa_sessao');
  sessionStorage.removeItem('a1_sa_sessao');
  let w = null;
  try {
    w = window.open(endereco, '_blank');
    if (w) w.opener = null;
  } finally {
    if (sessao !== null) sessionStorage.setItem('a1_sa_sessao', sessao);
  }
  return w;
}
