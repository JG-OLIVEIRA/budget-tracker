"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { downloadGuestData } from "@/lib/guest/export";
import { useGuestState } from "@/lib/guest/store";
import { ExpensesView, matchesQuery } from "@/components/views/expenses-view";
import { GuestLoading } from "../loading-state";

export default function GuestExpensesPage() {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Gastos</h1>
      <Suspense fallback={<GuestLoading />}>
        <Body />
      </Suspense>
    </main>
  );
}

function Body() {
  const state = useGuestState();
  const sp = useSearchParams();
  if (!state) return <GuestLoading />;

  const today = todayISO();
  const month = parseMonthParam(sp.get("mes") ?? undefined) ?? monthOf(today);
  const categoryParam = sp.get("categoria") ?? "";
  const categoryId = state.categories.some((c) => c.id === categoryParam) ? categoryParam : "";
  const q = (sp.get("q") ?? "").trim().slice(0, 80);
  const expenses = state.expenses
    .filter((e) => monthOf(e.spent_on) === month)
    .filter((e) => !categoryId || e.category_id === categoryId)
    .filter((e) => matchesQuery(e, q))
    .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));

  return (
    <ExpensesView
      base="/convidado"
      month={month}
      today={today}
      categories={state.categories}
      expenses={expenses}
      categoryId={categoryId}
      q={q}
      exportSlot={
        <p className="text-sm text-grafite">
          Baixar todos os dados:{" "}
          <button className="link" onClick={() => downloadGuestData(state, "csv")}>
            CSV
          </button>{" "}
          ·{" "}
          <button className="link" onClick={() => downloadGuestData(state, "json")}>
            JSON
          </button>
        </p>
      }
    />
  );
}
