import Link from "next/link";
import type { Analysis } from "@/lib/attention";
import { addMonths, formatBRL, monthLabel } from "@/lib/format";
import type { Category, Expense } from "@/lib/types";
import { QuickAdd } from "../quick-add";
import { CategoryBars, TrendBars } from "../charts";
import { ExpenseRow } from "../expense-row";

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
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[2.5rem] leading-[1.1] font-extrabold tracking-tight">{monthLabel(month)}</h1>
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
            ← {monthLabel(prevMonth, { short: true })}
          </Link>
          {month < currentMonth && (
            <Link href={`${root}?mes=${addMonths(month, 1).slice(0, 7)}`} className="botao-sec h-9 text-sm">
              {monthLabel(addMonths(month, 1), { short: true })} →
            </Link>
          )}
        </nav>
      </div>

      <section className="folha" aria-label="Anotar gasto">
        <QuickAdd categories={active} today={today} />
      </section>

      {reportSlot}

      <section aria-label="Resumo do mês" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Renda do mês">
          {incomeCents ? (
            <>
              <Value>{formatBRL(incomeCents)}</Value>
              <Link href={`${base}/renda`} className="link text-sm">
                Editar
              </Link>
            </>
          ) : (
            <Link href={`${base}/renda`} className="link">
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
          {incomeCents ? (
            <>
              <Value danger={left < 0}>{formatBRL(left)}</Value>
              <p className="text-sm leading-5 text-grafite">{Math.round((spent / incomeCents) * 100)}% da renda gasto</p>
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
                <span
                  className={vsMean > 0.1 ? "font-semibold text-margem" : vsMean < -0.05 ? "font-semibold text-confirmado" : ""}
                >
                  {vsMean > 0 ? "+" : ""}
                  {Math.round(vsMean * 100)}%
                </span>{" "}
                vs média de {formatBRL(analysis.meanTotalCents!, { compact: true })}
              </>
            ) : (
              "Sem histórico para comparar ainda."
            )}
          </p>
          {isCurrent && incomeCents > 0 && (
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
              <li key={c.categoryId} className="cartao">
                <p className="flex items-center justify-between gap-2">
                  <strong>{c.name}</strong>
                  <span className="rounded-full border border-margem px-2 text-xs leading-5 font-bold text-margem">
                    atenção {c.score}
                  </span>
                </p>
                <ul className="mt-1 list-disc pl-5 text-sm leading-6">
                  {[...c.signals]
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
            {monthExpenses.length ? "Nenhuma categoria fora do normal neste mês." : "Anote alguns gastos para a análise começar."}
          </p>
        )}
        {insightsSlot}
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
            base={base}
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
          <h2 id="ultimos-titulo" className="text-lg font-bold">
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
