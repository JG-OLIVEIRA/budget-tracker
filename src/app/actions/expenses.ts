"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/auth";
import { isISODate, parseAmountToCents, todayISO } from "@/lib/format";
import { normalizeMerchant } from "@/lib/parse-local";
import { actionFailure, PG } from "@/lib/action-errors";
import { analyzeText, bumpRuleHits, recordCorrectionSafely, REVIEW_THRESHOLD, type Draft } from "@/lib/pipeline";
import type { ActionResult } from "@/lib/types";

const uuid = z.uuid();
const MAX_CENTS = 100_000_000; // R$ 1 milhão por lançamento
const SAVE_FAILED = "Não foi possível salvar o gasto. Tente de novo.";

/** Uma proposta por gasto (índice único no banco): se já houver uma pendente, mantém a existente. */
async function proposeCategory(db: Db, expenseId: string, proposedName: string) {
  const { error } = await db.from("category_proposals").insert({ expense_id: expenseId, proposed_name: proposedName });
  if (error && error.code !== PG.uniqueViolation) console.error("[proposeCategory]", error.code, error.message);
}

/** Uma proposta de categoria nova perde o sentido quando o usuário escolhe a categoria. */
async function dropPendingProposals(db: Db, expenseId: string) {
  const { error } = await db
    .from("category_proposals")
    .update({ status: "rejected", resolved_at: new Date().toISOString() })
    .eq("expense_id", expenseId)
    .eq("status", "pending");
  if (error) console.error("[dropPendingProposals]", error.code, error.message);
}

/** Passo 1 do lançamento: lê o texto e sugere categoria, sem salvar (RF1.2). */
export async function previewExpense(rawText: string): Promise<ActionResult<Draft>> {
  const { supabase } = await requireUser();
  const text = String(rawText ?? "").trim().slice(0, 300);
  if (!text) return { ok: false, error: "Escreva o gasto, por exemplo: padaria 18,50" };
  try {
    const draft = await analyzeText(supabase, text, todayISO());
    return { ok: true, data: draft };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Não foi possível ler o gasto." };
  }
}

const SaveInput = z.object({
  rawText: z.string().trim().min(1).max(300),
  description: z.string().trim().min(1, "Informe a descrição.").max(200),
  amount: z.string(),
  spentOn: z.string().refine(isISODate, "Data inválida."),
  categoryId: uuid.nullable(),
  paymentMethod: z.string().trim().max(30).nullable().optional(),
  // O que a IA/regra sugeriu, para saber se o usuário corrigiu.
  suggestedCategoryId: uuid.nullable(),
  merchant: z.string().trim().max(80).nullable(),
  merchantNormalized: z.string().max(60).nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  reason: z.string().max(200).nullable(),
  needsReview: z.boolean(),
  ruleId: uuid.nullable(),
  proposedCategory: z.string().trim().max(60).nullable(),
});
export type SaveExpenseInput = z.input<typeof SaveInput>;

/** Passo 2: salva a prévia (com as edições do usuário). */
export async function saveExpense(input: SaveExpenseInput): Promise<ActionResult<{ message: string | null }>> {
  const { supabase } = await requireUser();
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;

  const amountCents = parseAmountToCents(v.amount);
  if (!amountCents || amountCents > MAX_CENTS) return { ok: false, error: "Informe um valor válido, ex.: 18,50" };
  if (v.spentOn > todayISO()) return { ok: false, error: "A data não pode estar no futuro." };

  const userChose = v.categoryId !== v.suggestedCategoryId;
  const { data: expense, error } = await supabase
    .from("expenses")
    .insert({
      raw_text: v.rawText,
      description: v.description,
      merchant: v.merchant,
      merchant_normalized: v.merchantNormalized ?? normalizeMerchant(v.merchant),
      amount_cents: amountCents,
      spent_on: v.spentOn,
      category_id: v.categoryId,
      payment_method: v.paymentMethod || null,
      ai_confidence: userChose ? 1 : v.confidence,
      ai_reason: userChose ? "Categoria escolhida por você" : v.reason,
      // Escolha manual dispensa revisão; proposta de categoria nova fica na fila.
      needs_review: userChose ? false : v.needsReview || !v.categoryId,
    })
    .select("id")
    .single();
  if (error?.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
  if (error) return actionFailure("saveExpense", error, SAVE_FAILED);

  // Daqui em diante o gasto já está salvo: nada abaixo pode devolver erro.
  let message: string | null = null;
  if (userChose && v.categoryId) {
    message = await recordCorrectionSafely(supabase, {
      expenseId: expense.id,
      rawText: v.rawText,
      merchantNormalized: v.merchantNormalized,
      fromCategoryId: v.suggestedCategoryId,
      toCategoryId: v.categoryId,
    });
  } else {
    if (v.proposedCategory) await proposeCategory(supabase, expense.id, v.proposedCategory);
    if (v.ruleId) await bumpRuleHits(supabase, v.ruleId);
  }

  refresh();
  return { ok: true, data: { message } };
}

const ManualInput = z.object({
  description: z.string().trim().min(1, "Informe a descrição.").max(200),
  amount: z.string(),
  spentOn: z.string().refine(isISODate, "Data inválida."),
  categoryId: z.union([uuid, z.literal("")]),
  paymentMethod: z.string().trim().max(30),
});

/** Formulário estruturado (RF1.3). Sem categoria escolhida, passa pelo mesmo pipeline. */
export async function createExpenseManual(
  _prev: ActionResult<{ message: string | null }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string | null }>> {
  const { supabase } = await requireUser();
  const parsed = ManualInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;

  const amountCents = parseAmountToCents(v.amount);
  if (!amountCents || amountCents > MAX_CENTS) return { ok: false, error: "Informe um valor válido, ex.: 18,50" };
  if (v.spentOn > todayISO()) return { ok: false, error: "A data não pode estar no futuro." };

  if (v.categoryId) {
    const { error } = await supabase.from("expenses").insert({
      raw_text: v.description,
      description: v.description,
      merchant_normalized: normalizeMerchant(v.description.split(/\s+/)[0]),
      amount_cents: amountCents,
      spent_on: v.spentOn,
      category_id: v.categoryId,
      payment_method: v.paymentMethod || null,
      ai_confidence: 1,
      ai_reason: "Categoria escolhida por você",
    });
    if (error?.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
    if (error) return actionFailure("createExpenseManual", error, SAVE_FAILED);
    refresh();
    return { ok: true, data: { message: null } };
  }

  const draft = await analyzeText(supabase, v.description, todayISO());
  return saveExpense({
    rawText: v.description,
    description: v.description,
    amount: String(amountCents / 100).replace(".", ","),
    spentOn: v.spentOn,
    categoryId: draft.categoryId,
    paymentMethod: v.paymentMethod || null,
    suggestedCategoryId: draft.categoryId,
    merchant: draft.merchant,
    merchantNormalized: draft.merchantNormalized,
    confidence: draft.confidence,
    reason: draft.reason,
    needsReview: draft.needsReview,
    ruleId: draft.ruleId,
    proposedCategory: draft.proposedCategory,
  });
}

const UpdateInput = z.object({
  id: uuid,
  description: z.string().trim().min(1, "Informe a descrição.").max(200),
  amount: z.string(),
  spentOn: z.string().refine(isISODate, "Data inválida."),
  categoryId: uuid,
  paymentMethod: z.string().trim().max(30).optional().default(""),
});

/** Edição completa (RF1.4). Trocar a categoria conta como correção. */
export async function updateExpense(
  _prev: ActionResult<{ message: string | null }> | null,
  formData: FormData,
): Promise<ActionResult<{ message: string | null }>> {
  const { supabase } = await requireUser();
  const parsed = UpdateInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const amountCents = parseAmountToCents(v.amount);
  if (!amountCents || amountCents > MAX_CENTS) return { ok: false, error: "Informe um valor válido, ex.: 18,50" };

  const { data: before, error: readError } = await supabase
    .from("expenses")
    .select("raw_text, merchant_normalized, category_id")
    .eq("id", v.id)
    .single();
  if (readError) return { ok: false, error: "Gasto não encontrado." };

  const changedCategory = before.category_id !== v.categoryId;
  const { error } = await supabase
    .from("expenses")
    .update({
      description: v.description,
      amount_cents: amountCents,
      spent_on: v.spentOn,
      category_id: v.categoryId,
      payment_method: v.paymentMethod || null,
      needs_review: false,
      ...(changedCategory ? { ai_confidence: 1, ai_reason: "Categoria corrigida por você" } : {}),
    })
    .eq("id", v.id);
  if (error?.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
  if (error) return actionFailure("updateExpense", error, SAVE_FAILED);

  const message = changedCategory
    ? await recordCorrectionSafely(supabase, {
        expenseId: v.id,
        rawText: before.raw_text,
        merchantNormalized: before.merchant_normalized,
        fromCategoryId: before.category_id,
        toCategoryId: v.categoryId,
      })
    : null;
  refresh();
  return { ok: true, data: { message } };
}

/** Correção rápida de categoria (fluxo §8.2). */
export async function setExpenseCategory(id: string, categoryId: string): Promise<ActionResult<{ message: string | null }>> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success || !uuid.safeParse(categoryId).success) {
    return { ok: false, error: "Dados inválidos." };
  }
  const { data: before, error: readError } = await supabase
    .from("expenses")
    .select("raw_text, merchant_normalized, category_id")
    .eq("id", id)
    .single();
  if (readError) return { ok: false, error: "Gasto não encontrado." };

  const { error } = await supabase
    .from("expenses")
    .update({
      category_id: categoryId,
      needs_review: false,
      ...(before.category_id !== categoryId ? { ai_confidence: 1, ai_reason: "Categoria corrigida por você" } : {}),
    })
    .eq("id", id);
  if (error?.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
  if (error) return actionFailure("setExpenseCategory", error, SAVE_FAILED);

  const message = await recordCorrectionSafely(supabase, {
    expenseId: id,
    rawText: before.raw_text,
    merchantNormalized: before.merchant_normalized,
    fromCategoryId: before.category_id,
    toCategoryId: categoryId,
  });
  await dropPendingProposals(supabase, id);
  refresh();
  return { ok: true, data: { message } };
}

export async function confirmExpense(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const { error } = await supabase.from("expenses").update({ needs_review: false }).eq("id", id);
  if (error) return actionFailure("confirmExpense", error, SAVE_FAILED);
  refresh();
  return { ok: true };
}

export async function deleteExpense(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const { error } = await supabase.from("expenses").delete().eq("id", id);
  if (error) return actionFailure("deleteExpense", error, "Não foi possível excluir o gasto.");
  refresh();
  return { ok: true };
}

/** Reclassifica com a IA os gastos salvos como "revisar" quando ela falhou (PRD §6). */
export async function recategorizeExpense(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const { data: e, error } = await supabase.from("expenses").select("raw_text, spent_on").eq("id", id).single();
  if (error) return { ok: false, error: "Gasto não encontrado." };

  const draft = await analyzeText(supabase, e.raw_text, todayISO());
  if (draft.source === "fallback") return { ok: false, error: "A IA ainda não respondeu. Tente de novo em instantes." };

  const { error: upError } = await supabase
    .from("expenses")
    .update({
      category_id: draft.categoryId,
      merchant: draft.merchant,
      merchant_normalized: draft.merchantNormalized,
      ai_confidence: draft.confidence,
      ai_reason: draft.reason,
      needs_review: draft.needsReview || (draft.confidence ?? 0) < REVIEW_THRESHOLD,
    })
    .eq("id", id);
  if (upError) return actionFailure("recategorizeExpense", upError, SAVE_FAILED);
  if (draft.proposedCategory) await proposeCategory(supabase, id, draft.proposedCategory);
  refresh();
  return { ok: true };
}
