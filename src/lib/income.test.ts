import { describe, expect, it } from "vitest";
import { incomeForMonth } from "./income";
import type { Income } from "./types";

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

describe("incomeForMonth", () => {
  it("salário recorrente vale a partir do mês de início, sem fim", () => {
    const incomes = [salary({})];
    expect(incomeForMonth(incomes, "2026-05-01").totalCents).toBe(0);
    expect(incomeForMonth(incomes, "2026-06-01").totalCents).toBe(400_000);
    expect(incomeForMonth(incomes, "2027-03-01").totalCents).toBe(400_000);
  });

  it("troca de salário (changeSalary) não conta os dois no mesmo mês", () => {
    const incomes = [
      salary({ ended_on: "2026-11-30" }),
      salary({ amount_cents: 500_000, received_on: "2026-12-01" }),
    ];
    expect(incomeForMonth(incomes, "2026-11-01").totalCents).toBe(400_000);
    expect(incomeForMonth(incomes, "2026-12-01").totalCents).toBe(500_000);
  });

  it("salário encerrado no meio do mês ainda conta naquele mês", () => {
    const incomes = [salary({ ended_on: "2026-09-15" })];
    expect(incomeForMonth(incomes, "2026-09-01").totalCents).toBe(400_000);
    expect(incomeForMonth(incomes, "2026-10-01").totalCents).toBe(0);
  });

  it("entrada avulsa vale só no próprio mês", () => {
    const incomes = [salary({ recurring: false, received_on: "2026-12-09", amount_cents: 80_000 })];
    expect(incomeForMonth(incomes, "2026-11-01").totalCents).toBe(0);
    expect(incomeForMonth(incomes, "2026-12-01").totalCents).toBe(80_000);
    expect(incomeForMonth(incomes, "2027-01-01").totalCents).toBe(0);
  });

  it("sem renda cadastrada, total zero e lista vazia", () => {
    expect(incomeForMonth([], "2026-12-01")).toEqual({ totalCents: 0, items: [] });
  });
});
