-- ─── A empresa do manual ─────────────────────────────────────────────────────
-- Tudo inventado: Vila Nova Imóveis, pessoas, CPFs (faixa 000.001), telefones
-- (90000-xxxx, que não existem) e e-mails em exemplo.com. As datas são relativas
-- a hoje para a imagem nunca nascer velha.
create schema if not exists demo;
-- CPF com dígito verificador válido a partir de um número curto.
create or replace function demo.cpf(n int) returns text language plpgsql immutable as $$
declare b text := lpad((100000 + n)::text, 9, '0'); s int; d1 int; d2 int; i int;
begin
  s := 0; for i in 1..9 loop s := s + substr(b,i,1)::int * (11 - i); end loop;
  d1 := (s * 10) % 11 % 10; b := b || d1;
  s := 0; for i in 1..10 loop s := s + substr(b,i,1)::int * (12 - i); end loop;
  d2 := (s * 10) % 11 % 10; return b || d2;
end $$;
create or replace function demo.t() returns uuid language sql immutable as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
-- id estável por nome: as capturas podem abrir um registro direto.
create or replace function demo.id(p text) returns uuid language sql immutable as $$ select (substr(md5(p),1,12)||'4'||substr(md5(p),14,3)||'8'||substr(md5(p),18,15))::uuid $$;
create or replace function demo.p(p text) returns uuid language sql stable as $$ select id from a1_partners where tenant_id = demo.t() and name = p limit 1 $$;
-- Entrar como alguém, do jeito que o PostgREST faz.
create or replace function demo.entrar(p_token text) returns void language sql as $$
  select set_config('request.headers', json_build_object('x-session-token', p_token)::text, false) $$;

insert into a1_tenants (id, name, slug, cnpj, email, phone, plan_key, max_users, status, trial_ends_at, tipo_cliente)
values (demo.t(), 'Vila Nova Imóveis', 'vilanova', '00000100000100', 'contato@vilanova.exemplo.com', '98900000000', 'ate20', 20, 'active', now() + interval '300 days', 'construtora');
insert into a1_tenant_modules (tenant_id, module_key, unlocked_by)
select demo.t(), k, 'manual' from unnest(array['crm','ATENDIMENTO','PRE_ANALISE','DISPOSICAO','COMERCIAL','repasse','registro','LOCACAO','financeiro']) k;

-- Senha de todo mundo: manual123
insert into a1_users (id, tenant_id, name, email, cpf, password_hash, role) values
  (demo.id('u-helena'), demo.t(), 'Helena Duarte', 'helena@vilanova.exemplo.com', demo.cpf(1), a1_senha_interna('manual123'), 'owner'),
  (demo.id('u-otavio'), demo.t(), 'Otávio Prado',  'otavio@vilanova.exemplo.com', demo.cpf(2), a1_senha_interna('manual123'), 'admin');

insert into a1_corr_empresas (id, tenant_id, name, cnpj, email, phone, regional, address) values
  (demo.id('e-ponte'), demo.t(), 'Ponte Crédito Imobiliário', '00000200000100', 'mesa@ponte.exemplo.com', '98900000201', 'Capital', 'Av. das Palmeiras, 1200');

insert into a1_perfis (id, tenant_id, nome, descricao, permissions) values
  (demo.id('pf-corretor'), demo.t(), 'Corretor', 'Cuida dos próprios leads, monta a pré-análise e reserva unidade.',
   '{"ver_dashboard_lead":true,"pa_ver":true,"pa_criar":true,"pa_editar":true,"co_ver":true,"disp_ver":true,"disp_reservar":true,"ver_repasses":true}'),
  (demo.id('pf-analista'), demo.t(), 'Analista de crédito', 'Trabalha a fila da pré-análise e o repasse.',
   '{"ver_todos_analistas":true,"pa_ver":true,"pa_editar":true,"pa_mover":true,"pa_iniciar_venda":true,"analisar_credito":true,"co_ver":true,"ver_repasses":true,"criar_repasses":true,"editar_repasses":true,"alterar_etapa":true,"ver_dashboard_repasse":true,"ver_dashboard_pre_analise":true}'),
  (demo.id('pf-coord'), demo.t(), 'Coordenador de vendas', 'Vê o time inteiro e os painéis.',
   '{"ver_todos_analistas":true,"ver_consolidado_financeiro":true,"ver_dashboard_lead":true,"ver_dashboard_venda":true,"ver_dashboard_disposicao":true,"pa_ver":true,"co_ver":true,"co_editar":true,"co_mover":true,"disp_ver":true,"disp_reservar":true,"disp_ver_reservas":true,"disp_gerir":true,"ver_repasses":true}');

insert into a1_partners (id, tenant_id, type, name, cpf, email, phone, is_active, approved, perfil_id, empresa_id, password_hash, extra) values
  (demo.id('p-horizonte'), demo.t(), 'imobiliaria', 'Horizonte Imobiliária', '00000300000100', 'contato@horizonte.exemplo.com', '98900000301', true, true, null, null, null, '{}'),
  (demo.id('p-casaforte'), demo.t(), 'imobiliaria', 'Casa Forte Negócios',   '00000400000100', 'contato@casaforte.exemplo.com', '98900000401', true, true, null, null, null, '{}'),
  (demo.id('p-renata'), demo.t(), 'coordenador', 'Renata Moura', demo.cpf(10), 'renata@vilanova.exemplo.com', '98900000010', true, true, demo.id('pf-coord'), null, a1_senha_interna('manual123'), '{}'),
  (demo.id('p-paulo'),  demo.t(), 'coordenador', 'Paulo Siqueira', demo.cpf(11), 'paulo@vilanova.exemplo.com', '98900000011', true, true, demo.id('pf-coord'), null, a1_senha_interna('manual123'), '{}');
insert into a1_partners (id, tenant_id, type, name, cpf, email, phone, is_active, approved, perfil_id, empresa_id, password_hash, extra) values
  (demo.id('p-camila'), demo.t(), 'corretor', 'Camila Rocha',  demo.cpf(20), 'camila@vilanova.exemplo.com', '98900000020', true, true, demo.id('pf-corretor'), null, a1_senha_interna('manual123'), jsonb_build_object('coordenador_id', demo.id('p-renata'), 'imobiliaria_id', demo.id('p-horizonte'))),
  (demo.id('p-diego'),  demo.t(), 'corretor', 'Diego Farias',  demo.cpf(21), 'diego@vilanova.exemplo.com',  '98900000021', true, true, demo.id('pf-corretor'), null, a1_senha_interna('manual123'), jsonb_build_object('coordenador_id', demo.id('p-renata'), 'imobiliaria_id', demo.id('p-horizonte'))),
  (demo.id('p-larissa'),demo.t(), 'corretor', 'Larissa Mendes',demo.cpf(22), 'larissa@vilanova.exemplo.com','98900000022', true, true, demo.id('pf-corretor'), null, a1_senha_interna('manual123'), jsonb_build_object('coordenador_id', demo.id('p-paulo'), 'imobiliaria_id', demo.id('p-casaforte'))),
  (demo.id('p-thiago'), demo.t(), 'corretor', 'Thiago Barros', demo.cpf(23), 'thiago@vilanova.exemplo.com', '98900000023', true, true, demo.id('pf-corretor'), null, a1_senha_interna('manual123'), jsonb_build_object('coordenador_id', demo.id('p-paulo'), 'imobiliaria_id', demo.id('p-casaforte'))),
  (demo.id('p-ingrid'), demo.t(), 'analista', 'Ingrid Lopes',  demo.cpf(30), 'ingrid@vilanova.exemplo.com', '98900000030', true, true, demo.id('pf-analista'), demo.id('e-ponte'), a1_senha_interna('manual123'), '{}'),
  (demo.id('p-marcelo'),demo.t(), 'analista', 'Marcelo Pinho', demo.cpf(31), 'marcelo@vilanova.exemplo.com','98900000031', true, true, demo.id('pf-analista'), demo.id('e-ponte'), a1_senha_interna('manual123'), '{}'),
  (demo.id('p-sabrina'),demo.t(), 'cca', 'Sabrina Couto', demo.cpf(40), 'sabrina@ponte.exemplo.com', '98900000040', true, true, null, demo.id('e-ponte'), a1_senha_interna('manual123'), '{}');
insert into a1_partners (tenant_id, type, name, is_active, approved, extra) values
  (demo.t(), 'convenio', 'Servidores do Estado', true, true, '{}'), (demo.t(), 'convenio', 'Prefeitura da Capital', true, true, '{}'),
  (demo.t(), 'modalidade', 'Imóvel na planta', true, true, '{}'), (demo.t(), 'modalidade', 'Imóvel novo', true, true, '{}'), (demo.t(), 'modalidade', 'Imóvel usado', true, true, '{}'),
  (demo.t(), 'agencia', 'Centro', true, true, '{"numero":"0001"}'), (demo.t(), 'agencia', 'Renascença', true, true, '{"numero":"0002"}');

insert into a1_despachantes (tenant_id, nome, cpf_cnpj, email, telefone) values
  (demo.t(), 'Agiliza Despachos', '00000500000100', 'contato@agiliza.exemplo.com', '98900000501'), (demo.t(), 'Norte Cartorial', '00000600000100', 'contato@norte.exemplo.com', '98900000601');
insert into a1_bancos (tenant_id, nome, codigo) values (demo.t(), 'Banco Horizonte', '901'), (demo.t(), 'Banco do Vale', '902');
insert into a1_cartorios (tenant_id, nome, municipio, uf, cns) values
  (demo.t(), '1º Registro de Imóveis', 'São Luís', 'MA', '00.001-1'), (demo.t(), '2º Registro de Imóveis', 'São Luís', 'MA', '00.002-2');

insert into a1_developments (id, tenant_id, name, tipo, regional, qtd_blocos, pavimentos, unidades_pav, unit_count, units, estado, cidade)
select demo.id(k), demo.t(), n, 'blocos', r, b, pv, u, b*pv*u,
  (select jsonb_agg(format('B%s-%s', bl, pav*100+un) order by bl, pav, un) from generate_series(1,b) bl, generate_series(1,pv) pav, generate_series(1,u) un), 'MA', c
from (values ('d-mangue','Parque dos Mangues','Capital',2,5,4,'São Luís'), ('d-farol','Residencial Farol','Capital',1,8,4,'São Luís'), ('d-jardim','Jardim das Dunas','Interior',3,4,4,'São José de Ribamar')) v(k,n,r,b,pv,u,c);

insert into a1_config (tenant_id, key, value) values
  (demo.t(), 'regionais', '["Capital","Interior"]'),
  (demo.t(), 'crm_sources', '[{"id":"o1","name":"Instagram","tipo":"Digital","custo":"18"},{"id":"o2","name":"Portal ZAP","tipo":"Digital","custo":"32"},{"id":"o3","name":"Indicação","tipo":"Indicação","custo":"0"},{"id":"o4","name":"Plantão de vendas","tipo":"Presencial","custo":"0"},{"id":"o5","name":"Site","tipo":"Digital","custo":"9"}]'),
  (demo.t(), 'crm_cad_motivos_perda', '[{"id":"m1","name":"Renda insuficiente"},{"id":"m2","name":"Comprou em outro lugar"},{"id":"m3","name":"Sem interesse no momento"},{"id":"m4","name":"Não respondeu"}]'),
  (demo.t(), 'crm_cad_modelos_msg', '[{"id":"mm1","name":"Primeiro contato","canal":"WhatsApp","corpo":"Olá! Aqui é da Vila Nova Imóveis. Recebi seu interesse, posso te ajudar?"},{"id":"mm2","name":"Confirmar visita","canal":"WhatsApp","corpo":"Oi! Confirmando nossa visita amanhã. Combinado?"}]'),
  (demo.t(), 'crm_cad_tags', '[{"id":"t1","name":"Primeiro imóvel","color":"#0E8C7F"},{"id":"t2","name":"Investidor","color":"#C87E12"},{"id":"t3","name":"Urgente","color":"#B8433A"}]'),
  (demo.t(), 'crm_cad_equipes', '[{"id":"eq1","name":"Equipe Capital"},{"id":"eq2","name":"Equipe Interior"}]'),
  (demo.t(), 'doc_types', '[{"nome":"RG ou CNH","obrigatorio":true},{"nome":"CPF","obrigatorio":true},{"nome":"Comprovante de renda","obrigatorio":true},{"nome":"Comprovante de residência","obrigatorio":false},{"nome":"Certidão de estado civil","obrigatorio":false},{"nome":"Extrato do FGTS","obrigatorio":false}]');

-- Sessões prontas para as capturas (o login tem as suas próprias, pela tela).
insert into a1_sessions (token, tenant_id, user_id, role, expires_at, last_seen)
select 'demo-helena', demo.t(), demo.id('u-helena'), 'owner', now() + interval '1 year', now();
insert into a1_users (id, tenant_id, name, cpf, password_hash, role)
select demo.id('s-'||p.name), p.tenant_id, p.name, p.cpf, p.password_hash, 'partner' from a1_partners p where p.password_hash is not null and p.tenant_id = demo.t();
insert into a1_sessions (token, tenant_id, user_id, role, expires_at, last_seen)
select 'demo-' || lower(split_part(translate(p.name,'áãçéíóú','aaceiou'),' ',1)), p.tenant_id, demo.id('s-'||p.name), 'partner', now() + interval '1 year', now()
from a1_partners p where p.password_hash is not null and p.tenant_id = demo.t();
