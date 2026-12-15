-- =============================================================================
-- PROVA: PLANOS NO SITE · preço, pedido, pagamento pelo webhook e cadastro
-- Roda no banco da prova da cobrança (cobranca-fixture.sql + cobrança), depois
-- de 2026-12-16_planos_site.sql aplicada duas vezes. Confere: tabela semeada e
-- edição preservada; anon lê preços mas não pedidos; preço oficial do plano e
-- do personalizado (mínimo 3, dependências, módulo de outro tipo recusado);
-- CPF/CNPJ pelo dígito; pedido calcula o preço no banco; webhook marca pago e
-- não entra na régua; cadastro só pago e uma vez; cria cliente, dono com senha
-- bcrypt, licenças, assinatura de cobrança e a 1ª fatura; slug único e longe
-- dos endereços do site; evento depois do cadastro segue a cobrança normal.
-- =============================================================================
\set ON_ERROR_STOP on

do $$ begin
  if (select count(*) from a1_site_tipos) <> 5 then raise exception 'esperava 5 tipos'; end if;
  if (select count(*) from a1_site_planos) <> 20 then raise exception 'esperava 20 planos'; end if;
  if (select preco from a1_site_planos where tipo = 'imobiliaria' and plano = 'pro') <> 697 then raise exception 'preço semeado errado'; end if;
  if exists (select 1 from a1_site_modulos where tipo = 'corretor' and modulo_key = 'DISPOSICAO') then raise exception 'corretor com disposição'; end if;
  if (select preco from a1_site_modulos where tipo = 'imobiliaria' and modulo_key = 'crm') <> 179 then raise exception 'preço do módulo errado'; end if;
  if (select depende from a1_site_modulos where tipo = 'despachante' and modulo_key = 'ATENDIMENTO') <> '{crm}' then raise exception 'dependência errada'; end if;
end $$;

-- edição sobrevive a rodar a migração de novo
update a1_site_planos set preco = 699 where tipo = 'imobiliaria' and plano = 'pro';
\i database/migrations/2026-12-16_planos_site.sql
do $$ begin
  if (select preco from a1_site_planos where tipo = 'imobiliaria' and plano = 'pro') <> 699 then raise exception 'migração sobrescreveu preço editado'; end if;
end $$;
update a1_site_planos set preco = 697 where tipo = 'imobiliaria' and plano = 'pro';

-- anon: lê preços e calcula; não lê pedidos nem cria
set role anon;
do $$ declare r json; begin
  if (select count(*) from a1_site_planos) <> 20 then raise exception 'anon não leu planos'; end if;
  r := a1_vendas_preco('construtora', 'max', null, null);
  if (r->>'valor')::numeric <> 1997 or (r->>'usuarios')::int <> 20 then raise exception 'preço do plano: %', r; end if;
  begin perform 1 from a1_vendas_pedidos limit 1; raise exception 'anon leu pedidos';
  exception when insufficient_privilege then null; end;
  begin perform a1_vendas_pedido_criar('{}'); raise exception 'anon criou pedido';
  exception when insufficient_privilege then null; end;
  begin perform a1_vendas_cadastrar(repeat('a', 48), '{}'); raise exception 'anon cadastrou';
  exception when insufficient_privilege then null; end;
  if (a1_vendas_status('x')->>'erro') <> 'nao_encontrado' then raise exception 'status com token inválido'; end if;
end $$;
reset role;

-- Personalizado: mínimo 3, dependências, módulo de outro tipo
do $$ declare r json; begin
  r := a1_vendas_preco('imobiliaria', 'personalizado', 2, '{crm}');
  if r->>'erro' <> 'minimo_3_usuarios' then raise exception 'aceitou 2 usuários'; end if;
  r := a1_vendas_preco('imobiliaria', 'personalizado', 5, '{}');
  if r->>'erro' <> 'escolha_um_modulo' then raise exception 'aceitou sem módulo'; end if;
  r := a1_vendas_preco('corretor', 'personalizado', 5, '{DISPOSICAO}');
  if r->>'erro' <> 'modulo_invalido' then raise exception 'corretor comprou disposição'; end if;
  -- Venda puxa Pré-análise; Central puxa Leads. 5 × 49 + 139 (venda) + 179 (pré) + 319 (central) + 179 (leads)
  r := a1_vendas_preco('imobiliaria', 'personalizado', 5, '{COMERCIAL,ATENDIMENTO}');
  if (r->>'valor')::numeric <> 5 * 49 + 139 + 179 + 319 + 179 then raise exception 'valor do personalizado: %', r; end if;
  if (select count(*) from json_array_elements_text(r->'modulos')) <> 4 then raise exception 'dependências não entraram: %', r; end if;
  if (a1_vendas_preco('imobiliaria', 'gold', null, null)->>'erro') <> 'plano_invalido' then raise exception 'plano inexistente'; end if;
  if (a1_vendas_preco('cartorio', 'pro', null, null)->>'erro') <> 'tipo_invalido' then raise exception 'tipo inexistente'; end if;
end $$;

-- CPF/CNPJ
do $$ begin
  if not a1_doc_valido('529.982.247-25') then raise exception 'CPF válido recusado'; end if;
  if a1_doc_valido('529.982.247-24') then raise exception 'CPF inválido aceito'; end if;
  if a1_doc_valido('111.111.111-11') then raise exception 'CPF repetido aceito'; end if;
  if not a1_doc_valido('11.222.333/0001-81') then raise exception 'CNPJ válido recusado'; end if;
  if a1_doc_valido('11.222.333/0001-80') then raise exception 'CNPJ inválido aceito'; end if;
end $$;

-- Pedido: o preço vem do banco, não do que foi mandado
create temp table guarda (k text primary key, v text);
do $$ declare r json; begin
  begin perform a1_vendas_pedido_criar('{"tipo":"imobiliaria","plano":"pro","nome":"Ana","email":"a@b.co","cpf_cnpj":"52998224724"}');
    raise exception 'aceitou CPF inválido';
  exception when others then if sqlerrm <> 'cpf_cnpj_invalido' then raise; end if; end;
  r := a1_vendas_pedido_criar('{"tipo":"imobiliaria","plano":"pro","valor":1,"nome":"Imob Teste","email":"Fin@Imob.com.br","cpf_cnpj":"11.222.333/0001-81","telefone":"(98) 99999-0000"}');
  if (r->>'valor')::numeric <> 697 then raise exception 'pedido aceitou valor do navegador: %', r; end if;
  if r->>'email' <> 'fin@imob.com.br' then raise exception 'e-mail não normalizado'; end if;
  insert into guarda values ('id', r->>'id'), ('token', r->>'token');
  perform a1_vendas_pedido_asaas((r->>'id')::uuid, 'cus_site', 'pay_site', 'https://www.asaas.com/i/pay_site');
  if (a1_vendas_status(r->>'token')->>'link') <> 'https://www.asaas.com/i/pay_site' then raise exception 'status sem link'; end if;
end $$;

-- Cadastro antes de pagar: recusado
do $$ begin
  perform a1_vendas_cadastrar((select v from guarda where k = 'token'), '{}');
  raise exception 'cadastrou sem pagar';
exception when others then if sqlerrm <> 'pedido_nao_pago' then raise; end if;
end $$;

-- Webhook do pagamento: marca o pedido, não vira fatura de ninguém
do $$ declare r json; v_id text := (select v from guarda where k = 'id'); begin
  r := a1_cob_evento(jsonb_build_object('id', 'evt_site_1', 'event', 'PAYMENT_RECEIVED', 'payment', jsonb_build_object(
    'id', 'pay_site', 'customer', 'cus_site', 'value', 697, 'netValue', 695.01, 'status', 'RECEIVED', 'billingType', 'PIX',
    'dueDate', '2026-12-16', 'paymentDate', '2026-12-16', 'invoiceUrl', 'https://www.asaas.com/i/pay_site',
    'externalReference', 'pedido:' || v_id, 'description', 'SIIMOB Pro')));
  if not coalesce((r->>'pedido')::boolean, false) then raise exception 'evento não foi para o pedido: %', r; end if;
  if (select status from a1_vendas_pedidos where id = v_id::uuid) <> 'pago' then raise exception 'pedido não ficou pago'; end if;
  if exists (select 1 from a1_cob_faturas where asaas_id = 'pay_site') then raise exception 'virou fatura antes do cadastro'; end if;
  if (select erro from a1_cob_eventos where id = 'evt_site_1') is not null then raise exception 'evento com erro'; end if;
end $$;

-- Cadastro: validações
do $$ declare t text := (select v from guarda where k = 'token'); begin
  begin perform a1_vendas_cadastrar(t, '{"empresa":"Imob Teste","responsavel":"Ana Souza","responsavel_cpf":"52998224725","email":"a@b.co","senha":"12345678"}');
    raise exception 'imobiliária sem CNPJ';
  exception when others then if sqlerrm <> 'cnpj_obrigatorio' then raise; end if; end;
  begin perform a1_vendas_cadastrar(t, '{"empresa":"Imob Teste","cnpj":"11222333000181","responsavel":"Ana Souza","responsavel_cpf":"52998224725","email":"a@b.co","senha":"123"}');
    raise exception 'senha curta';
  exception when others then if sqlerrm <> 'senha_curta' then raise; end if; end;
end $$;

-- Cadastro: cria tudo, uma vez só
do $$ declare r json; t text := (select v from guarda where k = 'token'); v_t uuid; begin
  insert into a1_tenants (name, slug, status) values ('Ocupado', 'imob-teste', 'active');
  r := a1_vendas_cadastrar(t, '{"empresa":"Imob Teste","razao_social":"Imob Teste LTDA","cnpj":"11.222.333/0001-81","creci":"J-1234","cidade":"São Luís","uf":"ma","responsavel":"Ana Souza","responsavel_cpf":"529.982.247-25","email":"ana@imob.com.br","telefone":"98999990000","senha":"senha-forte-1"}');
  v_t := (r->>'tenant_id')::uuid;
  if r->>'slug' <> 'imob-teste-2' then raise exception 'slug repetido ou errado: %', r->>'slug'; end if;
  if (select tipo_cliente || '|' || max_users || '|' || status || '|' || plan_key from a1_tenants where id = v_t)
     <> 'imobiliaria|8|active|site_pro' then raise exception 'cliente criado errado'; end if;
  if not exists (select 1 from a1_users where tenant_id = v_t and cpf = '52998224725' and role = 'owner'
                 and a1_senha_ok('senha-forte-1', password_hash) and password_hash like '$2%') then raise exception 'dono sem senha bcrypt'; end if;
  if (select string_agg(module_key, ',' order by module_key collate "C") from a1_tenant_modules where tenant_id = v_t)
     <> 'ATENDIMENTO,COMERCIAL,PRE_ANALISE,crm' then raise exception 'licenças erradas'; end if;
  if (select valor || '|' || asaas_customer_id || '|' || ativa || '|' || dia_vencimento || '|' || cpf_cnpj from a1_cob_assinaturas where tenant_id = v_t)
     <> '697.00|cus_site|false|16|11222333000181' then raise exception 'assinatura de cobrança errada'; end if;
  if (select valor_liquido from a1_cob_faturas where asaas_id = 'pay_site' and tenant_id = v_t) <> 695.01 then raise exception '1ª fatura não gravada'; end if;
  if (select value::jsonb->>'uf' from a1_config where tenant_id = v_t and key = 'cadastro_site') <> 'MA' then raise exception 'dados extras não gravados'; end if;
  if (a1_vendas_status(t)->>'slug') <> 'imob-teste-2' then raise exception 'status não mostra o slug'; end if;
  begin perform a1_vendas_cadastrar(t, '{}'); raise exception 'cadastrou duas vezes';
  exception when others then if sqlerrm <> 'pedido_ja_cadastrado' then raise; end if; end;
  -- depois do cadastro, evento da mesma cobrança segue a cobrança normal
  perform a1_cob_evento(jsonb_build_object('id', 'evt_site_2', 'event', 'PAYMENT_REFUNDED', 'payment', jsonb_build_object(
    'id', 'pay_site', 'customer', 'cus_site', 'value', 697, 'status', 'REFUNDED', 'dueDate', '2026-12-16',
    'externalReference', 'pedido:' || (select v from guarda where k = 'id'))));
  if (select status from a1_cob_faturas where asaas_id = 'pay_site') <> 'REFUNDED' then raise exception 'evento pós-cadastro não chegou na fatura'; end if;
end $$;

-- Slug longe dos endereços do site
do $$ begin
  if a1_vendas_slug('Planos') <> 'planos-2' then raise exception 'slug reservado: %', a1_vendas_slug('Planos'); end if;
  if a1_vendas_slug('Construtora São João & Cia') <> 'construtora-sao-joao-cia' then raise exception 'slug sem acento: %', a1_vendas_slug('Construtora São João & Cia'); end if;
  if a1_vendas_slug('!!') <> 'empresa' then raise exception 'slug vazio'; end if;
end $$;

-- Limite de pedidos por origem
do $$ declare i int; begin
  for i in 1..8 loop if not a1_vendas_tentativa('ip-x') then raise exception 'bloqueou cedo'; end if; end loop;
  if a1_vendas_tentativa('ip-x') then raise exception 'sem limite de pedidos'; end if;
  if not a1_vendas_tentativa('ip-y') then raise exception 'limite vazou para outra origem'; end if;
end $$;

\echo 'PROVA DOS PLANOS DO SITE APROVADA'
