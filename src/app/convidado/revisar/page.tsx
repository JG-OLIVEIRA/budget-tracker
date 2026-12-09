"use client";

import { todayISO } from "@/lib/format";
import { useGuestState } from "@/lib/guest/store";
import { ExpenseRow } from "@/components/expense-row";
import { GuestLoading } from "../loading-state";

export default function GuestReviewPage() {
  const state = useGuestState();
  const pending = state?.expenses
    .filter((e) => e.needs_review)
    .sort((a, b) => b.spent_on.localeCompare(a.spent_on));

  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Revisar</h1>
        <p className="text-grafite">
          Gastos que o app não soube categorizar com certeza. Cada correção ensina o app.
        </p>
      </div>
      {!state || !pending ? (
        <GuestLoading />
      ) : pending.length === 0 ? (
        <p className="cartao text-grafite">Tudo revisado. Nada esperando por você.</p>
      ) : (
        <section className="cartao" aria-label="Gastos para conferir">
          <ul>
            {pending.map((e) => (
              <ExpenseRow key={e.id} expense={e} categories={state.categories} today={todayISO()} showReview />
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
