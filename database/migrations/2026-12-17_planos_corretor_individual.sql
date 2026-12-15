-- ════════════════════════════════════════════════════════════════════════════
-- PLANOS NO SITE: corretor é sempre 1 usuário
--
-- POR QUE ESTE ARQUIVO EXISTE
--   "o tipo corretor sempre sera somente 1 usuario, limitado a um usuario, e ai
--   muda com os modulos contratados".
--
-- O QUE ELE FAZ
--   1. a1_site_tipos.usuarios_fixo: quando preenchido, o tipo tem sempre esse
--      número de usuários (planos e Personalizado). Corretor = 1. Os demais
--      tipos seguem livres (Personalizado com mínimo de 3).
--   2. Planos do corretor passam a 1 usuário, com preço pelos módulos. Preços
--      abaixo do Personalizado equivalente (29 + módulos), para o plano fechado
--      continuar valendo a pena:
--        Start    Leads                                         97  (avulso 138)
--        Pro      + Central com IA                             247  (avulso 337)
--        Max      + Pré-análise e Venda                        347  (avulso 535)
--        Business + Locação                                    497  (avulso 674)
--   3. a1_vendas_preco respeita usuarios_fixo e escreve "1 usuário" no singular.
--
-- O QUE ELE NÃO MUDA
--   Nenhum cliente nem pedido. Só a tabela de preços do site (proposta, ainda
--   não validada) e o cálculo do preço.
-- ════════════════════════════════════════════════════════════════════════════
begin;

alter table a1_site_tipos add column if not exists usuarios_fixo int
  check (usuarios_fixo is null or usuarios_fixo between 1 and 1000);

update a1_site_tipos set usuarios_fixo = 1, subtitulo = 'autônomo, 1 usuário'
 where tipo = 'corretor' and usuarios_fixo is distinct from 1;

update a1_site_planos p
   set usuarios = 1, preco = v.preco, modulos = v.modulos
  from (values
    ('start', 97, '{crm}'::text[]),
    ('pro', 247, '{crm,ATENDIMENTO}'::text[]),
    ('max', 347, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL}'::text[]),
    ('business', 497, '{crm,ATENDIMENTO,PRE_ANALISE,COMERCIAL,LOCACAO}'::text[])
  ) v(plano, preco, modulos)
 where p.tipo = 'corretor' and p.plano = v.plano and p.usuarios <> 1;

create or replace function a1_vendas_preco(p_tipo text, p_plano text, p_usuarios int, p_modulos text[])
returns json language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare t a1_site_tipos%rowtype; pl a1_site_planos%rowtype; v_mods text[]; v_extra text[]; v_valor numeric;
  v_ok int; v_n int; v_u int;
begin
  select * into t from a1_site_tipos where tipo = p_tipo and ativo;
  if not found then return json_build_object('ok', false, 'erro', 'tipo_invalido'); end if;
  if p_plano in ('start', 'pro', 'max', 'business') then
    select * into pl from a1_site_planos where tipo = p_tipo and plano = p_plano;
    if not found then return json_build_object('ok', false, 'erro', 'plano_invalido'); end if;
    v_u := coalesce(t.usuarios_fixo, pl.usuarios);
    return json_build_object('ok', true, 'tipo', p_tipo, 'plano', p_plano, 'nome', pl.nome,
      'usuarios', v_u, 'modulos', pl.modulos, 'valor', pl.preco,
      'descricao', format('SIIMOB %s · %s · %s', pl.nome, t.nome,
                          case when v_u = 1 then '1 usuário' else format('até %s usuários', v_u) end));
  elsif p_plano = 'personalizado' then
    if t.usuarios_fixo is not null then
      v_u := t.usuarios_fixo;
    else
      if p_usuarios is null or p_usuarios < 3 then return json_build_object('ok', false, 'erro', 'minimo_3_usuarios'); end if;
      if p_usuarios > 500 then return json_build_object('ok', false, 'erro', 'maximo_500_usuarios'); end if;
      v_u := p_usuarios;
    end if;
    v_mods := array(select distinct x from unnest(coalesce(p_modulos, '{}')) x where x is not null);
    if cardinality(v_mods) = 0 then return json_build_object('ok', false, 'erro', 'escolha_um_modulo'); end if;
    select count(*) into v_ok from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods);
    if v_ok <> cardinality(v_mods) then return json_build_object('ok', false, 'erro', 'modulo_invalido'); end if;
    -- dependências (a cadeia mais longa é Venda -> Pré-análise)
    for v_n in 1..3 loop
      v_extra := array(select distinct d from a1_site_modulos m, unnest(m.depende) d
                        where m.tipo = p_tipo and m.modulo_key = any (v_mods) and not (d = any (v_mods)));
      exit when cardinality(v_extra) = 0;
      v_mods := v_mods || v_extra;
    end loop;
    select t.preco_usuario * v_u + coalesce(sum(preco), 0) into v_valor
      from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods);
    return json_build_object('ok', true, 'tipo', p_tipo, 'plano', 'personalizado', 'nome', 'Personalizado',
      'usuarios', v_u,
      'modulos', (select array_agg(modulo_key order by ordem) from a1_site_modulos where tipo = p_tipo and modulo_key = any (v_mods)),
      'valor', round(v_valor, 2),
      'descricao', format('SIIMOB Personalizado · %s · %s', t.nome,
                          case when v_u = 1 then '1 usuário' else format('%s usuários', v_u) end));
  end if;
  return json_build_object('ok', false, 'erro', 'plano_invalido');
end $$;

revoke all on function a1_vendas_preco(text, text, int, text[]) from public;
grant execute on function a1_vendas_preco(text, text, int, text[]) to anon, authenticated;

commit;
