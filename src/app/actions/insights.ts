"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/auth";
import { actionFailure } from "@/lib/action-errors";
import { aiEnabled, describeAiError } from "@/lib/ai/client";
import { generateInsights, SIGNAL_MIN_SCORE } from "@/lib/ai/insights";
import { writeMonthlyReport, type ReportContent, type ReportFacts } from "@/lib/ai/report";
import { signalFingerprint, type Analysis } from "@/lib/attention";
import { loadMonthOverview } from "@/lib/data";
import { addMonths, monthLabel, monthOf, parseMonthParam, todayISO } from "@/lib/format";
import type { ActionResult, InsightFeedback } from "@/lib/types";

const DAY_MS = 86_400_000;
/**
 * Intervalo mínimo entre rodadas, garantido no banco (claim_insight_run): evita duas
 * chamadas à IA ao mesmo tempo (painel aberto em duas abas) e cliques repetidos no botão.
 */
const MIN_INTERVAL = { auto: "5 minutes", manual: "1 minute" } as const;

type RunMode = keyof typeof MIN_INTERVAL;
type RunResult = ActionResult<{ generated: boolean; reason?: "em cache" | "aguardando" | "em andamento" | "sem sinais" }>;

/**
 * Recalcula os sinais do mês e, se mudou algo relevante (ou passou 1 dia), pede
 * novos cards à IA (RF5.3). Chamado pelo painel ao abrir.
 */
export async function refreshInsights(monthParam: string): Promise<RunResult> {
  return runInsights(monthParam, "auto");
}

/** Botão "Atualizar sugestões": ignora o cache, respeitando o intervalo mínimo. */
export async function regenerateInsights(monthParam: string): Promise<RunResult> {
  return runInsights(monthParam, "manual");
}

async function runInsights(monthParam: string, mode: RunMode): Promise<RunResult> {
  const { supabase } = await requireUser();
  const month = parseMonthParam(monthParam);
  if (!month) return { ok: false, error: "Mês inválido." };
  const today = todayISO();
  const { analysis, income } = await loadMonthOverview(supabase, month, today);

  if (mode === "auto") {
    const skip = await cachedReason(supabase, month, analysis);
    if (skip) return { ok: true, data: { generated: false, reason: skip } };
  }

  const claim = await supabase.rpc("claim_insight_run", { p_month: month, p_min_interval: MIN_INTERVAL[mode] });
  if (claim.error) return actionFailure("claimInsightRun", claim.error, "Não foi possível atualizar as sugestões.");
  if (!claim.data) return { ok: true, data: { generated: false, reason: "em andamento" } };

  const relevant = analysis.signals.filter((s) => s.score >= SIGNAL_MIN_SCORE);
  const signalIds = await persistSignals(supabase, month, relevant);
  if (!signalIds.ok) return signalIds;

  if (!aiEnabled()) {
    refresh();
    return { ok: false, error: "Defina ANTHROPIC_API_KEY para gerar sugestões." };
  }
  if (!relevant.length) {
    const cleared = await replaceOpenInsights(supabase, month, []);
    refresh();
    return cleared.ok ? { ok: true, data: { generated: false, reason: "sem sinais" } } : cleared;
  }

  const { data: feedback } = await supabase
    .from("insights")
    .select("title, feedback, dismissed")
    .or("feedback.not.is.null,dismissed.eq.true")
    .gte("created_at", new Date(Date.now() - 90 * DAY_MS).toISOString())
    .order("created_at", { ascending: false })
    .limit(20);

  let cards: Awaited<ReturnType<typeof generateInsights>>;
  try {
    cards = await generateInsights({
      analysis,
      incomeCents: income.totalCents,
      pastFeedback: (feedback ?? []).map((f) => ({
        title: f.title,
        feedback:
          f.feedback === "useful" ? "útil" : f.feedback === "resolved" ? "já resolvi" : f.dismissed ? "dispensado/não útil" : "não útil",
      })),
    });
  } catch (e) {
    console.error("Geração de sugestões falhou:", describeAiError(e));
    return { ok: false, error: "A IA não conseguiu gerar sugestões agora. Tente de novo mais tarde." };
  }

  // generateInsights numera os sinais na mesma ordem de `relevant`, então o índice serve aqui.
  const saved = await replaceOpenInsights(
    supabase,
    month,
    cards.map((c) => ({
      category_id: c.categoryId,
      title: c.title,
      body: c.body,
      estimated_saving_cents: c.estimatedSavingCents,
      signal_ids: c.signalIndexes.map((i) => signalIds.data[i]).filter((x): x is string => Boolean(x)),
    })),
  );
  if (!saved.ok) return saved;
  refresh();
  return { ok: true, data: { generated: true } };
}

/** Motivo para não rodar agora (painel aberto sem mudança relevante), ou null se deve rodar. */
async function cachedReason(db: Db, month: string, analysis: Analysis): Promise<"em cache" | "aguardando" | null> {
  const { data: oldSignals } = await db
    .from("attention_signals")
    .select("type, category_id, score, created_at")
    .eq("month", month);
  const changed =
    signalFingerprint(analysis.signals) !==
    signalFingerprint(
      (oldSignals ?? []).map((s) => ({ type: s.type, categoryId: s.category_id, score: s.score, summary: "", payload: {} })),
    );

  const { data: last } = await db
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

  if (!changed && !stale) return "em cache";
  // Mudança relevante gera no máximo uma rodada por hora, para não gastar a cada gasto lançado.
  if (changed && !stale && age < DAY_MS / 24) return "aguardando";
  return null;
}

/** Troca os sinais do mês numa transação; devolve os ids na mesma ordem de `signals`. */
async function persistSignals(
  db: Db,
  month: string,
  signals: Analysis["signals"],
): Promise<ActionResult<string[]>> {
  const { data, error } = await db.rpc("replace_month_signals", {
    p_month: month,
    p_signals: signals.map((s) => ({
      category_id: s.categoryId,
      type: s.type,
      score: s.score,
      payload: { ...s.payload, summary: s.summary },
    })),
  });
  if (error) return actionFailure("persistSignals", error, "Não foi possível salvar a análise do mês.");
  const ids: string[] = [];
  for (const row of (data ?? []) as { signal_ord: number; signal_id: string }[]) ids[row.signal_ord - 1] = row.signal_id;
  return { ok: true, data: ids };
}

type CardRow = {
  category_id: string | null;
  title: string;
  body: string;
  estimated_saving_cents: number | null;
  signal_ids: string[];
};

/** Cards sem feedback são substituídos; os com feedback ficam como memória do que já foi dito. */
async function replaceOpenInsights(db: Db, month: string, cards: CardRow[]): Promise<ActionResult> {
  const { error } = await db.rpc("replace_open_insights", { p_month: month, p_cards: cards });
  if (error) return actionFailure("replaceOpenInsights", error, "Não foi possível salvar as sugestões.");
  return { ok: true };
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
  if (error) return actionFailure("insightFeedback", error, "Não foi possível registrar sua resposta.");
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
    highlights: analysis.signals.filter((s) => s.score >= SIGNAL_MIN_SCORE).slice(0, 5).map((s) => s.summary),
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
  if (error) return actionFailure("generateReport", error, "Não foi possível salvar o resumo do mês.");
  refresh();
  return ai || !aiEnabled()
    ? { ok: true }
    : { ok: false, error: "Números salvos, mas a IA não escreveu o texto agora. Tente gerar de novo." };
}
