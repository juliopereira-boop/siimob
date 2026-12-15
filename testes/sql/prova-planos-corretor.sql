-- =============================================================================
-- PROVA: corretor é sempre 1 usuário (2026-12-17_planos_corretor_individual.sql)
-- Roda depois de prova-planos-site.sql, com a migração aplicada duas vezes.
-- Confere: planos do corretor com 1 usuário e preço pelos módulos; plano fechado
-- mais barato que o Personalizado equivalente; Personalizado do corretor ignora
-- a quantidade pedida (sempre 1, sem mínimo de 3); os outros tipos não mudam;
-- descrição no singular; preço editado depois sobrevive a rodar de novo.
-- =============================================================================
\set ON_ERROR_STOP on

do $$ declare r json; p record; avulso numeric; begin
  if (select usuarios_fixo from a1_site_tipos where tipo = 'corretor') <> 1 then raise exception 'corretor sem usuário fixo'; end if;
  if exists (select 1 from a1_site_tipos where tipo <> 'corretor' and usuarios_fixo is not null) then raise exception 'outro tipo ficou fixo'; end if;
  if exists (select 1 from a1_site_planos where tipo = 'corretor' and usuarios <> 1) then raise exception 'plano do corretor com mais de 1 usuário'; end if;
  if (select string_agg(plano || '=' || preco::int, ',' order by ordem) from a1_site_planos where tipo = 'corretor')
     <> 'start=97,pro=247,max=347,business=497' then raise exception 'preços do corretor'; end if;
  -- fechado sempre abaixo do avulso
  for p in select * from a1_site_planos where tipo = 'corretor' loop
    avulso := (a1_vendas_preco('corretor', 'personalizado', 1, p.modulos)->>'valor')::numeric;
    if p.preco >= avulso then raise exception 'plano % (%) não é mais barato que o avulso (%)', p.plano, p.preco, avulso; end if;
  end loop;

  r := a1_vendas_preco('corretor', 'pro', null, null);
  if (r->>'usuarios')::int <> 1 or (r->>'valor')::numeric <> 247 then raise exception 'plano do corretor: %', r; end if;
  if r->>'descricao' <> 'SIIMOB Pro · Corretor · 1 usuário' then raise exception 'descrição: %', r->>'descricao'; end if;

  -- Personalizado: pede 5, leva 1; pede 1, não cai no mínimo de 3
  r := a1_vendas_preco('corretor', 'personalizado', 5, '{ATENDIMENTO}');
  if (r->>'usuarios')::int <> 1 or (r->>'valor')::numeric <> 29 + 199 + 109 then raise exception 'personalizado do corretor: %', r; end if;
  r := a1_vendas_preco('corretor', 'personalizado', null, '{crm}');
  if (r->>'ok')::boolean is not true or (r->>'valor')::numeric <> 29 + 109 then raise exception 'corretor sem quantidade: %', r; end if;
  if r->>'descricao' <> 'SIIMOB Personalizado · Corretor · 1 usuário' then raise exception 'descrição avulso: %', r->>'descricao'; end if;

  -- outros tipos: igual a antes
  if (a1_vendas_preco('imobiliaria', 'personalizado', 2, '{crm}')->>'erro') <> 'minimo_3_usuarios' then raise exception 'imobiliária perdeu o mínimo'; end if;
  r := a1_vendas_preco('construtora', 'max', null, null);
  if (r->>'usuarios')::int <> 20 or r->>'descricao' <> 'SIIMOB Max · Construtora · até 20 usuários' then raise exception 'construtora: %', r; end if;
end $$;

-- pedido do corretor grava 1 usuário (e o cliente nasce com max_users 1)
do $$ declare r json; begin
  r := a1_vendas_pedido_criar(jsonb_build_object('tipo', 'corretor', 'plano', 'personalizado', 'usuarios', 7,
    'modulos', '["crm"]'::jsonb, 'nome', 'Corretor Teste', 'email', 'c@teste.com', 'cpf_cnpj', '52998224725'));
  if (select usuarios from a1_vendas_pedidos where id = (r->>'id')::uuid) <> 1 then raise exception 'pedido do corretor com % usuários',
    (select usuarios from a1_vendas_pedidos where id = (r->>'id')::uuid); end if;
  delete from a1_vendas_pedidos where id = (r->>'id')::uuid;
end $$;

-- preço editado depois sobrevive a rodar a migração de novo
update a1_site_planos set preco = 99 where tipo = 'corretor' and plano = 'start';
\i database/migrations/2026-12-17_planos_corretor_individual.sql
do $$ begin
  if (select preco from a1_site_planos where tipo = 'corretor' and plano = 'start') <> 99 then raise exception 'migração sobrescreveu preço editado'; end if;
end $$;
update a1_site_planos set preco = 97 where tipo = 'corretor' and plano = 'start';

select 'PROVA DO CORRETOR INDIVIDUAL APROVADA' as resultado;
