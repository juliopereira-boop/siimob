-- ─── Venda ───────────────────────────────────────────────────────────────────
-- As reservas (pela pré-análise e direto pelo mapa) e as dez vendas que nascem
-- delas, andando pela esteira com as funções do sistema.
insert into a1_checklist_itens (id, tenant_id, module_key, nome, obrigatorio, ordem, acao_automatica) values
  (demo.id('ck-co-1'), demo.t(), 'COMERCIAL', 'Conferir a tabela de preço', false, 0, 'MANUAL'),
  (demo.id('ck-co-2'), demo.t(), 'COMERCIAL', 'Dados do contrato conferidos', true, 1, 'MANUAL'),
  (demo.id('ck-co-3'), demo.t(), 'COMERCIAL', 'Contrato assinado pelas partes', true, 2, 'CONTRATO_ASSINADO'),
  (demo.id('ck-co-4'), demo.t(), 'COMERCIAL', 'Processo aberto no Repasse', false, 3, 'REPASSE_CRIADO');

do $$
declare
  r record; v_un uuid; v_val numeric; v_res json; v_co uuid; v_rs uuid; v_pa uuid; v_c a1_pa_analises_credito%rowtype; v_cli jsonb; v_ct uuid;
  v_cria timestamptz; v_etapa timestamptz;
begin
  for r in select * from (values
    -- ordem de criação: chave, vem de pré-análise?, corretor, empreendimento, unidade, situação, criada (h), na etapa (h), horas até vencer a reserva
    ('Paula Seabra',    true, 'larissa','d-jardim','B3-402','Contrato assinado',1100,260,null,  null,null,null),
    ('Hugo Salviano',   true, 'diego',  'd-farol', 'B1-801','Contrato assinado', 900, 70,null,  null,null,null),
    ('Tiago Ferrer',    false,'thiago', 'd-jardim','B2-303','Cancelado',         520,300,null,  361,4400,'Solteiro(a)'),
    ('Nádia Cordeiro',  true, 'camila', 'd-mangue','B2-102','Contrato',          480, 60,240,   null,null,null),
    ('Raquel Dantas',   true, 'camila', 'd-farol', 'B1-604','Contrato',          360, 20,190,   null,null,null),
    ('Otto Bandeira',   true, 'larissa','d-mangue','B2-502','Negociação',        190, 58,120,   null,null,null),
    ('Cecília Prates',  false,'camila', 'd-mangue','B2-401','Negociação',        140, 30, 96,   362,7600,'Solteiro(a)'),
    ('Eduarda Lacerda', true, 'thiago', 'd-jardim','B2-201','Proposta',           60, 26, 40,   null,null,null),
    ('Marcos Vilhena',  false,'diego',  'd-farol', 'B1-402','Proposta',           19, 19, 29,   363,9800,'Divorciado(a)'),
    ('Lorena Pires',    false,'larissa','d-jardim','B3-204','Proposta',            4,  4, 14,   364,4700,'Solteiro(a)')
  ) x(nome,da_pa,cor,emp,un,sit,hc,he,vence,cpf,renda,ec)
  loop
    perform demo.entrar('demo-helena'), set_config('a1.orquestrador','',true);
    v_un := demo.un(r.emp, r.un); v_val := demo.tabela(v_un); v_pa := null;
    if r.da_pa then
      v_pa := demo.id('pa-'||r.nome);
      select * into v_c from a1_pa_analises_credito where pre_analise_id = v_pa and status = 'APROVADO';
      select jsonb_build_object('titular', jsonb_build_object('nome', pe.nome, 'cpf', pe.documento, 'nascimento', pe.nascimento, 'telefone', pe.telefone, 'email', pe.email,
               'estado_civil', pe.estado_civil, 'renda', pp.renda_declarada / 100, 'tipo_renda', 'Formal'), 'associados', '[]'::jsonb)
        into v_cli from a1_pa_participantes pp join a1_pa_pessoas pe on pe.id = pp.pessoa_id where pp.pre_analise_id = v_pa and pp.papel = 'TITULAR';
      v_res := a1_unidade_reservar(v_un, v_cli, demo.fluxo(v_val, v_c.valor_aprovado/100, v_c.valor_fgts/100, v_c.valor_subsidio/100), null, demo.id('p-'||r.cor), null, null, v_pa);
    else
      v_cli := jsonb_build_object('titular', jsonb_build_object('nome', r.nome, 'cpf', demo.cpf(r.cpf), 'telefone', '98900003'||(r.cpf+400), 'email', lower(split_part(translate(r.nome,'í','i'),' ',1))||'@exemplo.com',
        'estado_civil', r.ec, 'renda', r.renda, 'tipo_renda', 'Formal', 'profissao', 'Administração'), 'associados', '[]'::jsonb);
      v_res := a1_unidade_reservar(v_un, v_cli, demo.fluxo(v_val, round(v_val*0.72,-3), 8000, 0), null, demo.id('p-'||r.cor));
    end if;
    if not (v_res->>'ok')::boolean then raise exception 'reserva de %: %', r.nome, v_res; end if;
    v_co := (v_res->>'comercial_id')::uuid; v_rs := (v_res->>'reserva_id')::uuid;
    update a1_comerciais set empresa_id = demo.id('e-ponte'), analista_id = coalesce(analista_id, demo.id('p-ingrid')), correspondente_id = demo.id('p-sabrina'),
      proposta = proposta || jsonb_build_object('comissao_pct', case r.emp when 'd-farol' then 4.5 else 5 end) || case when r.sit in ('Negociação','Contrato','Contrato assinado') then jsonb_build_object('observacoes', 'Entrada combinada com o cliente na visita.') else '{}' end
     where id = v_co;

    if r.sit = 'Cancelado' then
      perform a1_co_transicionar(v_co, demo.id('co-Cancelado'), 'Cliente desistiu da compra');
    elsif r.sit <> 'Proposta' then
      perform a1_checklist_marcar('COMERCIAL', v_co, demo.id('ck-co-1'), true);
      perform a1_co_transicionar(v_co, demo.id('co-Negociação'));
      if r.sit <> 'Negociação' then
        perform a1_co_transicionar(v_co, demo.id('co-Contrato'));
        v_ct := demo.id('ct-'||r.nome);
        insert into a1_co_contratos (id, tenant_id, comercial_id, versao, storage_key, status)
        values (v_ct, demo.t(), v_co, 1, demo.t()||'/comercial/'||v_co||'/contrato.pdf', 'GERADO');
        if r.sit = 'Contrato assinado' then
          perform a1_checklist_marcar('COMERCIAL', v_co, demo.id('ck-co-2'), true);
          update a1_co_contratos set status = 'ASSINADO', assinado_em = now() where id = v_ct;
          v_res := a1_co_transicionar(v_co, demo.id('co-Contrato assinado'));
          if not (v_res->>'ok')::boolean then raise exception 'conclusão de %: %', r.nome, v_res; end if;
        end if;
      end if;
    end if;

    -- Recua tudo no tempo.
    v_cria := now() - make_interval(hours => r.hc); v_etapa := now() - make_interval(hours => r.he);
    perform set_config('session_replication_role','replica',true);
    update a1_comerciais set id = id, criado_em = v_cria, situacao_em = v_etapa, atualizado_em = v_etapa,
      origem_snapshot = origem_snapshot || jsonb_build_object('capturado_em', v_cria) where id = v_co;
    update a1_co_eventos e set criado_em = v_cria + (v_etapa - v_cria) * x.f from (
      select id, (row_number() over (order by id) - 1)::float / greatest(count(*) over () - 1, 1) f from a1_co_eventos where comercial_id = v_co) x where e.id = x.id;
    update a1_co_contratos set criado_em = v_cria + (v_etapa - v_cria) * 0.7, assinado_em = case when assinado_em is not null then v_etapa end where comercial_id = v_co;
    update a1_reservas set criado_em = v_cria, atualizado_em = v_etapa, expira_em = case when r.vence is null then v_cria + interval '48 hours' else now() + make_interval(hours => r.vence) end where id = v_rs;
    update a1_unidades set status_em = case when r.sit in ('Contrato assinado','Cancelado') then v_etapa else v_cria end where id = v_un;
    update a1_unidade_eventos set criado_em = case when para = 'reservado' then v_cria else v_etapa end where unidade_id = v_un and evento = 'STATUS';
    update a1_cases set created_at = v_etapa, new_at = v_etapa, stage_entered_at = v_etapa, client_phone = '98900003'||(700 + r.hc % 100), development = (select name from a1_developments where id = demo.id(r.emp)), contract_value = v_val,
      payload = jsonb_set(payload, '{valores}', (select jsonb_object_agg(k, translate(to_char(x::numeric / 100, 'FM999,999,990.00'), ',.', '.,')) from jsonb_each_text(payload->'valores') e(k, x)))
     where id = (select repasse_case_id from a1_comerciais where id = v_co);
    perform set_config('session_replication_role','origin',true);
  end loop;
end $$;
select demo.entrar('');
