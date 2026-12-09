import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { todayISO } from "@/lib/format";

/** Exporta todos os dados do usuário (RF7): ?formato=csv (gastos) ou ?formato=json (tudo). */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return NextResponse.json({ error: "não autenticado" }, { status: 401 });

  const format = request.nextUrl.searchParams.get("formato") === "json" ? "json" : "csv";
  const stamp = todayISO();

  const [expenses, categories] = await Promise.all([
    supabase.from("expenses").select("*").order("spent_on", { ascending: true }).limit(100_000),
    supabase.from("categories").select("*").order("name"),
  ]);
  if (expenses.error || categories.error) {
    return NextResponse.json({ error: expenses.error?.message ?? categories.error?.message }, { status: 500 });
  }

  if (format === "json") {
    const tables = ["incomes", "category_corrections", "merchant_rules", "category_proposals", "insights", "monthly_reports"] as const;
    const rest = await Promise.all(tables.map((t) => supabase.from(t).select("*").limit(100_000)));
    const payload: Record<string, unknown> = {
      exported_at: new Date().toISOString(),
      categories: categories.data,
      expenses: expenses.data,
    };
    tables.forEach((t, i) => (payload[t] = rest[i].data ?? []));
    return new NextResponse(JSON.stringify(payload, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": `attachment; filename="budget-tracker-${stamp}.json"`,
        "cache-control": "no-store",
      },
    });
  }

  const catName = new Map(categories.data.map((c) => [c.id, c.name]));
  const header = ["data", "descricao", "valor", "categoria", "estabelecimento", "pagamento", "texto_original", "confianca_ia", "revisar"];
  const lines = expenses.data.map((e) =>
    [
      e.spent_on,
      e.description,
      (e.amount_cents / 100).toFixed(2).replace(".", ","),
      catName.get(e.category_id) ?? "",
      e.merchant ?? "",
      e.payment_method ?? "",
      e.raw_text,
      e.ai_confidence ?? "",
      e.needs_review ? "sim" : "não",
    ]
      .map(csvCell)
      .join(";"),
  );
  // BOM + ";" para o Excel em pt-BR abrir com acentos e colunas certas.
  const csv = `﻿${header.join(";")}\r\n${lines.join("\r\n")}\r\n`;
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="gastos-${stamp}.csv"`,
      "cache-control": "no-store",
    },
  });
}

function csvCell(value: unknown) {
  let s = String(value ?? "");
  // Evita injeção de fórmula ao abrir no Excel.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
