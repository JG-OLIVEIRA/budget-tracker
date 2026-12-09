"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { addDays, isISODate, monthOf, parseAmountToCents, todayISO } from "@/lib/format";
import type { ActionResult } from "@/lib/types";

const IncomeInput = z.object({
  id: z.union([z.uuid(), z.literal("")]).optional(),
  description: z.string().trim().min(1, "Dê um nome, ex.: Salário").max(80),
  amount: z.string(),
  // O campo de mês do salário manda "2026-12"; o de data manda "2026-12-09".
  receivedOn: z
    .string()
    .transform((s) => (/^\d{4}-\d{2}$/.test(s) ? `${s}-01` : s))
    .refine(isISODate, "Data inválida."),
  recurring: z.enum(["on", "off"]).optional(),
});

/** Cria ou edita uma renda. "Recorrente" = salário que vale todo mês a partir da data. */
export async function saveIncome(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = IncomeInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const amountCents = parseAmountToCents(v.amount);
  if (!amountCents || amountCents > 1_000_000_000) return { ok: false, error: "Informe um valor válido, ex.: 4.500,00" };

  const row = {
    description: v.description,
    amount_cents: amountCents,
    // Salário vale pelo mês inteiro: guarda a partir do dia 1.
    received_on: v.recurring === "on" ? monthOf(v.receivedOn) : v.receivedOn,
    recurring: v.recurring === "on",
  };
  const { error } = v.id
    ? await supabase.from("incomes").update(row).eq("id", v.id)
    : await supabase.from("incomes").insert(row);
  if (error) return { ok: false, error: `Não foi possível salvar (${error.message}).` };
  refresh();
  return { ok: true };
}

/**
 * Salário mudou de valor: encerra o atual no mês anterior e começa um novo a partir
 * deste mês, preservando o histórico dos meses passados.
 */
export async function changeSalary(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const id = z.uuid().safeParse(formData.get("id"));
  const amountCents = parseAmountToCents(String(formData.get("amount") ?? ""));
  if (!id.success || !amountCents) return { ok: false, error: "Informe o novo valor, ex.: 5.200,00" };

  const { data: current, error } = await supabase
    .from("incomes")
    .select("description, received_on, recurring")
    .eq("id", id.data)
    .single();
  if (error || !current.recurring) return { ok: false, error: "Salário não encontrado." };

  const month = monthOf(todayISO());
  if (current.received_on >= month) {
    // Começou neste mês: só corrige o valor.
    const { error: e } = await supabase.from("incomes").update({ amount_cents: amountCents }).eq("id", id.data);
    if (e) return { ok: false, error: e.message };
  } else {
    const { error: e1 } = await supabase
      .from("incomes")
      .update({ ended_on: addDays(month, -1) })
      .eq("id", id.data);
    if (e1) return { ok: false, error: e1.message };
    const { error: e2 } = await supabase.from("incomes").insert({
      description: current.description,
      amount_cents: amountCents,
      received_on: month,
      recurring: true,
    });
    if (e2) return { ok: false, error: e2.message };
  }
  refresh();
  return { ok: true };
}

/** Para de contar um salário a partir deste mês (ex.: mudou de emprego). */
export async function endIncome(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const month = monthOf(todayISO());
  const { data: current } = await supabase.from("incomes").select("received_on").eq("id", id).single();
  // Se começou neste mês, encerrar = apagar.
  const { error } =
    current && current.received_on >= month
      ? await supabase.from("incomes").delete().eq("id", id)
      : await supabase.from("incomes").update({ ended_on: addDays(month, -1) }).eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}

export async function deleteIncome(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const { error } = await supabase.from("incomes").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  refresh();
  return { ok: true };
}
