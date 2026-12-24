-- =============================================================================
-- ASSINATURA ELETRÔNICA: CLICKSIGN, DOCUSIGN E ZAPSIGN
--
-- POR QUE EXISTE
--   O contrato saía do sistema: alguém baixava o arquivo, subia no site do
--   provedor, digitava cada signatário e depois voltava para marcar "assinado"
--   à mão. Agora o contrato vai daqui, o andamento aparece aqui e o "assinado"
--   se marca sozinho, com o PDF assinado guardado no processo.
--
-- COMO FUNCIONA
--   1. O gestor conecta a conta que a empresa JÁ TEM em um ou mais provedores
--      (Configurações › Integrações). Quem cobra pela assinatura é o provedor.
--   2. No contrato (Comercial ou Locação), quem tem permissão escolhe quem
--      assina. A função assinaturas envia o PDF e guarda o pedido aqui.
--   3. O provedor avisa a cada assinatura. O aviso é só um toque na campainha:
--      a função SEMPRE pergunta ao provedor o estado do documento antes de
--      gravar. Um aviso forjado não consegue marcar contrato como assinado.
--
-- O QUE FOI DECIDIDO
--   - Enviar exige a mesma permissão de marcar assinado (co_contrato, gerente
--     ou gestor). Quem envia escolhe os e-mails; se quem vende pudesse mandar
--     para o próprio e-mail, a exigência de contrato assinado deixaria de valer.
--   - "Assinado" só quando TODOS assinaram. A Clicksign encerra o documento no
--     prazo mesmo faltando gente: aqui isso é "incompleta" e não marca nada.
--   - Um pedido aberto por documento: índice único, não conferência da tela.
--   - A chave do provedor fica no cofre do Supabase (vault). Nenhuma tela lê.
--   - O PDF original continua em a1_assinaturas.arquivo; o contrato passa a
--     apontar para o assinado.
--
-- O QUE MUDA NO QUE JÁ EXISTE
--   Três políticas novas no Storage, que só alcançam arquivos com o nome
--   "assinado_{id}.pdf" (não existe nenhum hoje).
--   E a1_co_guarda_contrato: além de quem já podia, aceita a marcação feita
--   pela própria assinatura eletrônica (a1_assinatura_aplicar). Nenhuma linha
--   de nenhum cliente é alterada. Nasce desligado: sem conta conectada, nada
--   aparece no contrato.
--
-- ORDEM: este arquivo, depois a função assinaturas, depois a tela.
-- Pode rodar de novo.
-- =============================================================================
begin;

-- ── 1. A conta de cada empresa ──────────────────────────────────────────────
create table if not exists public.a1_assinatura_conexoes (
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  provedor text not null check (provedor in ('clicksign', 'docusign', 'zapsign')),
  ambiente text not null default 'producao' check (ambiente in ('producao', 'teste')),
  conta text check (conta is null or length(conta) <= 200),
  -- fim do endereço que o provedor chama: diz de que empresa é o aviso
  codigo text not null unique check (codigo ~ '^[0-9a-f]{48}$'),
  segredo_id uuid not null,
  padrao boolean not null default false,
  problema text,
  -- a autorização da DocuSign vence em 30 dias sem uso; a agenda renova antes
  renovar_em timestamptz,
  conectado_em timestamptz not null default now(),
  conectado_por uuid,
  atualizado_em timestamptz not null default now(),
  primary key (tenant_id, provedor)
);
create unique index if not exists a1_assinatura_conexoes_padrao on public.a1_assinatura_conexoes (tenant_id) where padrao;

-- ── 2. Cada pedido de assinatura ────────────────────────────────────────────
create table if not exists public.a1_assinaturas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  co_contrato_id uuid references public.a1_co_contratos(id) on delete cascade,
  lc_contrato_id uuid references public.a1_lc_contratos(id) on delete cascade,
  lc_documento text check (lc_documento is null or lc_documento ~ '^[a-z_]{3,40}$'),
  provedor text not null check (provedor in ('clicksign', 'docusign', 'zapsign')),
  titulo text not null check (length(titulo) between 3 and 200),
  -- preparando: ainda não chegou ao provedor. enviada: aguardando as pessoas.
  -- incompleta: o provedor encerrou sem todo mundo assinar. erro: não foi.
  situacao text not null default 'preparando' check (situacao in
    ('preparando', 'enviada', 'assinada', 'recusada', 'cancelada', 'expirada', 'incompleta', 'erro')),
  externo jsonb not null default '{}'::jsonb,
  arquivo text not null,
  arquivo_assinado text,
  mensagem text check (mensagem is null or length(mensagem) <= 1000),
  em_ordem boolean not null default false,
  prazo date not null,
  motivo text,
  criado_por uuid,
  criado_em timestamptz not null default now(),
  enviado_em timestamptz,
  concluido_em timestamptz,
  conferido_em timestamptz,
  conferir_em timestamptz,
  tentativas int not null default 0,
  constraint a1_assinaturas_um_documento check (
    (co_contrato_id is not null and lc_contrato_id is null and lc_documento is null)
    or (co_contrato_id is null and lc_contrato_id is not null and lc_documento is not null))
);
create unique index if not exists a1_assinaturas_co_aberta on public.a1_assinaturas (co_contrato_id)
  where co_contrato_id is not null and situacao in ('preparando', 'enviada');
create unique index if not exists a1_assinaturas_lc_aberta on public.a1_assinaturas (lc_contrato_id, lc_documento)
  where lc_contrato_id is not null and situacao in ('preparando', 'enviada');
create index if not exists a1_assinaturas_co_idx on public.a1_assinaturas (co_contrato_id, criado_em desc);
create index if not exists a1_assinaturas_lc_idx on public.a1_assinaturas (lc_contrato_id, criado_em desc);
create index if not exists a1_assinaturas_tenant_idx on public.a1_assinaturas (tenant_id);
create index if not exists a1_assinaturas_agenda on public.a1_assinaturas (conferir_em) where conferir_em is not null;

create table if not exists public.a1_assinatura_pessoas (
  id uuid primary key default gen_random_uuid(),
  assinatura_id uuid not null references public.a1_assinaturas(id) on delete cascade,
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  ordem int not null check (ordem between 1 and 20),
  nome text not null check (length(nome) between 3 and 100),
  email text not null check (length(email) between 5 and 100),
  papel text not null default 'parte' check (papel in
    ('parte', 'comprador', 'vendedor', 'locador', 'locatario', 'fiador', 'corretor', 'representante', 'testemunha')),
  externo_id text,
  link text,
  situacao text not null default 'pendente' check (situacao in ('pendente', 'assinou', 'recusou')),
  assinou_em timestamptz,
  unique (assinatura_id, ordem),
  unique (assinatura_id, email)
);
create index if not exists a1_assinatura_pessoas_tenant_idx on public.a1_assinatura_pessoas (tenant_id);

-- Volta da autorização da DocuSign: vale 10 minutos e só para quem começou.
create table if not exists public.a1_assinatura_oauth (
  estado text primary key check (estado ~ '^[0-9a-f]{64}$'),
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  usuario uuid not null,
  expira_em timestamptz not null default now() + interval '10 minutes'
);
create index if not exists a1_assinatura_oauth_tenant_idx on public.a1_assinatura_oauth (tenant_id);
-- Código de uso único do agendador (o mesmo desenho da cobrança).
create table if not exists public.a1_assinatura_chamadas (
  codigo text primary key,
  criado_em timestamptz not null default now()
);

-- Sem política nenhuma, de propósito: a tela só lê pelas funções daqui.
alter table public.a1_assinatura_conexoes enable row level security;
alter table public.a1_assinaturas enable row level security;
alter table public.a1_assinatura_pessoas enable row level security;
alter table public.a1_assinatura_oauth enable row level security;
alter table public.a1_assinatura_chamadas enable row level security;
revoke all on public.a1_assinatura_conexoes, public.a1_assinaturas, public.a1_assinatura_pessoas,
  public.a1_assinatura_oauth, public.a1_assinatura_chamadas from public, anon, authenticated;

-- A chave sai do cofre junto com a conexão (desconectar ou excluir a empresa).
create or replace function public.a1_assinatura_conexao_limpa()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  delete from vault.secrets where id = old.segredo_id;
  return old;
end $$;
drop trigger if exists trg_assinatura_conexao_limpa on public.a1_assinatura_conexoes;
create trigger trg_assinatura_conexao_limpa after delete on public.a1_assinatura_conexoes
  for each row execute function public.a1_assinatura_conexao_limpa();

-- ── 3. Quem pode ────────────────────────────────────────────────────────────
create or replace function public.a1_assinatura_gestor()
returns uuid language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if a1_tenant() is null or not a1_e_gestor() then raise exception 'sem_permissao'; end if;
  if not (a1_tem_modulo('COMERCIAL') or a1_tem_modulo('LOCACAO')) then raise exception 'modulo_desabilitado'; end if;
  return a1_tenant();
end $$;

-- Ver o contrato e ver a assinatura dele são a mesma coisa; mexer é outra.
create or replace function public.a1_assinatura_acesso(p_origem text, p_contrato uuid, p_mexer boolean)
returns boolean language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select case p_origem
    when 'comercial' then
      a1_tem_modulo('COMERCIAL')
      and (not p_mexer or a1_e_gestor() or a1_perm('gerente') or a1_perm('co_contrato'))
      and exists (select 1 from a1_co_contratos ct join a1_comerciais c on c.id = ct.comercial_id
                   where ct.id = p_contrato and ct.tenant_id = a1_tenant() and c.tenant_id = a1_tenant()
                     and a1_co_visivel(c.corretor_id, c.empresa_id, c.analista_id, c.correspondente_id))
    when 'locacao' then
      a1_lc_pode() and exists (select 1 from a1_lc_contratos c where c.id = p_contrato and c.tenant_id = a1_tenant())
    else false end;
$$;

-- ── 4. Contas conectadas ────────────────────────────────────────────────────
create or replace function public.a1_assinatura_contas()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor();
begin
  return coalesce((select json_agg(json_build_object(
      'provedor', c.provedor, 'ambiente', c.ambiente, 'conta', c.conta, 'padrao', c.padrao,
      'problema', c.problema, 'conectado_em', c.conectado_em,
      'abertas', (select count(*) from a1_assinaturas a
                   where a.tenant_id = v and a.provedor = c.provedor and a.situacao in ('preparando', 'enviada')))
      order by c.conectado_em)
    from a1_assinatura_conexoes c where c.tenant_id = v), '[]'::json);
end $$;

-- Só a função assinaturas chama (service_role), com a sessão do gestor.
create or replace function public.a1_assinatura_conectar(
  p_provedor text, p_ambiente text, p_conta text, p_codigo text, p_credencial jsonb, p_renovar_em timestamptz default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor(); v_seg uuid;
begin
  perform pg_advisory_xact_lock(hashtext('a1_assinatura_conta:' || v::text));
  select segredo_id into v_seg from a1_assinatura_conexoes where tenant_id = v and provedor = p_provedor;
  if v_seg is not null then
    perform vault.update_secret(v_seg, p_credencial::text);
  else
    v_seg := vault.create_secret(p_credencial::text, 'assinatura:' || p_provedor || ':' || v::text);
  end if;
  insert into a1_assinatura_conexoes as c
    (tenant_id, provedor, ambiente, conta, codigo, segredo_id, padrao, renovar_em, conectado_por)
  values (v, p_provedor, p_ambiente, left(nullif(btrim(p_conta), ''), 200), p_codigo, v_seg,
          not exists (select 1 from a1_assinatura_conexoes x where x.tenant_id = v), p_renovar_em, a1_ator())
  on conflict (tenant_id, provedor) do update set
    ambiente = excluded.ambiente, conta = excluded.conta, codigo = excluded.codigo, problema = null,
    renovar_em = excluded.renovar_em, conectado_em = now(), conectado_por = excluded.conectado_por, atualizado_em = now();
  return json_build_object('ok', true);
end $$;

-- O que a função precisa para falar com o provedor em nome da empresa.
create or replace function public.a1_assinatura_conexao(p_tenant uuid, p_provedor text)
returns json language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select json_build_object('tenant_id', c.tenant_id, 'provedor', c.provedor, 'ambiente', c.ambiente,
           'codigo', c.codigo, 'credencial', s.decrypted_secret::json)
    from a1_assinatura_conexoes c join vault.decrypted_secrets s on s.id = c.segredo_id
   where c.tenant_id = p_tenant and c.provedor = p_provedor;
$$;
create or replace function public.a1_assinatura_minha_conexao(p_provedor text)
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  return a1_assinatura_conexao(a1_assinatura_gestor(), p_provedor);
end $$;

create or replace function public.a1_assinatura_credencial(
  p_tenant uuid, p_provedor text, p_credencial jsonb, p_renovar_em timestamptz)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_seg uuid;
begin
  update a1_assinatura_conexoes set problema = null, renovar_em = p_renovar_em, atualizado_em = now()
   where tenant_id = p_tenant and provedor = p_provedor returning segredo_id into v_seg;
  if v_seg is null then return false; end if;
  perform vault.update_secret(v_seg, p_credencial::text);
  return true;
end $$;

create or replace function public.a1_assinatura_problema(p_tenant uuid, p_provedor text, p_problema text)
returns void language sql security definer set search_path = public, extensions, pg_temp as $$
  update a1_assinatura_conexoes set problema = left(p_problema, 200), atualizado_em = now()
   where tenant_id = p_tenant and provedor = p_provedor and problema is distinct from left(p_problema, 200);
$$;

create or replace function public.a1_assinatura_desconectar(p_provedor text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor();
begin
  perform pg_advisory_xact_lock(hashtext('a1_assinatura_conta:' || v::text));
  delete from a1_assinatura_conexoes where tenant_id = v and provedor = p_provedor;
  if not exists (select 1 from a1_assinatura_conexoes where tenant_id = v and padrao) then
    update a1_assinatura_conexoes set padrao = true
     where tenant_id = v and provedor = (select provedor from a1_assinatura_conexoes where tenant_id = v order by conectado_em limit 1);
  end if;
  return json_build_object('ok', true);
end $$;

create or replace function public.a1_assinatura_definir_padrao(p_provedor text)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor();
begin
  perform pg_advisory_xact_lock(hashtext('a1_assinatura_conta:' || v::text));
  if not exists (select 1 from a1_assinatura_conexoes where tenant_id = v and provedor = p_provedor) then
    raise exception 'conta_nao_conectada'; end if;
  update a1_assinatura_conexoes set padrao = false where tenant_id = v and padrao;
  update a1_assinatura_conexoes set padrao = true where tenant_id = v and provedor = p_provedor;
  return json_build_object('ok', true);
end $$;

create or replace function public.a1_assinatura_oauth_abrir(p_estado text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor();
begin
  delete from a1_assinatura_oauth where expira_em < now() or (tenant_id = v and usuario = a1_usuario());
  insert into a1_assinatura_oauth (estado, tenant_id, usuario) values (p_estado, v, a1_usuario());
  return true;
end $$;
create or replace function public.a1_assinatura_oauth_fechar(p_estado text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v uuid := a1_assinatura_gestor();
begin
  delete from a1_assinatura_oauth
   where estado = p_estado and tenant_id = v and usuario = a1_usuario() and expira_em > now();
  return found;
end $$;

-- ── 5. O pedido ─────────────────────────────────────────────────────────────
-- Provedores que quem está no contrato pode usar. Lista vazia: nada aparece.
create or replace function public.a1_assinatura_opcoes()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if a1_tenant() is null or not (
       (a1_tem_modulo('COMERCIAL') and (a1_e_gestor() or a1_perm('gerente') or a1_perm('co_contrato'))) or a1_lc_pode()) then
    return '[]'::json; end if;
  return coalesce((select json_agg(json_build_object('provedor', provedor, 'ambiente', ambiente, 'padrao', padrao)
                                   order by padrao desc, conectado_em)
                     from a1_assinatura_conexoes where tenant_id = a1_tenant() and problema is null), '[]'::json);
end $$;

create or replace function public.a1_assinatura_criar(p jsonb)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_tenant uuid := a1_tenant();
  v_origem text := p->>'origem';
  v_contrato uuid;
  v_doc text;
  v_arquivo text;
  v_pasta text;
  v_ct a1_co_contratos;
  v_id uuid;
  v_n int;
  v_dias int;
  x record;
begin
  if v_tenant is null then raise exception 'sem_permissao'; end if;
  begin v_contrato := (p->>'contrato_id')::uuid; v_dias := coalesce((p->>'prazo_dias')::int, 30);
  exception when others then raise exception 'dados_invalidos'; end;
  if v_contrato is null or not coalesce(a1_assinatura_acesso(v_origem, v_contrato, true), false) then
    raise exception 'sem_permissao'; end if;
  perform pg_advisory_xact_lock(hashtext('a1_assinatura:' || v_contrato::text));

  if not exists (select 1 from a1_assinatura_conexoes
                  where tenant_id = v_tenant and provedor = p->>'provedor' and problema is null) then
    raise exception 'conta_nao_conectada'; end if;
  -- a Clicksign aceita no máximo 90 dias, contando as horas
  if v_dias not between 1 and 89 then raise exception 'prazo_invalido'; end if;

  if v_origem = 'comercial' then
    select * into v_ct from a1_co_contratos where id = v_contrato for update;
    if v_ct.status in ('ASSINADO', 'CANCELADO') then raise exception 'contrato_encerrado'; end if;
    v_arquivo := v_ct.storage_key;
    v_pasta := v_tenant || '/comercial/' || v_ct.comercial_id || '/';
  else
    v_doc := p->>'documento';
    if coalesce(v_doc, '') !~ '^[a-z_]{3,40}$' then raise exception 'dados_invalidos'; end if;
    v_arquivo := p->>'arquivo';
    v_pasta := v_tenant || '/locacao/assinaturas/' || v_contrato || '/';
  end if;
  -- A função lê o arquivo com a chave de serviço, que enxerga todas as pastas:
  -- quem garante que o arquivo é DESTE contrato é esta linha.
  if v_arquivo is null then raise exception 'contrato_sem_arquivo'; end if;
  if left(v_arquivo, length(v_pasta)) <> v_pasta or substr(v_arquivo, length(v_pasta) + 1) !~ '^[A-Za-z0-9_.-]+$' then
    raise exception 'arquivo_invalido'; end if;
  if v_arquivo !~* '\.pdf$' then raise exception 'arquivo_nao_pdf'; end if;

  -- O navegador fechou no meio do envio: depois de 10 minutos o pedido que
  -- não chegou ao provedor deixa de segurar o contrato.
  update a1_assinaturas set situacao = 'erro', motivo = 'envio_interrompido', conferir_em = null
   where situacao = 'preparando' and criado_em < now() - interval '10 minutes'
     and (co_contrato_id = v_contrato or (lc_contrato_id = v_contrato and lc_documento = v_doc));
  if exists (select 1 from a1_assinaturas where situacao in ('preparando', 'enviada')
              and (co_contrato_id = v_contrato or (lc_contrato_id = v_contrato and lc_documento = v_doc))) then
    raise exception 'ja_em_assinatura'; end if;

  if jsonb_typeof(p->'pessoas') is distinct from 'array' then raise exception 'sem_signatarios'; end if;
  v_n := jsonb_array_length(p->'pessoas');
  if v_n not between 1 and 20 then raise exception 'sem_signatarios'; end if;

  insert into a1_assinaturas (tenant_id, co_contrato_id, lc_contrato_id, lc_documento, provedor, titulo, arquivo,
                              mensagem, em_ordem, prazo, criado_por)
  values (v_tenant, case when v_origem = 'comercial' then v_contrato end,
          case when v_origem = 'locacao' then v_contrato end, v_doc, p->>'provedor',
          left(coalesce(nullif(regexp_replace(btrim(p->>'titulo'), '\s+', ' ', 'g'), ''), 'Contrato'), 200), v_arquivo,
          left(nullif(btrim(p->>'mensagem'), ''), 1000), coalesce((p->>'em_ordem')::boolean, false),
          (now() at time zone 'America/Sao_Paulo')::date + v_dias, a1_ator())
  returning id into v_id;

  for x in select ord, regexp_replace(btrim(coalesce(e->>'nome', '')), '\s+', ' ', 'g') as nome,
                  lower(btrim(coalesce(e->>'email', ''))) as email, coalesce(nullif(e->>'papel', ''), 'parte') as papel
             from jsonb_array_elements(p->'pessoas') with ordinality t(e, ord) loop
    -- nome e sobrenome, sem número: a Clicksign recusa o resto.
    if x.nome !~ '^[^0-9]+ [^0-9]+$' or length(x.nome) > 100 then raise exception 'nome_invalido:%', x.ord; end if;
    if x.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(x.email) > 100 then raise exception 'email_invalido:%', x.ord; end if;
    -- Dois signatários no mesmo e-mail é uma pessoa assinando pelas duas.
    if exists (select 1 from a1_assinatura_pessoas where assinatura_id = v_id and email = x.email) then
      raise exception 'email_repetido:%', x.ord; end if;
    begin
      insert into a1_assinatura_pessoas (assinatura_id, tenant_id, ordem, nome, email, papel)
      values (v_id, v_tenant, x.ord, x.nome, x.email, x.papel);
    exception when check_violation then raise exception 'dados_invalidos'; end;
  end loop;
  return json_build_object('id', v_id);
end $$;

-- Autoriza mexer num pedido que já existe (atualizar, lembrar, cancelar).
create or replace function public.a1_assinatura_autorizar(p_id uuid)
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
declare a a1_assinaturas;
begin
  select * into a from a1_assinaturas where id = p_id and tenant_id = a1_tenant();
  if a.id is null or not coalesce(a1_assinatura_acesso(
       case when a.co_contrato_id is not null then 'comercial' else 'locacao' end,
       coalesce(a.co_contrato_id, a.lc_contrato_id), true), false) then raise exception 'sem_permissao'; end if;
  return json_build_object('id', a.id, 'situacao', a.situacao, 'provedor', a.provedor, 'conferido_em', a.conferido_em);
end $$;

-- Tudo o que a função precisa sobre um pedido (sem a credencial).
create or replace function public.a1_assinatura_ler(p_id uuid)
returns json language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select json_build_object('id', a.id, 'tenant_id', a.tenant_id, 'provedor', a.provedor, 'titulo', a.titulo,
      'situacao', a.situacao, 'externo', a.externo, 'arquivo', a.arquivo, 'arquivo_assinado', a.arquivo_assinado,
      'mensagem', a.mensagem, 'em_ordem', a.em_ordem, 'prazo', a.prazo, 'criado_em', a.criado_em,
      'pasta', regexp_replace(a.arquivo, '[^/]+$', ''),
      'pessoas', (select json_agg(json_build_object('id', p.id, 'ordem', p.ordem, 'nome', p.nome, 'email', p.email,
                    'papel', p.papel, 'externo_id', p.externo_id, 'situacao', p.situacao) order by p.ordem)
                    from a1_assinatura_pessoas p where p.assinatura_id = a.id))
    from a1_assinaturas a where a.id = p_id;
$$;

create or replace function public.a1_assinatura_nome(p_provedor text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case p_provedor when 'clicksign' then 'Clicksign' when 'docusign' then 'DocuSign' else 'ZapSign' end;
$$;

-- O contrato do Comercial acompanha o pedido. Contrato que alguém já marcou
-- como assinado ou cancelou à mão não é mexido.
create or replace function public.a1_assinatura_no_contrato(p_id uuid)
returns void language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a a1_assinaturas;
begin
  select * into a from a1_assinaturas where id = p_id;
  if a.co_contrato_id is null then return; end if;
  perform set_config('a1.assinatura', '1', true);
  if a.situacao = 'enviada' then
    update a1_co_contratos set status = 'AGUARDANDO_ASSINATURA', provedor = a1_assinatura_nome(a.provedor)
     where id = a.co_contrato_id and status not in ('ASSINADO', 'CANCELADO');
  elsif a.situacao = 'assinada' then
    update a1_co_contratos set status = 'ASSINADO', assinado_em = coalesce(a.concluido_em, now()),
           provedor = a1_assinatura_nome(a.provedor)
     where id = a.co_contrato_id and status not in ('ASSINADO', 'CANCELADO');
    -- só troca o arquivo se o contrato ainda aponta para o que foi enviado
    update a1_co_contratos set storage_key = a.arquivo_assinado
     where id = a.co_contrato_id and a.arquivo_assinado is not null and storage_key = a.arquivo;
  elsif a.situacao in ('recusada', 'cancelada', 'expirada', 'incompleta') then
    update a1_co_contratos set status = 'GERADO' where id = a.co_contrato_id and status = 'AGUARDANDO_ASSINATURA';
  end if;
  perform set_config('a1.assinatura', '', true);
end $$;

create or replace function public.a1_co_guarda_contrato()
returns trigger language plpgsql
set search_path = public, extensions, pg_temp as $$
begin
  if new.status = 'ASSINADO'
     and (tg_op = 'INSERT' or new.status is distinct from old.status)
     and not (a1_e_gestor() or a1_perm('gerente') or a1_perm('co_contrato')
              -- a assinatura eletrônica concluída marca sozinha (a1_assinatura_no_contrato);
              -- o navegador não tem como ligar esta marca
              or coalesce(current_setting('a1.assinatura', true), '') = '1') then
    raise exception 'sem_permissao_para_marcar_contrato_assinado';
  end if;
  return new;
end $$;

-- Guarda o número do documento no provedor assim que ele nasce: se o resto do
-- envio cair, sabemos o que ficou lá.
create or replace function public.a1_assinatura_externo(p_id uuid, p_externo jsonb)
returns void language sql security definer set search_path = public, extensions, pg_temp as $$
  update a1_assinaturas set externo = externo || p_externo where id = p_id;
$$;

create or replace function public.a1_assinatura_enviada(p_id uuid, p_externo jsonb, p_pessoas jsonb)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  update a1_assinaturas set situacao = 'enviada', externo = externo || p_externo, enviado_em = now(), motivo = null,
         conferir_em = now() + interval '24 hours', tentativas = 0
   where id = p_id and situacao in ('preparando', 'erro');
  if not found then return json_build_object('ok', false); end if;
  update a1_assinatura_pessoas p set externo_id = x->>'externo_id', link = left(nullif(x->>'link', ''), 500)
    from jsonb_array_elements(coalesce(p_pessoas, '[]'::jsonb)) x
   where p.assinatura_id = p_id and p.id = (x->>'id')::uuid;
  perform a1_assinatura_no_contrato(p_id);
  return json_build_object('ok', true);
end $$;

create or replace function public.a1_assinatura_falhou(p_id uuid, p_motivo text)
returns void language sql security definer set search_path = public, extensions, pg_temp as $$
  update a1_assinaturas set situacao = 'erro', motivo = left(p_motivo, 300), conferir_em = null
   where id = p_id and situacao = 'preparando';
$$;

-- ── 6. O que o provedor respondeu ───────────────────────────────────────────
-- p: {situacao, motivo, quando, arquivo, pessoas:[{externo_id, email, situacao, quando}]}
create or replace function public.a1_assinatura_aplicar(p_id uuid, p jsonb)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  a a1_assinaturas;
  v_nova text := p->>'situacao';
  v_arq text := nullif(p->>'arquivo', '');
begin
  select * into a from a1_assinaturas where id = p_id for update;
  if a.id is null then return json_build_object('ok', false, 'erro', 'nao_encontrada'); end if;
  if v_arq is not null and left(v_arq, 37) <> a.tenant_id || '/' then raise exception 'arquivo_invalido'; end if;

  -- Quem já assinou não volta a pendente, venha o que vier.
  update a1_assinatura_pessoas s set situacao = x->>'situacao',
         assinou_em = case when x->>'situacao' = 'assinou' then coalesce((x->>'quando')::timestamptz, now()) end
    from jsonb_array_elements(coalesce(p->'pessoas', '[]'::jsonb)) x
   where s.assinatura_id = p_id and s.situacao = 'pendente' and x->>'situacao' in ('assinou', 'recusou')
     and (s.externo_id = x->>'externo_id' or (x->>'externo_id' is null and s.email = lower(x->>'email')));

  if a.situacao = 'enviada' and v_nova in ('assinada', 'recusada', 'cancelada', 'expirada', 'incompleta') then
    if v_nova = 'assinada' then
      update a1_assinatura_pessoas set situacao = 'assinou', assinou_em = coalesce((p->>'quando')::timestamptz, now())
       where assinatura_id = p_id and situacao = 'pendente';
    end if;
    update a1_assinaturas set situacao = v_nova, motivo = left(nullif(p->>'motivo', ''), 300),
           concluido_em = coalesce((p->>'quando')::timestamptz, now()) where id = p_id;
    a.situacao := v_nova;
  end if;
  if a.situacao = 'assinada' and v_arq is not null and a.arquivo_assinado is null then
    update a1_assinaturas set arquivo_assinado = v_arq where id = p_id;
    a.arquivo_assinado := v_arq;
  end if;
  update a1_assinaturas set conferido_em = now(),
         tentativas = case when a.situacao = 'assinada' and a.arquivo_assinado is null then a.tentativas + 1 else 0 end,
         -- assinada sem o PDF: tenta buscar de novo por uns dois dias
         conferir_em = case when a.situacao = 'enviada' then now() + interval '24 hours'
                            when a.situacao = 'assinada' and a.arquivo_assinado is null and a.tentativas < 12
                              then now() + least(interval '10 minutes' * power(2, a.tentativas), interval '6 hours') end
   where id = p_id;
  perform a1_assinatura_no_contrato(p_id);
  return json_build_object('ok', true, 'situacao', a.situacao,
    'falta_arquivo', a.situacao = 'assinada' and a.arquivo_assinado is null);
end $$;

-- O provedor não respondeu: tenta mais tarde, cada vez com mais folga.
create or replace function public.a1_assinatura_adiar(p_id uuid)
returns void language sql security definer set search_path = public, extensions, pg_temp as $$
  update a1_assinaturas set tentativas = tentativas + 1,
         conferir_em = case when tentativas < 40 then now() + least(interval '10 minutes' * power(2, least(tentativas, 8)), interval '24 hours') end
   where id = p_id and (situacao = 'enviada' or (situacao = 'assinada' and arquivo_assinado is null));
$$;

-- O aviso: acha o pedido DESTA conta e pede a conferência. Não grava estado.
create or replace function public.a1_assinatura_receptor(p_codigo text)
returns json language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select json_build_object('tenant_id', c.tenant_id, 'provedor', c.provedor,
           'segredo', s.decrypted_secret::json->>'aviso_segredo')
    from a1_assinatura_conexoes c join vault.decrypted_secrets s on s.id = c.segredo_id
   where c.codigo = p_codigo;
$$;
create or replace function public.a1_assinatura_aviso(p_codigo text, p_id uuid, p_externo text, p_final boolean)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare a a1_assinaturas; v_quando timestamptz := now();
begin
  select s.* into a from a1_assinaturas s
    join a1_assinatura_conexoes c on c.tenant_id = s.tenant_id and c.provedor = s.provedor
   where c.codigo = p_codigo
     and (s.situacao = 'enviada' or (s.situacao = 'assinada' and s.arquivo_assinado is null))
     and (s.id = p_id or (p_id is null and p_externo is not null and s.externo->>'documento' = p_externo))
   limit 1;
  if a.id is null then return json_build_object('achou', false); end if;
  -- A DocuSign só permite uma consulta por envelope a cada 15 minutos. O
  -- andamento pode esperar; a conclusão, não.
  if a.provedor = 'docusign' and not coalesce(p_final, false) and a.conferido_em > now() - interval '16 minutes' then
    v_quando := a.conferido_em + interval '16 minutes';
  end if;
  update a1_assinaturas set conferir_em = v_quando where id = a.id;
  return json_build_object('achou', true, 'id', a.id, 'agora', v_quando <= now());
end $$;

-- ── 7. Agenda ───────────────────────────────────────────────────────────────
-- Rede de segurança para aviso perdido. Quem pega um pedido segura por 15
-- minutos: duas rodadas ao mesmo tempo não conferem o mesmo.
create or replace function public.a1_assinatura_pendentes(p_limite int default 20)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v json;
begin
  with alvo as (select s.id from a1_assinaturas s
                 where s.conferir_em <= now()
                   and exists (select 1 from a1_assinatura_conexoes c
                                where c.tenant_id = s.tenant_id and c.provedor = s.provedor and c.problema is null)
                 order by s.conferir_em limit p_limite for update of s skip locked),
       pego as (update a1_assinaturas s set conferir_em = now() + interval '15 minutes' from alvo where s.id = alvo.id returning s.id)
  select json_build_object('conferir', coalesce((select json_agg(id) from pego), '[]'::json),
    'renovar', coalesce((select json_agg(tenant_id) from (select tenant_id from a1_assinatura_conexoes
       where provedor = 'docusign' and problema is null and renovar_em < now() order by renovar_em limit p_limite) r), '[]'::json)) into v;
  return v;
end $$;

create or replace function public.a1_assinatura_codigo_valido(p_codigo text)
returns boolean language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  delete from a1_assinatura_chamadas where criado_em < now() - interval '1 day';
  delete from a1_assinatura_chamadas where codigo = p_codigo and criado_em > now() - interval '10 minutes';
  return found;
end $$;

create or replace function public.a1_assinatura_disparar()
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_codigo text := encode(gen_random_bytes(24), 'hex'); v_id bigint;
begin
  -- pedido de conta desconectada ou com problema não acorda a função à toa
  if not exists (select 1 from a1_assinaturas s join a1_assinatura_conexoes c
                   on c.tenant_id = s.tenant_id and c.provedor = s.provedor and c.problema is null
                  where s.conferir_em <= now())
     and not exists (select 1 from a1_assinatura_conexoes where provedor = 'docusign' and problema is null and renovar_em < now()) then
    return json_build_object('ok', true, 'ignorado', 'nada_a_conferir');
  end if;
  if not exists (select 1 from pg_extension where extname = 'pg_net') then
    return json_build_object('ok', false, 'erro', 'pg_net_ausente');
  end if;
  insert into a1_assinatura_chamadas (codigo) values (v_codigo);
  execute 'select net.http_post(url := $1, headers := $2, body := $3, timeout_milliseconds := 120000)' into v_id
    using 'https://hmedoyrxcqgkkasivbsn.supabase.co/functions/v1/assinaturas/agenda',
          jsonb_build_object('Content-Type', 'application/json', 'x-assinatura-codigo', v_codigo), '{}'::jsonb;
  return json_build_object('ok', true, 'pedido', v_id);
end $$;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'a1-assinatura-conferir';
    perform cron.schedule('a1-assinatura-conferir', '*/20 * * * *', 'select public.a1_assinatura_disparar()');
  end if;
end $$;

-- ── 8. O que a tela lê ──────────────────────────────────────────────────────
create or replace function public.a1_assinaturas_lista(p_origem text, p_contratos uuid[])
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if a1_tenant() is null or coalesce(cardinality(p_contratos), 0) = 0 then return '[]'::json; end if;
  return coalesce((
    select json_agg(json_build_object('id', a.id, 'contrato_id', coalesce(a.co_contrato_id, a.lc_contrato_id),
        'documento', a.lc_documento, 'provedor', a.provedor, 'titulo', a.titulo, 'situacao', a.situacao,
        'motivo', a.motivo, 'em_ordem', a.em_ordem, 'prazo', a.prazo, 'criado_em', a.criado_em, 'enviado_em', a.enviado_em,
        'concluido_em', a.concluido_em, 'conferido_em', a.conferido_em, 'arquivo_assinado', a.arquivo_assinado,
        'pode_mexer', m.pode,
        'pessoas', (select json_agg(json_build_object('ordem', p.ordem, 'nome', p.nome, 'email', p.email, 'papel', p.papel,
                      'situacao', p.situacao, 'assinou_em', p.assinou_em,
                      -- o link assina no lugar da pessoa: só para quem envia
                      'link', case when m.pode and a.situacao = 'enviada' and p.situacao = 'pendente' then p.link end) order by p.ordem)
                      from a1_assinatura_pessoas p where p.assinatura_id = a.id))
        order by a.criado_em desc)
      from a1_assinaturas a
      cross join lateral (select a1_assinatura_acesso(p_origem, coalesce(a.co_contrato_id, a.lc_contrato_id), true) as pode) m
     where a.tenant_id = a1_tenant()
       and ((p_origem = 'comercial' and a.co_contrato_id = any (p_contratos))
         or (p_origem = 'locacao' and a.lc_contrato_id = any (p_contratos)))
       and a1_assinatura_acesso(p_origem, coalesce(a.co_contrato_id, a.lc_contrato_id), false)), '[]'::json);
end $$;

-- ── 9. O PDF assinado é prova: ninguém troca nem apaga pela tela ────────────
-- Quem vê a venda pode subir arquivo na pasta dela, e o envio sobrescreve. O
-- assinado só a função grava (chave de serviço, que não passa por aqui).
-- "assinado_{id do pedido}.pdf" é um nome que nenhuma tela usa.
do $$
declare c text; r constant text := 'bucket_id <> ''case-documents'' or name !~ ''/assinado_[0-9a-f-]{36}\.pdf$''';
begin
  if to_regclass('storage.objects') is null then return; end if;
  foreach c in array array['insert', 'update', 'delete'] loop
    execute format('drop policy if exists %I on storage.objects', 'assinado_nao_se_troca_' || c);
    execute format('create policy %I on storage.objects as restrictive for %s to public %s', 'assinado_nao_se_troca_' || c, c,
      case c when 'insert' then format('with check (%s)', r)
             when 'update' then format('using (%s) with check (%s)', r, r)
             else format('using (%s)', r) end);
  end loop;
end $$;

-- ── 10. Permissões ───────────────────────────────────────────────────────────
do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and (p.proname like 'a1\_assinatura\_%' or p.proname = 'a1_assinaturas_lista') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
-- Só estas a tela chama direto; cada uma confere a sessão.
grant execute on function public.a1_assinatura_contas() to anon, authenticated;
grant execute on function public.a1_assinatura_opcoes() to anon, authenticated;
grant execute on function public.a1_assinatura_definir_padrao(text) to anon, authenticated;
grant execute on function public.a1_assinaturas_lista(text, uuid[]) to anon, authenticated;

commit;

-- =============================================================================
-- COMO CONFERIR
--   select relname, relrowsecurity from pg_class where relname like 'a1_assinatura%' and relkind = 'r';
--     → todas com relrowsecurity = true
--   select has_table_privilege('anon', 'a1_assinaturas', 'select');   → false
--   select has_function_privilege('anon', 'a1_assinatura_conexao(uuid,text)', 'execute');   → false
--   select policyname from pg_policies where schemaname = 'storage' and policyname like 'assinado%';   → 3
--   select a1_assinatura_disparar();   → {"ok":true,"ignorado":"nada_a_conferir"}
--   select jobname, schedule from cron.job where jobname = 'a1-assinatura-conferir';
-- DESFAZER
--   select cron.unschedule('a1-assinatura-conferir');
--   delete from a1_assinatura_conexoes;   -- apaga as chaves do cofre
--   A trava do contrato volta rodando de novo o trecho a1_co_guarda_contrato de
--   2026-09-08_perfis_de_acesso.sql.
-- =============================================================================
