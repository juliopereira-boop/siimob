-- ════════════════════════════════════════════════════════════════════════════
-- PLANOS NO SITE: Business da imobiliária a R$ 1.890 (até 50 usuários)
--
-- POR QUE ESTE ARQUIVO EXISTE
--   "imobiliaria: o business coloca até 50 usuarios = 1890,00".
--
-- O QUE ELE FAZ
--   Plano Business da imobiliária: 50 usuários, R$ 1.890/mês (era R$ 2.697).
--   Só troca se ainda estiver no valor semeado (2697): rodar de novo, ou depois
--   de outra edição, não sobrescreve nada.
--
-- O QUE ELE NÃO MUDA
--   Nenhum cliente nem pedido; nenhum outro plano.
-- ════════════════════════════════════════════════════════════════════════════
begin;

update a1_site_planos set usuarios = 50, preco = 1890
 where tipo = 'imobiliaria' and plano = 'business' and preco = 2697;

commit;
