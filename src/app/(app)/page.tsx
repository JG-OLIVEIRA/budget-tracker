import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { aiEnabled } from "@/lib/ai/client";
import { loadMonthOverview } from "@/lib/data";
import { addMonths, formatBRL, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import type { Insight } from "@/lib/types";
import { QuickAdd } from "@/components/quick-add";
import { InsightCard, InsightsRefresher, ReportButton } from "@/components/insights";
import { CategoryBars, TrendBars } from "@/components/charts";
import { ExpenseRow } from "@/components/expense-row";
import { LoadError } from "@/components/load-error";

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
  const { categories, income, monthExpenses, analysis, expenses } = overview;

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

  const active = categories.filter((c) => !c.archived);
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const isCurrent = month === currentMonth;
  const spent = analysis.totalCents;
  const projected = analysis.projectedTotalCents;
  const left = income.totalCents - spent;
  const leftProjected = income.totalCents - projected;
  const vsMean =
    analysis.meanTotalCents && analysis.meanTotalCents > 0
      ? (isCurrent ? projected : spent) / analysis.meanTotalCents - 1
      : null;
  const prevHasData = expenses.some((e) => monthOf(e.spent_on) === prevMonth);
  // Fechamento automático no começo do mês (RF5.5 / fluxo §8.5).
  const autoReport = isCurrent && Number(today.slice(8, 10)) <= 7 && prevHasData && !reports.has(prevMonth) && aiEnabled();

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[2.5rem] leading-[1.1] font-extrabold tracking-tight">{monthLabel(month)}</h1>
          {!isCurrent && (
            <p className="text-sm text-grafite">
              Mês encerrado.{" "}
              <Link href="/" className="link">
                Voltar para o mês atual
              </Link>
            </p>
          )}
        </div>
        <nav aria-label="Trocar de mês" className="flex gap-2">
          <Link href={`/?mes=${prevMonth.slice(0, 7)}`} className="botao-sec h-9 text-sm">
            ← {monthLabel(prevMonth, { short: true })}
          </Link>
          {month < currentMonth && (
            <Link href={`/?mes=${addMonths(month, 1).slice(0, 7)}`} className="botao-sec h-9 text-sm">
              {monthLabel(addMonths(month, 1), { short: true })} →
            </Link>
          )}
        </nav>
      </div>

      <section className="folha" aria-label="Anotar gasto">
        <QuickAdd categories={active} today={today} />
      </section>

      {(autoReport || reports.has(prevMonth)) && isCurrent && (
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
      )}

      <section aria-label="Resumo do mês" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Renda do mês">
          {income.totalCents ? (
            <>
              <Value>{formatBRL(income.totalCents)}</Value>
              <Link href="/renda" className="link text-sm">
                Editar
              </Link>
            </>
          ) : (
            <Link href="/renda" className="link">
              Informar salário →
            </Link>
          )}
        </Tile>
        <Tile label={isCurrent ? "Gasto até hoje" : "Gasto no mês"}>
          <Value>{formatBRL(spent)}</Value>
          <p className="text-sm leading-5 text-grafite">
            {monthExpenses.length} lançamento{monthExpenses.length === 1 ? "" : "s"}
          </p>
        </Tile>
        <Tile label={isCurrent ? "Sobra até agora" : "Sobra do mês"}>
          {income.totalCents ? (
            <>
              <Value danger={left < 0}>{formatBRL(left)}</Value>
              <p className="text-sm leading-5 text-grafite">
                {Math.round((spent / income.totalCents) * 100)}% da renda gasto
              </p>
            </>
          ) : (
            <p className="text-sm leading-5 text-grafite">Informe a renda para ver quanto sobra.</p>
          )}
        </Tile>
        <Tile label={isCurrent ? "Projeção do mês" : "Comparação"}>
          {isCurrent && <Value>{formatBRL(projected)}</Value>}
          <p className="text-sm leading-5 text-grafite">
            {vsMean !== null ? (
              <>
                <span className={vsMean > 0.1 ? "font-semibold text-margem" : vsMean < -0.05 ? "font-semibold text-confirmado" : ""}>
                  {vsMean > 0 ? "+" : ""}
                  {Math.round(vsMean * 100)}%
                </span>{" "}
                vs média de {formatBRL(analysis.meanTotalCents!, { compact: true })}
              </>
            ) : (
              "Sem histórico para comparar ainda."
            )}
          </p>
          {isCurrent && income.totalCents > 0 && (
            <p className={`text-sm leading-5 ${leftProjected < 0 ? "font-semibold text-margem" : "text-grafite"}`}>
              Sobra projetada: {formatBRL(leftProjected)}
            </p>
          )}
        </Tile>
      </section>

      <section aria-labelledby="atencao-titulo" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="atencao-titulo" className="text-xl font-bold">
            Onde o dinheiro está escapando
          </h2>
          <InsightsRefresher month={month} enabled={aiEnabled() && monthExpenses.length > 0} />
        </div>
        {analysis.coldStart && monthExpenses.length > 0 && (
          <p className="text-sm text-grafite">
            A análise ainda está aprendendo: com menos de 2 meses de histórico, ela olha só anomalias e a distribuição
            do mês.
          </p>
        )}
        {analysis.attention.length > 0 ? (
          <ul className="grid gap-3 md:grid-cols-3">
            {analysis.attention.map((c) => (
              <li key={c.categoryId} className="cartao">
                <p className="flex items-center justify-between gap-2">
                  <strong>{c.name}</strong>
                  <span className="rounded-full border border-margem px-2 text-xs leading-5 font-bold text-margem">
                    atenção {c.score}
                  </span>
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm leading-6">
                  {c.signals
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 3)
                    .map((s, i) => (
                      <li key={i}>{s.summary}</li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-grafite">
            {monthExpenses.length
              ? "Nenhuma categoria fora do normal neste mês."
              : "Anote alguns gastos para a análise começar."}
          </p>
        )}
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
      </section>

      <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
        <section aria-labelledby="dist-titulo" className="cartao">
          <h2 id="dist-titulo" className="mb-2 text-lg font-bold">
            Por categoria
          </h2>
          <CategoryBars
            stats={analysis.categories}
            attentionIds={new Set(analysis.attention.map((a) => a.categoryId))}
            month={month}
          />
        </section>
        <div className="flex flex-col gap-6">
          <section aria-labelledby="tend-titulo" className="cartao">
            <h2 id="tend-titulo" className="mb-2 text-lg font-bold">
              Últimos 6 meses
            </h2>
            <TrendBars trend={analysis.trend} currentMonth={month} projectedCents={isCurrent ? projected : null} />
          </section>
          <section aria-labelledby="rev-titulo" className="cartao">
            <h2 id="rev-titulo" className="text-lg font-bold">
              Fila de revisão
            </h2>
            {reviewCount ? (
              <p>
                {reviewCount} {reviewCount === 1 ? "item espera" : "itens esperam"} por você.{" "}
                <Link href="/revisar" className="link">
                  Revisar
                </Link>
              </p>
            ) : (
              <p className="text-grafite">Nada para revisar.</p>
            )}
          </section>
        </div>
      </div>

      <section aria-labelledby="ultimos-titulo" className="cartao">
        <div className="flex items-center justify-between">
          <h2 id="ultimos-titulo" className="text-lg font-bold">
            Últimos gastos
          </h2>
          <Link href={`/gastos?mes=${month.slice(0, 7)}`} className="link text-sm">
            Ver todos
          </Link>
        </div>
        {monthExpenses.length ? (
          <ul>
            {monthExpenses.slice(0, 8).map((e) => (
              <ExpenseRow key={e.id} expense={e} categories={categories} today={today} />
            ))}
          </ul>
        ) : (
          <p className="text-grafite">Nenhum gasto anotado neste mês.</p>
        )}
      </section>
    </>
  );
}

function Tile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="cartao flex flex-col gap-0.5 px-4 py-3">
      <p className="rotulo leading-6">{label}</p>
      {children}
    </div>
  );
}

function Value({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <p className={`valor text-2xl leading-8 font-extrabold tracking-tight ${danger ? "text-margem" : ""}`}>{children}</p>
  );
}
