-- Renda (salário e entradas extras), forma de pagamento nos gastos e a busca
-- por correções parecidas usada no few-shot da categorização (RF3.3).

-- ---------------------------------------------------------------------------
-- incomes: salário (recorrente, vale todo mês a partir de received_on até
-- ended_on) e entradas avulsas (valem só no mês de received_on).
-- ---------------------------------------------------------------------------
create table public.incomes (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  description   text not null check (char_length(description) between 1 and 80),
  amount_cents  integer not null check (amount_cents > 0),
  received_on   date not null default current_date,
  recurring     boolean not null default false,
  ended_on      date check (ended_on is null or ended_on >= received_on),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index incomes_user_date_idx on public.incomes (user_id, received_on desc);
create trigger incomes_updated_at before update on public.incomes
  for each row execute function public.set_updated_at();

alter table public.incomes enable row level security;
create policy "owner_all" on public.incomes for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.incomes to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Forma de pagamento opcional (RF1.3)
-- ---------------------------------------------------------------------------
alter table public.expenses add column payment_method text
  check (payment_method is null or char_length(payment_method) <= 30);

-- ---------------------------------------------------------------------------
-- Correções mais parecidas com um texto (few-shot dinâmico, RF3.3).
-- security invoker: roda com as permissões e o RLS de quem chama.
-- ---------------------------------------------------------------------------
create or replace function public.similar_corrections(p_text text, p_limit integer default 5)
returns table (raw_text text, category_name text, similarity real)
language sql
stable
security invoker
set search_path = ''
as $$
  select s.raw_text, s.category_name, s.similarity
  from (
    -- A correção mais recente de cada texto é a que vale.
    select distinct on (c.raw_text)
      c.raw_text,
      cat.name as category_name,
      extensions.similarity(c.raw_text, p_text) as similarity
    from public.category_corrections c
    join public.categories cat on cat.id = c.to_category_id
    where c.user_id = (select auth.uid())
      and not cat.archived
      and extensions.similarity(c.raw_text, p_text) > 0.15
    order by c.raw_text, c.created_at desc
  ) s
  order by s.similarity desc
  limit greatest(1, least(p_limit, 10));
$$;

revoke execute on function public.similar_corrections(text, integer) from public, anon;
grant execute on function public.similar_corrections(text, integer) to authenticated;
