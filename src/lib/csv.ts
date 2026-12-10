/** Célula de CSV separado por ";" (Excel pt-BR), protegida contra injeção de fórmula. */
export function csvCell(value: unknown) {
  let s = String(value ?? "");
  // Começar com = + - @ (ou tab/CR) faz o Excel executar a célula como fórmula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
