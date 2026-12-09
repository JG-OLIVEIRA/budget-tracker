"use client";

import { todayISO } from "../format";
import type { GuestState } from "./store";

/** Baixa os dados do convidado (mesmo formato do export logado). */
export function downloadGuestData(state: GuestState, format: "csv" | "json") {
  const stamp = todayISO();
  if (format === "json") {
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), ...state }, null, 2)], {
      type: "application/json",
    });
    return save(blob, `budget-tracker-convidado-${stamp}.json`);
  }
  const catName = new Map(state.categories.map((c) => [c.id, c.name]));
  const header = ["data", "descricao", "valor", "categoria", "pagamento", "texto_original", "revisar"];
  const lines = [...state.expenses]
    .sort((a, b) => a.spent_on.localeCompare(b.spent_on))
    .map((e) =>
      [
        e.spent_on,
        e.description,
        (e.amount_cents / 100).toFixed(2).replace(".", ","),
        (e.category_id && catName.get(e.category_id)) ?? "",
        e.payment_method ?? "",
        e.raw_text,
        e.needs_review ? "sim" : "não",
      ]
        .map(csvCell)
        .join(";"),
    );
  const blob = new Blob([`﻿${header.join(";")}\r\n${lines.join("\r\n")}\r\n`], { type: "text/csv;charset=utf-8" });
  save(blob, `gastos-convidado-${stamp}.csv`);
}

function csvCell(value: unknown) {
  let s = String(value ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function save(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
