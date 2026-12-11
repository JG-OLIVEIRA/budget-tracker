import { describe, expect, it } from "vitest";
import { weeklyBudget } from "./weekly";
import type { Category, Income } from "./types";

const cat = (id: string, name: string): Category => ({ id, name, icon: null, color: null, origin: "base", archived: false });
const categories = [cat("mor", "Moradia"), cat("ali", "Alimentação")];

const salary = (over: Partial<Income>): Income => ({
  id: crypto.randomUUID(),
  description: "Salário",
  amount_cents: 400_000,
  received_on: "2026-06-01",
  recurring: true,
  ended_on: null,
  pay_day: null,
  ...over,
});

const exp = (spent_on: string, amount_cents: number, category_id: string | null = "ali") => ({
  spent_on,
  amount_cents,
  category_id,
});

describe("weeklyBudget", () => {
  it("sem renda, não há limite", () => {
    expect(weeklyBudget({ today: "2026-12-11", incomes: [], categories, expenses: [] })).toBeNull();
  });

  it("sem dia de pagamento, o ciclo é o mês e a semana vai de segunda a domingo", () => {
    // 11/12/2026 é sexta. Semana 07–13/12; faltam 25 dias no mês a partir de 07/12.
    const b = weeklyBudget({ today: "2026-12-11", incomes: [salary({})], categories, expenses: [] })!;
    expect(b).toMatchObject({
      cycleStart: "2026-12-01",
      cycleEnd: "2026-12-31",
      payDaysKnown: false,
      incomeCents: 400_000,
      reserveCents: 40_000,
      freeCents: 360_000,
      weekStart: "2026-12-07",
      weekEnd: "2026-12-13",
    });
    expect(b.weekLimitCents).toBe(Math.round((360_000 * 7) / 25));
  });

  it("salário em duas partes (15 e 30): cada ciclo vive da sua parte", () => {
    const incomes = [
      salary({ description: "Adiantamento", amount_cents: 160_000, pay_day: 15 }),
      salary({ description: "Salário", amount_cents: 240_000, pay_day: 30 }),
    ];
    const first = weeklyBudget({ today: "2026-12-11", incomes, categories, expenses: [] })!;
    expect(first).toMatchObject({ cycleStart: "2026-11-30", cycleEnd: "2026-12-14", incomeCents: 240_000 });
    // Semana 07–13 inteira dentro do ciclo; faltam 8 dias (07–14).
    expect(first.weekLimitCents).toBe(Math.round((216_000 * 7) / 8));

    const second = weeklyBudget({ today: "2026-12-16", incomes, categories, expenses: [] })!;
    expect(second).toMatchObject({
      cycleStart: "2026-12-15",
      cycleEnd: "2026-12-29",
      incomeCents: 160_000,
      weekStart: "2026-12-15",
      weekEnd: "2026-12-20",
    });
  });

  it("dia 30 em fevereiro cai no último dia do mês", () => {
    const incomes = [salary({ pay_day: 15, amount_cents: 100_000 }), salary({ pay_day: 30, amount_cents: 300_000 })];
    const b = weeklyBudget({ today: "2027-02-28", incomes, categories, expenses: [] })!;
    expect(b).toMatchObject({ cycleStart: "2027-02-28", cycleEnd: "2027-03-14", incomeCents: 300_000 });
  });

  it("salário cadastrado neste mês conta no ciclo que abriu no mês passado", () => {
    const incomes = [
      salary({ received_on: "2026-12-01", amount_cents: 160_000, pay_day: 15 }),
      salary({ received_on: "2026-12-01", amount_cents: 240_000, pay_day: 30 }),
    ];
    const b = weeklyBudget({ today: "2026-12-11", incomes, categories, expenses: [] })!;
    expect(b.incomeCents).toBe(240_000);
  });

  it("fixo do mês passado no mesmo trecho conta antes de ser lançado", () => {
    const b = weeklyBudget({
      today: "2026-12-03",
      incomes: [salary({})],
      categories,
      expenses: [exp("2026-11-05", 150_000, "mor")],
    })!;
    expect(b.fixedCents).toBe(150_000);
    expect(b.freeCents).toBe(400_000 - 40_000 - 150_000);
  });

  it("fixo já lançado neste ciclo não conta duas vezes", () => {
    const b = weeklyBudget({
      today: "2026-12-11",
      incomes: [salary({})],
      categories,
      expenses: [exp("2026-11-05", 150_000, "mor"), exp("2026-12-05", 160_000, "mor")],
    })!;
    expect(b.fixedCents).toBe(160_000);
  });

  it("gasto variável de semanas anteriores encolhe o limite; o desta semana não", () => {
    const base = { today: "2026-12-11", incomes: [salary({})], categories };
    const clean = weeklyBudget({ ...base, expenses: [] })!;
    const after = weeklyBudget({ ...base, expenses: [exp("2026-12-02", 50_000), exp("2026-12-10", 20_000, null)] })!;
    expect(after.weekLimitCents).toBe(Math.round(((360_000 - 50_000) * 7) / 25));
    expect(after.weekLimitCents).toBeLessThan(clean.weekLimitCents);
    expect(after.weekSpentCents).toBe(20_000);
    expect(after.variableSpentCents).toBe(70_000);
  });

  it("estourou o ciclo: limite zero, nunca negativo", () => {
    const b = weeklyBudget({
      today: "2026-12-11",
      incomes: [salary({})],
      categories,
      expenses: [exp("2026-12-02", 500_000)],
    })!;
    expect(b.weekLimitCents).toBe(0);
  });
});
