import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { loadCategories } from "@/lib/data";
import { monthEnd, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { EXPENSE_COLUMNS, type Expense } from "@/lib/types";
import { ExpensesView } from "@/components/views/expenses-view";
import { LoadError } from "@/components/load-error";

export const metadata = { title: "Gastos · Budget Tracker" };

export default function ExpensesPage({ searchParams }: PageProps<"/gastos">) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Gastos</h1>
      <Suspense fallback={<p className="text-grafite">Carregando gastos…</p>}>
        <ExpensesBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ExpensesBody({ searchParams }: Pick<PageProps<"/gastos">, "searchParams">) {
  const { supabase } = await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const month = parseMonthParam(sp.mes) ?? monthOf(today);
  const categoryId = typeof sp.categoria === "string" && /^[0-9a-f-]{36}$/i.test(sp.categoria) ? sp.categoria : "";
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";

  let categories;
  try {
    categories = await loadCategories(supabase, { includeArchived: true });
  } catch (e) {
    return <LoadError error={e} />;
  }

  let query = supabase
    .from("expenses")
    .select(EXPENSE_COLUMNS)
    .gte("spent_on", month)
    .lte("spent_on", monthEnd(month))
    .order("spent_on", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(1000);
  if (categoryId) query = query.eq("category_id", categoryId);
  if (q) {
    const like = `%${q.replace(/[%_\\,()]/g, " ")}%`;
    query = query.or(`description.ilike.${like},raw_text.ilike.${like},merchant.ilike.${like}`);
  }
  const { data, error } = await query;
  if (error) return <LoadError error={new Error(`Não foi possível carregar os gastos (${error.message}).`)} />;
  return (
    <ExpensesView
      base=""
      month={month}
      today={today}
      categories={categories}
      expenses={data as Expense[]}
      categoryId={categoryId}
      q={q}
      exportSlot={
        <p className="text-sm text-grafite">
          Exportar todos os dados:{" "}
          <a href="/api/exportar?formato=csv" className="link">
            CSV
          </a>{" "}
          ·{" "}
          <a href="/api/exportar?formato=json" className="link">
            JSON
          </a>
        </p>
      }
    />
  );
}
