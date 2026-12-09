-- Budget Tracker — schema inicial (PRD §7)
-- Todas as tabelas pertencem a um usuário (user_id) e são protegidas por RLS.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
create type public.category_origin as enum ('base', 'user', 'ai');
create type public.rule_source as enum ('learned', 'manual');
create type public.proposal_status as enum ('pending', 'accepted', 'rejected');
create type public.signal_type as enum ('deviation', 'outlier', 'duplicate', 'subscription', 'frequency');
create type public.insight_feedback as enum ('useful', 'not_useful', 'resolved');

-- ---------------------------------------------------------------------------
-- Função utilitária: updated_at
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  icon        text,
  color       text,
  origin      public.category_origin not null default 'user',
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index categories_user_name_uq on public.categories (user_id, lower(name));
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- expenses
-- ---------------------------------------------------------------------------
create table public.expenses (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  raw_text             text not null,
  description          text not null,
  merchant             text,
  merchant_normalized  text,
  amount_cents         integer not null check (amount_cents > 0),
  spent_on             date not null default current_date,
  category_id          uuid references public.categories (id) on delete set null,
  ai_confidence        numeric(3, 2) check (ai_confidence between 0 and 1),
  ai_reason            text,
  needs_review         boolean not null default false,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index expenses_user_date_idx on public.expenses (user_id, spent_on desc);
create index expenses_user_category_idx on public.expenses (user_id, category_id);
create index expenses_review_idx on public.expenses (user_id) where needs_review;
create index expenses_merchant_idx on public.expenses (user_id, merchant_normalized);
create index expenses_description_trgm_idx on public.expenses
  using gin (description extensions.gin_trgm_ops);
create trigger expenses_updated_at before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- category_corrections (aprendizado — RF3)
-- ---------------------------------------------------------------------------
create table public.category_corrections (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expense_id        uuid references public.expenses (id) on delete set null,
  from_category_id  uuid references public.categories (id) on delete set null,
  to_category_id    uuid not null references public.categories (id) on delete cascade,
  raw_text          text not null,
  merchant_normalized text,
  created_at        timestamptz not null default now()
);
create index corrections_user_idx on public.category_corrections (user_id, created_at desc);
create index corrections_text_trgm_idx on public.category_corrections
  using gin (raw_text extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- merchant_rules (RF3.2)
-- ---------------------------------------------------------------------------
create table public.merchant_rules (
  id                   uuid primary key default gen_random_uuid(),
  user_id              uuid not null default auth.uid() references auth.users (id) on delete cascade,
  merchant_normalized  text not null,
  category_id          uuid not null references public.categories (id) on delete cascade,
  source               public.rule_source not null default 'learned',
  hits                 integer not null default 0,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  unique (user_id, merchant_normalized)
);
create trigger merchant_rules_updated_at before update on public.merchant_rules
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- category_proposals (RF2.4)
-- ---------------------------------------------------------------------------
create table public.category_proposals (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  expense_id     uuid references public.expenses (id) on delete cascade,
  proposed_name  text not null,
  status         public.proposal_status not null default 'pending',
  created_at     timestamptz not null default now(),
  resolved_at    timestamptz
);
create index proposals_pending_idx on public.category_proposals (user_id) where status = 'pending';

-- ---------------------------------------------------------------------------
-- attention_signals (RF4)
-- ---------------------------------------------------------------------------
create table public.attention_signals (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month        date not null check (extract(day from month) = 1),
  category_id  uuid references public.categories (id) on delete cascade,
  type         public.signal_type not null,
  score        smallint not null check (score between 0 and 100),
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index signals_user_month_idx on public.attention_signals (user_id, month);

-- ---------------------------------------------------------------------------
-- insights (RF5.1)
-- ---------------------------------------------------------------------------
create table public.insights (
  id                      uuid primary key default gen_random_uuid(),
  user_id                 uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month                   date not null check (extract(day from month) = 1),
  category_id             uuid references public.categories (id) on delete set null,
  title                   text not null,
  body                    text not null,
  estimated_saving_cents  integer check (estimated_saving_cents >= 0),
  signal_ids              uuid[] not null default '{}',
  feedback                public.insight_feedback,
  dismissed               boolean not null default false,
  created_at              timestamptz not null default now()
);
create index insights_user_month_idx on public.insights (user_id, month) where not dismissed;

-- ---------------------------------------------------------------------------
-- monthly_reports (RF5.5)
-- ---------------------------------------------------------------------------
create table public.monthly_reports (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  month       date not null check (extract(day from month) = 1),
  content     jsonb not null,
  created_at  timestamptz not null default now(),
  unique (user_id, month)
);

-- ---------------------------------------------------------------------------
-- RLS: cada usuário só enxerga e altera as próprias linhas
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'categories', 'expenses', 'category_corrections', 'merchant_rules',
    'category_proposals', 'attention_signals', 'insights', 'monthly_reports'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "owner_all" on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)',
      t
    );
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Categorias base (RF2.1): criadas automaticamente para cada novo usuário
-- ---------------------------------------------------------------------------
create or replace function public.seed_base_categories(p_user_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.categories (user_id, name, icon, color, origin)
  values
    (p_user_id, 'Alimentação',            'shopping-basket', '#16a34a', 'base'),
    (p_user_id, 'Restaurantes & Delivery', 'utensils',        '#ea580c', 'base'),
    (p_user_id, 'Transporte',             'car',             '#2563eb', 'base'),
    (p_user_id, 'Moradia',                'home',            '#7c3aed', 'base'),
    (p_user_id, 'Contas & Serviços',      'receipt',         '#0891b2', 'base'),
    (p_user_id, 'Saúde',                  'heart-pulse',     '#dc2626', 'base'),
    (p_user_id, 'Educação',               'graduation-cap',  '#4f46e5', 'base'),
    (p_user_id, 'Lazer',                  'party-popper',    '#db2777', 'base'),
    (p_user_id, 'Compras',                'shopping-bag',    '#ca8a04', 'base'),
    (p_user_id, 'Assinaturas',            'repeat',          '#9333ea', 'base'),
    (p_user_id, 'Cuidados pessoais',      'sparkles',        '#0d9488', 'base'),
    (p_user_id, 'Pets',                   'paw-print',       '#a16207', 'base'),
    (p_user_id, 'Presentes & Doações',    'gift',            '#be123c', 'base'),
    (p_user_id, 'Outros',                 'circle-help',     '#64748b', 'base')
  on conflict (user_id, lower(name)) do nothing;
$$;

revoke execute on function public.seed_base_categories(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.seed_base_categories(new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- App de uso pessoal: só e-mails da allowlist podem criar conta.
-- Isso vale mesmo para chamadas diretas à API com a chave pública.
-- Após aplicar a migration, rode (com o seu e-mail):
--   insert into private.allowed_emails (email) values ('voce@exemplo.com');
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table private.allowed_emails (
  email text primary key check (email = lower(email))
);

create or replace function public.enforce_allowed_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from private.allowed_emails a where a.email = lower(new.email)
  ) then
    raise exception 'Cadastro não permitido para este e-mail'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger before_auth_user_created
  before insert on auth.users
  for each row execute function public.enforce_allowed_email();
