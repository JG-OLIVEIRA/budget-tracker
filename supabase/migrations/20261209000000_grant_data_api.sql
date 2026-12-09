-- Projetos Supabase novos não expõem tabelas do schema public à Data API sem
-- GRANT explícito. Sem isso, o PostgREST responde "permission denied for table"
-- antes mesmo de avaliar as políticas de RLS.
--
-- Só o papel `authenticated` recebe acesso (o app exige login); `anon` fica de
-- fora. As políticas "owner_all" continuam restringindo cada linha ao dono.

grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  public.categories,
  public.expenses,
  public.category_corrections,
  public.merchant_rules,
  public.category_proposals,
  public.attention_signals,
  public.insights,
  public.monthly_reports
to authenticated, service_role;
