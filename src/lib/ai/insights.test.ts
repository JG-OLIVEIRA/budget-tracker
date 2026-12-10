import { describe, expect, it } from "vitest";
import { allowedNumbers, numbersAreGrounded } from "./insights";

// RF5.2 / §10: um card só pode citar números que estão nos dados enviados à IA.
const data = JSON.stringify({ gasto: "R$ 1.234,56", media: "R$ 450,50", pct: 42, pedidos: 17 });
const allowed = allowedNumbers(data);

describe("numbersAreGrounded", () => {
  it("aceita números presentes nos dados, no formato pt-BR", () => {
    expect(numbersAreGrounded("Você gastou R$ 1.234,56, 42% acima da média de R$ 450,50.", allowed)).toBe(true);
  });

  it("aceita números pequenos de contexto (meses, frequência)", () => {
    expect(numbersAreGrounded("Nos últimos 3 meses, 2 vezes por semana.", allowed)).toBe(true);
  });

  it("rejeita número inventado", () => {
    expect(numbersAreGrounded("Economize R$ 999 por mês.", allowed)).toBe(false);
    expect(numbersAreGrounded("Foram 18 pedidos.", allowed)).toBe(false);
  });

  it("aceita valor arredondado para inteiro", () => {
    expect(numbersAreGrounded("Média de R$ 451.", allowed)).toBe(true);
    expect(numbersAreGrounded("Média de R$ 450.", allowed)).toBe(true);
  });

  it("tolera arredondamento de até 1%", () => {
    expect(numbersAreGrounded("Cerca de R$ 1.240", allowed)).toBe(true); // 0,4% de 1.234,56
    expect(numbersAreGrounded("Cerca de R$ 1.260", allowed)).toBe(false); // 2%
  });

  it("texto sem números é sempre aceito", () => {
    expect(numbersAreGrounded("Reveja suas assinaturas.", new Set())).toBe(true);
  });
});
