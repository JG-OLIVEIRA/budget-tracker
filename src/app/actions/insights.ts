"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/auth";
import { aiEnabled, describeAiError } from "@/lib/ai/client";
import { generateInsights } from "@/lib/ai/insights";
import { writeMonthlyReport, type ReportContent, type ReportFacts } from "@/lib/ai/report";
import { signalFingerprint, type Analysis } from "@/lib/attention";
import { loadMonthOverview } from "@/lib/data";
import { addMonths, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import type { ActionResult, InsightFeedback } from "@/lib/types";

const DAY_MS = 86_400_000;

/**
 * Recalcula os sinais do mês e, se mudou algo relevante (ou passou 1 dia), pede
 * novos cards à IA (RF5.3). Chamado pelo painel ao abrir e pelo botão "atualizar".
 */
export async function refreshInsights(
  monthParam: string,
  force = false,
): Promise<ActionResult<{ generated: boolean; reason?: string }>> {
  const { supabase } = await requireUser();
  const month = parseMonthParam(monthParam);
  if (!month) return { ok: false, error: "Mês inválido." };
  const today = todayISO();
  const { analysis, income } = await loadMonthOverview(supabase, month, today);

  const { data: oldSignals } = await supabase
    .from("attention_signals")
    .select("type, category_id, score, created_at")
    .eq("month", month);
  const changed =
    signalFingerprint(analysis.signals) !==
    signalFingerprint(
      (oldSignals ?? []).map((s) => ({ type: s.type, categoryId: s.category_id, score: s.score, summary: "", payload: {} })),
    );

  const { data: last } = await supabase
    .from("insights")
    .select("created_at")
    .eq("month", month)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  // Última rodada = cards gerados ou sinais gravados (também quando a IA falhou ou
  // não sugeriu nada), para não chamar a IA de novo a cada abertura do painel.
  const lastRun = Math.max(
    last ? Date.parse(last.created_at) : 0,
    ...(oldSignals ?? []).map((s) => Date.parse(s.created_at)),
  );
  const age = lastRun ? Date.now() - lastRun : Infinity;
  const stale = analysis.isCurrentMonth ? age > DAY_MS : !lastRun;

  if (!force && !changed && !stale) return { ok: true, data: { generated: false, reason: "em cache" } };
  // Mudança relevante gera no máximo uma rodada por hora, para não gastar a cada gasto lançado.
  if (!force && changed && !stale && age < DAY_MS / 24) {
    return { ok: true, data: { generated: false, reason: "aguardando" } };
  }

  const signalIds = await persistSignals(supabase, month, analysis);

  if (!aiEnabled()) {
    refresh();
    return { ok: false, error: "Defina ANTHROPIC_API_KEY para gerar sugestões." };
  }
  if (!analysis.signals.some((s) => s.score >= 15)) {
    await clearOpenInsights(supabase, month);
    refresh();
    return { ok: true, data: { generated: false, reason: "sem sinais" } };
  }

  const { data: feedback } = await supabase
    .from("insights")
    .select("title, feedback, dismissed")
    .or("feedback.not.is.null,dismissed.eq.true")
    .gte("created_at", new Date(Date.now() - 90 * DAY_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(20);

  try {
    const cards = await generateInsights({
      analysis,
      incomeCents: income.totalCents,
      pastFeedback: (feedback ?? []).map((f) => ({
        title: f.title,
        feedback:
          f.feedback === "useful" ? "útil" : f.feedback === "resolved" ? "já resolvi" : f.dismissed ? "dispensado/não útil" : "não útil",
      })),
    });
    await clearOpenInsights(supabase, month);
    if (cards.length) {
      const relevant = analysis.signals.filter((s) => s.score >= 15).slice(0, 12);
      const { error } = await supabase.from("insights").insert(
        cards.map((c) => ({
          month,
          category_id: c.categoryId,
          title: c.title,
          body: c.body,
          estimated_saving_cents: c.estimatedSavingCents,
          signal_ids: c.signalIndexes
            .map((i) => signalIds.get(relevant[i]))
            .filter((x): x is string => Boolean(x)),
        })),
      );
      if (error) return { ok: false, error: error.message };
    }
    refresh();
    return { ok: true, data: { generated: true } };
  } catch (e) {
    console.error("Geração de sugestões falhou:", describeAiError(e));
    return { ok: false, error: "A IA não conseguiu gerar sugestões agora. Tente de novo mais tarde." };
  }
}

async function persistSignals(db: Db, month: string, analysis: Analysis) {
  await db.from("attention_signals").delete().eq("month", month);
  const rows = analysis.signals.filter((s) => s.score >= 15);
  const ids = new Map<(typeof rows)[number], string>();
  if (!rows.length) return ids;
  const { data } = await db
    .from("attention_signals")
    .insert(
      rows.map((s) => ({
        month,
        category_id: s.categoryId,
        type: s.type,
        score: s.score,
        payload: { ...s.payload, summary: s.summary },
      })),
    )
    .select("id");
  (data ?? []).forEach((row, i) => ids.set(rows[i], row.id));
  return ids;
}

/** Cards sem feedback são substituídos; os com feedback ficam como memória do que já foi dito. */
async function clearOpenInsights(db: Db, month: string) {
  await db.from("insights").delete().eq("month", month).is("feedback", null).eq("dismissed", false);
}

export async function insightFeedback(id: string, feedback: InsightFeedback): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!z.uuid().safeParse(id).success || !["useful", "not_useful", "resolved"].includes(feedback)) {
    return { ok: false, error: "Dados inválidos." };
  }
  // 👎 e "já resolvi" tiram o card da tela (RF5.4).
  const { error } = await supabase
    .from("insights")
    .update({ feedback, dismissed: feedback !== "useful" })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

/** Fechamento do mês (RF5.5): números em código, texto pela IA. Fica salvo. */
export async function generateReport(monthParam: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const month = parseMonthParam(monthParam);
  if (!month) return { ok: false, error: "Mês inválido." };
  const today = todayISO();
  if (month > monthOf(today)) return { ok: false, error: "Esse mês ainda não começou." };

  const { analysis, income, expenses } = await loadMonthOverview(supabase, month, today);
  if (!analysis.totalCents) return { ok: false, error: "Não há gastos nesse mês." };

  const prevMonths = [1, 2, 3].map((n) => addMonths(month, -n));
  const totalsFor = (m: string) => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      if (monthOf(e.spent_on) !== m || !e.category_id) continue;
      map.set(e.category_id, (map.get(e.category_id) ?? 0) + e.amount_cents);
    }
    return map;
  };
  const now = totalsFor(month);
  const before = prevMonths.map(totalsFor);
  const monthsWithData = prevMonths.filter((m) => expenses.some((e) => monthOf(e.spent_on) === m)).length;

  const changes = analysis.categories.map((c) => {
    const prevVals = before.slice(0, Math.max(1, monthsWithData)).map((b) => b.get(c.categoryId) ?? 0);
    const from = Math.round(prevVals.reduce((a, b) => a + b, 0) / prevVals.length);
    const to = now.get(c.categoryId) ?? 0;
    return { category: c.name, fromCents: from, toCents: to, pct: from > 0 ? Math.round(((to - from) / from) * 100) : null };
  });
  const previous = prevMonths
    .slice(0, Math.max(1, monthsWithData))
    .map((m) => ({
      monthLabel: monthLabel(m),
      totalCents: expenses.filter((e) => monthOf(e.spent_on) === m).reduce((s, e) => s + e.amount_cents, 0),
    }));

  const facts: ReportFacts = {
    month,
    monthLabel: monthLabel(month),
    totalCents: analysis.totalCents,
    incomeCents: income.totalCents,
    previous,
    meanPreviousCents: monthsWithData
      ? Math.round(previous.reduce((s, p) => s + p.totalCents, 0) / previous.length)
      : null,
    rose: monthsWithData
      ? changes.filter((c) => c.toCents - c.fromCents >= 2_000).sort((a, b) => b.toCents - b.fromCents - (a.toCents - a.fromCents)).slice(0, 4)
      : [],
    fell: monthsWithData
      ? changes.filter((c) => c.fromCents - c.toCents >= 2_000).sort((a, b) => a.toCents - a.fromCents - (b.toCents - b.fromCents)).slice(0, 4)
      : [],
    topCategories: analysis.categories.slice(0, 5).map((c) => ({
      category: c.name,
      totalCents: c.actualCents,
      share: Math.round((c.actualCents / analysis.totalCents) * 100) / 100,
    })),
    highlights: analysis.signals.filter((s) => s.score >= 15).slice(0, 5).map((s) => s.summary),
  };

  let ai: ReportContent["ai"] = null;
  if (aiEnabled()) {
    try {
      ai = await writeMonthlyReport(facts);
    } catch (e) {
      console.error("Resumo mensal pela IA falhou:", describeAiError(e));
    }
  }

  const content: ReportContent = { facts, ai, generatedAt: new Date().toISOString() };
  const { error } = await supabase.from("monthly_reports").upsert({ month, content }, { onConflict: "user_id,month" });
  if (error) return { ok: false, error: error.message };
  refresh();
  return ai || !aiEnabled()
    ? { ok: true }
    : { ok: false, error: "Números salvos, mas a IA não escreveu o texto agora. Tente gerar de novo." };
}
