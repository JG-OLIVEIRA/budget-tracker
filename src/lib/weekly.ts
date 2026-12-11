/**
 * Limite semanal: quanto dá para gastar no dia a dia nesta semana sem comer a
 * reserva nem o dinheiro dos gastos fixos.
 *
 * O dinheiro é contado por ciclo de pagamento, não por mês: quem recebe dia 15
 * e dia 30 vive de 15 a 29 com a primeira parte e de 30 a 14 com a segunda.
 * Em cada ciclo:
 *   livre = entrou − reserva (10%) − fixos esperados
 *   limite da semana = (livre − variável já gasto antes da semana)
 *                      × dias da semana no ciclo ÷ dias que faltam no ciclo
 * Gastou demais numa semana, a próxima fica menor; gastou de menos, ela cresce.
 */
import { isFixedCategoryName } from "./attention";
import { addDays, addMonths, daysInMonth, monthOf } from "./format";
import { incomeForMonth } from "./income";
import type { Category, Income } from "./types";

export const RESERVE_RATE = 0.1;

type ExpenseLite = { amount_cents: number; spent_on: string; category_id: string | null };

export type WeeklyBudget = {
  /** Dia do pagamento que abriu o ciclo e último dia antes do próximo. */
  cycleStart: string;
  cycleEnd: string;
  /** Se nenhum salário tem dia de pagamento, o ciclo é o mês (dia 1). */
  payDaysKnown: boolean;
  incomeCents: number;
  reserveCents: number;
  fixedCents: number;
  /** O que sobra para o dia a dia no ciclo inteiro. */
  freeCents: number;
  /** Gasto variável no ciclo, até agora. */
  variableSpentCents: number;
  weekStart: string;
  weekEnd: string;
  weekLimitCents: number;
  weekSpentCents: number;
};

/** Data do pagamento no mês; dia 30/31 vira o último dia em meses mais curtos. */
function payDate(month: string, day: number) {
  return `${month.slice(0, 8)}${String(Math.min(day, daysInMonth(month))).padStart(2, "0")}`;
}

/** Mesma data um mês antes (31/03 → 28/02). */
function monthBefore(iso: string) {
  return payDate(addMonths(monthOf(iso), -1), Number(iso.slice(8, 10)));
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}

const sumIn = (items: ExpenseLite[], from: string, to: string) =>
  items.reduce((s, e) => (e.spent_on >= from && e.spent_on <= to ? s + e.amount_cents : s), 0);

export function weeklyBudget(input: {
  today: string;
  incomes: Income[];
  categories: Category[];
  /** Gastos de pelo menos dois meses antes de hoje (para estimar os fixos). */
  expenses: ExpenseLite[];
}): WeeklyBudget | null {
  const { today, incomes } = input;
  const month = monthOf(today);

  // Dias de pagamento dos salários vigentes; sem nenhum informado, o ciclo é o mês.
  const salaries = incomeForMonth(incomes, month).items.filter((i) => i.recurring);
  const payDaysKnown = salaries.some((i) => i.pay_day);
  const days = [...new Set(salaries.map((i) => i.pay_day ?? 1))];
  if (!days.length) days.push(1);

  const dates = [-1, 0, 1]
    .flatMap((n) => days.map((d) => payDate(addMonths(month, n), d)))
    .sort();
  const cycleStart = dates.filter((d) => d <= today).at(-1)!;
  const cycleEnd = addDays(dates.find((d) => d > today)!, -1);

  // O que entrou no ciclo: salários que caem no dia que abriu o ciclo + avulsas dentro dele.
  // Salário cadastrado só a partir deste mês num ciclo que abriu no mês passado
  // (ex.: cadastrou dia 11, ciclo começou dia 30): vale o deste mês.
  const startMonth = monthOf(cycleStart);
  const startSalaries = incomeForMonth(incomes, startMonth).items.filter((i) => i.recurring);
  const incomeCents =
    (startSalaries.length ? startSalaries : salaries)
      .filter((i) => payDate(startMonth, i.pay_day ?? 1) === cycleStart)
      .reduce((s, i) => s + i.amount_cents, 0) +
    incomes
      .filter((i) => !i.recurring && i.received_on >= cycleStart && i.received_on <= cycleEnd)
      .reduce((s, i) => s + i.amount_cents, 0);
  if (incomeCents <= 0) return null;

  const fixedIds = new Set(input.categories.filter((c) => isFixedCategoryName(c.name)).map((c) => c.id));
  const fixed = input.expenses.filter((e) => e.category_id && fixedIds.has(e.category_id));
  const variable = input.expenses.filter((e) => !e.category_id || !fixedIds.has(e.category_id));

  // Fixos esperados: por categoria, o maior entre o já lançado no ciclo e o mesmo
  // trecho do mês passado. Assim o aluguel do dia 5 conta antes de ser lançado.
  const prevStart = monthBefore(cycleStart);
  const prevEnd = monthBefore(cycleEnd);
  let fixedCents = 0;
  for (const id of fixedIds) {
    const mine = fixed.filter((e) => e.category_id === id);
    fixedCents += Math.max(sumIn(mine, cycleStart, cycleEnd), sumIn(mine, prevStart, prevEnd));
  }

  const reserveCents = Math.round(incomeCents * RESERVE_RATE);
  const freeCents = incomeCents - reserveCents - fixedCents;

  // Semana de segunda a domingo, cortada nos limites do ciclo.
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0 = domingo
  const monday = addDays(today, -((dow + 6) % 7));
  const weekStart = monday > cycleStart ? monday : cycleStart;
  const sunday = addDays(monday, 6);
  const weekEnd = sunday < cycleEnd ? sunday : cycleEnd;

  const spentBefore = sumIn(variable, cycleStart, addDays(weekStart, -1));
  const weekLimitCents = Math.max(
    0,
    Math.round(((freeCents - spentBefore) * daysBetween(weekStart, weekEnd)) / daysBetween(weekStart, cycleEnd)),
  );

  return {
    cycleStart,
    cycleEnd,
    payDaysKnown,
    incomeCents,
    reserveCents,
    fixedCents,
    freeCents,
    variableSpentCents: sumIn(variable, cycleStart, cycleEnd),
    weekStart,
    weekEnd,
    weekLimitCents,
    weekSpentCents: sumIn(variable, weekStart, weekEnd),
  };
}
