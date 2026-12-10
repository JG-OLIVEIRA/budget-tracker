"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser, type Db } from "@/lib/auth";
import { normalizeMerchant } from "@/lib/parse-local";
import { actionFailure, PG } from "@/lib/action-errors";
import { recordCorrectionSafely } from "@/lib/pipeline";
import type { ActionResult } from "@/lib/types";

const uuid = z.uuid();
const name = z.string().trim().min(1, "Dê um nome à categoria.").max(60);
const color = z.string().regex(/^#[0-9a-f]{6}$/i, "Cor inválida.");

/** Paleta para categorias novas; as categorias base já vêm com cor. */
const NEW_COLORS = ["#0f766e", "#b45309", "#7e22ce", "#be185d", "#1d4ed8", "#15803d", "#c2410c", "#4338ca"];

const DUPLICATE_NAME = "Já existe uma categoria com esse nome.";

type ResolvedProposal = {
  expense_id: string;
  raw_text: string;
  merchant_normalized: string | null;
  from_category_id: string | null;
  to_category_id: string | null;
};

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
    if (error.code === PG.uniqueViolation) return { ok: false, error: DUPLICATE_NAME };
    return actionFailure("createCategory", error, "Não foi possível criar a categoria.");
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
    if (error.code === PG.uniqueViolation) return { ok: false, error: DUPLICATE_NAME };
    return actionFailure("updateCategory", error, "Não foi possível salvar a categoria.");
  }
  refresh();
  return { ok: true };
}

export async function setCategoryArchived(id: string, archived: boolean): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Categoria inválida." };
  const { error } = await supabase.from("categories").update({ archived }).eq("id", id);
  if (error?.code === PG.checkViolation) {
    return { ok: false, error: "A categoria de reserva (Outros) não pode ser arquivada; ela recebe o que a IA não souber classificar." };
  }
  if (error) return actionFailure("setCategoryArchived", error, "Não foi possível arquivar a categoria.");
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

  // Uma transação só (função no banco): ou move tudo e apaga a origem, ou nada muda.
  const { error } = await supabase.rpc("merge_categories", { p_source: source.data, p_target: target.data });
  if (error?.code === PG.raised) {
    return { ok: false, error: "A categoria de reserva (Outros) não pode ser mesclada em outra." };
  }
  if (error) return actionFailure("mergeCategories", error, "Não foi possível mesclar as categorias.");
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
    if (error.code === PG.uniqueViolation) return { ok: false, error: "Já existe uma regra para esse estabelecimento." };
    if (error.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
    return actionFailure("saveRule", error, "Não foi possível salvar a regra.");
  }
  refresh();
  return { ok: true };
}

export async function deleteRule(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!uuid.safeParse(id).success) return { ok: false, error: "Regra inválida." };
  const { error } = await supabase.from("merchant_rules").delete().eq("id", id);
  if (error) return actionFailure("deleteRule", error, "Não foi possível excluir a regra.");
  refresh();
  return { ok: true };
}

// --- Propostas de nova categoria (RF2.4) ------------------------------------

/**
 * Resolve a proposta numa transação (categoria, gasto e status juntos) e depois
 * registra a correção, que só serve para o aprendizado.
 */
async function resolveProposal(
  db: Db,
  args: { id: string; acceptName: string | null; categoryId: string | null },
): Promise<ActionResult> {
  const { data, error } = await db.rpc("resolve_proposal", {
    p_id: args.id,
    p_accept_name: args.acceptName,
    p_category_id: args.categoryId,
  });
  if (error?.code === PG.raised) return { ok: false, error: "Essa proposta já foi resolvida." };
  if (error?.code === PG.uniqueViolation) return { ok: false, error: DUPLICATE_NAME };
  if (error?.code === PG.foreignKeyViolation) return { ok: false, error: "Categoria inválida." };
  if (error) return actionFailure("resolveProposal", error, "Não foi possível resolver a proposta.");

  const moved = ((data ?? []) as ResolvedProposal[])[0];
  if (moved?.to_category_id && moved.to_category_id !== moved.from_category_id) {
    // Conta como correção: ensina a IA e pode virar regra.
    await recordCorrectionSafely(db, {
      expenseId: moved.expense_id,
      rawText: moved.raw_text,
      merchantNormalized: moved.merchant_normalized,
      fromCategoryId: moved.from_category_id,
      toCategoryId: moved.to_category_id,
    });
  }
  refresh();
  return { ok: true };
}

/** Aceita (com o nome sugerido ou renomeado): cria ou reaproveita a categoria e move o gasto. */
export async function acceptProposal(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const n = name.safeParse(formData.get("name"));
  if (!id.success) return { ok: false, error: "Proposta inválida." };
  if (!n.success) return { ok: false, error: n.error.issues[0].message };
  return resolveProposal(supabase, { id: id.data, acceptName: n.data, categoryId: null });
}

/** Recusa: o gasto fica onde está ou vai para a categoria escolhida. */
export async function rejectProposal(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  const categoryId = z.union([uuid, z.literal("")]).safeParse(formData.get("categoryId") ?? "");
  if (!id.success || !categoryId.success) return { ok: false, error: "Dados inválidos." };
  return resolveProposal(supabase, { id: id.data, acceptName: null, categoryId: categoryId.data || null });
}
