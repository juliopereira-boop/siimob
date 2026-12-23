-- ════════════════════════════════════════════════════════════════════════════
-- O HASH DE SENHA DOS PARCEIROS SAI DA API
--
-- !! SÓ RODAR DEPOIS QUE A TELA NOVA ESTIVER NO AR !!
--   As telas antigas liam a1_partners sem dizer as colunas. Com a coluna
--   fechada, essa leitura devolve erro 403 e a lista de parceiros não abre.
--   Quem estiver com a aba aberta desde antes precisa atualizar a página.
--
-- POR QUE
--   Qualquer sessão do cliente, inclusive a de um corretor, recebia o hash de
--   senha de todos os parceiros da empresa ao abrir o Repasse. Parte deles ainda
--   é do formato antigo (sha256), que se quebra em casa. a1_users já tinha a
--   coluna fechada desde 14/09; a1_partners ficou para trás.
--
-- O QUE FAZ
--   Fecha a LEITURA de a1_partners.password_hash para anon e authenticated, e
--   todo o acesso a a1_superadmins (tabela vazia, sem uso pela tela).
--
-- O QUE NÃO MUDA
--   Gravar senha continua igual (gestor cadastra e troca). Login continua igual:
--   roda dentro de função do banco. Nenhuma linha é alterada.
--
-- ATENÇÃO PARA O FUTURO
--   Coluna nova em a1_partners precisa de `grant select (coluna)`, como já é em
--   a1_users: a leitura passa a ser dada coluna por coluna.
-- ════════════════════════════════════════════════════════════════════════════
begin;

do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns
   where table_schema = 'public' and table_name = 'a1_partners' and column_name <> 'password_hash';
  revoke select on public.a1_partners from public, anon, authenticated;
  execute format('grant select (%s) on public.a1_partners to anon, authenticated', cols);
end $$;

do $$ begin
  if to_regclass('public.a1_superadmins') is not null then
    revoke all on public.a1_superadmins from public, anon, authenticated;
  end if;
end $$;

commit;

-- COMO CONFERIR (tem de devolver false, true)
--   select has_column_privilege('anon', 'public.a1_partners', 'password_hash', 'select'),
--          has_column_privilege('anon', 'public.a1_partners', 'name', 'select');
