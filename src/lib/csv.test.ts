import { describe, expect, it } from "vitest";
import { csvCell } from "./csv";

describe("csvCell", () => {
  it.each(["=SUM(A1:A9)", "+5", "-2+3", "@cmd", "\tx", "\rx"])("neutraliza fórmula em %j", (v) => {
    expect(csvCell(v).replace(/^"/, "").startsWith("'")).toBe(true);
  });

  it("põe entre aspas o que tem ; aspas ou quebra de linha, dobrando as aspas", () => {
    expect(csvCell("a;b")).toBe('"a;b"');
    expect(csvCell('pão "francês"')).toBe('"pão ""francês"""');
    expect(csvCell("linha1\nlinha2")).toBe('"linha1\nlinha2"');
  });

  it("deixa texto comum intacto", () => {
    expect(csvCell("Padaria 18,50")).toBe("Padaria 18,50");
  });

  it("null e undefined viram célula vazia", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
});
