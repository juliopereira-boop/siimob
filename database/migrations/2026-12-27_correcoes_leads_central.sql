-- =============================================================================
-- CORREÇÕES DE LEADS E DA CENTRAL: O CORRETOR DO LEAD É O DA CONVERSA
--
-- POR QUE EXISTE
--   O corretor de um lead mora em dois lugares: no lead (a1_cases.broker_name) e
--   na conversa da Central (a1_atendimentos.corretor_id e corretor_nome). Trocar
--   pela Central muda os dois. Trocar pela ficha do lead mudava só o lead: a
--   Central seguia com o nome antigo e o corretor novo, que já lia a conversa e
--   já respondia, não conseguia salvar a qualificação (sem_permissao).
--
-- O QUE FAZ
--   1. Quando o corretor do lead muda, a conversa DISTRIBUÍDA acompanha, com um
--      registro na própria conversa.
--      - corretor novo: vai para ele. É escolha a dedo, então o prazo do 1º
--        atendimento abre como "manual" (não entra no repasse da roleta).
--      - lead sem corretor: a conversa volta para a fila, sem ligar a ELIA.
--   2. Salvar a qualificação passa a valer para o corretor do LEAD, a mesma
--      regra do envio de mensagem. Resolve também as conversas que já estavam
--      com o corretor antigo, sem tocar nelas.
--
-- POR QUE NÃO HÁ LAÇO NEM EFEITO NA ROLETA
--   O gatilho só confere no COMMIT (deferrable initially deferred). A roleta, a
--   troca pela Central, a ELIA e o repasse por prazo gravam o lead e a conversa
--   na mesma transação: quando o gatilho olha, os dois já concordam e ele não
--   faz nada. E ele nunca escreve no lead, então não se dispara de novo.
--
-- O QUE NÃO MUDA
--   Nenhuma linha que já existe é reescrita: conversa desencontrada antes deste
--   arquivo se acerta na próxima troca de corretor. Quem pode trocar o corretor
--   continua igual (a1_crm_trava_dono). Conversa na fila ou encerrada fica como
--   está. Ninguém ganha acesso a lead que não via.
--
-- Pode rodar de novo.
-- =============================================================================
begin;

create or replace function public.a1_atend_segue_o_lead()
returns trigger language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  v_c a1_cases%rowtype;
  v_a a1_atendimentos%rowtype;
  v_novo text;
  v_id uuid;
  v_texto text;
begin
  -- Relê: isto roda no commit, e o que vale é como a transação terminou.
  select * into v_c from a1_cases where id = new.id;
  if not found then return null; end if;
  select * into v_a from a1_atendimentos
   where case_id = v_c.id and tenant_id = v_c.tenant_id and status = 'distribuida' for update;
  if not found then return null; end if;

  v_novo := nullif(btrim(coalesce(v_c.broker_name, '')), '');
  if lower(coalesce(v_novo, '')) = lower(btrim(coalesce(v_a.corretor_nome, ''))) then return null; end if;

  if v_novo is null then
    v_texto := 'O lead ficou sem corretor (era ' || coalesce(v_a.corretor_nome, 'sem nome') || ') e a conversa voltou para a fila.';
    update a1_atendimentos
       set status = 'aberta', resultado = null, corretor_id = null, corretor_nome = null,
           finalizado_por = null, finalizado_em = null, pendente = true,
           versao = versao + 1, ultima_em = now(), ultima_previa = left(v_texto, 140)
     where id = v_a.id;
  else
    -- O id que a ficha guardou só vale se for mesmo de um corretor desta empresa
    -- com este nome: o payload vem da tela. Sem ele, procura pelo nome.
    select p.id into v_id from a1_partners p
     where p.tenant_id = v_c.tenant_id and p.type = 'corretor' and lower(btrim(p.name)) = lower(v_novo)
     order by (p.id::text = v_c.payload->'crm_refs'->>'corretor_id') desc nulls last,
              (p.is_active is not false and p.approved is not false) desc, p.id
     limit 1;
    v_texto := 'O corretor do lead passou de ' || coalesce(v_a.corretor_nome, 'ninguém') || ' para ' || v_novo || '.';
    update a1_atendimentos
       set corretor_id = v_id, corretor_nome = v_novo,
           versao = versao + 1, ultima_em = now(), ultima_previa = left(v_texto, 140)
     where id = v_a.id;
  end if;

  insert into a1_atendimento_mensagens (tenant_id, atendimento_id, autor_tipo, autor_nome, tipo, corpo)
  values (v_a.tenant_id, v_a.id, 'sistema', 'SIIMOB', 'evento', left(v_texto, 4000));
  return null;
end $$;
revoke all on function public.a1_atend_segue_o_lead() from public, anon, authenticated;

drop trigger if exists a1_atend_segue_o_lead_t on public.a1_cases;
create constraint trigger a1_atend_segue_o_lead_t
  after update of broker_name on public.a1_cases
  deferrable initially deferred
  for each row when (new.module_key = 'crm' and old.broker_name is distinct from new.broker_name)
  execute function public.a1_atend_segue_o_lead();

-- ── 2. A qualificação é do corretor do lead ─────────────────────────────────
-- Cópia da versão mais nova (supabase/migrations/20261122175836), com uma linha
-- trocada: a de quem pode.
create or replace function public.a1_atend_qualificacao_manual(p_atendimento uuid, p_versao integer, p_dados jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.a1_atendimentos; item record; atual jsonb; fontes jsonb; fontes_novas jsonb := '{}'::jsonb;
begin
  if public.a1_tenant() is null then raise exception 'sem_sessao'; end if;
  if not coalesce(public.a1_tem_modulo('ATENDIMENTO'),false) or not coalesce(public.a1_tem_modulo('crm'),false) then raise exception 'modulo_desabilitado'; end if;
  if jsonb_typeof(p_dados) is distinct from 'object' then raise exception 'dados_invalidos'; end if;
  for item in select key,value from jsonb_each(p_dados) loop
    if item.key not in ('nome','telefone','email','cpf','empreendimento','renda','cidade','tipo_imovel','quartos','orcamento','prazo','observacoes')
      or jsonb_typeof(item.value) <> 'string' or length(item.value #>> '{}') > 500 then raise exception 'dados_invalidos'; end if;
    if item.key not in ('nome','telefone','email','cpf') then fontes_novas := fontes_novas || jsonb_build_object(item.key, 'humano'); end if;
  end loop;
  if p_dados ? 'nome' and (btrim(p_dados->>'nome') = '' or length(p_dados->>'nome') > 255) then raise exception 'nome_invalido'; end if;
  if p_dados ? 'email' and nullif(btrim(p_dados->>'email'),'') is not null and (length(p_dados->>'email') > 254 or p_dados->>'email' !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then raise exception 'email_invalido'; end if;
  if p_dados ? 'cpf' and nullif(btrim(p_dados->>'cpf'),'') is not null and length(regexp_replace(p_dados->>'cpf','[^0-9]','','g')) <> 11 then raise exception 'cpf_invalido'; end if;
  if p_dados ? 'telefone' and nullif(btrim(p_dados->>'telefone'),'') is not null and length(regexp_replace(p_dados->>'telefone','[^0-9]','','g')) not between 10 and 15 then raise exception 'telefone_invalido'; end if;
  select * into a from public.a1_atendimentos where id=p_atendimento and tenant_id=public.a1_tenant() for update;
  if not found then raise exception 'conversa_nao_encontrada'; end if;
  if a.versao is distinct from p_versao then raise exception 'versao_desatualizada'; end if;
  if a.elia_ativa then raise exception 'elia_ativa'; end if;
  -- Quem escreve é o corretor do LEAD, a mesma regra de a1_atend_enviar. Antes
  -- valia o corretor gravado na conversa, que podia ser o anterior.
  if not coalesce(public.a1_e_gestor(),false) and not coalesce(a.status='distribuida' and exists (
    select 1 from public.a1_cases c join public.a1_partners p on p.id=public.a1_ator()
     where c.id=a.case_id and c.tenant_id=a.tenant_id and p.tenant_id=c.tenant_id and p.type='corretor'
       and lower(btrim(p.name))=lower(btrim(coalesce(c.broker_name,'')))),false) then raise exception 'sem_permissao'; end if;
  select coalesce(payload->'qualificacao','{}'::jsonb), coalesce(payload->'qualificacao_fontes','{}'::jsonb)
    into atual, fontes from public.a1_cases where id=a.case_id and tenant_id=a.tenant_id for update;
  if not found then raise exception 'lead_nao_encontrado'; end if;
  if not exists (select 1 from public.a1_cases c where c.id=a.case_id and c.tenant_id=a.tenant_id and public.a1_crm_etapa_permitida(c.stage_id,true)) then raise exception 'sem_permissao'; end if;
  if jsonb_typeof(atual) <> 'object' or jsonb_typeof(fontes) <> 'object' then raise exception 'dados_invalidos'; end if;
  update public.a1_cases set
    client_name = case when p_dados ? 'nome' then btrim(p_dados->>'nome') else client_name end,
    client_phone = case when p_dados ? 'telefone' then nullif(btrim(p_dados->>'telefone'),'') else client_phone end,
    client_email = case when p_dados ? 'email' then nullif(btrim(p_dados->>'email'),'') else client_email end,
    client_cpf = case when p_dados ? 'cpf' then nullif(btrim(p_dados->>'cpf'),'') else client_cpf end,
    development = case when p_dados ? 'empreendimento' then nullif(btrim(p_dados->>'empreendimento'),'') else development end,
    payload=jsonb_set(jsonb_set(coalesce(payload,'{}'::jsonb),'{qualificacao}',atual || (p_dados - array['nome','telefone','email','cpf']),true),'{qualificacao_fontes}',fontes || fontes_novas,true)
    where id=a.case_id and tenant_id=a.tenant_id;
  update public.a1_atendimentos set versao=versao+1 where id=a.id and tenant_id=a.tenant_id;
end $function$;

commit;

-- ── COMO CONFERIR ───────────────────────────────────────────────────────────
-- select tgname, tgdeferrable, tginitdeferred from pg_trigger where tgname = 'a1_atend_segue_o_lead_t';
--   -- uma linha, t e t
-- select proacl from pg_proc where proname = 'a1_atend_segue_o_lead';
--   -- sem anon nem authenticated
-- Conversas que já estavam com o corretor antigo (só leitura; não precisa corrigir):
-- select count(*) from a1_atendimentos a join a1_cases c on c.id = a.case_id
--  where a.status = 'distribuida'
--    and lower(btrim(coalesce(a.corretor_nome, ''))) <> lower(btrim(coalesce(c.broker_name, '')));
-- Prova: testes/sql/prova-corretor-da-conversa.sql
