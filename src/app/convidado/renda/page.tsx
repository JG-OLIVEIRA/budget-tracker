"use client";

import { monthOf, todayISO } from "@/lib/format";
import { useGuestState } from "@/lib/guest/store";
import { IncomeView } from "@/components/views/income-view";
import { GuestLoading } from "../loading-state";

export default function GuestIncomePage() {
  const state = useGuestState();
  const today = state ? todayISO() : "";
  const month = state ? monthOf(today) : "";
  const spent = state
    ? state.expenses.filter((e) => monthOf(e.spent_on) === month).reduce((s, e) => s + e.amount_cents, 0)
    : 0;

  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Renda</h1>
        <p className="text-grafite">Seu salário e outras entradas, para o painel mostrar quanto sobra no mês.</p>
      </div>
      {state ? (
        <IncomeView
          base="/convidado"
          today={today}
          incomes={[...state.incomes].sort((a, b) => b.received_on.localeCompare(a.received_on))}
          spent={spent}
        />
      ) : (
        <GuestLoading />
      )}
    </main>
  );
}
