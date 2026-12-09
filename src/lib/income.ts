import { monthEnd, monthOf } from "./format";
import type { Income } from "./types";

/** Renda de um mês: salários recorrentes vigentes + entradas avulsas daquele mês. */
export function incomeForMonth(incomes: Income[], month: string) {
  const end = monthEnd(month);
  const items = incomes.filter((i) =>
    i.recurring
      ? i.received_on <= end && (!i.ended_on || i.ended_on >= month)
      : monthOf(i.received_on) === month,
  );
  return { totalCents: items.reduce((s, i) => s + i.amount_cents, 0), items };
}
