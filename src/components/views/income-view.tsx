import Link from "next/link";
import { incomeForMonth } from "@/lib/income";
import { dateLabel, formatBRL, monthLabel, monthOf } from "@/lib/format";
import type { Income } from "@/lib/types";
import { DeleteIncomeButton, IncomeForm, PayDayEditor, SalaryActions } from "../income-forms";

/** Renda: salário recorrente e entradas avulsas, com o resumo do mês atual. */
export function IncomeView({
  base,
  today,
  incomes,
  spent,
}: {
  base: string;
  today: string;
  incomes: Income[];
  /** Gasto do mês atual, em centavos. */
  spent: number;
}) {
  const month = monthOf(today);
  const current = incomeForMonth(incomes, month);
  // Vigentes e os que começam num mês futuro.
  const salaries = incomes.filter((i) => i.recurring && (!i.ended_on || i.ended_on >= month));
  const extras = incomes.filter((i) => !i.recurring);
  const pastSalaries = incomes.filter((i) => i.recurring && i.ended_on && i.ended_on < month);

  return (
    <>
      <section className="cartao grid gap-3 sm:grid-cols-3" aria-label={`Resumo de ${monthLabel(month)}`}>
        <div>
          <p className="rotulo">Renda de {monthLabel(month)}</p>
          <p className="valor font-display text-[1.75rem] leading-tight font-semibold">{formatBRL(current.totalCents)}</p>
        </div>
        <div>
          <p className="rotulo">Gasto até hoje</p>
          <p className="valor font-display text-[1.75rem] leading-tight font-semibold">{formatBRL(spent)}</p>
        </div>
        <div>
          <p className="rotulo">Sobra</p>
          <p className={`valor font-display text-[1.75rem] leading-tight font-semibold ${current.totalCents - spent < 0 ? "text-alerta" : ""}`}>
            {formatBRL(current.totalCents - spent)}
          </p>
        </div>
      </section>

      <section className="cartao flex flex-col gap-3" aria-labelledby="salario-titulo">
        <h2 id="salario-titulo" className="text-2xl">
          Salário
        </h2>
        {salaries.length > 0 && (
          <ul className="flex flex-col gap-3">
            {salaries.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start justify-between gap-3 border-b border-fio pb-3">
                <div>
                  <p className="font-semibold">{s.description}</p>
                  <p className="valor font-display text-[1.75rem] leading-tight font-semibold">{formatBRL(s.amount_cents)}</p>
                  <p className="text-sm text-grafite">Todo mês, desde {monthLabel(s.received_on).toLowerCase()}</p>
                  <PayDayEditor id={s.id} payDay={s.pay_day ?? null} />
                </div>
                <SalaryActions id={s.id} description={s.description} />
              </li>
            ))}
          </ul>
        )}
        <div>
          <p className="mb-2 text-sm text-grafite">
            {salaries.length
              ? "Recebe em partes (ex.: dia 15 e dia 30) ou tem outra fonte fixa? Adicione cada parte aqui, com o dia em que cai:"
              : "Informe o valor que cai na conta e o dia. Recebe em partes (ex.: dia 15 e dia 30)? Cadastre uma de cada vez."}
          </p>
          <IncomeForm recurring today={today} />
        </div>
      </section>

      <section className="cartao flex flex-col gap-3" aria-labelledby="extras-titulo">
        <h2 id="extras-titulo" className="text-2xl">
          Outras entradas
        </h2>
        <p className="text-sm text-grafite">Valores que entram uma vez só: freela, 13º, bônus, reembolso. Contam só no mês da data.</p>
        <IncomeForm recurring={false} today={today} />
        {extras.length > 0 && (
          <ul>
            {extras.slice(0, 30).map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 border-b border-fio py-2 last:border-b-0">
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
          <h2 id="hist-titulo" className="text-xl">
            Salários anteriores
          </h2>
          <ul>
            {pastSalaries.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 border-b border-fio py-2 last:border-b-0">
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
        A renda aparece no <Link href={base || "/"} className="link">painel</Link> como “Sobra” e “Sobra projetada”.
      </p>
    </>
  );
}
