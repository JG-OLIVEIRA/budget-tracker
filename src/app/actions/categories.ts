"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/auth";
import { normalizeMerchant } from "@/lib/parse-local";
import { recordCorrection } from "@/lib/pipeline";
import type { ActionResult } from "@/lib/types";

const uuid = z.uuid();
const name = z.string().trim().min(1, "Dê um nome à categoria.").max(60);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida.");

/** Paleta para categorias novas; as categorias base já vêm com cor. */
const NEW_COLORS = ["#0f766e", "#b45309", "#7e22ce", "#be185d", "#1d4ed8", "#15803d", "#c2410c", "#4338ca"];

function duplicateName(message: string) {
  return /categories_user_name_uq|duplicate key/.test(message);
}

async function pickColor(db: Db) {
  const { count } = await db.from("categories").select("id", { count: "exact", head: true });
  return NEW_COLORS[(count ?? 0) % NEW_COLORS.length];
}

export async function createCategory(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = name.safeParse(formData.get("name"));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const c = color.safeParse(formData.get("color"));
  const { error } = await supabase
    .from("categories")
    .insert({ name: parsed.data, color: c.success ? c.data : await pickColor(supabase), origin: "user" });
  if (error) {
    return { ok: false, error: duplicateName(error.message) ? "Já existe uma categoria com esse nome." : error.message };
  }
  refresh();
  return { ok: true };
}

export async function updateCategory(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const n = name.safeParse(formData.get("name"));
  const c = color.safeParse(formData.get("color"));
  if (!id.success) return { ok: false, error: "Categoria inválida." };
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  const { error } = await supabase
    .from("categories")
    .update({ name: n.data, ...(c.success ? { color: c.data } : {}) })
    .eq("id", id.data);
  if (error) {
    return { ok: false, error: duplicateName(error.message) ? "Já existe uma categoria com esse nome." : error.message };
  }
  refresh();
  return { ok: true };
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Categoria inválida." };
  const { error } = await supabase.from("categories").update({ archived }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

/** Mescla `sourceId` em `targetId`: move gastos, regras e correções e apaga a origem (RF2.5). */
export async function mergeCategories(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const source = uuid.safeParse(formData.get("sourceId"));
  const target = uuid.safeParse(formData.get("targetId"));
  if (!source.success || !target.success) return { ok: false, error: "Escolha a categoria de destino." };
  if (source.data === target.data) return { ok: false, error: "Escolha uma categoria diferente." };

  const steps = [
    supabase.from("expenses").update({ category_id: target.data }).eq("category_id", source.data),
    supabase.from("category_corrections").update({ to_category_id: target.data }).eq("to_category_id", source.data),
    supabase.from("category_corrections").update({ from_category_id: target.data }).eq("from_category_id", source.data),
    supabase.from("insights").update({ category_id: target.data }).eq("category_id", source.data),
  ];
  for (const step of steps) {
    const { error } = await step;
    if (error) return { ok: false, error: `Não foi possível mesclar (${error.message}).` };
  }
  // Regras: a do destino vence se o mesmo estabelecimento tiver as duas.
  const { data: rules } = await supabase
    .from("merchant_rules")
    .select("id, merchant_normalized")
    .eq("category_id", source.data);
  for (const r of rules ?? []) {
    const { error } = await supabase.from("merchant_rules").update({ category_id: target.data }).eq("id", r.id);
    if (error) await supabase.from("merchant_rules").delete().eq("id", r.id);
  }
  // Sinais antigos são recalculados; apagar a origem leva os dela junto (cascade).
  const { error } = await supabase.from("categories").delete().eq("id", source.data);
  if (error) return { ok: false, error: `Gastos movidos, mas a categoria não foi apagada (${error.message}).` };
  refresh();
  return { ok: true };
}

// --- Regras por estabelecimento (RF3.4) -------------------------------------

export async function saveRule(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = z.union([uuid, z.literal("")]).safeParse(formData.get("id") ?? "");
  const merchant = normalizeMerchant(String(formData.get("merchant") ?? ""));
  const categoryId = uuid.safeParse(formData.get("categoryId"));
  if (!merchant) return { ok: false, error: "Informe o estabelecimento, ex.: ifood" };
  if (!categoryId.success) return { ok: false, error: "Escolha a categoria." };
  if (!id.success) return { ok: false, error: "Regra inválida." };

  const row = { merchant_normalized: merchant, category_id: categoryId.data, source: "manual" as const };
  const { error } = id.data
    ? await supabase.from("merchant_rules").update(row).eq("id", id.data)
    : await supabase.from("merchant_rules").upsert(row, { onConflict: "user_id,merchant_normalized" });
  if (error) {
    return {
      ok: false,
      error: /duplicate key/.test(error.message) ? "Já existe uma regra para esse estabelecimento." : error.message,
    };
  }
  refresh();
  return { ok: true };
}

export async function deleteRule(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Regra inválida." };
  const { error } = await supabase.from("merchant_rules").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

// --- Propostas de nova categoria (RF2.4) ------------------------------------

/** Aceita (com o nome sugerido ou renomeado): cria a categoria e move o gasto. */
export async function acceptProposal(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const n = name.safeParse(formData.get("name"));
  if (!id.success) return { ok: false, error: "Proposta inválida." };
  if (!n.success) return { ok: false, error: n.error.issues[0].message };

  const { data: proposal, error: pErr } = await supabase
    .from("category_proposals")
    .select("id, expense_id, status")
    .eq("id", id.data)
    .single();
  if (pErr || proposal.status !== "pending") return { ok: false, error: "Essa proposta já foi resolvida." };

  // Se já existir categoria com o nome, reaproveita (e desarquiva).
  const { data: existing } = await supabase.from("categories").select("id").ilike("name", n.data.replace(/[%_\\]/g, "\\$&"))
    .maybeSingle();
  let categoryId = existing?.id as string | undefined;
  if (categoryId) {
    await supabase.from("categories").update({ archived: false }).eq("id", categoryId);
  } else {
    const { data: created, error } = await supabase
      .from("categories")
      .insert({ name: n.data, origin: "ai", color: await pickColor(supabase) })
      .select("id")
      .single();
    if (error) return { ok: false, error: error.message };
    categoryId = created.id;
  }

  if (proposal.expense_id) {
    const { data: e } = await supabase
      .from("expenses")
      .select("raw_text, merchant_normalized, category_id")
      .eq("id", proposal.expense_id)
      .single();
    await supabase
      .from("expenses")
      .update({ category_id: categoryId, needs_review: false, ai_confidence: 1 })
      .eq("id", proposal.expense_id);
    if (e) {
      // Conta como correção: ensina a IA e pode virar regra.
      await recordCorrection(supabase, {
        expenseId: proposal.expense_id,
        rawText: e.raw_text,
        merchantNormalized: e.merchant_normalized,
        fromCategoryId: e.category_id,
        toCategoryId: categoryId!,
      });
    }
  }
  await supabase
    .from("category_proposals")
    .update({ status: "accepted", resolved_at: new Date().toISOString() })
    .eq("id", id.data);
  refresh();
  return { ok: true };
}

/** Recusa: o gasto fica em Outros ou na categoria escolhida. */
export async function rejectProposal(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const categoryId = z.union([uuid, z.literal("")]).safeParse(formData.get("categoryId") ?? "");
  if (!id.success || !categoryId.success) return { ok: false, error: "Dados inválidos." };

  const { data: proposal, error: pErr } = await supabase
    .from("category_proposals")
    .select("expense_id, status")
    .eq("id", id.data)
    .single();
  if (pErr || proposal.status !== "pending") return { ok: false, error: "Essa proposta já foi resolvida." };

  if (proposal.expense_id) {
    const { data: e } = await supabase
      .from("expenses")
      .select("raw_text, merchant_normalized, category_id")
      .eq("id", proposal.expense_id)
      .single();
    const to = categoryId.data || e?.category_id;
    await supabase
      .from("expenses")
      .update({ category_id: to, needs_review: false })
      .eq("id", proposal.expense_id);
    if (e && to && to !== e.category_id) {
      await recordCorrection(supabase, {
        expenseId: proposal.expense_id,
        rawText: e.raw_text,
        merchantNormalized: e.merchant_normalized,
        fromCategoryId: e.category_id,
        toCategoryId: to,
      });
    }
  }
  await supabase
    .from("category_proposals")
    .update({ status: "rejected", resolved_at: new Date().toISOString() })
    .eq("id", id.data);
  refresh();
  return { ok: true };
}
