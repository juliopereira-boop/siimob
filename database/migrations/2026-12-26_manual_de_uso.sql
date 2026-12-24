-- =============================================================================
-- MANUAL DE USO
-- =============================================================================
-- POR QUE EXISTE
--   O cliente aprende o sistema perguntando no WhatsApp do dono. O manual põe a
--   resposta a um clique (a lâmpada do cabeçalho abre siimob.com/manual): cada
--   funcionalidade tem um artigo com o passo a passo e as imagens da tela.
--
--   O texto nasce no projeto (manual/artigos, junto do código que ele explica) e
--   é importado para cá. Depois disso quem manda é o superadmin › Manual: artigo
--   corrigido lá não é sobrescrito por importação nenhuma, e novidade escrita lá
--   entra no ar na hora, sem publicar o site.
--
-- O QUE NÃO MUDA
--   Nenhuma tabela de cliente é lida ou alterada. O manual é da plataforma, como
--   o blog: não tem tenant_id, a chave pública só lê o que está publicado, e só a
--   chave de serviço (superadmin) escreve. As imagens novas usam o bucket "site",
--   que já existe.
--
-- PODE RODAR DE NOVO sem problema.
-- =============================================================================

create table if not exists a1_manual_categorias (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nome          text not null check (btrim(nome) <> ''),
  descricao     text,
  icone         text,
  ordem         int not null default 0,
  publicado     boolean not null default true,
  origem        text not null default 'manual' check (origem in ('sistema', 'manual')),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists a1_manual_artigos (
  id            uuid primary key default gen_random_uuid(),
  categoria_id  uuid not null references a1_manual_categorias(id) on delete restrict,
  slug          text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  titulo        text not null check (btrim(titulo) <> ''),
  resumo        text,
  grupo         text,                       -- subtítulo dentro da categoria ("Dia a dia")
  termos        text,                       -- outras palavras que a pessoa usaria na busca
  conteudo      text not null default '',   -- Markdown simples, o mesmo do blog
  ordem         int not null default 0,
  publicado     boolean not null default false,
  autor         text not null default 'Equipe SIIMOB',
  origem        text not null default 'manual' check (origem in ('sistema', 'manual')),
  -- true quando alguém mudou o texto pelo superadmin: a importação não encosta mais.
  editado       boolean not null default false,
  texto         text not null default '',   -- o conteúdo sem marcação, para o trecho da busca
  busca         text not null default '',   -- tudo em minúsculas e sem acento
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (categoria_id, slug)
);
create index if not exists idx_manual_artigos_ordem on a1_manual_artigos (categoria_id, ordem, titulo);

-- ── Leitura pública só do publicado; escrita de ninguém ──────────────────────
alter table a1_manual_categorias enable row level security;
alter table a1_manual_artigos enable row level security;
drop policy if exists manual_categorias_leitura on a1_manual_categorias;
create policy manual_categorias_leitura on a1_manual_categorias for select using (publicado);
drop policy if exists manual_artigos_leitura on a1_manual_artigos;
create policy manual_artigos_leitura on a1_manual_artigos for select using (
  -- A subconsulta passa pela política de cima: categoria fora do ar leva junto os artigos.
  publicado and exists (select 1 from a1_manual_categorias c where c.id = categoria_id and c.publicado)
);
revoke all on a1_manual_categorias, a1_manual_artigos from anon, authenticated;
grant select on a1_manual_categorias, a1_manual_artigos to anon, authenticated;
grant select, insert, update, delete on a1_manual_categorias, a1_manual_artigos to service_role;

-- ── Sem acento e em minúsculas ───────────────────────────────────────────────
-- translate troca letra por letra, então a posição de uma palavra aqui é a mesma
-- no texto original. É o que deixa a busca recortar o trecho com os acentos certos.
create or replace function a1_manual_normaliza(p text)
returns text language sql immutable parallel safe set search_path = public, pg_temp as $$
  select translate(lower(coalesce(p, '')),
                   'áàâãäéèêëíìîïóòôõöúùûüçñ',
                   'aaaaaeeeeiiiiooooouuuucn')
$$;
revoke execute on function a1_manual_normaliza(text) from public;
grant execute on function a1_manual_normaliza(text) to anon, authenticated, service_role;

create or replace function a1_manual_preparar()
returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if tg_op = 'INSERT' or (new.titulo, new.resumo, new.grupo, new.termos, new.conteudo)
       is distinct from (old.titulo, old.resumo, old.grupo, old.termos, old.conteudo) then
    new.texto := btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(new.conteudo,
                   '!\[[^\]]*\]\([^)]*\)', ' ', 'g'),      -- imagem some inteira
                   '\[([^\]]*)\]\([^)]*\)', '\1', 'g'),    -- link fica só o texto
                   '(^|\n)\s*(#{1,4}|>|[-*+]|\d+[.)])\s+', ' ', 'g'),
                   '[*`]+', '', 'g'));
    new.texto := regexp_replace(new.texto, '\s+', ' ', 'g');
    new.busca := a1_manual_normaliza(concat_ws(' ', new.titulo, new.resumo, new.grupo, new.termos, new.texto));
    -- Mudar a ordem ou tirar do ar não é revisar o texto: a data só anda aqui.
    new.atualizado_em := now();
    if tg_op = 'UPDATE' and coalesce(current_setting('a1.manual_importa', true), '') <> '1' then
      new.editado := true;
    end if;
  end if;
  return new;
end $$;
revoke execute on function a1_manual_preparar() from public, anon, authenticated;
drop trigger if exists trg_manual_preparar on a1_manual_artigos;
create trigger trg_manual_preparar before insert or update on a1_manual_artigos
  for each row execute function a1_manual_preparar();

-- ── Busca ────────────────────────────────────────────────────────────────────
-- Todas as palavras precisam aparecer; título vale mais que palavra-chave, que
-- vale mais que resumo, que vale mais que o texto. Roda com o direito de quem
-- chama (não é definer): quem decide o que a chave pública vê é a política acima.
create or replace function a1_manual_buscar(p_termo text, p_limite int default 40)
returns jsonb language plpgsql stable set search_path = public, pg_temp as $$
declare
  v_todas    text[];
  v_palavras text[];
  v_saida    jsonb;
begin
  v_todas := (regexp_split_to_array(
    btrim(regexp_replace(a1_manual_normaliza(left(coalesce(p_termo, ''), 120)), '[^a-z0-9]+', ' ', 'g')), ' +'))[1:12];
  -- "como cadastrar um lead" procura por cadastrar e lead.
  select array_agg(x) into v_palavras from unnest(v_todas) x
   where length(x) > 1 and x <> all (array['como','de','do','da','dos','das','um','uma','uns','umas','os','as','no',
     'na','nos','nas','em','eu','que','para','pra','por','com','ao','aos','ou','se','meu','minha','fazer','faco','onde','qual']);
  v_palavras := (coalesce(v_palavras, v_todas))[1:6];
  -- Singular e plural acham a mesma coisa: comissões e comissão, imóveis e imóvel.
  select array_agg(case
           when x ~ '.{3}(oes|aes|ao)$' then regexp_replace(x, '(oes|aes|ao)$', '')
           when x ~ '.{3}(eis|el)$'     then regexp_replace(x, '(eis|el)$', 'e')
           when x ~ '.{3}s$'            then left(x, -1)
           else x end)
    into v_palavras from unnest(v_palavras) x where x <> '';
  if v_palavras is null then
    return jsonb_build_object('total', 0, 'palavras', '[]'::jsonb, 'itens', '[]'::jsonb);
  end if;

  with achados as (
    select a.slug, a.titulo, a.resumo, a.texto, c.slug as categoria, c.nome as categoria_nome,
           (select sum(case
                    when position(p in a1_manual_normaliza(a.titulo)) > 0 then 12
                    when position(p in a1_manual_normaliza(a.termos)) > 0 then 6
                    when position(p in a1_manual_normaliza(c.nome || ' ' || coalesce(a.resumo, ''))) > 0 then 3
                    else 1 end) from unnest(v_palavras) p) as pontos,
           c.ordem as ordem_c, a.ordem as ordem_a
      from a1_manual_artigos a join a1_manual_categorias c on c.id = a.categoria_id
     where a.publicado and c.publicado
       and (select bool_and(position(p in a.busca || ' ' || a1_manual_normaliza(c.nome)) > 0) from unnest(v_palavras) p)
  ), melhores as (
    select * from achados order by pontos desc, ordem_c, ordem_a, titulo
     limit least(greatest(coalesce(p_limite, 40), 1), 100)
  ), recortados as (
    select m.*, (select min(nullif(position(p in a1_manual_normaliza(m.texto)), 0)) from unnest(v_palavras) p) as onde
      from melhores m
  )
  select jsonb_build_object(
           'total', (select count(*) from achados),
           'palavras', to_jsonb(v_palavras),
           'itens', coalesce(jsonb_agg(jsonb_build_object(
              'categoria', categoria, 'categoria_nome', categoria_nome, 'slug', slug, 'titulo', titulo,
              'resumo', resumo,
              'trecho', case when onde is null then null
                        -- Começa e termina em palavra inteira.
                        when onde > 60 then '… ' || regexp_replace(substr(texto, onde - 60, 220), '^\S*\s+|\s+\S*$', '', 'g') || ' …'
                        else regexp_replace(substr(texto, 1, 220), '\s+\S*$', '') || ' …' end)
             order by pontos desc, ordem_c, ordem_a, titulo), '[]'::jsonb))
    into v_saida from recortados;
  return v_saida;
end $$;
revoke execute on function a1_manual_buscar(text, int) from public;
grant execute on function a1_manual_buscar(text, int) to anon, authenticated, service_role;

-- ── Importar os artigos do sistema ───────────────────────────────────────────
-- Recebe {"categorias":[{slug,nome,descricao,icone,ordem,artigos:[{slug,titulo,…}]}]}
-- (public/manual-conteudo.json, inteiro ou uma categoria por vez).
--   • artigo que não existe entra publicado;
--   • artigo do sistema que ninguém editou recebe o texto novo;
--   • artigo editado no superadmin fica como está e volta na lista "mantidos";
--   • ordem, situação (no ar ou não) e nome de categoria existentes não mudam;
--   • nada é apagado, nunca.
create or replace function a1_manual_importar(p jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb; a jsonb; v_cat uuid; r a1_manual_artigos%rowtype;
  v_novos int := 0; v_mudaram int := 0; v_iguais int := 0; v_mantidos jsonb := '[]'::jsonb;
begin
  if jsonb_typeof(p -> 'categorias') is distinct from 'array' then
    raise exception 'pacote_invalido';
  end if;
  perform pg_advisory_xact_lock(hashtext('a1_manual_importar'));
  perform set_config('a1.manual_importa', '1', true);

  for c in select * from jsonb_array_elements(p -> 'categorias') loop
    insert into a1_manual_categorias (slug, nome, descricao, icone, ordem, origem)
    values (c ->> 'slug', c ->> 'nome', c ->> 'descricao', c ->> 'icone', coalesce((c ->> 'ordem')::int, 0), 'sistema')
    on conflict (slug) do nothing;
    select id into v_cat from a1_manual_categorias where slug = c ->> 'slug';

    for a in select * from jsonb_array_elements(coalesce(c -> 'artigos', '[]'::jsonb)) loop
      select * into r from a1_manual_artigos where categoria_id = v_cat and slug = a ->> 'slug' for update;
      if not found then
        insert into a1_manual_artigos (categoria_id, slug, titulo, resumo, grupo, termos, conteudo, ordem, publicado, origem)
        values (v_cat, a ->> 'slug', a ->> 'titulo', a ->> 'resumo', a ->> 'grupo', a ->> 'termos',
                coalesce(a ->> 'conteudo', ''), coalesce((a ->> 'ordem')::int, 0), true, 'sistema');
        v_novos := v_novos + 1;
      elsif (r.titulo, r.resumo, r.grupo, r.termos, r.conteudo) is not distinct from
            (a ->> 'titulo', a ->> 'resumo', a ->> 'grupo', a ->> 'termos', coalesce(a ->> 'conteudo', '')) then
        v_iguais := v_iguais + 1;
      elsif r.editado or r.origem = 'manual' then
        v_mantidos := v_mantidos || jsonb_build_object('categoria', c ->> 'slug', 'slug', r.slug, 'titulo', r.titulo);
      else
        update a1_manual_artigos
           set titulo = a ->> 'titulo', resumo = a ->> 'resumo', grupo = a ->> 'grupo',
               termos = a ->> 'termos', conteudo = coalesce(a ->> 'conteudo', '')
         where id = r.id;
        v_mudaram := v_mudaram + 1;
      end if;
    end loop;
  end loop;

  perform set_config('a1.manual_importa', '', true);
  return jsonb_build_object('novos', v_novos, 'atualizados', v_mudaram, 'iguais', v_iguais, 'mantidos', v_mantidos);
end $$;
revoke execute on function a1_manual_importar(jsonb) from public, anon, authenticated;
grant execute on function a1_manual_importar(jsonb) to service_role;

-- ── siimob.com/manual não pode virar endereço de cliente ─────────────────────
-- A mesma função de 2026-12-16_planos_site.sql, com "manual" entre os reservados.
create or replace function a1_vendas_slug(p_base text)
returns text language plpgsql stable security definer
set search_path = public, extensions, pg_temp as $$
declare v_base text; v text; i int := 1;
  reservados text[] := array['login', 'entrar', 'conheca', 'siimob', 'blog', 'links', 'contato', 'manual', 'superadmin', 'indica',
    'indicasii', 'cadastro-corretor', 'cadastro', 'planos', 'privacidade', 'termos', 'static', 'assets', 'images', 'src', 'api', 'admin'];
begin
  v_base := lower(translate(coalesce(p_base, ''), 'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ',
                                                   'aaaaaeeeeiiiiooooouuuucnaaaaaeeeeiiiiooooouuuucn'));
  v_base := trim(both '-' from regexp_replace(v_base, '[^a-z0-9]+', '-', 'g'));
  v_base := left(v_base, 40);
  if length(v_base) < 3 then v_base := 'empresa'; end if;
  v := v_base;
  while v = any (reservados) or exists (select 1 from a1_tenants where slug = v) loop
    i := i + 1;
    v := left(v_base, 36) || '-' || i;
  end loop;
  return v;
end $$;

notify pgrst, 'reload schema';

-- =============================================================================
-- COMO CONFERIR
--   select count(*) from a1_manual_categorias;   -- 0 até a primeira importação
--   select a1_manual_buscar('lead');             -- {"itens": [], "total": 0, ...}
--   select count(*) from a1_tenants where slug = 'manual';   -- 0
--   select has_function_privilege('anon', 'a1_manual_importar(jsonb)', 'execute');  -- false
--   select has_table_privilege('anon', 'a1_manual_artigos', 'insert');              -- false
-- =============================================================================
