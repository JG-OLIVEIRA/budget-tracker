import "server-only";
import type { Db } from "./auth";
import { analyze, type Analysis } from "./attention";
import { addMonths, monthEnd, monthOf } from "./format";
import {
  CATEGORY_COLUMNS,
  EXPENSE_COLUMNS,
  INCOME_COLUMNS,
  type Category,
  type Expense,
  type Income,
} from "./types";

/** Renda de um mês: salários recorrentes vigentes + entradas avulsas daquele mês. */
export function incomeForMonth(incomes: Income[], month: string) {
  const end = monthEnd(month);
  const items = incomes.filter((i) =>
    i.recurring
      ? i.received_on <= end && (!i.ended_on || i.ended_on >= month)
      : monthOf(i.received_on) === month,
  );
  return { totalCents: items.reduce((s, i) => s + i.amount_cents, 0), items };
}

export async function loadCategories(db: Db, opts?: { includeArchived?: boolean }) {
  let q = db.from("categories").select(CATEGORY_COLUMNS).order("name");
  if (!opts?.includeArchived) q = q.eq("archived", false);
  const { data, error } = await q;
  if (error) throw new Error(`Não foi possível carregar as categorias (${error.message}).`);
  return data as Category[];
}

export async function loadIncomes(db: Db) {
  const { data, error } = await db
    .from("incomes")
    .select(INCOME_COLUMNS)
    .order("received_on", { ascending: false });
  if (error) throw new Error(`Não foi possível carregar a renda (${error.message}).`);
  return data as Income[];
}

/** Tudo o que o painel de um mês precisa: gastos de 7 meses, categorias, renda e a análise. */
export async function loadMonthOverview(db: Db, month: string, today: string) {
  const [expensesRes, categories, incomes] = await Promise.all([
    db
      .from("expenses")
      .select(EXPENSE_COLUMNS)
      .gte("spent_on", addMonths(month, -6))
      .lte("spent_on", monthEnd(month))
      .order("spent_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(5000),
    loadCategories(db, { includeArchived: true }),
    loadIncomes(db),
  ]);
  if (expensesRes.error) throw new Error(`Não foi possível carregar os gastos (${expensesRes.error.message}).`);
  const expenses = expensesRes.data as Expense[];

  const analysis: Analysis = analyze({ month, today, categories, expenses });
  const income = incomeForMonth(incomes, month);
  const monthExpenses = expenses.filter((e) => monthOf(e.spent_on) === month);

  return { categories, incomes, income, expenses, monthExpenses, analysis };
}
