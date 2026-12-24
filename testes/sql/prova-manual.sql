-- =============================================================================
-- PROVA DO MANUAL DE USO
-- Quem lê é qualquer visitante (anon); quem escreve é só o superadmin (chave de
-- serviço). Confere a leitura, a busca e, o mais importante, que importar os
-- artigos do sistema nunca passa por cima do que foi editado no superadmin.
-- Tudo dentro de uma transação desfeita no fim.
-- =============================================================================
\set ON_ERROR_STOP on
begin;
create temp table pv (n serial, descr text, passou boolean, detalhe text);
grant all on pv to public; grant usage on sequence pv_n_seq to public;
create function pg_temp.ck(d text, ok boolean, det text default null) returns void language sql as
  $$ insert into pv(descr, passou, detalhe) values (d, coalesce(ok, false), det) $$;
create function pg_temp.erro(q text) returns text language plpgsql as
  $$ begin execute q; return null; exception when others then return sqlerrm; end $$;
create function pg_temp.pacote(p_texto text) returns jsonb language sql as $$
  select jsonb_build_object('categorias', jsonb_build_array(
    jsonb_build_object('slug','prova-leads','nome','Leads da prova','ordem',1,'artigos', jsonb_build_array(
      jsonb_build_object('slug','cadastrar','titulo','Cadastrar um lead','resumo','Cliente do plantão','grupo','Dia a dia',
        'termos','novo contato','ordem',10,'conteudo', p_texto),
      jsonb_build_object('slug','comissao','titulo','Definir a comissão','ordem',20,'conteudo','Negociação e **divisão**.'))),
    jsonb_build_object('slug','prova-fora','nome','Fora do ar','ordem',2,'artigos', jsonb_build_array(
      jsonb_build_object('slug','x','titulo','Artigo de categoria apagada zurrapa','ordem',1,'conteudo','zurrapa')))))
$$;

-- ── Importação ──
set local role service_role;
select pg_temp.ck('a primeira importação cria tudo', r @> '{"novos":3,"atualizados":0}', r::text)
  from a1_manual_importar(pg_temp.pacote(E'## Abrir\n1. Clique em **Leads** e em [Ação](/x).\n\n![foto secreta](/a.webp)\n\n> Observação útil')) r;
select pg_temp.ck('repetir não muda nada', r @> '{"novos":0,"atualizados":0,"iguais":3}', r::text)
  from a1_manual_importar(pg_temp.pacote(E'## Abrir\n1. Clique em **Leads** e em [Ação](/x).\n\n![foto secreta](/a.webp)\n\n> Observação útil')) r;
select pg_temp.ck('importar não marca como editado', not bool_or(editado)) from a1_manual_artigos where slug in ('cadastrar','comissao');
select pg_temp.ck('o texto da busca fica sem marcação e sem imagem',
  texto = 'Abrir Clique em Leads e em Ação. Observação útil', texto) from a1_manual_artigos where slug = 'cadastrar';
update a1_manual_artigos set ordem = 99, publicado = true where slug = 'cadastrar';
select pg_temp.ck('mudar a ordem não conta como editar o texto', not editado) from a1_manual_artigos where slug = 'cadastrar';
select pg_temp.ck('texto novo do sistema chega em quem não foi editado', r @> '{"atualizados":1}', r::text)
  from a1_manual_importar(pg_temp.pacote('Texto novo')) r;
select pg_temp.ck('e a ordem escolhida no superadmin fica', ordem = 99 and conteudo = 'Texto novo') from a1_manual_artigos where slug = 'cadastrar';
update a1_manual_artigos set conteudo = 'Escrito pelo dono' where slug = 'cadastrar';
select pg_temp.ck('editar no superadmin marca o artigo', editado) from a1_manual_artigos where slug = 'cadastrar';
select pg_temp.ck('importação não sobrescreve o que o dono escreveu e avisa', r @> '{"atualizados":0}' and r #>> '{mantidos,0,slug}' = 'cadastrar', r::text)
  from a1_manual_importar(pg_temp.pacote('Outra versão')) r;
select pg_temp.ck('o texto do dono continua lá', conteudo = 'Escrito pelo dono') from a1_manual_artigos where slug = 'cadastrar';
update a1_manual_artigos set publicado = false where slug = 'comissao';
select a1_manual_importar(pg_temp.pacote('Outra versão'));
select pg_temp.ck('artigo tirado do ar não volta sozinho', not publicado) from a1_manual_artigos where slug = 'comissao';
update a1_manual_artigos set publicado = true where slug = 'comissao';
update a1_manual_artigos set editado = false where slug = 'cadastrar';
select pg_temp.ck('devolver ao texto do sistema funciona', r @> '{"atualizados":1}', r::text)
  from a1_manual_importar(pg_temp.pacote('Negociação do lead no plantão')) r;
insert into a1_manual_artigos (categoria_id, slug, titulo, conteudo)
  select id, 'rascunho', 'Rascunho zurrapa', 'zurrapa' from a1_manual_categorias where slug = 'prova-leads';
update a1_manual_categorias set publicado = false where slug = 'prova-fora';
select pg_temp.ck('categoria com artigo não é apagada por engano',
  pg_temp.erro($$delete from a1_manual_categorias where slug = 'prova-leads'$$) is not null);
select pg_temp.ck('endereço de artigo só com letras, números e hífen',
  pg_temp.erro($$update a1_manual_artigos set slug = 'Olá Mundo' where slug = 'rascunho'$$) is not null);

-- ── Visitante ──
set local role anon;
select pg_temp.ck('visitante lê o publicado', count(*) = 2, count(*)::text) from a1_manual_artigos where slug in ('cadastrar','comissao','rascunho','x');
select pg_temp.ck('categoria fora do ar some', count(*) = 0) from a1_manual_categorias where slug = 'prova-fora';
select pg_temp.ck('visitante não ' || q, pg_temp.erro(q) like '%permission denied%') from unnest(array[
  $$insert into a1_manual_artigos (categoria_id, slug, titulo) values (gen_random_uuid(), 'a', 'a')$$,
  $$update a1_manual_artigos set titulo = 'x'$$, $$delete from a1_manual_artigos$$,
  $$update a1_manual_categorias set nome = 'x'$$, $$insert into a1_manual_categorias (slug, nome) values ('a','a')$$,
  $$select a1_manual_importar('{"categorias":[]}')$$]) q;
select pg_temp.ck('busca não mostra rascunho nem categoria fora do ar', (a1_manual_buscar('zurrapa') ->> 'total') = '0');
select pg_temp.ck('busca com frase inteira', r #>> '{itens,0,slug}' = 'cadastrar', r::text) from a1_manual_buscar('Como cadastrar um LEAD?') r;
select pg_temp.ck('plural acha singular', r #>> '{itens,0,slug}' = 'comissao', r::text) from a1_manual_buscar('comissões') r;
select pg_temp.ck('sem acento acha com acento, e o trecho mantém o acento', r #>> '{itens,0,trecho}' like '%Negociação%', r::text) from a1_manual_buscar('negociacao plantao') r;
select pg_temp.ck('todas as palavras precisam existir', (a1_manual_buscar('lead inexistentezz') ->> 'total') = '0');
select pg_temp.ck('sinais de busca não quebram: ' || q, pg_temp.erro(format('select a1_manual_buscar(%L)', q)) is null)
  from unnest(array['', '   ', '%', '_', '''; drop table a1_manual_artigos; --', '\', '((', 'de', repeat('a ', 500)]) q;
select pg_temp.ck('curinga não casa com tudo', (a1_manual_buscar('%') ->> 'total') = '0');

reset role;
select pg_temp.ck('"manual" não vira endereço de cliente', a1_vendas_slug('Manual') = 'manual-2');
select descr, detalhe from pv where not passou;
do $$ declare f int; t int; begin
  select count(*) filter (where not passou), count(*) into f, t from pv;
  if f > 0 then raise exception 'PROVA DO MANUAL REPROVADA: % de %', f, t; end if;
  raise notice 'PROVA DO MANUAL APROVADA (% verificações)', t;
end $$;
rollback;
