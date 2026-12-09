import { Suspense } from "react";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { incomeForMonth, loadIncomes } from "@/lib/data";
import { dateLabel, formatBRL, monthEnd, monthLabel, monthOf, todayISO } from "@/lib/format";
import { DeleteIncomeButton, IncomeForm, SalaryActions } from "@/components/income-forms";
import { LoadError } from "@/components/load-error";

export const metadata = { title: "Renda · Budget Tracker" };

export default function IncomePage() {
  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Renda</h1>
        <p className="text-grafite">Seu salário e outras entradas, para o painel mostrar quanto sobra no mês.</p>
      </div>
      <Suspense fallback={<p className="text-grafite">Carregando renda…</p>}>
        <IncomeBody />
      </Suspense>
    </main>
  );
}

async function IncomeBody() {
  const { supabase } = await requireUser();
  const today = todayISO();
  const month = monthOf(today);

  let incomes;
  try {
    incomes = await loadIncomes(supabase);
  } catch (e) {
    return <LoadError error={e} />;
  }
  const current = incomeForMonth(incomes, month);
  // Vigentes e os que começam num mês futuro.
  const salaries = incomes.filter((i) => i.recurring && (!i.ended_on || i.ended_on >= month));
  const extras = incomes.filter((i) => !i.recurring);
  const pastSalaries = incomes.filter((i) => i.recurring && i.ended_on && i.ended_on < month);

  const { data: spentRows } = await supabase
    .from("expenses")
    .select("amount_cents")
    .gte("spent_on", month)
    .lte("spent_on", monthEnd(month));
  const spent = (spentRows ?? []).reduce((s, r) => s + r.amount_cents, 0);

  return (
    <>
      <section className="cartao grid gap-3 sm:grid-cols-3" aria-label={`Resumo de ${monthLabel(month)}`}>
        <div>
          <p className="rotulo">Renda de {monthLabel(month)}</p>
          <p className="valor text-2xl font-extrabold">{formatBRL(current.totalCents)}</p>
        </div>
        <div>
          <p className="rotulo">Gasto até hoje</p>
          <p className="valor text-2xl font-extrabold">{formatBRL(spent)}</p>
        </div>
        <div>
          <p className="rotulo">Sobra</p>
          <p className={`valor text-2xl font-extrabold ${current.totalCents - spent < 0 ? "text-margem" : ""}`}>
            {formatBRL(current.totalCents - spent)}
          </p>
        </div>
      </section>

      <section className="cartao flex flex-col gap-3" aria-labelledby="salario-titulo">
        <h2 id="salario-titulo" className="text-xl font-bold">
          Salário
        </h2>
        {salaries.length > 0 && (
          <ul className="flex flex-col gap-3">
            {salaries.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-pauta pb-3">
                <div>
                  <p className="font-semibold">{s.description}</p>
                  <p className="valor text-2xl font-extrabold">{formatBRL(s.amount_cents)}</p>
                  <p className="text-sm text-grafite">Todo mês, desde {monthLabel(s.received_on).toLowerCase()}</p>
                </div>
                <SalaryActions id={s.id} description={s.description} />
              </li>
            ))}
          </ul>
        )}
        <div>
          <p className="mb-2 text-sm text-grafite">
            {salaries.length
              ? "Tem mais de uma fonte fixa (ex.: dois empregos, pensão)? Adicione aqui:"
              : "Informe o valor que cai na conta por mês. Ele passa a contar em todos os meses a partir de quando você escolher."}
          </p>
          <IncomeForm recurring today={today} />
        </div>
      </section>

      <section className="cartao flex flex-col gap-3" aria-labelledby="extras-titulo">
        <h2 id="extras-titulo" className="text-xl font-bold">
          Outras entradas
        </h2>
        <p className="text-sm text-grafite">Valores que entram uma vez só: freela, 13º, bônus, reembolso. Contam só no mês da data.</p>
        <IncomeForm recurring={false} today={today} />
        {extras.length > 0 && (
          <ul>
            {extras.slice(0, 30).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 border-b border-pauta py-2 last:border-b-0">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{i.description}</span>
                  <span className="text-sm text-grafite">{dateLabel(i.received_on, today)}</span>
                </span>
                <span className="flex shrink-0 items-center gap-4">
                  <span className="valor font-semibold">{formatBRL(i.amount_cents)}</span>
                  <DeleteIncomeButton id={i.id} description={i.description} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pastSalaries.length > 0 && (
        <section className="cartao" aria-labelledby="hist-titulo">
          <h2 id="hist-titulo" className="text-lg font-bold">
            Salários anteriores
          </h2>
          <ul>
            {pastSalaries.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 border-b border-pauta py-2 last:border-b-0">
                <span className="text-sm">
                  {s.description}: {monthLabel(s.received_on).toLowerCase()} a {monthLabel(monthOf(s.ended_on!)).toLowerCase()}
                </span>
                <span className="flex items-center gap-4">
                  <span className="valor">{formatBRL(s.amount_cents)}</span>
                  <DeleteIncomeButton id={s.id} description={s.description} />
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-sm text-grafite">
        A renda aparece no <Link href="/" className="link">painel</Link> como “Sobra” e “Sobra projetada”.
      </p>
    </>
  );
}
