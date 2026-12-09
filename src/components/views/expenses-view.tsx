import Link from "next/link";
import { addMonths, dateLabel, formatBRL, monthLabel, monthOf } from "@/lib/format";
import type { Category, Expense } from "@/lib/types";
import { ExpenseRow } from "../expense-row";
import { ManualExpenseForm } from "../manual-expense-form";

/** Lista de gastos do mês com filtros. `expenses` já vem filtrado por quem chama. */
export function ExpensesView({
  base,
  month,
  today,
  categories,
  expenses,
  categoryId,
  q,
  exportSlot,
}: {
  base: string;
  month: string;
  today: string;
  categories: Category[];
  expenses: Expense[];
  categoryId: string;
  q: string;
  exportSlot: React.ReactNode;
}) {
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

      <form
        action={`${base}/gastos`}
        className="cartao grid gap-3 sm:grid-cols-[1fr_1fr_2fr_auto]"
        role="search"
        aria-label="Filtrar gastos"
      >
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
            <Link href={`${base}/gastos?mes=${month.slice(0, 7)}`} className="botao-sec">
              Limpar
            </Link>
          )}
        </div>
      </form>

      <section className="cartao" aria-label="Lista de gastos">
        <p className="flex justify-between border-b border-fio pb-2">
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
              <h2 className="mt-4 flex justify-between font-sans text-sm font-semibold text-grafite first-letter:uppercase">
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

      {exportSlot}
    </>
  );
}

/** Filtro por texto para dados já em memória (modo convidado). */
export function matchesQuery(e: Expense, q: string) {
  if (!q) return true;
  const needle = q.toLowerCase();
  return [e.description, e.raw_text, e.merchant ?? ""].some((s) => s.toLowerCase().includes(needle));
}
