import Link from "next/link";
import type { Analysis } from "@/lib/attention";
import { addMonths, formatBRL, monthLabel } from "@/lib/format";
import type { Category, Expense } from "@/lib/types";
import { QuickAdd } from "../quick-add";
import { CategoryBars, TrendBars } from "../charts";
import { ExpenseRow } from "../expense-row";
import { WeeklyLimitCard } from "../weekly-limit";
import type { WeeklyBudget } from "@/lib/weekly";

/**
 * Painel do mês. Puro: recebe os dados prontos, para servir ao modo logado
 * (Server Component) e ao modo convidado (dados do navegador).
 */
export function DashboardView({
  base,
  month,
  currentMonth,
  today,
  categories,
  incomeCents,
  monthExpenses,
  analysis,
  weekly,
  reviewCount,
  reportSlot,
  insightsSlot,
  insightsHeaderSlot,
}: {
  base: string;
  month: string;
  currentMonth: string;
  today: string;
  categories: Category[];
  incomeCents: number;
  monthExpenses: Expense[];
  analysis: Analysis;
  /** Limite semanal do ciclo de pagamento atual (null sem renda). Só aparece no mês atual. */
  weekly: WeeklyBudget | null;
  reviewCount: number;
  reportSlot?: React.ReactNode;
  insightsSlot?: React.ReactNode;
  insightsHeaderSlot?: React.ReactNode;
}) {
  const root = base || "/";
  const prevMonth = addMonths(month, -1);
  const active = categories.filter((c) => !c.archived);
  const isCurrent = month === currentMonth;
  const spent = analysis.totalCents;
  const projected = analysis.projectedTotalCents;
  const left = incomeCents - spent;
  const leftProjected = incomeCents - projected;
  const vsMean =
    analysis.meanTotalCents && analysis.meanTotalCents > 0
      ? (isCurrent ? projected : spent) / analysis.meanTotalCents - 1
      : null;

  return (
    <>
      <div className="-mb-2 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1>{monthLabel(month)}</h1>
          {!isCurrent && (
            <p className="text-sm text-grafite">
              Mês encerrado.{" "}
              <Link href={root} className="link">
                Voltar para o mês atual
              </Link>
            </p>
          )}
        </div>
        <nav aria-label="Trocar de mês" className="flex gap-2">
          <Link href={`${root}?mes=${prevMonth.slice(0, 7)}`} className="botao-sec h-9 text-sm">
            <span aria-hidden>‹</span> {monthLabel(prevMonth, { short: true })}
          </Link>
          {month < currentMonth && (
            <Link href={`${root}?mes=${addMonths(month, 1).slice(0, 7)}`} className="botao-sec h-9 text-sm">
              {monthLabel(addMonths(month, 1), { short: true })} <span aria-hidden>›</span>
            </Link>
          )}
        </nav>
      </div>

      <section aria-label="Resumo do mês" className="manchete">
        <p className="chapeu">
          {incomeCents ? (isCurrent ? "Sobra até agora" : "Sobra do mês") : isCurrent ? "Gasto até hoje" : "Gasto no mês"}
        </p>
        <p className={`denominacao ${incomeCents && left < 0 ? "text-alerta" : ""}`}>
          <Money cents={incomeCents ? left : spent} />
        </p>
        <div className="mt-4 flex max-w-[30rem] flex-col gap-1 leading-7">
          {incomeCents ? (
            <p>
              Da renda de <strong className="valor">{formatBRL(incomeCents)}</strong>,{" "}
              <strong className="valor">{formatBRL(spent)}</strong> {isCurrent ? "já foram" : "foram"} em{" "}
              {monthExpenses.length} lançamento{monthExpenses.length === 1 ? "" : "s"} (
              {Math.round((spent / incomeCents) * 100)}%).
              {isCurrent && projected > spent && (
                <>
                  {" "}
                  No ritmo atual, o mês fecha em <strong className="valor">{formatBRL(projected)}</strong> e sobram{" "}
                  <strong className={`valor ${leftProjected < 0 ? "text-alerta" : ""}`}>{formatBRL(leftProjected)}</strong>.
                </>
              )}
            </p>
          ) : (
            <p>
              {monthExpenses.length} lançamento{monthExpenses.length === 1 ? "" : "s"}
              {isCurrent && projected > spent && (
                <>
                  . No ritmo atual, o mês fecha em <strong className="valor">{formatBRL(projected)}</strong>
                </>
              )}
              . Informe a renda para ver quanto sobra.
            </p>
          )}
          {vsMean !== null && (
            <p className="text-grafite">
              <span
                className={`valor font-semibold ${vsMean > 0.1 ? "text-alerta" : vsMean < -0.05 ? "text-confirmado" : "text-tinta"}`}
              >
                {vsMean > 0 ? "+" : ""}
                {Math.round(vsMean * 100)}%
              </span>{" "}
              {isCurrent ? "na projeção" : "no total"} em relação à média de{" "}
              {formatBRL(analysis.meanTotalCents!, { compact: true })} dos meses anteriores.
            </p>
          )}
        </div>
        <p className="mt-3 text-sm">
          <Link href={`${base}/renda`} className="link">
            {incomeCents ? "Editar renda" : "Informar salário"}
          </Link>
        </p>
      </section>

      {isCurrent && weekly && <WeeklyLimitCard budget={weekly} base={base} />}

      <section className="cartao" aria-label="Anotar gasto">
        <QuickAdd categories={active} today={today} />
      </section>

      {reportSlot}

      <section aria-labelledby="atencao-titulo" className="flex flex-col gap-3 border-t border-tinta/25 pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="atencao-titulo" className="text-2xl">
            Onde o dinheiro está escapando
          </h2>
          {insightsHeaderSlot}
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
              <li key={c.categoryId} className="cartao border-t-alerta">
                <p className="flex items-start justify-between gap-2">
                  <strong className="leading-6">{c.name}</strong>
                  <span className="valor mt-0.5 shrink-0 border border-alerta px-2 text-xs leading-5 font-semibold whitespace-nowrap text-alerta">
                    atenção {c.score}
                  </span>
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm leading-6">
                  {[...c.signals]
                    .sort((a, b) => b.score - a.score)
                    .slice(0, 3)
                    .map((s, i) => (
                      <li key={i}>{withoutPrefix(s.summary, c.name)}</li>
                    ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-grafite">
            {monthExpenses.length ? "Nenhuma categoria fora do normal neste mês." : "Anote alguns gastos para a análise começar."}
          </p>
        )}
        {insightsSlot}
      </section>

      <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
        <section aria-labelledby="dist-titulo" className="cartao">
          <h2 id="dist-titulo" className="mb-3 text-xl">
            Por categoria
          </h2>
          <CategoryBars
            stats={analysis.categories}
            attentionIds={new Set(analysis.attention.map((a) => a.categoryId))}
            month={month}
            base={base}
          />
        </section>
        <div className="flex flex-col gap-6">
          <section aria-labelledby="tend-titulo" className="cartao">
            <h2 id="tend-titulo" className="mb-3 text-xl">
              Últimos 6 meses
            </h2>
            <TrendBars trend={analysis.trend} currentMonth={month} projectedCents={isCurrent ? projected : null} />
          </section>
          <section aria-labelledby="rev-titulo" className="cartao">
            <h2 id="rev-titulo" className="mb-1 text-xl">
              Fila de revisão
            </h2>
            {reviewCount ? (
              <p>
                {reviewCount} {reviewCount === 1 ? "item espera" : "itens esperam"} por você.{" "}
                <Link href={`${base}/revisar`} className="link">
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
          <h2 id="ultimos-titulo" className="mb-1 text-xl">
            Últimos gastos
          </h2>
          <Link href={`${base}/gastos?mes=${month.slice(0, 7)}`} className="link text-sm">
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

/** Dentro do card da categoria, o "Delivery: " no começo da frase é redundante. */
function withoutPrefix(summary: string, name: string) {
  const rest = summary.startsWith(`${name}: `) ? summary.slice(name.length + 2) : summary;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

/** Valor da cédula: "R$" menor, alinhado ao topo dos algarismos. */
function Money({ cents }: { cents: number }) {
  const [, sign, digits] = formatBRL(cents).match(/^(-?)\s*R\$\s*(.*)$/) ?? [];
  if (digits === undefined) return <>{formatBRL(cents)}</>;
  return (
    <>
      {sign && <span>−</span>}
      <span className="moeda">R$</span>
      {digits}
    </>
  );
}
