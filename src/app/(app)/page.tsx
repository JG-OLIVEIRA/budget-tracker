import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai/client";
import { loadMonthOverview } from "@/lib/data";
import { addMonths, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { weeklyBudget } from "@/lib/weekly";
import type { Insight } from "@/lib/types";
import { InsightCard, InsightsRefresher, ReportButton } from "@/components/insights";
import { LoadError } from "@/components/load-error";
import { DashboardView } from "@/components/views/dashboard-view";

export default function Dashboard({ searchParams }: PageProps<"/">) {
  return (
    <main className="flex flex-col gap-6">
      <Suspense fallback={<p className="text-grafite">Carregando o mês…</p>}>
        <DashboardBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function DashboardBody({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  const { supabase } = await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const currentMonth = monthOf(today);
  const month = parseMonthParam(sp.mes) ?? currentMonth;
  const prevMonth = addMonths(month, -1);

  let overview: Awaited<ReturnType<typeof loadMonthOverview>>;
  try {
    overview = await loadMonthOverview(supabase, month, today);
  } catch (e) {
    return <LoadError error={e} />;
  }
  const { categories, incomes, income, monthExpenses, analysis, expenses } = overview;

  const [insightsRes, reportRes, proposalsRes] = await Promise.all([
    supabase
      .from("insights")
      .select("*")
      .eq("month", month)
      .eq("dismissed", false)
      .order("created_at", { ascending: true }),
    supabase.from("monthly_reports").select("month").in("month", [prevMonth, month]),
    supabase.from("category_proposals").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  const insights = (insightsRes.data ?? []) as Insight[];
  const reports = new Set((reportRes.data ?? []).map((r) => r.month as string));
  const reviewCount = monthExpenses.filter((e) => e.needs_review).length + (proposalsRes.count ?? 0);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const isCurrent = month === currentMonth;
  const prevHasData = expenses.some((e) => monthOf(e.spent_on) === prevMonth);
  // Fechamento automático no começo do mês (RF5.5 / fluxo §8.5).
  const autoReport = isCurrent && Number(today.slice(8, 10)) <= 7 && prevHasData && !reports.has(prevMonth) && aiEnabled();

  return (
    <DashboardView
      base=""
      month={month}
      currentMonth={currentMonth}
      today={today}
      categories={categories}
      incomeCents={income.totalCents}
      monthExpenses={monthExpenses}
      analysis={analysis}
      weekly={isCurrent ? weeklyBudget({ today, incomes, categories, expenses }) : null}
      reviewCount={reviewCount}
      reportSlot={
        (autoReport || reports.has(prevMonth)) &&
        isCurrent && (
          <section className="cartao flex flex-wrap items-center justify-between gap-3">
            <p>
              <strong>Fechamento de {monthLabel(prevMonth)}</strong>
              <span className="block text-sm text-grafite">
                Total, o que subiu e caiu, destaques e 3 recomendações para este mês.
              </span>
            </p>
            {reports.has(prevMonth) ? (
              <Link href={`/relatorios?mes=${prevMonth.slice(0, 7)}`} className="botao">
                Ler resumo
              </Link>
            ) : (
              <ReportButton month={prevMonth} label="Gerar resumo" auto />
            )}
          </section>
        )
      }
      insightsHeaderSlot={<InsightsRefresher month={month} enabled={aiEnabled() && monthExpenses.length > 0} />}
      insightsSlot={
        <>
          {insights.length > 0 && (
            <div className="grid gap-3 md:grid-cols-3">
              {insights.map((i) => (
                <InsightCard key={i.id} insight={i} categoryName={i.category_id ? catName.get(i.category_id) : undefined} />
              ))}
            </div>
          )}
          {!aiEnabled() && (
            <p className="text-sm text-grafite">Defina ANTHROPIC_API_KEY no servidor para receber sugestões da IA.</p>
          )}
        </>
      }
    />
  );
}
