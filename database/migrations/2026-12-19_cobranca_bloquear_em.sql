-- ════════════════════════════════════════════════════════════════════════════
-- COBRANÇA: data de bloqueio por cliente (antecipar ou adiar)
--
-- POR QUE ESTE ARQUIVO EXISTE
--   "se eu quiser bloquear amanha eu colocar a data para amanha, hoje...
--   corrija isso". Antes, a ficha só adiava (pelo prazo extra da régua).
--
-- O QUE ELE FAZ
--   1. a1_cob_assinaturas.bloquear_em: data de bloqueio marcada pelo
--      superadmin para a fatura vencida atual. Com fatura vencida, o cliente é
--      bloqueado nessa data (antes ou depois da régua); até lá fica no alerta.
--      Hoje = bloqueia na hora (a1_cob_sa_salvar reavalia no fim), desde que a
--      conferência com o Asaas seja recente (a mesma trava de sempre).
--   2. Quando não há mais nada vencido (pagou), a data cai sozinha: não vale
--      para a fatura do mês seguinte.
--   3. a1_cob_sa_salvar aceita bloquear_em (não aceita data passada).
--   4. a1_cob_minha: os dias para o bloqueio que o cliente vê contam a data
--      marcada e o prazo extra (antes contavam só a régua).
--
-- O QUE ELE NÃO MUDA
--   Nenhum cliente, fatura ou configuração. Sem data marcada, a régua é a mesma
--   de 2026-12-15_cobranca_asaas.sql (funções iguais, só com os acréscimos).
-- ════════════════════════════════════════════════════════════════════════════
begin;

alter table a1_cob_assinaturas add column if not exists bloquear_em date;

create or replace function a1_cob_reavaliar(p_tenant uuid)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare
  a a1_cob_assinaturas%rowtype;
  c a1_cob_config%rowtype;
  v_hoje date := a1_cob_hoje();
  v_venc date;
  v_dias int := 0;
  v_sit text := 'em_dia';
  v_status text;
  v_pode_bloquear boolean;
begin
  select * into a from a1_cob_assinaturas where tenant_id = p_tenant for update;
  if not found then return json_build_object('ok', true, 'situacao', null); end if;
  select * into c from a1_cob_config where id;
  select status into v_status from a1_tenants where id = p_tenant for update;

  if a.ativa and not a.isento then
    select min(vencimento) into v_venc
      from a1_cob_faturas
     where tenant_id = p_tenant and not removida
       and status in ('PENDING', 'OVERDUE') and vencimento < v_hoje;
    if v_venc is not null then v_dias := v_hoje - v_venc; end if;
    v_sit := case when v_dias >= c.dias_bloqueio then 'bloqueado'
                  when v_dias >= c.dias_alerta then 'alerta'
                  when v_dias >= c.dias_aviso then 'aviso'
                  else 'em_dia' end;
    -- Prazo extra: avisa, mas não passa do aviso até a data combinada.
    if a.carencia_ate is not null and a.carencia_ate >= v_hoje and v_sit in ('alerta', 'bloqueado') then
      v_sit := 'aviso';
    end if;
    -- Data de bloqueio marcada pelo superadmin para esta fatura vencida:
    -- antecipa ou adia. Até a data o cliente fica no alerta (vê a contagem).
    if a.bloquear_em is not null and v_venc is not null then
      v_sit := case when v_hoje >= a.bloquear_em then 'bloqueado' else 'alerta' end;
    end if;
  end if;

  v_pode_bloquear := c.ultima_sincronizacao is not null
                     and c.ultima_sincronizacao > now() - interval '36 hours';

  if v_sit = 'bloqueado' and v_status in ('active', 'trial') then
    if v_pode_bloquear then
      update a1_cob_assinaturas
         set bloqueado_pela_cobranca = true,
             bloqueado_em = now(),
             status_antes_bloqueio = case when a.bloqueado_pela_cobranca then coalesce(status_antes_bloqueio, v_status) else v_status end
       where tenant_id = p_tenant;
      update a1_tenants set status = 'suspended' where id = p_tenant;
      insert into a1_cob_historico (tenant_id, acao, detalhe)
      values (p_tenant, 'bloqueou', json_build_object('dias_atraso', v_dias, 'vencida_desde', v_venc, 'status_anterior', v_status)::jsonb);
      a.bloqueado_pela_cobranca := true;
    else
      -- Sem conferência recente com o Asaas: segura no alerta.
      v_sit := 'alerta';
    end if;
  elsif v_sit <> 'bloqueado' and a.bloqueado_pela_cobranca then
    if v_status = 'suspended' then
      update a1_tenants set status = coalesce(a.status_antes_bloqueio, 'active') where id = p_tenant;
    end if;
    update a1_cob_assinaturas
       set bloqueado_pela_cobranca = false, bloqueado_em = null, status_antes_bloqueio = null
     where tenant_id = p_tenant;
    insert into a1_cob_historico (tenant_id, acao, detalhe)
    values (p_tenant, 'desbloqueou', json_build_object('situacao', v_sit, 'status_volta', coalesce(a.status_antes_bloqueio, 'active'),
            'status_encontrado', v_status)::jsonb);
  end if;

  update a1_cob_assinaturas
     set situacao = v_sit, dias_atraso = v_dias, vencida_desde = v_venc, reavaliado_em = now(),
         -- pagou (nada vencido): a data marcada era daquela fatura, cai junto
         bloquear_em = case when v_venc is null then null else bloquear_em end
   where tenant_id = p_tenant;
  return json_build_object('ok', true, 'situacao', v_sit, 'dias_atraso', v_dias, 'pode_bloquear', v_pode_bloquear);
end $$;

create or replace function a1_cob_minha()
returns json language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_t uuid := a1_tenant(); a a1_cob_assinaturas%rowtype; c a1_cob_config%rowtype;
begin
  if v_t is null or not a1_e_gestor() then return json_build_object('visivel', false); end if;
  select * into a from a1_cob_assinaturas where tenant_id = v_t;
  if not found or not a.ativa then return json_build_object('visivel', false); end if;
  select * into c from a1_cob_config where id;
  return json_build_object(
    'visivel', true,
    'isento', a.isento,
    'situacao', a.situacao,
    'dias_atraso', a.dias_atraso,
    'vencida_desde', a.vencida_desde,
    'carencia_ate', a.carencia_ate,
    -- Data marcada pelo superadmin; sem ela, a régua (com o prazo extra, se houver).
    'dias_para_bloqueio', case when a.situacao in ('aviso', 'alerta') and a.vencida_desde is not null
                               then greatest(0, coalesce(a.bloquear_em,
                                      greatest(a.vencida_desde + c.dias_bloqueio,
                                               case when a.carencia_ate >= a1_cob_hoje() then a.carencia_ate + 1 end))
                                    - a1_cob_hoje()) end,
    'regua', json_build_object('aviso', c.dias_aviso, 'alerta', c.dias_alerta, 'bloqueio', c.dias_bloqueio),
    'valor', a.valor,
    'dia_vencimento', a.dia_vencimento,
    'faturas', coalesce((
      select json_agg(x order by x.vencimento desc) from (
        select f.vencimento, f.valor, f.descricao, f.forma, f.pago_em, f.avulsa,
               a1_cob_status_fatura(f.status, f.removida, f.vencimento) as situacao,
               case when not f.removida and f.status in ('PENDING', 'OVERDUE') then f.link_fatura end as link
          from a1_cob_faturas f
         where f.tenant_id = v_t and not (f.removida and f.pago_em is null)
         order by f.vencimento desc nulls last
         limit 24) x), '[]'::json));
end $$;

create or replace function a1_cob_sa_salvar(p_tenant uuid, p jsonb)
returns json language plpgsql security definer
set search_path = public, extensions, pg_temp as $$
declare v_doc text; v_r json;
begin
  if not exists (select 1 from a1_tenants where id = p_tenant) then raise exception 'cliente_nao_encontrado'; end if;
  v_doc := nullif(regexp_replace(coalesce(p->>'cpf_cnpj', ''), '\D', '', 'g'), '');
  if v_doc is not null and length(v_doc) not in (11, 14) then raise exception 'cpf_cnpj_invalido'; end if;
  if p ? 'valor' and nullif(p->>'valor', '') is not null and (p->>'valor')::numeric < 0 then raise exception 'valor_invalido'; end if;
  if p ? 'dia_vencimento' and nullif(p->>'dia_vencimento', '') is not null
     and (p->>'dia_vencimento')::int not between 1 and 28 then raise exception 'dia_invalido'; end if;
  if nullif(p->>'bloquear_em', '') is not null and (p->>'bloquear_em')::date < a1_cob_hoje() then
    raise exception 'data_bloqueio_invalida';
  end if;
  if nullif(p->>'email', '') is not null and (p->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'email_invalido'; end if;

  insert into a1_cob_assinaturas (tenant_id) values (p_tenant) on conflict (tenant_id) do nothing;
  update a1_cob_assinaturas set
    nome = case when p ? 'nome' then nullif(trim(p->>'nome'), '') else nome end,
    cpf_cnpj = case when p ? 'cpf_cnpj' then v_doc else cpf_cnpj end,
    email = case when p ? 'email' then nullif(trim(p->>'email'), '') else email end,
    telefone = case when p ? 'telefone' then nullif(regexp_replace(coalesce(p->>'telefone', ''), '\D', '', 'g'), '') else telefone end,
    valor_tabela = case when p ? 'valor_tabela' then nullif(p->>'valor_tabela', '')::numeric else valor_tabela end,
    valor = case when p ? 'valor' then nullif(p->>'valor', '')::numeric else valor end,
    observacao = case when p ? 'observacao' then nullif(trim(p->>'observacao'), '') else observacao end,
    dia_vencimento = case when p ? 'dia_vencimento' then nullif(p->>'dia_vencimento', '')::int else dia_vencimento end,
    primeira_fatura = case when p ? 'primeira_fatura' then nullif(p->>'primeira_fatura', '')::date else primeira_fatura end,
    carencia_ate = case when p ? 'carencia_ate' then nullif(p->>'carencia_ate', '')::date else carencia_ate end,
    bloquear_em = case when p ? 'bloquear_em' then nullif(p->>'bloquear_em', '')::date else bloquear_em end,
    isento = case when p ? 'isento' then coalesce((p->>'isento')::boolean, false) else isento end,
    atualizado_em = now()
  where tenant_id = p_tenant;

  insert into a1_cob_historico (tenant_id, acao, detalhe)
  values (p_tenant, 'dados_salvos', p - 'cpf_cnpj' - 'email' - 'telefone');
  v_r := a1_cob_reavaliar(p_tenant);
  return (select row_to_json(a) from a1_cob_assinaturas a where tenant_id = p_tenant);
end $$;

commit;
