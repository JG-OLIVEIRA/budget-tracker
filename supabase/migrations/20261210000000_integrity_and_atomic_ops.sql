-- Integridade entre usuários, categoria de reserva explícita, índices que faltavam
-- e operações de várias etapas movidas para funções (uma transação cada).
-- Todas as funções são security invoker: rodam com o RLS de quem chama.

-- ---------------------------------------------------------------------------
-- set_updated_at com search_path fixo (lint function_search_path_mutable)
-- ---------------------------------------------------------------------------
alter function public.set_updated_at() set search_path = '';

-- ---------------------------------------------------------------------------
-- FKs compostas: uma linha só pode apontar para categoria/gasto do mesmo dono.
-- (FKs ignoram RLS, então sem isso daria para referenciar o id de outro usuário.)
-- ---------------------------------------------------------------------------
alter table public.categories add constraint categories_id_user_uq unique (id, user_id);
alter table public.expenses add constraint expenses_id_user_uq unique (id, user_id);

alter table public.expenses
  drop constraint expenses_category_id_fkey,
  add constraint expenses_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id);

alter table public.category_corrections
  drop constraint category_corrections_expense_id_fkey,
  drop constraint category_corrections_from_category_id_fkey,
  drop constraint category_corrections_to_category_id_fkey,
  add constraint corrections_expense_fk foreign key (expense_id, user_id)
    references public.expenses (id, user_id) on delete set null (expense_id),
  add constraint corrections_from_category_fk foreign key (from_category_id, user_id)
    references public.categories (id, user_id) on delete set null (from_category_id),
  add constraint corrections_to_category_fk foreign key (to_category_id, user_id)
    references public.categories (id, user_id) on delete cascade;

alter table public.merchant_rules
  drop constraint merchant_rules_category_id_fkey,
  add constraint merchant_rules_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete cascade;

alter table public.category_proposals
  drop constraint category_proposals_expense_id_fkey,
  add constraint proposals_expense_fk foreign key (expense_id, user_id)
    references public.expenses (id, user_id) on delete cascade;

alter table public.attention_signals
  drop constraint attention_signals_category_id_fkey,
  add constraint signals_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete cascade;

alter table public.insights
  drop constraint insights_category_id_fkey,
  add constraint insights_category_fk foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id);

-- ---------------------------------------------------------------------------
-- Categoria de reserva ("Outros") marcada por flag, não pelo nome: pode ser
-- renomeada, mas não arquivada nem apagada.
-- ---------------------------------------------------------------------------
alter table public.categories
  add column is_fallback boolean not null default false,
  add constraint categories_fallback_not_archived check (not (is_fallback and archived));

update public.categories c
set is_fallback = true, archived = false
where c.origin = 'base' and lower(c.name) = 'outros';

create unique index categories_one_fallback_uq on public.categories (user_id) where is_fallback;

create or replace function public.seed_base_categories(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (user_id, name, icon, color, origin, is_fallback)
  values
    (p_user_id, 'Alimentação',            'shopping-basket', '#16a34a', 'base', false),
    (p_user_id, 'Restaurantes & Delivery', 'utensils',        '#ea580c', 'base', false),
    (p_user_id, 'Transporte',             'car',             '#2563eb', 'base', false),
    (p_user_id, 'Moradia',                'home',            '#7c3aed', 'base', false),
    (p_user_id, 'Contas & Serviços',      'receipt',         '#0891b2', 'base', false),
    (p_user_id, 'Saúde',                  'heart-pulse',     '#dc2626', 'base', false),
    (p_user_id, 'Educação',               'graduation-cap',  '#4f46e5', 'base', false),
    (p_user_id, 'Lazer',                  'party-popper',    '#db2777', 'base', false),
    (p_user_id, 'Compras',                'shopping-bag',    '#ca8a04', 'base', false),
    (p_user_id, 'Assinaturas',            'repeat',          '#9333ea', 'base', false),
    (p_user_id, 'Cuidados pessoais',      'sparkles',        '#0d9488', 'base', false),
    (p_user_id, 'Pets',                   'paw-print',       '#a16207', 'base', false),
    (p_user_id, 'Presentes & Doações',    'gift',            '#be123c', 'base', false),
    (p_user_id, 'Outros',                 'circle-help',     '#64748b', 'base', true)
  on conflict (user_id, lower(name)) do nothing;
$$;
revoke execute on function public.seed_base_categories(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- No máximo uma proposta pendente por gasto
-- ---------------------------------------------------------------------------
update public.category_proposals p
set status = 'rejected', resolved_at = now()
where p.status = 'pending'
  and exists (
    select 1 from public.category_proposals q
    where q.expense_id = p.expense_id
      and q.status = 'pending'
      and (q.created_at, q.id) > (p.created_at, p.id)
  );
create unique index proposals_one_pending_per_expense_uq
  on public.category_proposals (expense_id) where status = 'pending';

-- ---------------------------------------------------------------------------
-- Índices para buscas e cascatas
-- ---------------------------------------------------------------------------
create index corrections_user_merchant_idx
  on public.category_corrections (user_id, merchant_normalized, created_at desc);
create index corrections_to_category_idx on public.category_corrections (to_category_id);
create index corrections_from_category_idx on public.category_corrections (from_category_id);
create index corrections_expense_idx on public.category_corrections (expense_id);
create index proposals_expense_idx on public.category_proposals (expense_id);
create index merchant_rules_category_idx on public.merchant_rules (category_id);
create index signals_category_idx on public.attention_signals (category_id);
create index insights_category_idx on public.insights (category_id);

-- ---------------------------------------------------------------------------
-- Rodadas de sugestões: trava para não chamar a IA duas vezes ao mesmo tempo
-- ---------------------------------------------------------------------------
create table public.insight_runs (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  started_at  timestamptz not null default now(),
  primary key (user_id, month)
);
alter table public.insight_runs enable row level security;
create policy "owner_all" on public.insight_runs for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.insight_runs to authenticated, service_role;

/** true se esta chamada pegou a vez (nenhuma rodada começou há menos de p_min_interval). */
create or replace function public.claim_insight_run(p_month date, p_min_interval interval)
returns boolean
language sql
security invoker
set search_path = ''
as $$
  with claimed as (
    insert into public.insight_runs (month) values (p_month)
    on conflict (user_id, month) do update set started_at = now()
      where public.insight_runs.started_at < now() - p_min_interval
    returning 1
  )
  select exists (select 1 from claimed);
$$;

-- ---------------------------------------------------------------------------
-- Funções atômicas
-- ---------------------------------------------------------------------------
create or replace function public.bump_rule_hits(p_rule_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.merchant_rules set hits = hits + 1 where id = p_rule_id;
$$;

/** Novo valor de salário: encerra o atual no mês anterior e abre outro (ou só corrige, se começou neste mês). */
create or replace function public.change_salary(p_id uuid, p_amount_cents integer, p_month date)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cur public.incomes;
begin
  select * into cur from public.incomes where id = p_id and recurring for update;
  if not found then
    raise exception 'salary_not_found' using errcode = 'P0002';
  end if;

  if cur.received_on >= p_month then
    update public.incomes set amount_cents = p_amount_cents where id = p_id;
  else
    update public.incomes set ended_on = p_month - 1 where id = p_id;
    insert into public.incomes (description, amount_cents, received_on, recurring)
    values (cur.description, p_amount_cents, p_month, true);
  end if;
end;
$$;

/** Mescla p_source em p_target: move gastos, correções, sugestões e regras e apaga a origem. */
create or replace function public.merge_categories(p_source uuid, p_target uuid)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if p_source = p_target then
    raise exception 'same_category' using errcode = 'P0001';
  end if;
  perform 1 from public.categories where id = p_target;
  if not found then
    raise exception 'target_not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.categories where id = p_source and not is_fallback;
  if not found then
    raise exception 'source_not_mergeable' using errcode = 'P0001';
  end if;

  update public.expenses set category_id = p_target where category_id = p_source;
  update public.category_corrections set to_category_id = p_target where to_category_id = p_source;
  update public.category_corrections set from_category_id = p_target where from_category_id = p_source;
  update public.insights set category_id = p_target where category_id = p_source;

  -- Regras: a do destino vence se o mesmo estabelecimento tiver as duas.
  delete from public.merchant_rules s
  using public.merchant_rules t
  where s.category_id = p_source
    and t.category_id = p_target
    and t.merchant_normalized = s.merchant_normalized;
  update public.merchant_rules set category_id = p_target where category_id = p_source;

  -- Sinais antigos são recalculados; apagar a origem leva os dela junto (cascade).
  delete from public.categories where id = p_source;
end;
$$;

/**
 * Resolve uma proposta de categoria nova. p_accept_name aceita (cria ou reaproveita a
 * categoria com esse nome); senão recusa e move o gasto para p_category_id (se houver).
 * Devolve o estado anterior do gasto para o app registrar a correção.
 */
create or replace function public.resolve_proposal(
  p_id uuid,
  p_accept_name text default null,
  p_category_id uuid default null
)
returns table (
  expense_id uuid,
  raw_text text,
  merchant_normalized text,
  from_category_id uuid,
  to_category_id uuid
)
language plpgsql
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  prop public.category_proposals;
  exp public.expenses;
  target uuid;
  palette text[] := array['#0f766e', '#b45309', '#7e22ce', '#be185d', '#1d4ed8', '#15803d', '#c2410c', '#4338ca'];
begin
  select * into prop from public.category_proposals p where p.id = p_id for update;
  if not found or prop.status <> 'pending' then
    raise exception 'proposal_resolved' using errcode = 'P0001';
  end if;

  if p_accept_name is not null then
    select c.id into target from public.categories c where lower(c.name) = lower(p_accept_name);
    if target is null then
      insert into public.categories (name, origin, color)
      values (
        p_accept_name,
        'ai',
        palette[1 + ((select count(*) from public.categories) % array_length(palette, 1))::int]
      )
      returning id into target;
    else
      update public.categories set archived = false where id = target;
    end if;
  end if;

  if prop.expense_id is not null then
    select * into exp from public.expenses e where e.id = prop.expense_id for update;
    if found then
      target := coalesce(target, p_category_id, exp.category_id);
      update public.expenses e
      set category_id = target,
          needs_review = false,
          ai_confidence = case when p_accept_name is not null then 1 else e.ai_confidence end
      where e.id = exp.id;
      expense_id := exp.id;
      raw_text := exp.raw_text;
      merchant_normalized := exp.merchant_normalized;
      from_category_id := exp.category_id;
      to_category_id := target;
      return next;
    end if;
  end if;

  update public.category_proposals p
  set status = case when p_accept_name is not null then 'accepted'::public.proposal_status
                    else 'rejected'::public.proposal_status end,
      resolved_at = now()
  where p.id = p_id;
end;
$$;

/** Troca os sinais do mês de uma vez; devolve o id de cada sinal com sua posição (1..n) em p_signals. */
create or replace function public.replace_month_signals(p_month date, p_signals jsonb)
returns table (signal_ord bigint, signal_id uuid)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  rec record;
begin
  delete from public.attention_signals s where s.month = p_month;
  for rec in
    select x.value as v, x.ordinality as n
    from jsonb_array_elements(p_signals) with ordinality as x(value, ordinality)
  loop
    insert into public.attention_signals (month, category_id, type, score, payload)
    values (
      p_month,
      nullif(rec.v ->> 'category_id', '')::uuid,
      (rec.v ->> 'type')::public.signal_type,
      (rec.v ->> 'score')::smallint,
      coalesce(rec.v -> 'payload', '{}'::jsonb)
    )
    returning public.attention_signals.id into signal_id;
    signal_ord := rec.n;
    return next;
  end loop;
end;
$$;

/** Substitui os cards sem feedback do mês pelos novos (lista vazia = só limpa). */
create or replace function public.replace_open_insights(p_month date, p_cards jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.insights i
  where i.month = p_month and i.feedback is null and not i.dismissed;

  insert into public.insights (month, category_id, title, body, estimated_saving_cents, signal_ids)
  select p_month,
         nullif(c ->> 'category_id', '')::uuid,
         c ->> 'title',
         c ->> 'body',
         (c ->> 'estimated_saving_cents')::integer,
         coalesce(array(select jsonb_array_elements_text(c -> 'signal_ids')::uuid), '{}')
  from jsonb_array_elements(p_cards) as c;
$$;

-- ---------------------------------------------------------------------------
-- Permissões: só usuários logados chamam as funções
-- ---------------------------------------------------------------------------
revoke execute on function public.claim_insight_run(date, interval) from public, anon;
revoke execute on function public.bump_rule_hits(uuid) from public, anon;
revoke execute on function public.change_salary(uuid, integer, date) from public, anon;
revoke execute on function public.merge_categories(uuid, uuid) from public, anon;
revoke execute on function public.resolve_proposal(uuid, text, uuid) from public, anon;
revoke execute on function public.replace_month_signals(date, jsonb) from public, anon;
revoke execute on function public.replace_open_insights(date, jsonb) from public, anon;

grant execute on function public.claim_insight_run(date, interval) to authenticated;
grant execute on function public.bump_rule_hits(uuid) to authenticated;
grant execute on function public.change_salary(uuid, integer, date) to authenticated;
grant execute on function public.merge_categories(uuid, uuid) to authenticated;
grant execute on function public.resolve_proposal(uuid, text, uuid) to authenticated;
grant execute on function public.replace_month_signals(date, jsonb) to authenticated;
grant execute on function public.replace_open_insights(date, jsonb) to authenticated;
