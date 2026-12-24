-- =============================================================================
-- LEADS DOS PORTAIS (ZAP, VIVAREAL E OLX) DIRETO NO MÓDULO DE LEADS
--
-- POR QUE EXISTE
--   Quem anuncia nos portais recebia o contato por e-mail e digitava no
--   sistema. O Grupo OLX (dono dos três portais) avisa o CRM a cada lead novo:
--   manda um POST para o endereço que o anunciante cadastrou no Canal Pro.
--   Especificação: https://developers.grupozap.com/webhooks/integration_leads.html
--
-- COMO FUNCIONA
--   1. O gestor ativa em Configurações › Integrações e recebe o endereço da
--      empresa. O código no fim do endereço é o que diz de quem é o lead: o
--      aviso do portal não traz nada que identifique o anunciante.
--   2. A função portais-leads arruma o aviso e chama a1_portais_receber.
--   3. O lead entra pela mesma porta da Meta (a1_integracao_criar_lead): etapa
--      de início do funil, sem corretor, na Central quando a empresa tem.
--
-- O QUE FOI DECIDIDO
--   - O portal repete o aviso (3 vezes, e depois guarda por 14 dias): o
--     originLeadId é único por empresa, e o repetido não vira outro lead.
--   - A mesma pessoa clicando em três anúncios manda três avisos com ids
--     diferentes. Em 30 dias, com o lead dos portais ainda aberto e o mesmo
--     tipo de negócio, o novo interesse entra no HISTÓRICO do lead que já
--     existe: dois corretores ligando para a mesma pessoa é pior que nada.
--   - Aviso que chega com a integração inativa, ou que não pôde entrar, fica
--     guardado: nada se perde, e o gestor tenta de novo pela tela.
--   - Depois que o lead entra, o conteúdo do aviso é apagado daqui: o dado da
--     pessoa mora no lead, com a visibilidade do lead.
--
-- O QUE NÃO MUDA
--   Nenhuma tabela, função ou linha que já existe. Nasce desligado para todos:
--   sem o gestor ativar, não há endereço e nada chega.
--
-- ORDEM: este arquivo, depois a função portais-leads, depois a tela.
-- Pode rodar de novo.
-- =============================================================================
begin;

-- ── 1. A ligação de cada empresa ────────────────────────────────────────────
-- O código fica legível porque o gestor precisa copiar o endereço de novo. Ele
-- só permite UMA coisa, criar lead nesta empresa, e pode ser trocado na hora.
create table if not exists public.a1_portais_conexao (
  tenant_id uuid primary key references public.a1_tenants(id) on delete cascade,
  codigo text not null unique check (codigo ~ '^[0-9a-f]{48}$'),
  ativo boolean not null default true,
  funil_venda text,
  funil_aluguel text,
  ultimo_em timestamptz,
  criado_em timestamptz not null default now(),
  endereco_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  atualizado_por text
);

-- ── 2. Cada aviso recebido ──────────────────────────────────────────────────
create table if not exists public.a1_portais_recebidos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.a1_tenants(id) on delete cascade,
  externo text not null check (length(externo) between 1 and 120),
  -- recebido: ainda não processado. criado: virou lead. junto: a pessoa já
  -- tinha lead aberto. guardado: chegou com a integração inativa. erro: detalhe.
  status text not null default 'recebido' check (status in ('recebido', 'criado', 'junto', 'guardado', 'erro')),
  detalhe text,
  nome text,
  anuncio text,
  tipo text,
  lead jsonb,
  case_id uuid references public.a1_cases(id) on delete set null,
  vezes int not null default 1,
  recebido_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (tenant_id, externo)
);
create index if not exists a1_portais_recebidos_lista_idx on public.a1_portais_recebidos (tenant_id, recebido_em desc);
create index if not exists a1_portais_recebidos_case_idx on public.a1_portais_recebidos (case_id);

-- Sem política nenhuma, de propósito: a tela só lê pelas funções do gestor.
alter table public.a1_portais_conexao enable row level security;
alter table public.a1_portais_recebidos enable row level security;
revoke all on public.a1_portais_conexao, public.a1_portais_recebidos from public, anon, authenticated;

-- ── 3. Telefone para comparar: só DDD e número ──────────────────────────────
create or replace function public.a1_portais_fone(p text)
returns text language sql immutable set search_path = public, pg_temp as $$
  select case when length(d) in (10, 11) then d
              when length(d) in (12, 13) and left(d, 2) = '55' then substr(d, 3) end
    from (select regexp_replace(coalesce(p, ''), '\D', '', 'g') as d) x;
$$;
revoke all on function public.a1_portais_fone(text) from public, anon, authenticated;

-- ── 4. O aviso guardado vira lead ───────────────────────────────────────────
create or replace function public.a1_portais_entrar(p_id uuid)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v public.a1_portais_recebidos;
  v_con public.a1_portais_conexao;
  v_fone text;
  v_email text;
  v_negocio text;
  v_case uuid;
  v_texto text;
  v_at uuid;
  v_r json;
  v_status text := 'criado';
  v_detalhe text;
begin
  select * into v from a1_portais_recebidos where id = p_id for update;
  if v.id is null then return json_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if v.status in ('criado', 'junto') then
    return json_build_object('ok', true, 'situacao', 'duplicado', 'case_id', v.case_id);
  end if;
  select * into v_con from a1_portais_conexao where tenant_id = v.tenant_id;

  v_fone := a1_portais_fone(v.lead->>'telefone');
  v_email := nullif(lower(btrim(coalesce(v.lead->>'email', ''))), '');
  v_negocio := coalesce(v.lead->>'negocio', '');
  v_texto := left(concat_ws(' · ', 'Novo interesse pelos portais',
                            'anúncio ' || nullif(v.anuncio, ''), nullif(v.lead->>'canal', '')), 300);

  begin
    -- Dois avisos da mesma pessoa no mesmo segundo: o segundo espera e junta.
    perform pg_advisory_xact_lock(hashtextextended('portais:' || v.tenant_id || ':' || coalesce(v_fone, v_email, v.externo), 0));

    if v_fone is not null or v_email is not null then
      select c.id into v_case
        from a1_integracao_leads i
        join a1_cases c on c.id = i.case_id and c.tenant_id = i.tenant_id
        left join a1_stages s on s.id = c.stage_id
       where i.tenant_id = v.tenant_id and i.origem = 'grupo_olx' and i.criado_em > now() - interval '30 days'
         and c.module_key = 'crm' and c.archived is not true and s.is_final is not true
         and coalesce(c.payload->'integracao'->'dados'->>'negocio', '') = v_negocio
         -- O e-mail só decide quando falta telefone de um dos lados.
         and case when v_fone is not null and a1_portais_fone(c.client_phone) is not null
                  then a1_portais_fone(c.client_phone) = v_fone
                  else v_email is not null and lower(btrim(c.client_email)) = v_email end
       order by i.criado_em desc limit 1;
    end if;

    if v_case is not null then
      v_status := 'junto';
      insert into a1_events (tenant_id, case_id, type, description) values (v.tenant_id, v_case, 'integracao', v_texto);
      update a1_atendimentos set ultima_em = now(), ultima_previa = left(v_texto, 140)
       where case_id = v_case and tenant_id = v.tenant_id returning id into v_at;
      if v_at is not null then
        insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo)
        values (v.tenant_id, v_at, 'sistema', 'SIIMOB', 'evento',
                left(concat_ws(E'\n', v_texto, nullif(v.lead->>'observacoes', '')), 4000));
      end if;
    else
      v_r := a1_integracao_criar_lead(v.tenant_id, 'grupo_olx', v.externo,
        case when v_negocio = 'aluguel' then v_con.funil_aluguel else v_con.funil_venda end,
        v.lead->>'nome', v.lead->>'telefone', v_email,
        jsonb_build_object(
          'rotulo', 'Portais (ZAP, VivaReal, OLX)',
          'observacoes', v.lead->>'observacoes',
          'evento', concat_ws(' · ', 'Lead recebido dos portais (ZAP, VivaReal, OLX)',
                              'anúncio ' || nullif(v.anuncio, ''), nullif(v.lead->>'canal', '')),
          'dados', jsonb_strip_nulls(jsonb_build_object(
            'negocio', nullif(v_negocio, ''), 'anuncio', nullif(v.anuncio, ''),
            'tipo', nullif(v.tipo, ''), 'respostas', v.lead->'respostas'))));
      if (v_r->>'ok')::boolean then
        v_case := (v_r->>'case_id')::uuid;
      else
        v_status := 'erro';
        v_detalhe := v_r->>'erro';
      end if;
    end if;
  exception when others then
    raise warning 'portais: aviso % não entrou: %', p_id, sqlerrm;
    v_case := null; v_status := 'erro'; v_detalhe := 'falha_interna';
  end;

  update a1_portais_recebidos
     set status = v_status, detalhe = v_detalhe, case_id = v_case, atualizado_em = now(),
         lead = case when v_status = 'erro' then lead end,
         nome = case when v_status = 'erro' then nome end
   where id = p_id;
  return json_build_object('ok', v_detalhe is distinct from 'falha_interna',
                           'situacao', v_status, 'erro', v_detalhe, 'case_id', v_case);
end $$;
revoke all on function public.a1_portais_entrar(uuid) from public, anon, authenticated;

-- ── 5. Chegou um aviso (só a função portais-leads chama) ────────────────────
create or replace function public.a1_portais_receber(p_codigo text, p_lead jsonb)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_con public.a1_portais_conexao;
  v_externo text := btrim(coalesce(p_lead->>'externo', ''));
  v_id uuid;
  v_status text;
begin
  select * into v_con from a1_portais_conexao where codigo = p_codigo;
  if v_con.tenant_id is null then return json_build_object('ok', false, 'erro', 'endereco_invalido'); end if;
  if length(v_externo) not between 1 and 120 or length(p_lead::text) > 20000 then
    return json_build_object('ok', false, 'erro', 'dados_invalidos');
  end if;
  -- Endereço vazado não pode encher o funil sem fim.
  if (select count(*) from (select 1 from a1_portais_recebidos
        where tenant_id = v_con.tenant_id and recebido_em > now() - interval '1 day' limit 2000) x) >= 2000
     and not exists (select 1 from a1_portais_recebidos where tenant_id = v_con.tenant_id and externo = v_externo) then
    return json_build_object('ok', false, 'erro', 'limite');
  end if;

  insert into a1_portais_recebidos as r (tenant_id, externo, nome, anuncio, tipo, lead)
  values (v_con.tenant_id, v_externo, left(p_lead->>'nome', 160), left(p_lead->>'anuncio', 120),
          left(p_lead->>'tipo', 40), p_lead)
  on conflict (tenant_id, externo) do update
     set vezes = r.vezes + 1, atualizado_em = now(),
         -- O reenvio pode vir corrigido; lead que já entrou não se mexe.
         nome = case when r.status in ('criado', 'junto') then r.nome else excluded.nome end,
         anuncio = case when r.status in ('criado', 'junto') then r.anuncio else excluded.anuncio end,
         tipo = case when r.status in ('criado', 'junto') then r.tipo else excluded.tipo end,
         lead = case when r.status in ('criado', 'junto') then r.lead else excluded.lead end
  returning r.id, r.status into v_id, v_status;
  update a1_portais_conexao set ultimo_em = now() where tenant_id = v_con.tenant_id;

  if v_status not in ('criado', 'junto') then
    -- Lead de anúncio sem o código: o portal pede para recusar (ele revisa e
    -- reenvia). Fica guardado mesmo assim, para o gestor não perder o contato.
    if (p_lead->>'sem_anuncio')::boolean is true then
      update a1_portais_recebidos set status = 'erro', detalhe = 'sem_anuncio' where id = v_id;
      return json_build_object('ok', false, 'erro', 'sem_anuncio');
    end if;
    if not v_con.ativo then
      update a1_portais_recebidos set status = 'guardado', detalhe = 'integracao_inativa' where id = v_id;
      return json_build_object('ok', true, 'situacao', 'guardado');
    end if;
  end if;
  return a1_portais_entrar(v_id);
end $$;
revoke all on function public.a1_portais_receber(text, jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.a1_portais_receber(text, jsonb) to service_role;
  end if;
end $$;

-- ── 6. O que o gestor vê e faz ──────────────────────────────────────────────
create or replace function public.a1_portais_porta()
returns void language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  if not coalesce(a1_e_gestor(), false) then raise exception 'sem_permissao'; end if;
  if not a1_tem_modulo('crm') then raise exception 'modulo_desabilitado'; end if;
end $$;
revoke all on function public.a1_portais_porta() from public, anon, authenticated;

create or replace function public.a1_portais_config()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform a1_portais_porta();
  return coalesce((
    select json_build_object('configurado', true, 'ativo', c.ativo, 'codigo', c.codigo,
             'funil_venda', c.funil_venda, 'funil_aluguel', c.funil_aluguel,
             'ultimo_em', c.ultimo_em, 'endereco_em', c.endereco_em,
             'pendentes', (select count(*) from a1_portais_recebidos r
                            where r.tenant_id = c.tenant_id and r.status in ('recebido', 'guardado', 'erro')
                              and r.recebido_em > now() - interval '30 days'))
      from a1_portais_conexao c where c.tenant_id = a1_tenant()), '{"configurado":false}'::json);
end $$;

create or replace function public.a1_portais_reprocessar()
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare v_id uuid; v_entrou int := 0; v_falhou int := 0;
begin
  perform a1_portais_porta();
  if not exists (select 1 from a1_portais_conexao where tenant_id = a1_tenant() and ativo) then
    raise exception 'integracao_inativa';
  end if;
  for v_id in select id from a1_portais_recebidos
               where tenant_id = a1_tenant() and status in ('recebido', 'guardado', 'erro')
                 and recebido_em > now() - interval '30 days'
               order by recebido_em limit 200
  loop
    if a1_portais_entrar(v_id)->>'situacao' = 'erro' then v_falhou := v_falhou + 1; else v_entrou := v_entrou + 1; end if;
  end loop;
  return json_build_object('ok', true, 'entraram', v_entrou, 'falharam', v_falhou);
end $$;

create or replace function public.a1_portais_salvar(p_ativo boolean, p_funil_venda text default null, p_funil_aluguel text default null)
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_venda text := nullif(btrim(p_funil_venda), '');
  v_aluguel text := nullif(btrim(p_funil_aluguel), '');
  v_antes boolean;
begin
  perform a1_portais_porta();
  if p_ativo is null then raise exception 'dados_invalidos'; end if;
  if exists (select 1 from unnest(array[v_venda, v_aluguel]) f
              where f is not null and not exists (select 1 from a1_stages s
                where s.tenant_id = a1_tenant() and s.module_key = 'crm' and s.group_key = f)) then
    raise exception 'funil_invalido';
  end if;
  select ativo into v_antes from a1_portais_conexao where tenant_id = a1_tenant() for update;
  insert into a1_portais_conexao (tenant_id, codigo, ativo, funil_venda, funil_aluguel, atualizado_por)
  values (a1_tenant(), encode(gen_random_bytes(24), 'hex'), p_ativo, v_venda, v_aluguel, a1_atend_nome_ator())
  on conflict (tenant_id) do update set ativo = excluded.ativo, funil_venda = excluded.funil_venda,
    funil_aluguel = excluded.funil_aluguel, atualizado_em = now(), atualizado_por = excluded.atualizado_por;
  -- Voltou a receber: o que ficou guardado entra agora.
  if p_ativo and v_antes is false then perform a1_portais_reprocessar(); end if;
  return a1_portais_config();
end $$;

create or replace function public.a1_portais_trocar_endereco()
returns json language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform a1_portais_porta();
  update a1_portais_conexao set codigo = encode(gen_random_bytes(24), 'hex'), endereco_em = now(),
         atualizado_em = now(), atualizado_por = a1_atend_nome_ator()
   where tenant_id = a1_tenant();
  if not found then raise exception 'nao_configurado'; end if;
  return a1_portais_config();
end $$;

create or replace function public.a1_portais_lista()
returns json language plpgsql stable security definer set search_path = public, extensions, pg_temp as $$
begin
  perform a1_portais_porta();
  return coalesce((select json_agg(x order by x.quando desc) from (
    select r.recebido_em as quando, coalesce(c.client_name, r.nome) as nome, r.anuncio, r.tipo, r.status, r.detalhe, c.stage_name as etapa
      from a1_portais_recebidos r left join a1_cases c on c.id = r.case_id and c.tenant_id = r.tenant_id
     where r.tenant_id = a1_tenant() order by r.recebido_em desc limit 30) x), '[]'::json);
end $$;

revoke all on function public.a1_portais_config(), public.a1_portais_reprocessar(),
  public.a1_portais_salvar(boolean, text, text), public.a1_portais_trocar_endereco(), public.a1_portais_lista() from public;
grant execute on function public.a1_portais_config(), public.a1_portais_reprocessar(),
  public.a1_portais_salvar(boolean, text, text), public.a1_portais_trocar_endereco(), public.a1_portais_lista()
  to anon, authenticated;

commit;

-- ── COMO CONFERIR ───────────────────────────────────────────────────────────
-- select count(*) from a1_portais_conexao;   -- 0: ninguém nasce com a integração
-- select proname, proacl from pg_proc where proname like 'a1_portais_%';
--   -- receber: só service_role. entrar, porta e fone: só o dono do banco.
-- Prova: testes/sql/prova-portais.sql
