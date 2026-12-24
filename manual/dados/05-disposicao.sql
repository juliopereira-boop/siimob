-- ─── Disposição de unidades ──────────────────────────────────────────────────
-- As 120 fichas, dois mapas de preço, os parâmetros de pagamento, um ano de
-- vendas para o painel do gestor, bloqueios, um distrato e as reservas que
-- venceram ou caíram. As reservas ativas nascem em 06, junto com as vendas.
select demo.entrar('demo-helena');
insert into a1_disposicao_config (tenant_id, reserva_horas, exige_fluxo_fechado, corretor_cancela_propria, max_reservas_por_cpf, origem_reserva)
values (demo.t(), 48, true, true, 2, 'LIVRE') on conflict (tenant_id) do nothing;
insert into a1_parametros_pagamento (id, tenant_id, nome, serie, periodicidade_meses, parcelas_min, parcelas_max, exige_vencimento, valor_minimo, quem_paga, ordem)
select demo.id('pp-'||nome), demo.t(), nome, serie, per, 1, pmax, venc, vmin, quem, ord from (values
  ('Ato','ATO',0,1,true,null::numeric,'CLIENTE',0), ('Sinal','SINAL',1,6,true,null,'CLIENTE',1), ('Mensais','MENSAL',1,72,true,200,'CLIENTE',2),
  ('Semestrais','SEMESTRAL',6,12,true,null,'CLIENTE',3), ('Anuais','ANUAL',12,6,true,null,'CLIENTE',4), ('Chaves','CHAVES',0,1,true,null,'CLIENTE',5),
  ('Financiamento','FINANCIAMENTO',0,1,false,null,'BANCO',6), ('FGTS','FGTS',0,1,false,null,'BANCO',7), ('Subsídio','SUBSIDIO',0,1,false,null,'GOVERNO',8), ('À vista','A_VISTA',0,1,true,null,'CLIENTE',9)
) v(nome,serie,per,pmax,venc,vmin,quem,ord) on conflict (tenant_id, nome) do nothing;

select a1_unidades_materializar(demo.id(k)) from unnest(array['d-mangue','d-farol','d-jardim']) k;

set session_replication_role = replica;
update a1_unidades u set
  final = right(numero, 1),
  tipologia = t.tip, quartos = t.q, suites = t.s, banheiros = t.b, vagas = t.v, vaga_tipo = case when t.v > 0 then 'Descoberta' end,
  area_privativa = t.ar, area_comum = round(t.ar * 0.24, 2), area_total = t.ar + round(t.ar * 0.24, 2),
  posicao_solar = case when right(numero,1) in ('1','2') then 'Nascente' else 'Poente' end,
  posicao = case when right(numero,1) in ('1','4') then 'Frente' else 'Fundos' end,
  vista = case when right(numero,1) in ('1','4') then 'Rua' else 'Área de lazer' end,
  criado_em = now() - interval '14 months', status_em = now() - interval '14 months'
from (values
  ('d-mangue','14','2 quartos',2,1,2,1,52.40), ('d-mangue','23','3 quartos',3,1,2,1,63.80),
  ('d-farol','14','3 quartos com suíte',3,1,2,2,71.20), ('d-farol','23','2 quartos com suíte',2,1,2,1,58.60),
  ('d-jardim','14','2 quartos',2,0,1,1,44.10), ('d-jardim','23','2 quartos com varanda',2,0,1,1,47.30)
) t(emp, fin, tip, q, s, b, v, ar)
where u.empreendimento_id = demo.id(t.emp) and position(right(u.numero,1) in t.fin) > 0;
update a1_unidade_eventos set criado_em = now() - interval '14 months' where evento = 'CRIADA' and tenant_id = demo.t();
set session_replication_role = origin;

-- Dois mapas: o do lançamento, guardado, e o que vale hoje.
insert into a1_mapas_preco (id, tenant_id, empreendimento_id, nome, vigente_desde, vigente_ate, observacao, criado_em)
select demo.id('mp1-'||k), demo.t(), demo.id(k), 'Tabela de lançamento', current_date - 420, current_date - 121, 'Condição de lançamento', now() - interval '14 months' from unnest(array['d-mangue','d-farol','d-jardim']) k
union all
select demo.id('mp2-'||k), demo.t(), demo.id(k), 'Tabela atual', current_date - 120, null, null, now() - interval '4 months' from unnest(array['d-mangue','d-farol','d-jardim']) k;
create or replace function demo.preco(p_emp text, u a1_unidades) returns numeric language sql immutable as $$
  select case p_emp when 'd-mangue' then case when u.tipologia = '2 quartos' then 279000 else 306000 end + 2500 * u.pavimento
                    when 'd-farol'  then case when u.tipologia like '3%' then 332000 else 309000 end + 3000 * u.pavimento
                    else case when u.tipologia = '2 quartos' then 201000 else 206000 end + 1500 * u.pavimento end
         + case when u.posicao = 'Fundos' then 1500 else 0 end $$;
insert into a1_mapa_preco_itens (tenant_id, mapa_id, unidade_id, valor, valor_avaliacao)
select demo.t(), demo.id(m||k), u.id, round(demo.preco(k, u) * f, -2), round(demo.preco(k, u) * f * 1.04, -2)
from unnest(array['d-mangue','d-farol','d-jardim']) k
join a1_unidades u on u.empreendimento_id = demo.id(k)
cross join (values ('mp1-', 0.93), ('mp2-', 1.0)) t(m, f);
select a1_mapa_preco_ativar(demo.id('mp2-'||k)) from unnest(array['d-mangue','d-farol','d-jardim']) k;

-- A unidade de interesse da pré-análise passa a apontar para a ficha.
set session_replication_role = replica;
update a1_pre_analises p set unidade_id = u.id, valor_avaliacao_inicial = round(i.valor_avaliacao * 100)
from a1_unidades u join a1_mapa_preco_itens i on i.unidade_id = u.id join a1_mapas_preco m on m.id = i.mapa_id and m.ativo
where p.tenant_id = demo.t() and u.empreendimento_id = p.empreendimento_id and u.codigo = p.unidade;
update a1_pa_analises_credito c set valor_avaliacao = p.valor_avaliacao_inicial from a1_pre_analises p where p.id = c.pre_analise_id and p.tenant_id = demo.t();
set session_replication_role = origin;

-- Um fluxo que fecha com o valor da unidade: ato, mensais e chaves do cliente;
-- financiamento, FGTS e subsídio de quem paga por ele.
create or replace function demo.fluxo(p_valor numeric, p_fin numeric, p_fgts numeric, p_sub numeric, p_ini date default current_date + 5) returns jsonb language plpgsql as $$
declare rp numeric := p_valor - p_fin - coalesce(p_fgts,0) - coalesce(p_sub,0); ato numeric; men numeric; f jsonb;
begin
  ato := round(rp * 0.2, -2); men := greatest(200, round(rp * 0.5 / 24, -1));
  f := jsonb_build_array(
    jsonb_build_object('parametro_id', demo.id('pp-Ato'), 'quantidade', 1, 'valor', ato, 'primeiro_vencimento', p_ini),
    jsonb_build_object('parametro_id', demo.id('pp-Mensais'), 'quantidade', 24, 'valor', men, 'primeiro_vencimento', p_ini + 30),
    jsonb_build_object('parametro_id', demo.id('pp-Chaves'), 'quantidade', 1, 'valor', rp - ato - men * 24, 'primeiro_vencimento', p_ini + 760),
    jsonb_build_object('parametro_id', demo.id('pp-Financiamento'), 'quantidade', 1, 'valor', p_fin));
  if coalesce(p_fgts,0) > 0 then f := f || jsonb_build_array(jsonb_build_object('parametro_id', demo.id('pp-FGTS'), 'quantidade', 1, 'valor', p_fgts)); end if;
  if coalesce(p_sub,0) > 0 then f := f || jsonb_build_array(jsonb_build_object('parametro_id', demo.id('pp-Subsídio'), 'quantidade', 1, 'valor', p_sub)); end if;
  return f;
end $$;
create or replace function demo.un(p_emp text, p_cod text) returns uuid language sql stable as $$ select id from a1_unidades where empreendimento_id = demo.id(p_emp) and codigo = p_cod $$;
create or replace function demo.tabela(p_un uuid) returns numeric language sql stable as $$
  select i.valor from a1_mapa_preco_itens i join a1_mapas_preco m on m.id = i.mapa_id and m.ativo where i.unidade_id = p_un $$;
-- Recua a última mudança de situação de uma unidade.
create or replace function demo.recua_un(p uuid, p_atras interval) returns void language plpgsql as $$
begin
  perform set_config('session_replication_role','replica',true);
  update a1_unidade_eventos set criado_em = now() - p_atras where id = (select max(id) from a1_unidade_eventos where unidade_id = p and evento = 'STATUS');
  update a1_unidades set status_em = now() - p_atras where id = p;
  perform set_config('session_replication_role','origin',true);
end $$;

-- Um ano de vendas (as que estão no Repasse e no Registro e as mais antigas).
do $$
declare r record; v uuid; q uuid;
begin
  for r in select * from (values
    ('d-mangue','B1-101',6),('d-farol','B1-203',9),('d-mangue','B1-302',14),('d-farol','B1-401',19),('d-mangue','B1-204',23),('d-mangue','B1-403',27),
    ('d-jardim','B1-101',32),('d-farol','B1-502',38),('d-mangue','B1-501',50),('d-jardim','B1-202',65),('d-mangue','B1-103',8),('d-farol','B1-302',17),
    ('d-mangue','B1-203',25),('d-jardim','B1-301',31),('d-farol','B1-601',55),
    ('d-mangue','B1-502',88),('d-jardim','B1-102',92),('d-farol','B1-701',104),('d-mangue','B1-404',118),('d-jardim','B1-303',126),('d-farol','B1-102',141),
    ('d-mangue','B1-201',152),('d-mangue','B1-303',160),('d-farol','B1-303',178),('d-jardim','B2-202',186),('d-mangue','B1-402',204),('d-farol','B1-501',221),
    ('d-mangue','B1-104',236),('d-jardim','B1-401',251),('d-farol','B1-204',262),('d-mangue','B1-202',279),('d-mangue','B1-301',290),('d-jardim','B2-304',306),('d-mangue','B1-504',322)
  ) x(e,u,dias) order by dias desc loop
    v := demo.un(r.e, r.u);
    perform a1_unidade_definir_status(v, 'vendido', 'Contrato assinado');
    perform demo.recua_un(v, make_interval(days => r.dias));
  end loop;
  -- Distrato: vendida e devolvida.
  v := demo.un('d-farol','B1-403');
  perform a1_unidade_definir_status(v, 'vendido', 'Contrato assinado'); perform demo.recua_un(v, interval '170 days');
  perform a1_unidade_definir_status(v, 'disponivel', 'Cliente perdeu a renda e pediu o distrato'); perform demo.recua_un(v, interval '48 days');
  -- Bloqueadas.
  v := demo.un('d-mangue','B2-101'); perform a1_unidade_definir_status(v, 'bloqueado', 'Apartamento decorado'); perform demo.recua_un(v, interval '200 days');
  v := demo.un('d-farol','B1-101'); perform a1_unidade_definir_status(v, 'bloqueado', 'Escritório da obra'); perform demo.recua_un(v, interval '240 days');
  v := demo.un('d-jardim','B3-301'); perform a1_unidade_definir_status(v, 'bloqueado', 'Conferindo a metragem com a engenharia', null, now() + interval '6 days'); perform demo.recua_un(v, interval '3 days');
end $$;

-- Reservas que já terminaram, de antes de a venda nascer junto.
insert into a1_reservas (tenant_id, unidade_id, empreendimento_id, status, expira_em, corretor_id, imobiliaria_id, cliente, fluxo, valor_unidade, valor_fluxo, motivo, criado_por, criado_por_nome, criado_em, atualizado_em)
select demo.t(), u.id, u.empreendimento_id, st, now() - make_interval(days => dias) + interval '48 hours', p.id, (p.extra->>'imobiliaria_id')::uuid,
  jsonb_build_object('titular', jsonb_build_object('nome', n, 'cpf', demo.cpf(350+i), 'telefone', '98900003'||(600+i), 'renda', renda)),
  '[]', demo.tabela(u.id), demo.tabela(u.id), mot, p.id, p.name, now() - make_interval(days => dias), now() - make_interval(days => dias - 2)
from (values
  (1,'Rita Falcão','d-mangue','B1-101','CONVERTIDA',9,'camila',7200,null), (2,'Joel Siqueira','d-farol','B1-203','CONVERTIDA',12,'diego',9300,null),
  (3,'Vilma Pessoa','d-mangue','B1-302','CONVERTIDA',17,'larissa',7000,null), (4,'Edson Prates','d-farol','B1-401','CONVERTIDA',22,'diego',9800,null),
  (5,'Luana Teodoro','d-jardim','B1-101','CONVERTIDA',35,'larissa',4900,null), (6,'Ari Fonseca','d-farol','B1-502','CONVERTIDA',41,'camila',9100,null),
  (7,'Bianca Torres','d-mangue','B2-204','EXPIRADA',15,'thiago',6100,'prazo da reserva vencido'), (8,'Caetano Lobo','d-jardim','B2-302','EXPIRADA',28,'thiago',4300,'prazo da reserva vencido'),
  (9,'Denise Maciel','d-farol','B1-602','CANCELADA',20,'diego',8600,'Cliente escolheu outra unidade'), (10,'Everton Pacheco','d-mangue','B2-403','CANCELADA',44,'camila',6700,'Desistiu da compra'),
  (11,'Flora Bittencourt','d-mangue','B1-403','CONVERTIDA',30,'thiago',7100,null)
) x(i,n,e,cod,st,dias,cor,renda,mot)
join a1_unidades u on u.empreendimento_id = demo.id(x.e) and u.codigo = x.cod
join a1_partners p on p.id = demo.id('p-'||x.cor);
select demo.entrar('');
