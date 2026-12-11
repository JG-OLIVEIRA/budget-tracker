"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { addDays, isISODate, monthOf, parseAmountToCents, todayISO } from "@/lib/format";
import { actionFailure, PG } from "@/lib/action-errors";
import type { ActionResult } from "@/lib/types";

/** R$ 10 milhões: bem acima de qualquer renda real e longe do limite de integer (2³¹ centavos). */
const MAX_INCOME_CENTS = 1_000_000_000;
const SAVE_FAILED = "Não foi possível salvar a renda. Tente de novo.";

/** Dia do pagamento: campo vazio = não informado. */
const PayDay = z
  .union([z.literal(""), z.coerce.number().int().min(1).max(31)], { error: "Dia do pagamento vai de 1 a 31." })
  .transform((v) => (v === "" ? null : v));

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
  payDay: PayDay.optional(),
});

/** Cria ou edita uma renda. "Recorrente" = salário que vale todo mês a partir da data. */
export async function saveIncome(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const parsed = IncomeInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  const v = parsed.data;
  const amountCents = parseAmountToCents(v.amount);
  if (!amountCents || amountCents > MAX_INCOME_CENTS) return { ok: false, error: "Informe um valor válido, ex.: 4.500,00" };

  const row = {
    description: v.description,
    amount_cents: amountCents,
    // Salário vale pelo mês inteiro: guarda a partir do dia 1.
    received_on: v.recurring === "on" ? monthOf(v.receivedOn) : v.receivedOn,
    recurring: v.recurring === "on",
    pay_day: v.recurring === "on" ? (v.payDay ?? null) : null,
  };
  const { error } = v.id
    ? await supabase.from("incomes").update(row).eq("id", v.id)
    : await supabase.from("incomes").insert(row);
  if (error?.code === PG.checkViolation) {
    return { ok: false, error: "A data de início não pode ser depois do fim desse salário." };
  }
  if (error) return actionFailure("saveIncome", error, SAVE_FAILED);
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
  if (!id.success || !amountCents || amountCents > MAX_INCOME_CENTS) {
    return { ok: false, error: "Informe o novo valor, ex.: 5.200,00" };
  }

  // Encerrar o atual e abrir o novo acontece numa transação só, no banco.
  const { error } = await supabase.rpc("change_salary", {
    p_id: id.data,
    p_amount_cents: amountCents,
    p_month: monthOf(todayISO()),
  });
  if (error?.code === PG.notFound) return { ok: false, error: "Salário não encontrado." };
  if (error) return actionFailure("changeSalary", error, SAVE_FAILED);
  refresh();
  return { ok: true };
}

/** Muda só o dia em que o salário cai. Não mexe no histórico de valores. */
export async function setPayDay(id: string, day: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  const payDay = PayDay.safeParse(day.trim());
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  if (!payDay.success) return { ok: false, error: "Dia do pagamento vai de 1 a 31." };
  const { error } = await supabase.from("incomes").update({ pay_day: payDay.data }).eq("id", id).eq("recurring", true);
  if (error) return actionFailure("setPayDay", error, SAVE_FAILED);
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
  if (error) return actionFailure("endIncome", error, SAVE_FAILED);
  refresh();
  return { ok: true };
}

export async function deleteIncome(id: string): Promise<ActionResult> {
  const { supabase } = await requireUser();
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Dados inválidos." };
  const { error } = await supabase.from("incomes").delete().eq("id", id);
  if (error) return actionFailure("deleteIncome", error, "Não foi possível excluir a renda.");
  refresh();
  return { ok: true };
}
