import "server-only";
import type { Db } from "./auth";
import { analyze, type Analysis } from "./attention";
import { addMonths, monthEnd, monthOf } from "./format";
import { incomeForMonth } from "./income";

export { incomeForMonth };
import {
  CATEGORY_COLUMNS,
  EXPENSE_COLUMNS,
  INCOME_COLUMNS,
  type Category,
  type Expense,
  type Income,
} from "./types";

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
/** Teto de gastos lidos por painel (7 meses). Acima disso a análise fica parcial. */
const OVERVIEW_EXPENSE_LIMIT = 5000;

export async function loadMonthOverview(db: Db, month: string, today: string) {
  const [expensesRes, categories, incomes] = await Promise.all([
    db
      .from("expenses")
      .select(EXPENSE_COLUMNS)
      .gte("spent_on", addMonths(month, -6))
      .lte("spent_on", monthEnd(month))
      .order("spent_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(OVERVIEW_EXPENSE_LIMIT),
    loadCategories(db, { includeArchived: true }),
    loadIncomes(db),
  ]);
  if (expensesRes.error) throw new Error(`Não foi possível carregar os gastos (${expensesRes.error.message}).`);
  const expenses = expensesRes.data as Expense[];
  if (expenses.length === OVERVIEW_EXPENSE_LIMIT) {
    console.warn(`[loadMonthOverview] ${OVERVIEW_EXPENSE_LIMIT}+ gastos em 7 meses até ${month}: análise usa só os mais recentes.`);
  }

  const analysis: Analysis = analyze({ month, today, categories, expenses });
  const income = incomeForMonth(incomes, month);
  const monthExpenses = expenses.filter((e) => monthOf(e.spent_on) === month);

  return { categories, incomes, income, expenses, monthExpenses, analysis };
}
