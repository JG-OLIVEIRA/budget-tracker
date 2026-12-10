import { describe, expect, it } from "vitest";
import { parseAmountToCents } from "./format";

describe("parseAmountToCents", () => {
  it.each([
    ["58,40", 5840],
    ["1.234,56", 123456],
    ["R$ 23,90", 2390],
    ["r$23,90", 2390],
    ["23.90", 2390],
    ["312", 31200],
    ["1,5", 150],
    ["1.234", 123400], // ponto sem 1-2 casas decimais = milhar
    ["1.234.567", 123456700],
    ["1,234.56", 123456], // formato en-US: o último separador é o decimal
    ["0,01", 1],
  ])("lê %s como %i centavos", (input, cents) => {
    expect(parseAmountToCents(input)).toBe(cents);
  });

  it.each(["", "   ", "0", "0,00", "-5", "R$ -5", "abc", "12abc", ",50", "NaN", "Infinity"])(
    "rejeita %j",
    (input) => {
      expect(parseAmountToCents(input)).toBeNull();
    },
  );

  it("arredonda para o centavo mais próximo, sem erro de ponto flutuante", () => {
    expect(parseAmountToCents("0,1")).toBe(10);
    expect(parseAmountToCents("19,99")).toBe(1999);
    expect(parseAmountToCents("1.005")).toBe(100500);
  });
});
