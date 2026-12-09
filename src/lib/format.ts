/** Dinheiro e datas em pt-BR. Datas trafegam como "YYYY-MM-DD"; meses como "YYYY-MM-01". */

export const TZ = "America/Sao_Paulo";

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const brlCompact = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 0,
});

export function formatBRL(cents: number, opts?: { compact?: boolean }) {
  return (opts?.compact ? brlCompact : brl).format(cents / 100);
}

/**
 * Converte texto em centavos: "58,40", "1.234,56", "R$ 23,90", "23.90", "312".
 * Retorna null se não for um valor positivo.
 */
export function parseAmountToCents(input: string): number | null {
  let s = input.replace(/r\$\s*/i, "").replace(/\s/g, "").trim();
  if (!/^\d[\d.,]*$/.test(s)) return null;
  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma > -1 && lastDot > -1) {
    // O separador que vem por último é o decimal.
    s = lastComma > lastDot ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastComma > -1) {
    s = /,\d{1,2}$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  } else if (lastDot > -1 && !/\.\d{1,2}$/.test(s)) {
    s = s.replace(/\./g, ""); // "1.234" = mil duzentos e trinta e quatro
  }
  const value = Number(s);
  if (!Number.isFinite(value) || value <= 0) return null;
  return Math.round(value * 100);
}

/** "12,50" para preencher campos de valor. */
export function centsToInput(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Data de hoje no fuso de São Paulo. Chame só depois de ler dados da requisição. */
export function todayISO(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(now);
}

export function isISODate(s: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(iso: string, days: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function monthOf(iso: string) {
  return `${iso.slice(0, 7)}-01`;
}

export function addMonths(month: string, n: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return d.toISOString().slice(0, 10);
}

export function daysInMonth(month: string) {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Último dia do mês, "YYYY-MM-DD". */
export function monthEnd(month: string) {
  return `${month.slice(0, 8)}${String(daysInMonth(month)).padStart(2, "0")}`;
}

/** Aceita "2026-12" ou "2026-12-01" vindo da URL. */
export function parseMonthParam(value: string | string[] | undefined): string | null {
  const v = Array.isArray(value) ? value[0] : value;
  if (!v || !/^\d{4}-\d{2}(-01)?$/.test(v)) return null;
  const month = `${v.slice(0, 7)}-01`;
  return isISODate(month) ? month : null;
}

export function monthLabel(month: string, opts?: { short?: boolean }) {
  const d = new Date(`${month}T12:00:00Z`);
  if (opts?.short) {
    // "Jul/26": cabe embaixo de uma barra estreita do gráfico.
    const mon = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" }).format(d).replace(".", "");
    return `${mon.charAt(0).toUpperCase()}${mon.slice(1)}/${month.slice(2, 4)}`;
  }
  const label = new Intl.DateTimeFormat("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/** "08/12" para citar dias dentro de frases. */
export function shortDate(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function dateLabel(iso: string, today?: string) {
  if (today) {
    if (iso === today) return "hoje";
    if (iso === addDays(today, -1)) return "ontem";
  }
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    weekday: "short",
    timeZone: "UTC",
  }).format(d);
}

export function percent(ratio: number) {
  return `${Math.round(ratio * 100)}%`;
}
