-- ---------------------------------------------------------------------------
-- Dia do pagamento do salário (1–31). Quem recebe em partes (ex.: dia 15 e 30)
-- cadastra uma renda recorrente por parte; o limite semanal conta o dinheiro
-- por ciclo de pagamento. Null = não informado (vale como dia 1).
-- ---------------------------------------------------------------------------
alter table public.incomes add column pay_day smallint
  check (pay_day is null or pay_day between 1 and 31);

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
    insert into public.incomes (description, amount_cents, received_on, recurring, pay_day)
    values (cur.description, p_amount_cents, p_month, true, cur.pay_day);
  end if;
end;
$$;
