import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import type { ReportContent } from "@/lib/ai/report";
import { addMonths, formatBRL, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import { ReportButton } from "@/components/insights";

export const metadata = { title: "Resumos mensais · Budget Tracker" };

export default function ReportsPage({ searchParams }: PageProps<"/relatorios">) {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Resumos mensais</h1>
      <Suspense fallback={<p className="text-grafite">Carregando resumos…</p>}>
        <ReportsBody searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ReportsBody({ searchParams }: Pick<PageProps<"/relatorios">, "searchParams">) {
  const { supabase } = await requireUser();
  const sp = await searchParams;
  const today = todayISO();
  const current = monthOf(today);

  const { data } = await supabase
    .from("monthly_reports")
    .select("month, content")
    .order("month", { ascending: false })
    .limit(36);
  const reports = (data ?? []) as { month: string; content: ReportContent }[];
  const selectedMonth = parseMonthParam(sp.mes) ?? reports[0]?.month ?? addMonths(current, -1);
  const selected = reports.find((r) => r.month === selectedMonth);

  // Meses recentes com gastos e sem resumo: oferecer gerar.
  const recent = Array.from({ length: 6 }, (_, i) => addMonths(current, -i));
  const { data: rows } = await supabase
    .from("expenses")
    .select("spent_on")
    .gte("spent_on", recent.at(-1)!)
    .limit(5000);
  const withData = new Set((rows ?? []).map((r) => monthOf(r.spent_on)));
  const missing = recent.filter((m) => withData.has(m) && !reports.some((r) => r.month === m));

  return (
    <>
      {(reports.length > 0 || missing.length > 0) && (
        <nav aria-label="Meses" className="flex flex-wrap gap-2">
          {reports.map((r) => (
            <Link
              key={r.month}
              href={`/relatorios?mes=${r.month.slice(0, 7)}`}
              aria-current={r.month === selectedMonth ? "page" : undefined}
              className={r.month === selectedMonth ? "botao h-9 text-sm" : "botao-sec h-9 text-sm"}
            >
              {monthLabel(r.month, { short: true })}
            </Link>
          ))}
        </nav>
      )}

      {selected ? (
        <ReportView month={selected.month} content={selected.content} isCurrent={selected.month === current} />
      ) : (
        <p className="cartao text-grafite">
          {missing.includes(selectedMonth)
            ? `Ainda não há resumo de ${monthLabel(selectedMonth)}.`
            : "Nenhum resumo ainda. Ele é gerado no começo de cada mês, ou quando você pedir abaixo."}
        </p>
      )}

      {missing.length > 0 && (
        <section className="cartao flex flex-col gap-3" aria-labelledby="gerar-titulo">
          <h2 id="gerar-titulo" className="text-lg font-bold">
            Gerar resumo
          </h2>
          <div className="flex flex-wrap gap-3">
            {missing.map((m) => (
              <ReportButton key={m} month={m} label={`${monthLabel(m)}${m === current ? " (parcial)" : ""}`} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function ReportView({ month, content, isCurrent }: { month: string; content: ReportContent; isCurrent: boolean }) {
  const { facts, ai } = content;
  const left = facts.incomeCents - facts.totalCents;
  return (
    <article className="cartao flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold">{monthLabel(month)}</h2>
          <p className="text-sm text-grafite">
            Gerado em {new Date(content.generatedAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
            {isCurrent && " · mês ainda em andamento"}
          </p>
        </div>
        <ReportButton month={month} label="Gerar de novo" />
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Total gasto" value={formatBRL(facts.totalCents)} />
        <Stat
          label="Média anterior"
          value={facts.meanPreviousCents !== null ? formatBRL(facts.meanPreviousCents) : "—"}
        />
        <Stat label="Renda" value={facts.incomeCents ? formatBRL(facts.incomeCents) : "—"} />
        <Stat label="Sobra" value={facts.incomeCents ? formatBRL(left) : "—"} danger={left < 0 && facts.incomeCents > 0} />
      </dl>

      {ai?.summary && <p className="text-lg leading-8">{ai.summary}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <ChangeList title="Subiram" items={facts.rose} up />
        <ChangeList title="Caíram" items={facts.fell} />
      </div>

      {(ai?.highlights.length || facts.highlights.length) ? (
        <section>
          <h3 className="font-bold">Destaques</h3>
          <ul className="list-disc pl-5 leading-7">
            {(ai?.highlights.length ? ai.highlights : facts.highlights).map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {ai?.recommendations.length ? (
        <section className="rounded-lg border-l-4 border-confirmado bg-papel/60 p-3">
          <h3 className="font-bold">Para o próximo mês</h3>
          <ol className="list-decimal pl-5 leading-7">
            {ai.recommendations.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ol>
        </section>
      ) : (
        !ai && <p className="text-sm text-grafite">Texto da IA indisponível neste resumo; os números acima são calculados.</p>
      )}

      <section>
        <h3 className="font-bold">Onde foi o dinheiro</h3>
        <ul>
          {facts.topCategories.map((c) => (
            <li key={c.category} className="flex justify-between border-b border-pauta py-1 last:border-b-0">
              <span>{c.category}</span>
              <span className="valor">
                {formatBRL(c.totalCents)} <span className="text-grafite">· {Math.round(c.share * 100)}%</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </article>
  );
}

function Stat({ label, value, danger }: { label: string; value: string; danger?: boolean }) {
  return (
    <div>
      <dt className="rotulo">{label}</dt>
      <dd className={`valor text-xl font-extrabold ${danger ? "text-margem" : ""}`}>{value}</dd>
    </div>
  );
}

function ChangeList({
  title,
  items,
  up,
}: {
  title: string;
  items: ReportContent["facts"]["rose"];
  up?: boolean;
}) {
  return (
    <section>
      <h3 className="font-bold">{title}</h3>
      {items.length ? (
        <ul>
          {items.map((c) => (
            <li key={c.category} className="flex justify-between gap-3 border-b border-pauta py-1 last:border-b-0">
              <span>{c.category}</span>
              <span className="valor text-sm">
                {formatBRL(c.fromCents, { compact: true })} → {formatBRL(c.toCents, { compact: true })}
                {c.pct !== null && (
                  <strong className={up ? "text-margem" : "text-confirmado"}>
                    {" "}
                    {c.pct > 0 ? "+" : ""}
                    {c.pct}%
                  </strong>
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-grafite">Nada relevante.</p>
      )}
    </section>
  );
}
