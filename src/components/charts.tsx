import Link from "next/link";
import type { CategoryStat } from "@/lib/attention";
import { formatBRL, monthLabel } from "@/lib/format";

/**
 * Distribuição por categoria (RF6): barra = gasto do mês na cor da categoria,
 * traço = média histórica. O nome e o valor vêm sempre escritos, então a cor
 * nunca é a única pista. Categorias em atenção ganham o rótulo na cor da margem.
 */
export function CategoryBars({
  stats,
  attentionIds,
  month,
  base = "",
}: {
  stats: CategoryStat[];
  attentionIds: Set<string>;
  month: string;
  /** Prefixo das rotas ("/convidado" no modo convidado). */
  base?: string;
}) {
  const visible = stats.filter((s) => s.actualCents > 0 || (s.meanCents ?? 0) > 0);
  if (!visible.length) return <p className="text-grafite">Nenhum gasto neste mês ainda.</p>;
  const max = Math.max(...visible.map((s) => Math.max(s.actualCents, s.meanCents ?? 0)));
  const hasMean = visible.some((s) => s.meanCents !== null);

  return (
    <div>
      {hasMean && (
        <p className="mb-2 flex items-center gap-2 text-sm text-grafite">
          <span aria-hidden className="inline-block h-3.5 w-0.5 bg-tinta" /> média dos meses anteriores
        </p>
      )}
      <ul className="flex flex-col gap-3">
        {visible.map((s) => {
          const attention = attentionIds.has(s.categoryId);
          const pct = (s.actualCents / max) * 100;
          const meanPct = s.meanCents !== null ? (s.meanCents / max) * 100 : null;
          const tip = `${s.name}: ${formatBRL(s.actualCents)} em ${s.count} lançamento(s)${
            s.meanCents !== null ? ` · média ${formatBRL(s.meanCents)}` : ""
          }${s.projectedCents > s.actualCents ? ` · projeção ${formatBRL(s.projectedCents)}` : ""}`;
          return (
            <li key={s.categoryId}>
              <Link
                href={`${base}/gastos?mes=${month.slice(0, 7)}&categoria=${s.categoryId}`}
                className="group block rounded-md focus-visible:outline-offset-4"
                title={tip}
              >
                <div className="flex items-baseline justify-between gap-3 text-sm leading-6">
                  <span className="flex min-w-0 items-center gap-2 font-semibold">
                    <span className="truncate group-hover:underline">{s.name}</span>
                    {attention && (
                      <span className="shrink-0 rounded-full border border-margem px-1.5 text-xs leading-5 font-bold text-margem">
                        <span aria-hidden>▲ </span>atenção
                      </span>
                    )}
                  </span>
                  <span className="valor shrink-0">
                    {formatBRL(s.actualCents)}
                    {s.meanCents !== null && (
                      <span className="text-grafite"> / média {formatBRL(s.meanCents, { compact: true })}</span>
                    )}
                  </span>
                </div>
                <div className="relative h-3 rounded-r bg-papel" aria-hidden>
                  <div
                    className="h-full rounded-r-[4px] transition-[filter] group-hover:brightness-110"
                    style={{ width: `${Math.max(pct, 0.8)}%`, background: s.color }}
                  />
                  {meanPct !== null && (
                    <div className="absolute -top-1 h-5 w-0.5 bg-tinta" style={{ left: `calc(${meanPct}% - 1px)` }} />
                  )}
                </div>
                <span className="sr-only">{tip}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Total por mês, últimos 6 meses. O mês em andamento mostra a projeção como contorno. */
export function TrendBars({
  trend,
  currentMonth,
  projectedCents,
}: {
  trend: { month: string; totalCents: number }[];
  currentMonth: string;
  projectedCents: number | null;
}) {
  const max = Math.max(1, ...trend.map((t) => t.totalCents), projectedCents ?? 0);
  if (trend.every((t) => t.totalCents === 0)) {
    return <p className="text-grafite">A tendência aparece quando houver gastos anotados.</p>;
  }
  return (
    <figure>
      <div className="flex h-40 items-end gap-2" role="list" aria-label="Total gasto por mês">
        {trend.map((t) => {
          const isCurrent = t.month === currentMonth;
          const proj = isCurrent && projectedCents && projectedCents > t.totalCents ? projectedCents : null;
          const label = `${monthLabel(t.month)}: ${formatBRL(t.totalCents)}${proj ? ` (projeção ${formatBRL(proj)})` : ""}`;
          return (
            <div key={t.month} role="listitem" className="group relative flex h-full flex-1 flex-col justify-end" title={label}>
              <span className="sr-only">{label}</span>
              {proj && (
                <div
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 rounded-t-[4px] border-2 border-dashed border-pauta"
                  style={{ height: `${(proj / max) * 100}%` }}
                />
              )}
              <div
                aria-hidden
                className={`relative rounded-t-[4px] ${isCurrent ? "bg-tinta" : "bg-tinta/35 group-hover:bg-tinta/55"}`}
                style={{ height: `${Math.max((t.totalCents / max) * 100, t.totalCents ? 1.5 : 0)}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-1 flex gap-2 border-t border-tinta/40 pt-1" aria-hidden>
        {trend.map((t) => (
          <div key={t.month} className="flex-1 text-center text-xs leading-5 text-grafite">
            <span className={t.month === currentMonth ? "font-bold text-tinta" : ""}>
              {monthLabel(t.month, { short: true })}
            </span>
            <span className="valor block">{t.totalCents ? formatBRL(t.totalCents, { compact: true }) : "—"}</span>
          </div>
        ))}
      </div>
      {projectedCents ? (
        <figcaption className="mt-1 text-sm text-grafite">
          Contorno tracejado: projeção do mês em andamento.
        </figcaption>
      ) : null}
    </figure>
  );
}
