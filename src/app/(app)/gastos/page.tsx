import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { loadCategories } from "@/lib/data";
import { addMonths, dateLabel, formatBRL, monthEnd, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { EXPENSE_COLUMNS, type Expense } from "@/lib/types";
import { ExpenseRow } from "@/components/expense-row";
import { ManualExpenseForm } from "@/components/manual-expense-form";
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
  const expenses = data as Expense[];
  const total = expenses.reduce((s, e) => s + e.amount_cents, 0);

  const byDay = new Map<string, Expense[]>();
  for (const e of expenses) (byDay.get(e.spent_on) ?? byDay.set(e.spent_on, []).get(e.spent_on)!).push(e);

  const months = Array.from({ length: 13 }, (_, i) => addMonths(monthOf(today), -i));
  const active = categories.filter((c) => !c.archived);

  return (
    <>
      <details className="cartao">
        <summary className="cursor-pointer font-semibold">Lançar pelo formulário</summary>
        <div className="mt-3">
          <ManualExpenseForm categories={active} today={today} />
        </div>
      </details>

      <form className="cartao grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]" role="search" aria-label="Filtrar gastos">
        <label className="flex flex-col">
          <span className="rotulo">Mês</span>
          <select name="mes" defaultValue={month.slice(0, 7)} className="campo">
            {months.map((m) => (
              <option key={m} value={m.slice(0, 7)}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          <span className="rotulo">Categoria</span>
          <select name="categoria" defaultValue={categoryId} className="campo">
            <option value="">Todas</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived ? " (arquivada)" : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col">
          <span className="rotulo">Buscar</span>
          <input name="q" defaultValue={q} className="campo" placeholder="ifood, mercado…" type="search" />
        </label>
        <div className="flex items-end gap-2">
          <button className="botao">Filtrar</button>
          {(categoryId || q) && (
            <Link href={`/gastos?mes=${month.slice(0, 7)}`} className="botao-sec">
              Limpar
            </Link>
          )}
        </div>
      </form>

      <section className="cartao" aria-label="Lista de gastos">
        <p className="flex justify-between border-b border-pauta pb-2">
          <span className="text-grafite">
            {expenses.length} gasto{expenses.length === 1 ? "" : "s"} em {monthLabel(month)}
          </span>
          <strong className="valor">{formatBRL(total)}</strong>
        </p>
        {expenses.length === 0 ? (
          <p className="py-4 text-grafite">Nenhum gasto encontrado com esses filtros.</p>
        ) : (
          [...byDay].map(([day, items]) => (
            <div key={day}>
              <h2 className="mt-3 flex justify-between text-sm font-bold text-grafite first-letter:uppercase">
                <span>{dateLabel(day, today)}</span>
                <span className="valor">{formatBRL(items.reduce((s, e) => s + e.amount_cents, 0))}</span>
              </h2>
              <ul>
                {items.map((e) => (
                  <ExpenseRow key={e.id} expense={e} categories={categories} today={today} showReview />
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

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
    </>
  );
}
