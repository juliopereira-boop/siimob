-- =============================================================================
-- CORREÇÕES: VENDA → REPASSE, ESTORNO, WORKFLOW DA PRÉ-ANÁLISE E CICLO
-- =============================================================================
-- POR QUE EXISTE
--   Defeitos achados ao escrever o manual, um por um, com a tela aberta:
--   1. O Repasse criado pela Venda nascia com valores 100 vezes maiores (a Venda
--      guarda centavos, o Repasse guarda reais) e com o id do empreendimento no
--      lugar do nome.
--   2. Venda nascida de reserva direta no mapa, ou avulsa, nunca concluía: o
--      titular só era procurado na pré-análise, que essas vendas não têm.
--   3. A renda do participante aparecia como R$ 0,00 na aba Origem (pré-análise
--      só preenche a declarada) e 100 vezes menor nas reservas diretas.
--   4. Estornar em "A receber" uma parcela da Carteira, ou um lançamento casado
--      com o extrato, desfazia só um lado: a parcela seguia paga, e a linha do
--      extrato, conciliada.
--   5. O gestor não conseguia excluir etapa nem transição da Pré-análise: a
--      política deixava, o grant não.
--   6. O Ciclo de Distribuição, depois de ativado, não tinha como desligar.
--
-- O QUE NÃO MUDA
--   Nenhum dado gravado é alterado: vale para o que nascer daqui para a frente.
--   Permissões, licenças e isolamento por cliente são os mesmos.
--
-- ORDEM: este arquivo antes da tela (a venda avulsa manda o nome do cliente).
-- PODE RODAR DE NOVO sem problema.
-- =============================================================================

-- ── Conversões de dinheiro ───────────────────────────────────────────────────
-- Centavos (Venda) para o texto que a aba Valores do Repasse grava.
create or replace function a1_reais_texto(p_centavos bigint)
returns text language sql immutable set search_path = public, pg_temp as $$
  select translate(to_char(p_centavos / 100.0, 'FM999,999,999,999,990.00'), ',.', '.,')
$$;
-- Reais vindos da ficha da reserva (número ou "7.600,50") para centavos.
create or replace function a1_centavos(p text)
returns bigint language sql immutable set search_path = public, pg_temp as $$
  select round(a1_fin_num(p) * 100)::bigint
$$;
revoke execute on function a1_reais_texto(bigint), a1_centavos(text) from public, anon, authenticated;

-- ── Quem é o cliente da venda ────────────────────────────────────────────────
-- Da pré-análise quando existe; senão, da fotografia que a reserva ou a venda
-- avulsa gravou. Interna: devolve nome e documento sem perguntar quem chama.
create or replace function a1_co_titular(p_comercial uuid)
returns table (nome text, documento text) language sql stable security definer
set search_path = public, extensions, pg_temp as $$
  select x.nome, x.documento from (
    select 1 as ordem, pe.nome, pe.documento
      from a1_comerciais co
      join a1_pa_participantes pp on pp.pre_analise_id = co.pre_analise_id and pp.papel = 'TITULAR'
      join a1_pa_pessoas pe on pe.id = pp.pessoa_id
     where co.id = p_comercial
    union all
    select 2, btrim(p->>'nome'), p->>'documento'
      from a1_comerciais co
     cross join lateral jsonb_array_elements(
       case when jsonb_typeof(co.origem_snapshot->'participantes') = 'array'
            then co.origem_snapshot->'participantes' else '[]'::jsonb end) p
     where co.id = p_comercial and p->>'papel' = 'TITULAR' and btrim(coalesce(p->>'nome', '')) <> ''
  ) x order by x.ordem limit 1
$$;
revoke execute on function a1_co_titular(uuid) from public, anon, authenticated;

create or replace function a1_co_pode_criar_repasse(p_comercial uuid)
returns text language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_co a1_comerciais%rowtype;
begin
  select * into v_co from a1_comerciais where id = p_comercial;
  if v_co.id is null or v_co.tenant_id <> a1_tenant() then return 'comercial não encontrado'; end if;
  if v_co.repasse_case_id is not null then return null; end if;
  if not a1_tem_modulo('repasse') then
    return 'o módulo Repasse não está liberado para este cliente'; end if;
  if not exists (select 1 from a1_co_titular(p_comercial)) then
    return 'sem titular: o cartão de Repasse exige o nome do cliente'; end if;
  if not exists (select 1 from a1_stages
                  where tenant_id = v_co.tenant_id and module_key = 'repasse') then
    return 'o cliente não tem etapa cadastrada no workflow de Repasse'; end if;
  return null;
end $$;

-- ── O cartão de Repasse, com nome e valores certos ───────────────────────────
CREATE OR REPLACE FUNCTION public.a1_criar_repasse_do_comercial(p_comercial uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_co    a1_comerciais%rowtype;
  v_case  uuid;
  v_stage record;
  v_snap  jsonb;
  v_nome  text;
  v_doc   text;
  v_dev   text;
  v_venda bigint;
  v_fin   bigint; v_sub bigint; v_fgts bigint; v_total bigint;
begin
  perform set_config('a1.orquestrador', '1', true);

  select * into v_co from a1_comerciais where id = p_comercial;
  if v_co.id is null then raise exception 'comercial_inexistente'; end if;
  if v_co.tenant_id <> a1_tenant() then raise exception 'fora_do_cliente'; end if;

  perform pg_advisory_xact_lock(hashtext('co:' || p_comercial::text));

  -- RELER DEPOIS DA TRAVA. A primeira versão lia v_co antes de travar: quatro
  -- tentativas simultâneas liam "ainda não tem repasse" ao mesmo tempo, entravam
  -- na fila e cada uma conferia a própria cópia velha — três cartões nasceram
  -- para o mesmo comercial. É o mesmo erro que furava o teto de acessos
  -- simultâneos: conferir antes de serializar não confere nada.
  select repasse_case_id into v_case from a1_comerciais where id = p_comercial for update;
  if v_case is not null then return v_case; end if;

  if not a1_tem_modulo('repasse') then
    perform a1_integra_registrar(v_co.tenant_id,'CREATE_REPASS','COMERCIAL',
      p_comercial,'REPASSE',null,'BLOQUEADO',
      'módulo Repasse não está liberado para este cliente', null, '{}'::jsonb);
    raise exception 'modulo_repasse_desabilitado';
  end if;

  v_snap := coalesce(v_co.origem_snapshot, '{}'::jsonb);
  select t.nome, t.documento into v_nome, v_doc from a1_co_titular(p_comercial) t;

  if v_nome is null then
    perform a1_integra_registrar(v_co.tenant_id,'CREATE_REPASS','COMERCIAL',
      p_comercial,'REPASSE',null,'BLOQUEADO',
      'sem titular: o cartão de Repasse exige o nome do cliente', null, '{}'::jsonb);
    raise exception 'sem_titular';
  end if;

  -- O Repasse filtra, agrupa e mostra o empreendimento pelo NOME. Antes ia o id.
  select d.name into v_dev from a1_developments d
   where d.tenant_id = v_co.tenant_id
     and d.id::text = coalesce(v_co.empreendimento_id::text, v_snap#>>'{pre_analise,empreendimento_id}');
  v_dev := coalesce(v_dev, nullif(v_snap#>>'{unidade,empreendimento}', ''));

  -- A Venda guarda centavos; a aba Valores do Repasse guarda reais, em texto do
  -- jeito que a pessoa digita ("241.000,00"). Sem converter, R$ 241 mil viravam
  -- R$ 24,1 milhões no Dashboard.
  v_fin   := (v_snap#>>'{credito,valor_aprovado}')::numeric;
  v_sub   := (v_snap#>>'{credito,valor_subsidio}')::numeric;
  v_fgts  := (v_snap#>>'{credito,valor_fgts}')::numeric;
  v_total := coalesce(v_fin, 0) + coalesce(v_sub, 0) + coalesce(v_fgts, 0);
  v_venda := coalesce(nullif((v_co.proposta->>'valor_venda')::numeric, 0),
                      (v_snap#>>'{credito,valor_total}')::numeric);

  -- A etapa inicial é a que o cliente configurou no workflow de Repasse dele.
  select id, name into v_stage from a1_stages
   where tenant_id = v_co.tenant_id and module_key = 'repasse' and is_initial
   order by position limit 1;
  if v_stage.id is null then
    select id, name into v_stage from a1_stages
     where tenant_id = v_co.tenant_id and module_key = 'repasse'
     order by position limit 1;
  end if;
  if v_stage.id is null then
    perform a1_integra_registrar(v_co.tenant_id,'CREATE_REPASS','COMERCIAL',
      p_comercial,'REPASSE',null,'BLOQUEADO',
      'o cliente não tem etapa cadastrada no workflow de Repasse', null, '{}'::jsonb);
    raise exception 'repasse_sem_etapa';
  end if;

  insert into a1_cases (tenant_id, module_key, stage_id, stage_name, stage_entered_at,
      client_name, client_cpf, development, unit, assigned_user_id, analista_id,
      correspondente_id, empresa_id, broker_name, real_estate_name,
      is_new, new_at, contract_value, payload, created_at)
  values (v_co.tenant_id, 'repasse', v_stage.id, v_stage.name, now(),
      v_nome, coalesce(v_doc,''),
      v_dev, v_co.unidade,
      (select u.id from a1_users u
        join a1_partners p on p.tenant_id=u.tenant_id and p.cpf=u.cpf
       where p.id=v_co.corretor_id and u.tenant_id=v_co.tenant_id
       order by u.id limit 1),
      v_co.analista_id, v_co.correspondente_id, v_co.empresa_id,
      -- Com tenant_id no filtro: a função roda com privilégio de dono, então
      -- sem ele um corretor_id apontado para outro cliente traria o nome de lá.
      (select name from a1_partners
        where id = v_co.corretor_id    and tenant_id = v_co.tenant_id),
      (select name from a1_partners
        where id = v_co.imobiliaria_id and tenant_id = v_co.tenant_id),
      true, now(), v_venda / 100.0,
      jsonb_build_object(
        'origem', 'comercial',
        'comercial_id', p_comercial,
        'pre_analise_id', v_co.pre_analise_id,
        'valores', jsonb_strip_nulls(jsonb_build_object(
          'valor_previsto',   a1_reais_texto(v_venda),
          'valor_divida',     a1_reais_texto(v_fin),
          'valor_subsidio',   a1_reais_texto(v_sub),
          'valor_fgts',       a1_reais_texto(v_fgts),
          'valor_financiado', a1_reais_texto(nullif(v_total, 0)),
          'saldo_devedor',    a1_reais_texto(v_venda - nullif(v_total, 0))))),
      now())
  returning id into v_case;

  update a1_comerciais set repasse_case_id = v_case, atualizado_em = now()
   where id = p_comercial;

  insert into a1_co_eventos (tenant_id, comercial_id, evento, ator_id, detalhe)
  values (v_co.tenant_id, p_comercial, 'repasse_criado', a1_ator(),
          jsonb_build_object('case_id', v_case));

  perform a1_integra_registrar(v_co.tenant_id,'CREATE_REPASS','COMERCIAL',
    p_comercial,'REPASSE',v_case,'OK',null,null,'{}'::jsonb);
  return v_case;
end $function$;

-- ── A renda na fotografia da venda ───────────────────────────────────────────
create or replace function public.a1_criar_comercial(p_pre_analise uuid)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $fn$
declare
  v_pa a1_pre_analises%rowtype;
  v_cred a1_pa_analises_credito%rowtype;
  v_id uuid;
  v_sit uuid;
  v_snap jsonb;
begin
  perform set_config('a1.orquestrador', '1', true);
  select * into v_pa from a1_pre_analises where id = p_pre_analise;
  if v_pa.id is null then raise exception 'pre_analise_inexistente'; end if;
  if v_pa.tenant_id <> a1_tenant() then raise exception 'fora_do_cliente'; end if;

  perform pg_advisory_xact_lock(hashtext('pa:' || p_pre_analise::text));
  select id into v_id from a1_comerciais where pre_analise_id = p_pre_analise;
  if v_id is not null then return v_id; end if;

  if not a1_tem_modulo('COMERCIAL') then
    perform a1_integra_registrar(v_pa.tenant_id,'ENABLE_COMMERCIAL','PRE_ANALISE',
      p_pre_analise,'COMERCIAL',null,'BLOQUEADO',
      'módulo Comercial não está liberado para este cliente', null, '{}'::jsonb);
    raise exception 'modulo_comercial_desabilitado';
  end if;

  select * into v_cred from a1_pa_analises_credito
   where pre_analise_id = p_pre_analise and status = 'APROVADO'
   order by versao desc limit 1;
  if v_cred.id is null then
    perform a1_integra_registrar(v_pa.tenant_id,'ENABLE_COMMERCIAL','PRE_ANALISE',
      p_pre_analise,'COMERCIAL',null,'BLOQUEADO',
      'não há decisão de crédito aprovada e válida', null, '{}'::jsonb);
    raise exception 'sem_aprovacao_valida';
  end if;

  if not exists (select 1 from a1_pa_participantes
                  where pre_analise_id = p_pre_analise and papel = 'TITULAR') then
    raise exception 'sem_titular';
  end if;

  select id into v_sit from a1_co_situacoes
   where tenant_id = v_pa.tenant_id and ativo and flag = 'INICIAL'
   order by ordem limit 1;

  v_snap := jsonb_build_object(
    'capturado_em', now(),
    'pre_analise', jsonb_build_object('id', v_pa.id, 'codigo', v_pa.codigo,
      'empreendimento_id', v_pa.empreendimento_id, 'unidade', v_pa.unidade),
    'credito', jsonb_build_object('versao', v_cred.versao,
      'valor_aprovado', v_cred.valor_aprovado, 'valor_subsidio', v_cred.valor_subsidio,
      'valor_fgts', v_cred.valor_fgts, 'valor_total', v_cred.valor_total,
      'prestacao', v_cred.prestacao, 'prazo_meses', v_cred.prazo_meses),
    'participantes', coalesce((
      select jsonb_agg(jsonb_build_object('pessoa_id', pp.pessoa_id, 'nome', pe.nome,
             'papel', pp.papel, 'renda_analisada', coalesce(pp.renda_analisada, pp.renda_declarada)))
        from a1_pa_participantes pp join a1_pa_pessoas pe on pe.id = pp.pessoa_id
       where pp.pre_analise_id = p_pre_analise), '[]'::jsonb)
  );

  insert into a1_comerciais (tenant_id, pre_analise_id, empreendimento_id, unidade,
      corretor_id, imobiliaria_id, empresa_id, analista_id, correspondente_id,
      situacao_id, origem_snapshot, criado_por)
  values (v_pa.tenant_id, v_pa.id, v_pa.empreendimento_id, v_pa.unidade,
      v_pa.corretor_id, v_pa.imobiliaria_id, v_pa.empresa_id, v_pa.analista_id,
      v_pa.correspondente_id, v_sit, v_snap, a1_ator())
  returning id into v_id;

  insert into a1_co_eventos (tenant_id, comercial_id, evento, para_situacao, ator_id, detalhe)
  values (v_pa.tenant_id, v_id, 'criado_da_pre_analise', v_sit, a1_ator(),
          jsonb_build_object('pre_analise_id', p_pre_analise));

  perform a1_integra_registrar(v_pa.tenant_id,'ENABLE_COMMERCIAL','PRE_ANALISE',
    p_pre_analise,'COMERCIAL',v_id,'OK',null,null,'{}'::jsonb);
  return v_id;
end
$fn$;

create or replace function a1_reserva_criar_venda(p_reserva uuid)
returns uuid language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  v_r a1_reservas%rowtype; v_un a1_unidades%rowtype; v_dev a1_developments%rowtype;
  v_sit uuid; v_co uuid; v_l jsonb;
  v_cond jsonb := '[]'::jsonb; v_part jsonb := '[]'::jsonb; v_a jsonb;
  v_cli numeric := 0; v_fin numeric := 0; v_fgts numeric := 0; v_sub numeric := 0; v_tot numeric;
begin
  perform set_config('a1.orquestrador', '1', true);
  select * into v_r from a1_reservas where id = p_reserva;
  if v_r.id is null then raise exception 'nao_encontrado'; end if;
  if v_r.comercial_id is not null then return v_r.comercial_id; end if;
  if not a1_tem_modulo('COMERCIAL') then return null; end if;

  v_sit := a1_co_situacao_inicial(v_r.tenant_id);
  if v_sit is null then raise exception 'venda_sem_situacao_inicial'; end if;
  select * into v_un from a1_unidades where id = v_r.unidade_id;
  select * into v_dev from a1_developments where id = v_r.empreendimento_id;

  -- O fluxo da reserva dividido: o que o cliente paga vira condição de
  -- pagamento da proposta (em centavos, o formato da Venda); financiamento,
  -- FGTS e subsídio vão para o crédito.
  for v_l in select * from jsonb_array_elements(coalesce(v_r.fluxo, '[]'::jsonb)) loop
    if coalesce(v_l->>'quem_paga', 'CLIENTE') = 'CLIENTE' then
      v_cond := v_cond || jsonb_build_array(jsonb_build_object(
        'tipo', v_l->>'serie', 'nome', v_l->>'nome', 'quantidade', (v_l->>'quantidade')::int,
        'valor', round((v_l->>'valor')::numeric * 100)::bigint,
        'vencimento_inicial', nullif(v_l->>'primeiro_vencimento', '')));
      v_cli := v_cli + (v_l->>'valor')::numeric * (v_l->>'quantidade')::int;
    elsif v_l->>'serie' = 'FGTS' then v_fgts := v_fgts + (v_l->>'valor')::numeric * (v_l->>'quantidade')::int;
    elsif v_l->>'serie' = 'SUBSIDIO' then v_sub := v_sub + (v_l->>'valor')::numeric * (v_l->>'quantidade')::int;
    else v_fin := v_fin + (v_l->>'valor')::numeric * (v_l->>'quantidade')::int;
    end if;
  end loop;
  v_tot := v_fin + v_fgts + v_sub;

  if v_r.pre_analise_id is not null then
    v_co := a1_criar_comercial(v_r.pre_analise_id);
    update a1_comerciais
       set unidade_id = v_r.unidade_id, reserva_id = v_r.id, unidade = v_un.codigo,
           empreendimento_id = v_r.empreendimento_id,
           corretor_id = coalesce(corretor_id, v_r.corretor_id),
           imobiliaria_id = coalesce(imobiliaria_id, v_r.imobiliaria_id),
           situacao_id = coalesce(situacao_id, v_sit),
           proposta = coalesce(proposta, '{}'::jsonb) || jsonb_build_object(
             'valor_venda', round(coalesce(v_r.valor_unidade, 0) * 100)::bigint,
             'valor_entrada', round(v_cli * 100)::bigint,
             'condicoes_pagamento', v_cond, 'origem', 'RESERVA'),
           origem_snapshot = coalesce(origem_snapshot, '{}'::jsonb) || jsonb_build_object(
             'reserva', jsonb_build_object('id', v_r.id, 'codigo', v_r.codigo),
             'unidade', jsonb_build_object('id', v_un.id, 'codigo', v_un.codigo,
               'empreendimento', v_dev.name, 'valor', v_r.valor_unidade),
             'fluxo', v_r.fluxo)
     where id = v_co;
  else
    v_part := jsonb_build_array(jsonb_build_object('papel', 'TITULAR',
      'nome', v_r.cliente->'titular'->>'nome', 'documento', v_r.cliente->'titular'->>'cpf',
      'renda_analisada', a1_centavos(v_r.cliente->'titular'->>'renda')));
    if jsonb_typeof(v_r.cliente->'conjuge') = 'object'
       and coalesce(trim(v_r.cliente->'conjuge'->>'nome'), '') <> '' then
      v_part := v_part || jsonb_build_array(jsonb_build_object('papel', 'CONJUGE',
        'nome', v_r.cliente->'conjuge'->>'nome', 'documento', v_r.cliente->'conjuge'->>'cpf',
        'renda_analisada', a1_centavos(v_r.cliente->'conjuge'->>'renda')));
    end if;
    if jsonb_typeof(v_r.cliente->'associados') = 'array' then
      for v_a in select * from jsonb_array_elements(v_r.cliente->'associados') loop
        continue when coalesce(trim(v_a->>'nome'), '') = '';
        v_part := v_part || jsonb_build_array(jsonb_build_object('papel', 'ASSOCIADO',
          'nome', v_a->>'nome', 'documento', v_a->>'cpf', 'parentesco', v_a->>'parentesco',
          'renda_analisada', a1_centavos(v_a->>'renda')));
      end loop;
    end if;
    insert into a1_comerciais (tenant_id, empreendimento_id, unidade, unidade_id, reserva_id,
        corretor_id, imobiliaria_id, situacao_id, proposta, origem_snapshot, criado_por)
    values (v_r.tenant_id, v_r.empreendimento_id, v_un.codigo, v_r.unidade_id, v_r.id,
        v_r.corretor_id, v_r.imobiliaria_id, v_sit,
        jsonb_build_object('valor_venda', round(coalesce(v_r.valor_unidade, 0) * 100)::bigint,
          'valor_entrada', round(v_cli * 100)::bigint,
          'condicoes_pagamento', v_cond, 'origem', 'RESERVA'),
        jsonb_build_object('capturado_em', now(), 'origem', 'RESERVA',
          'reserva', jsonb_build_object('id', v_r.id, 'codigo', v_r.codigo),
          'unidade', jsonb_build_object('id', v_un.id, 'codigo', v_un.codigo,
            'empreendimento', v_dev.name, 'valor', v_r.valor_unidade),
          'credito', jsonb_build_object('valor_aprovado', round(v_fin * 100)::bigint,
            'valor_fgts', round(v_fgts * 100)::bigint,
            'valor_subsidio', round(v_sub * 100)::bigint,
            'valor_total', round(v_tot * 100)::bigint),
          'participantes', v_part,
          'fluxo', v_r.fluxo),
        a1_ator())
    returning id into v_co;
  end if;

  update a1_reservas set comercial_id = v_co, atualizado_em = now() where id = v_r.id;
  insert into a1_co_eventos (tenant_id, comercial_id, evento, para_situacao, ator_id, detalhe)
  values (v_r.tenant_id, v_co, 'criado_da_reserva', v_sit, a1_ator(),
          jsonb_strip_nulls(jsonb_build_object('reserva_id', v_r.id, 'unidade', v_un.codigo,
                                               'pre_analise_id', v_r.pre_analise_id)));
  perform a1_integra_registrar(v_r.tenant_id, 'RESERVA_VENDA', 'DISPOSICAO', v_r.id,
    'COMERCIAL', v_co, 'OK', null, 'reserva:' || v_r.id::text, '{}'::jsonb);
  return v_co;
end $$;

-- ── Venda avulsa com o cliente ───────────────────────────────────────────────
-- Assinatura nova (nome e CPF). A antiga sai para o PostgREST não ficar entre duas.
drop function if exists public.a1_criar_comercial_avulso(uuid, text, bigint, uuid, uuid);
create or replace function public.a1_criar_comercial_avulso(
  p_empreendimento uuid,
  p_unidade        text,
  p_valor_venda    bigint default null,
  p_corretor       uuid   default null,
  p_imobiliaria    uuid   default null,
  p_titular        text   default null,
  p_titular_cpf    text   default null
) returns uuid
language plpgsql security definer
set search_path to 'public','extensions','pg_temp'
as $$
declare
  v_nome text := nullif(left(btrim(coalesce(p_titular, '')), 160), '');
  v_cpf  text := nullif(regexp_replace(coalesce(p_titular_cpf, ''), '[^0-9]', '', 'g'), '');
  v_tenant uuid;
  v_id  uuid;
  v_sit uuid;
begin
  perform set_config('a1.orquestrador', '1', true);

  v_tenant := a1_tenant();
  if v_tenant is null then raise exception 'sessao_invalida'; end if;

  if not a1_tem_modulo('COMERCIAL') then raise exception 'modulo_comercial_desabilitado'; end if;

  -- A REGRA-MÃE VEM ANTES DA PERMISSÃO, e vale para o gestor também. Uma regra
  -- que o gestor pudesse furar não seria regra, seria sugestão — e a tela, que
  -- esconde o botão para todos, estaria mentindo sobre o que o banco aceita.
  if not a1_geral('criar_venda_avulsa') then raise exception 'venda_avulsa_desligada'; end if;

  -- Só então a permissão da pessoa. co_editar é a chave de quem mexe na Venda;
  -- não se inventa chave nova para isto, porque chave que o gestor não sabe que
  -- existe é caixa que ele acredita e não confere.
  if not (a1_e_gestor() or a1_perm('co_editar')) then raise exception 'sem_permissao'; end if;

  if p_empreendimento is not null
     and not exists (select 1 from a1_developments d
                      where d.id = p_empreendimento and d.tenant_id = v_tenant) then
    raise exception 'empreendimento_fora_do_cliente';
  end if;

  -- Corretor cria no próprio nome: sem isto a venda nasceria fora da carteira
  -- dele, e quem acabou de criar não a veria.
  if a1_tipo_ator() = 'corretor' then p_corretor := a1_ator(); end if;
  if exists (select 1 from unnest(array[p_corretor, p_imobiliaria]) x
              where x is not null
                and not exists (select 1 from a1_partners q where q.id = x and q.tenant_id = v_tenant)) then
    raise exception 'pessoa_fora_do_cliente';
  end if;

  if v_cpf is not null and length(v_cpf) not in (11, 14) then raise exception 'cpf_invalido'; end if;
  if v_cpf is not null and v_nome is null then raise exception 'titular_sem_nome'; end if;

  select id into v_sit from a1_co_situacoes
   where tenant_id = v_tenant and ativo and flag = 'INICIAL'
   order by ordem limit 1;
  if v_sit is null then raise exception 'esteira_sem_situacao_inicial'; end if;

  insert into a1_comerciais (tenant_id, pre_analise_id, empreendimento_id, unidade,
      corretor_id, imobiliaria_id, situacao_id, proposta, origem_snapshot, criado_por)
  values (v_tenant, null, p_empreendimento, nullif(trim(coalesce(p_unidade,'')),''),
      p_corretor, p_imobiliaria, v_sit,
      case when p_valor_venda is not null then jsonb_build_object('valor_venda', p_valor_venda)
           else '{}'::jsonb end,
      jsonb_build_object('capturado_em', now(), 'avulsa', true)
        || case when v_nome is null then '{}'::jsonb else jsonb_build_object('participantes', jsonb_build_array(
             jsonb_strip_nulls(jsonb_build_object('papel', 'TITULAR', 'nome', v_nome, 'documento', v_cpf)))) end,
      a1_ator())
  returning id into v_id;

  insert into a1_co_eventos (tenant_id, comercial_id, evento, para_situacao, ator_id, detalhe)
  values (v_tenant, v_id, 'criado_avulso', v_sit, a1_ator(), jsonb_build_object('avulsa', true));

  return v_id;
end
$$;
revoke all on function public.a1_criar_comercial_avulso(uuid, text, bigint, uuid, uuid, text, text) from public;
grant execute on function public.a1_criar_comercial_avulso(uuid, text, bigint, uuid, uuid, text, text) to anon, authenticated;


-- ── Estorno desfaz os dois lados ─────────────────────────────────────────────
create or replace function public.a1_fin_estornar(p_lancamento uuid, p_versao integer)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare l a1_fin_lancamentos; p a1_fin_parcelas;
begin
  if not a1_fin_pode() then raise exception 'sem_permissao'; end if;
  select * into l from a1_fin_lancamentos where id = p_lancamento and tenant_id = a1_tenant() for update;
  if l.id is null then raise exception 'lancamento_nao_encontrado'; end if;
  if l.status <> 'pago' then raise exception 'lancamento_nao_pago'; end if;
  if l.versao <> p_versao then raise exception 'versao_desatualizada'; end if;
  if l.origem = 'locacao' then raise exception 'estorne_na_locacao'; end if;

  -- Baixa de parcela: quem desfaz é a Carteira, que reabre a parcela, solta o
  -- extrato e tira este lançamento (ele só existe por causa da baixa).
  if l.origem = 'carteira' then
    select * into p from a1_fin_parcelas where id = l.origem_id and tenant_id = l.tenant_id and lancamento_id = l.id;
    if p.id is null then raise exception 'parcela_nao_encontrada'; end if;
    return a1_fin_parcela_estornar(p.id, p.versao);
  end if;

  -- A linha do extrato volta a pendente. O lançamento criado por ela sai junto,
  -- o mesmo que "Desfazer" na Conciliação: em aberto ele não teria dono.
  update a1_fin_extrato_itens set status = 'pendente', lancamento_id = null, parcela_id = null, conciliado_em = null
   where tenant_id = l.tenant_id and lancamento_id = l.id;
  if l.origem = 'extrato' then
    delete from a1_fin_lancamentos where id = l.id;
    return json_build_object('ok', true);
  end if;

  update a1_fin_lancamentos set status = 'aberto', pago_em = null, valor_pago = null, versao = versao + 1, atualizado_em = now()
   where id = l.id;
  perform a1_fin_apos_baixa(l.comissao_id);
  return json_build_object('ok', true);
end $$;

-- ── Excluir etapa e transição da Pré-análise ─────────────────────────────────
-- Igual à Venda. A política (gestor, módulo, mesmo cliente) já existia; e etapa
-- com pré-análise dentro continua recusada pela chave estrangeira.
grant delete on a1_pa_situacoes, a1_pa_transicoes to anon, authenticated;

-- ── Desligar o Ciclo de Distribuição ─────────────────────────────────────────
create or replace function public.a1_pa_ciclo_desativar()
returns jsonb language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_tenant uuid := a1_tenant(); v_antes jsonb;
begin
  if v_tenant is null or not a1_e_gestor() or not a1_gestor_modulo('PRE_ANALISE') then raise exception 'sem_permissao'; end if;
  perform pg_advisory_xact_lock(hashtextextended('a1_pa_ciclo:' || v_tenant::text, 0));
  select to_jsonb(c) into v_antes from a1_pa_ciclo_config c where c.tenant_id = v_tenant and c.ativo;
  if v_antes is null then return jsonb_build_object('ok', true); end if;
  update a1_pa_ciclo_config set ativo = false, atualizado_em = now(), atualizado_por = a1_current_user_id()
   where tenant_id = v_tenant and ativo;
  insert into a1_pa_ciclo_auditoria (tenant_id, ator_id, acao, antes, depois)
  values (v_tenant, a1_current_user_id(), 'CICLO_DESLIGADO', v_antes, null);
  return jsonb_build_object('ok', true);
end $$;
revoke execute on function public.a1_pa_ciclo_desativar() from public;
grant execute on function public.a1_pa_ciclo_desativar() to anon, authenticated;

notify pgrst, 'reload schema';

-- =============================================================================
-- COMO CONFERIR
--   select a1_reais_texto(24100000);                                    -- 241.000,00
--   select has_function_privilege('anon', 'a1_co_titular(uuid)', 'execute');              -- false
--   select has_function_privilege('anon', 'a1_criar_repasse_do_comercial(uuid)', 'execute');
--     -- o mesmo de antes de rodar (create or replace não mexe em quem pode)
--   select has_table_privilege('anon', 'a1_pa_situacoes', 'delete');    -- true (a política confere gestor)
--   select count(*) from pg_proc where proname = 'a1_criar_comercial_avulso';             -- 1
-- =============================================================================
