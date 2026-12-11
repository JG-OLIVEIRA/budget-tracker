"use client";

import { Suspense, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { analyze } from "@/lib/attention";
import { addMonths, monthEnd, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { incomeForMonth } from "@/lib/income";
import { weeklyBudget } from "@/lib/weekly";
import { useGuestState } from "@/lib/guest/store";
import { DashboardView } from "@/components/views/dashboard-view";
import { GuestLoading } from "./loading-state";

export default function GuestDashboard() {
  return (
    <main className="flex flex-col gap-6">
      <Suspense fallback={<GuestLoading />}>
        <Body />
      </Suspense>
    </main>
  );
}

function Body() {
  const state = useGuestState();
  const sp = useSearchParams();
  const mes = sp.get("mes") ?? undefined;

  const view = useMemo(() => {
    if (!state) return null;
    const today = todayISO();
    const currentMonth = monthOf(today);
    const month = parseMonthParam(mes) ?? currentMonth;
    const windowExpenses = state.expenses.filter(
      (e) => e.spent_on >= addMonths(month, -6) && e.spent_on <= monthEnd(month),
    );
    const monthExpenses = windowExpenses
      .filter((e) => monthOf(e.spent_on) === month)
      .sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));
    return {
      today,
      currentMonth,
      month,
      monthExpenses,
      analysis: analyze({ month, today, categories: state.categories, expenses: windowExpenses }),
      incomeCents: incomeForMonth(state.incomes, month).totalCents,
      weekly:
        month === currentMonth
          ? weeklyBudget({ today, incomes: state.incomes, categories: state.categories, expenses: windowExpenses })
          : null,
    };
  }, [state, mes]);

  if (!state || !view) return <GuestLoading />;

  return (
    <DashboardView
      base="/convidado"
      month={view.month}
      currentMonth={view.currentMonth}
      today={view.today}
      categories={state.categories}
      incomeCents={view.incomeCents}
      monthExpenses={view.monthExpenses}
      analysis={view.analysis}
      weekly={view.weekly}
      reviewCount={view.monthExpenses.filter((e) => e.needs_review).length}
      insightsSlot={
        <p className="text-sm text-grafite">
          Os cards de sugestão e o resumo mensal são feitos pela IA e ficam disponíveis ao entrar com e-mail.
        </p>
      }
    />
  );
}
