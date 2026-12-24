-- ─── Pré-análise ─────────────────────────────────────────────────────────────
-- 17 processos espalhados pela esteira, feitos com as funções do sistema (o
-- corretor cria, a analista move, confere e decide) e depois recuados no tempo.
-- Os aprovados daqui viram reserva e venda em 05 e 06.
insert into a1_checklist_itens (id, tenant_id, module_key, nome, obrigatorio, ordem, acao_automatica) values
  (demo.id('ck-pa-1'), demo.t(), 'PRE_ANALISE', 'Conferir a renda declarada', true, 0, 'MANUAL'),
  (demo.id('ck-pa-3'), demo.t(), 'PRE_ANALISE', 'Documentos do comprador anexados', true, 1, 'DOCUMENTO_ENVIADO'),
  (demo.id('ck-pa-2'), demo.t(), 'PRE_ANALISE', 'Autorização de consulta ao banco', true, 2, 'MANUAL'),
  (demo.id('ck-pa-4'), demo.t(), 'PRE_ANALISE', 'Crédito analisado', false, 3, 'CREDITO_ANALISADO');

-- Recua criação, etapa, documentos, decisão e histórico. Sem gatilho, para o
-- próprio recuo não virar evento.
create or replace function demo.recua_pa(p uuid, p_cria interval, p_etapa interval) returns void language plpgsql as $$
declare c timestamptz := now() - p_cria; e timestamptz := now() - p_etapa;
begin
  perform set_config('session_replication_role','replica',true);
  update a1_pre_analises set criado_em = c, situacao_em = e, atualizado_em = e where id = p;
  update a1_pa_documentos set criado_em = c + (e-c)*0.25,
         analisado_em = case when analisado_em is not null then c + (e-c)*0.6 end where pre_analise_id = p;
  update a1_pa_analises_credito set criado_em = c + (e-c)*0.8, decidido_em = case when decidido_em is not null then e end where pre_analise_id = p;
  update a1_pa_eventos v set criado_em = c + (e-c) * x.f from (
    select id, (row_number() over (order by id) - 1)::float / greatest(count(*) over () - 1, 1) f from a1_pa_eventos where pre_analise_id = p) x
   where v.id = x.id;
  perform set_config('session_replication_role','origin',true);
end $$;

do $$
declare
  r record; d record; v_pa uuid; v_tit uuid; v_cj uuid; v_i int := 0; v_ses text; v_doc uuid; v_st text;
begin
  for r in select * from (values
    -- chave, nome, cpf, nasc, civil, renda, fonte, empreendimento, unidade, corretor, analista, situação, criada (h), na etapa (h), avaliação, financ, fgts, subsídio, prestação, cônjuge, renda cj, lead
    ('Tainá Vasques',   301,'1994-03-12','Solteiro(a)',    540000,'CLT',            'd-mangue','B2-203','camila', 'ingrid', 'Nova',        1,   1,   29700000,null,null,null,null,null,null,null),
    ('Rodrigo Estrela', 302,'1987-08-25','Divorciado(a)',  910000,'Autônomo',       'd-farol', 'B1-304','diego',  'marcelo','Nova',        3.3, 3.3, 35700000,null,null,null,null,null,null,null),
    ('Gustavo Leal',    110,'1990-01-30','Solteiro(a)',    700000,'CLT',            'd-mangue','B2-301','camila', 'ingrid', 'Em análise',  29,  5,   29600000,null,null,null,null,null,null,'lead-Gustavo Leal'),
    ('Beatriz Amorim',  111,'1996-11-04','Solteiro(a)',    460000,'Servidor público','d-jardim','B1-203','thiago','marcelo','Em análise',  46,  20,  21400000,null,null,null,null,null,null,'lead-Beatriz Amorim'),
    ('Wagner Tavares',  303,'1983-05-17','União estável',  680000,'Empresário',     'd-farol', 'B1-702','larissa','ingrid', 'Em análise',  72,  31,  36500000,null,null,null,null,'Sílvia Moreno',410000,null),
    ('Noemi Carvalhal', 305,'1991-09-09','Solteiro(a)',    590000,'Informal',       'd-mangue','B2-402','larissa','ingrid', 'Pendência',   96,  10,  32200000,null,null,null,null,null,null,null),
    ('Ubirajara Nogueira',306,'1978-02-21','Viúvo(a)',     430000,'Aposentado',     'd-jardim','B2-104','thiago', 'marcelo','Pendência',   150, 53,  21300000,null,null,null,null,null,null,null),
    ('Samuel Andrade',  307,'1989-06-14','Casado(a)',      520000,'CLT',            'd-mangue','B2-304','camila', 'ingrid', 'Aprovada',    170, 26,  30100000,22800000,1850000,900000,198000,'Letícia Andrade',360000,null),
    ('Yasmin Portela',  309,'1993-12-02','Solteiro(a)',    940000,'Servidor público','d-farol','B1-503','diego',  'marcelo','Aprovada',    260, 74,  36100000,27600000,2400000,0,251000,null,null,null),
    ('Nádia Cordeiro',  113,'1988-04-19','Solteiro(a)',    740000,'CLT',            'd-mangue','B2-102','camila', 'ingrid', 'Aprovada',    680, 500, 29300000,22000000,2100000,0,191000,null,null,'lead-Nádia Cordeiro'),
    ('Hugo Salviano',   112,'1985-10-08','Solteiro(a)',    990000,'Empresário',     'd-farol', 'B1-801','diego',  'marcelo','Aprovada',    1150,960, 36700000,28200000,1500000,0,262000,null,null,'lead-Hugo Salviano'),
    ('Eduarda Lacerda', 310,'1997-07-23','Solteiro(a)',    390000,'CLT',            'd-jardim','B2-201','thiago', 'marcelo','Aprovada',    240, 90,  21500000,14800000,900000,3200000,109000,null,null,null),
    ('Otto Bandeira',   311,'1980-03-05','Casado(a)',      610000,'CLT',            'd-mangue','B2-502','larissa','ingrid', 'Aprovada',    420, 200, 32400000,24300000,2600000,0,214000,'Simone Bandeira',330000,null),
    ('Raquel Dantas',   313,'1992-01-11','Divorciado(a)',  870000,'Autônomo',       'd-farol', 'B1-604','camila', 'ingrid', 'Aprovada',    610, 380, 36300000,27000000,3100000,0,247000,null,null,null),
    ('Paula Seabra',    314,'1986-08-30','Casado(a)',      450000,'Servidor público','d-jardim','B3-402','larissa','marcelo','Aprovada',   1500,1200,21700000,15600000,1200000,1800000,117000,'Igor Seabra',290000,null),
    ('Celso Barreto',   316,'1975-12-27','Solteiro(a)',    280000,'Informal',       'd-jardim','B3-101','diego',  'marcelo','Reprovada',   330, 210, 21200000,null,null,null,null,null,null,null),
    ('Dalva Ximenes',   317,'1990-05-06','Solteiro(a)',    510000,'CLT',            'd-mangue','B1-304','thiago', 'ingrid', 'Cancelada',   400, 300, 30100000,null,null,null,null,null,null,null)
  ) x(nome,cpf,nasc,ec,renda,fonte,emp,un,cor,ana,sit,hc,he,aval,fin,fgts,sub,prest,cj,rcj,lead)
  loop
    v_i := v_i + 1; v_pa := demo.id('pa-'||r.nome); v_tit := gen_random_uuid(); v_cj := null;
    v_ses := 'demo-'||r.cor;
    perform demo.entrar(v_ses), set_config('a1.orquestrador','',true);
    insert into a1_pa_pessoas (id, tenant_id, documento, nome, nascimento, estado_civil, telefone, email) values
      (v_tit, demo.t(), demo.cpf(r.cpf), r.nome, r.nasc::date, r.ec, '98900003'||lpad(v_i::text,3,'0'),
       lower(translate(split_part(r.nome,' ',1),'áãâçéêíóôúÍ','aaaceeioouI'))||'.'||lower(translate(split_part(r.nome,' ',2),'áãâçéêíóôú','aaaceeioou'))||'@exemplo.com');
    insert into a1_pre_analises (id, tenant_id, empreendimento_id, unidade, lead_id, corretor_id, empresa_id, analista_id, correspondente_id, valor_avaliacao_inicial)
    values (v_pa, demo.t(), demo.id(r.emp), r.un, case when r.lead is not null then demo.id(r.lead) end, demo.id('p-'||r.cor), demo.id('e-ponte'),
      demo.id('p-'||r.ana), demo.id('p-sabrina'), r.aval);
    insert into a1_pa_participantes (tenant_id, pre_analise_id, pessoa_id, papel, renda_declarada, fonte_renda) values (demo.t(), v_pa, v_tit, 'TITULAR', r.renda, r.fonte);
    if r.cj is not null then
      v_cj := gen_random_uuid();
      insert into a1_pa_pessoas (id, tenant_id, documento, nome, nascimento, estado_civil, telefone) values
        (v_cj, demo.t(), demo.cpf(330+v_i), r.cj, (r.nasc::date + 500), r.ec, '98900003'||(500+v_i));
      insert into a1_pa_participantes (tenant_id, pre_analise_id, pessoa_id, papel, renda_declarada, fonte_renda, parentesco) values
        (demo.t(), v_pa, v_cj, 'ASSOCIADO', r.rcj, 'CLT', case when r.ec = 'União estável' then 'Companheiro(a)' else 'Cônjuge' end);
    end if;
    -- Documentos: quem acabou de entrar tem só os primeiros.
    for d in select * from (values (1,'RG ou CNH','identidade'),(2,'CPF','cpf'),(3,'Comprovante de renda','renda'),(4,'Comprovante de residência','residencia'),(5,'Certidão de estado civil','estado-civil'),(6,'Extrato do FGTS','fgts')) y(o,tipo,arq)
             where o <= case r.sit when 'Nova' then case v_i when 1 then 1 else 3 end when 'Cancelada' then 2 when 'Reprovada' then 4 else 5 + (v_i % 2) end
    loop
      v_doc := gen_random_uuid();
      insert into a1_pa_documentos (id, tenant_id, pre_analise_id, pessoa_id, tipo, storage_key, nome_arquivo, mime, enviado_por)
      values (v_doc, demo.t(), v_pa, v_tit, d.tipo, demo.t()||'/pre-analise/'||v_pa||'/'||v_doc||'.pdf', d.arq||'-'||lower(split_part(translate(r.nome,'áãâçéêíóôú','aaaceeioou'),' ',1))||'.pdf', 'application/pdf', demo.id('p-'||r.cor));
    end loop;

    if r.sit = 'Nova' then perform demo.recua_pa(v_pa, make_interval(mins => (r.hc*60)::int), make_interval(mins => (r.he*60)::int)); continue; end if;

    perform demo.entrar('demo-'||r.ana), set_config('a1.orquestrador','',true);
    perform a1_checklist_marcar('PRE_ANALISE', v_pa, demo.id('ck-pa-1'), true);
    if r.sit = 'Cancelada' then
      perform a1_pa_transicionar(v_pa, demo.id('pa-Cancelada'), 'Cliente desistiu da compra');
      perform demo.recua_pa(v_pa, make_interval(mins => (r.hc*60)::int), make_interval(mins => (r.he*60)::int)); continue;
    end if;
    perform a1_pa_transicionar(v_pa, demo.id('pa-Em análise'));
    v_st := case r.sit when 'Aprovada' then 'todos' when 'Reprovada' then 'todos' when 'Pendência' then 'renda' else 'parte' end;
    update a1_pa_documentos set analisado_por = demo.id('p-'||r.ana), analisado_em = now(),
           status = case when v_st = 'renda' and tipo = 'Comprovante de renda' then 'REPROVADO' else 'APROVADO' end,
           motivo = case when v_st = 'renda' and tipo = 'Comprovante de renda' then 'Comprovante com mais de 3 meses' end
     where pre_analise_id = v_pa and (v_st <> 'parte' or tipo in ('RG ou CNH','CPF','Comprovante de residência'));
    if r.sit = 'Pendência' then
      perform a1_pa_transicionar(v_pa, demo.id('pa-Pendência'), 'Falta comprovante de renda atualizado');
    elsif r.sit = 'Reprovada' then
      insert into a1_pa_analises_credito (tenant_id, pre_analise_id, versao, status, decisor_id, motivo, justificativa, renda_familiar, valor_avaliacao, decidido_em)
      values (demo.t(), v_pa, 1, 'REPROVADO', demo.id('p-'||r.ana), 'Renda insuficiente', 'A prestação passa de 30% da renda da família.', r.renda, r.aval, now());
      perform a1_pa_transicionar(v_pa, demo.id('pa-Reprovada'), 'Renda insuficiente para o valor do imóvel');
    elsif r.sit = 'Aprovada' then
      perform a1_checklist_marcar('PRE_ANALISE', v_pa, demo.id('ck-pa-2'), true);
      insert into a1_pa_analises_credito (tenant_id, pre_analise_id, versao, status, decisor_id, motivo, renda_familiar, valor_aprovado, valor_fgts, valor_subsidio, valor_total, valor_avaliacao, prestacao, prazo_meses, decidido_em)
      values (demo.t(), v_pa, 1, 'APROVADO', demo.id('p-'||r.ana), 'Dentro da política de crédito', r.renda + coalesce(r.rcj,0), r.fin, r.fgts, r.sub, r.fin + r.fgts + r.sub, r.aval, r.prest, 360, now());
    end if;
    perform demo.recua_pa(v_pa, make_interval(mins => (r.hc*60)::int), make_interval(mins => (r.he*60)::int));
  end loop;
end $$;
select demo.entrar('');
