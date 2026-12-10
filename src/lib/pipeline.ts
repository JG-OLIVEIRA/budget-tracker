import "server-only";
import type { Db } from "./auth";
import { aiEnabled, describeAiError } from "./ai/client";
import { categorizeWithAi } from "./ai/categorize";
import { merchantKeyFor, normalizeMerchant, parseLocal } from "./parse-local";
import { addDays } from "./format";
import { CATEGORY_COLUMNS, type Category } from "./types";

/** Abaixo disso o gasto vai para a fila de revisão (RF2.3). */
export const REVIEW_THRESHOLD = 0.6;

export type Draft = {
  rawText: string;
  description: string;
  amountCents: number | null;
  spentOn: string;
  merchant: string | null;
  merchantNormalized: string | null;
  categoryId: string | null;
  confidence: number | null;
  reason: string | null;
  needsReview: boolean;
  source: "rule" | "ai" | "fallback";
  ruleId: string | null;
  proposedCategory: string | null;
};

type PipelineCategory = Category & { is_fallback: boolean };

export async function activeCategories(db: Db): Promise<PipelineCategory[]> {
  const { data, error } = await db
    .from("categories")
    .select(`${CATEGORY_COLUMNS}, is_fallback`)
    .eq("archived", false)
    .order("name");
  if (error) throw new Error(`categorias: ${error.message}`);
  return data as PipelineCategory[];
}

/** A categoria de reserva ("Outros" por padrão) é marcada no banco e pode ter sido renomeada. */
export function fallbackCategory(categories: PipelineCategory[]) {
  return categories.find((c) => c.is_fallback) ?? null;
}

async function findRule(db: Db, keys: string[], categories: Category[]) {
  if (!keys.length) return null;
  const { data } = await db
    .from("merchant_rules")
    .select("id, merchant_normalized, category_id")
    .in("merchant_normalized", keys);
  const active = new Set(categories.map((c) => c.id));
  // A chave mais longa é a mais específica ("smart fit" vence "smart").
  return (
    (data ?? [])
      .filter((r) => active.has(r.category_id))
      .sort((a, b) => b.merchant_normalized.length - a.merchant_normalized.length)[0] ?? null
  );
}

/** Pipeline do PRD §7: regra por estabelecimento → Claude com few-shot → plano B "Outros / revisar". */
export async function analyzeText(db: Db, rawText: string, today: string): Promise<Draft> {
  const local = parseLocal(rawText, today);
  const categories = await activeCategories(db);
  const byId = new Map(categories.map((c) => [c.id, c]));
  const outros = fallbackCategory(categories);

  const rule = await findRule(db, local.merchantKeys, categories);
  if (rule) {
    return {
      rawText,
      description: capitalize(local.description),
      amountCents: local.amountCents,
      spentOn: local.spentOn,
      merchant: capitalize(rule.merchant_normalized),
      merchantNormalized: rule.merchant_normalized,
      categoryId: rule.category_id,
      confidence: 1,
      reason: `Regra aprendida: ${rule.merchant_normalized} → ${byId.get(rule.category_id)?.name}`,
      needsReview: false,
      source: "rule",
      ruleId: rule.id,
      proposedCategory: null,
    };
  }

  if (aiEnabled() && categories.length) {
    try {
      const { data: fewShots } = await db.rpc("similar_corrections", { p_text: rawText, p_limit: 5 });
      const ai = await categorizeWithAi({
        rawText,
        today,
        categories: categories.map((c) => c.name),
        fallbackName: outros?.name ?? null,
        fewShots: (fewShots ?? []) as { raw_text: string; category_name: string }[],
      });
      const merchantNormalized = normalizeMerchant(ai.merchant) ?? merchantKeyFor(local.merchantKeys);

      // A IA pode reconhecer um estabelecimento que já tem regra com outro nome no texto.
      const aiRule = merchantNormalized ? await findRule(db, [merchantNormalized], categories) : null;
      const category = categories.find((c) => c.name === ai.category) ?? outros;
      // Datas no futuro ou muito antigas são erro de leitura: fica a leitura local.
      const spentOn =
        ai.spentOn && ai.spentOn <= today && ai.spentOn >= addDays(today, -400) ? ai.spentOn : local.spentOn;

      return {
        rawText,
        description: ai.description,
        amountCents: ai.amountCents ?? local.amountCents,
        spentOn,
        merchant: ai.merchant,
        merchantNormalized,
        categoryId: aiRule?.category_id ?? category?.id ?? null,
        confidence: aiRule ? 1 : ai.confidence,
        reason: aiRule
          ? `Regra aprendida: ${aiRule.merchant_normalized} → ${byId.get(aiRule.category_id)?.name}`
          : ai.reason,
        needsReview: !aiRule && (ai.confidence < REVIEW_THRESHOLD || Boolean(ai.newCategory)),
        source: aiRule ? "rule" : "ai",
        ruleId: aiRule?.id ?? null,
        proposedCategory: aiRule ? null : ai.newCategory,
      };
    } catch (error) {
      console.error("Categorização por IA falhou:", describeAiError(error));
    }
  }

  return {
    rawText,
    description: capitalize(local.description),
    amountCents: local.amountCents,
    spentOn: local.spentOn,
    merchant: null,
    merchantNormalized: merchantKeyFor(local.merchantKeys),
    categoryId: outros?.id ?? null,
    confidence: null,
    reason: aiEnabled() ? "IA indisponível no momento; revise a categoria." : "IA desativada (sem ANTHROPIC_API_KEY).",
    needsReview: true,
    source: "fallback",
    ruleId: null,
    proposedCategory: null,
  };
}

/**
 * Registra uma correção de categoria (RF3.1) e cria a regra do estabelecimento
 * depois de 2 correções consistentes (RF3.2). Retorna uma mensagem quando a regra nasce.
 */
export async function recordCorrection(
  db: Db,
  input: {
    expenseId: string | null;
    rawText: string;
    merchantNormalized: string | null;
    fromCategoryId: string | null;
    toCategoryId: string;
  },
): Promise<string | null> {
  if (input.fromCategoryId === input.toCategoryId) return null;

  const { error } = await db.from("category_corrections").insert({
    expense_id: input.expenseId,
    raw_text: input.rawText,
    merchant_normalized: input.merchantNormalized,
    from_category_id: input.fromCategoryId,
    to_category_id: input.toCategoryId,
  });
  if (error) throw new Error(`correção: ${error.message}`);

  const merchant = input.merchantNormalized;
  if (!merchant) return null;

  const { data: existing } = await db
    .from("merchant_rules")
    .select("id, category_id, source")
    .eq("merchant_normalized", merchant)
    .maybeSingle();

  if (existing?.category_id === input.toCategoryId) return null;
  // Uma regra aprendida que acabou de errar deixa de valer; a manual só o usuário muda.
  if (existing?.source === "learned") {
    await db.from("merchant_rules").delete().eq("id", existing.id);
  }
  if (existing?.source === "manual") return null;

  const { data: recent } = await db
    .from("category_corrections")
    .select("to_category_id")
    .eq("merchant_normalized", merchant)
    .order("created_at", { ascending: false })
    .limit(2);

  const consistent = recent?.length === 2 && recent.every((r) => r.to_category_id === input.toCategoryId);
  if (!consistent) return null;

  const { error: ruleError } = await db.from("merchant_rules").insert({
    merchant_normalized: merchant,
    category_id: input.toCategoryId,
    source: "learned",
  });
  if (ruleError) return null;

  const { data: cat } = await db.from("categories").select("name").eq("id", input.toCategoryId).single();
  return `Daqui pra frente, “${capitalize(merchant)}” vai direto para ${cat?.name ?? "essa categoria"}.`;
}

/**
 * Mesma coisa que recordCorrection, mas para quando o gasto já foi salvo: uma falha
 * ao aprender não pode virar erro na tela (o usuário tentaria de novo e duplicaria).
 */
export async function recordCorrectionSafely(
  db: Db,
  input: Parameters<typeof recordCorrection>[1],
): Promise<string | null> {
  try {
    return await recordCorrection(db, input);
  } catch (error) {
    console.error("[recordCorrection]", error instanceof Error ? error.message : error);
    return null;
  }
}

export async function bumpRuleHits(db: Db, ruleId: string) {
  const { error } = await db.rpc("bump_rule_hits", { p_rule_id: ruleId });
  if (error) console.error("[bumpRuleHits]", error.code, error.message);
}

function capitalize(s: string) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
