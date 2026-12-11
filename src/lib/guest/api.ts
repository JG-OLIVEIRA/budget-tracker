"use client";

import type { Api } from "@/components/api-context";
import { addDays, isISODate, monthOf, parseAmountToCents, todayISO } from "../format";
import { normalizeMerchant } from "../parse-local";
import type { Expense } from "../types";
import { guestAnalyze } from "./categorize";
import { getGuestState, newId, updateGuestState, type GuestState } from "./store";

/**
 * Mesmas operações das Server Actions, sobre o localStorage. As regras de negócio
 * (correção → regra após 2 iguais, salário recorrente, mescla) seguem o modo logado.
 */

const MAX_CENTS = 100_000_000;
const ok = <T,>(data?: T) => ({ ok: true as const, data: data as T });
const fail = (error: string) => ({ ok: false as const, error });
const field = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function attempt<T>(fn: () => T): T | { ok: false; error: string } {
  try {
    return fn();
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Algo deu errado.");
  }
}

/** "" = não informado (null); fora de 1–31 = inválido (undefined). */
function parsePayDay(v: string): number | null | undefined {
  if (!v) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 31 ? n : undefined;
}

function sameName(a: string, b: string) {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Registra a correção e cria a regra depois de 2 correções iguais (RF3.1/3.2). */
function recordCorrection(
  s: GuestState,
  input: { expenseId: string | null; rawText: string; merchantNormalized: string | null; from: string | null; to: string },
): { state: GuestState; message: string | null } {
  if (input.from === input.to) return { state: s, message: null };
  let state: GuestState = {
    ...s,
    corrections: [
      ...s.corrections,
      {
        id: newId(),
        raw_text: input.rawText,
        merchant_normalized: input.merchantNormalized,
        from_category_id: input.from,
        to_category_id: input.to,
        created_at: new Date().toISOString(),
      },
    ],
  };
  const merchant = input.merchantNormalized;
  if (!merchant) return { state, message: null };

  const existing = state.rules.find((r) => r.merchant_normalized === merchant);
  if (existing?.category_id === input.to || existing?.source === "manual") return { state, message: null };
  if (existing) state = { ...state, rules: state.rules.filter((r) => r.id !== existing.id) };

  const recent = state.corrections.filter((c) => c.merchant_normalized === merchant).slice(-2);
  if (recent.length < 2 || !recent.every((c) => c.to_category_id === input.to)) return { state, message: null };

  state = {
    ...state,
    rules: [...state.rules, { id: newId(), merchant_normalized: merchant, category_id: input.to, source: "learned", hits: 0 }],
  };
  const name = state.categories.find((c) => c.id === input.to)?.name ?? "essa categoria";
  return { state, message: `Daqui pra frente, “${merchant}” vai direto para ${name}.` };
}

function patchExpense(s: GuestState, id: string, patch: Partial<Expense>): GuestState {
  return { ...s, expenses: s.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)) };
}

const saveExpense: Api["saveExpense"] = async (v) =>
  attempt(() => {
    const amountCents = parseAmountToCents(v.amount);
    if (!v.description.trim()) return fail("Informe a descrição.");
    if (!amountCents || amountCents > MAX_CENTS) return fail("Informe um valor válido, ex.: 18,50");
    if (!isISODate(v.spentOn)) return fail("Data inválida.");
    if (v.spentOn > todayISO()) return fail("A data não pode estar no futuro.");

    const userChose = v.categoryId !== v.suggestedCategoryId;
    let message: string | null = null;
    updateGuestState((s) => {
      const id = newId();
      let next: GuestState = {
        ...s,
        expenses: [
          {
            id,
            raw_text: v.rawText,
            description: v.description.trim().slice(0, 200),
            merchant: v.merchant,
            merchant_normalized: v.merchantNormalized ?? normalizeMerchant(v.merchant),
            amount_cents: amountCents,
            spent_on: v.spentOn,
            category_id: v.categoryId,
            payment_method: v.paymentMethod?.trim() || null,
            ai_confidence: userChose ? 1 : v.confidence,
            ai_reason: userChose ? "Categoria escolhida por você" : v.reason,
            needs_review: userChose ? false : v.needsReview || !v.categoryId,
            created_at: new Date().toISOString(),
          },
          ...s.expenses,
        ],
      };
      if (userChose && v.categoryId) {
        const r = recordCorrection(next, {
          expenseId: id,
          rawText: v.rawText,
          merchantNormalized: v.merchantNormalized,
          from: v.suggestedCategoryId,
          to: v.categoryId,
        });
        next = r.state;
        message = r.message;
      } else if (v.ruleId) {
        next = { ...next, rules: next.rules.map((r) => (r.id === v.ruleId ? { ...r, hits: r.hits + 1 } : r)) };
      }
      return next;
    });
    return ok({ message });
  });

const setExpenseCategory: Api["setExpenseCategory"] = async (id, categoryId) =>
  attempt(() => {
    const before = getGuestState().expenses.find((e) => e.id === id);
    if (!before) return fail("Gasto não encontrado.");
    let message: string | null = null;
    updateGuestState((s) => {
      const next = patchExpense(s, id, {
        category_id: categoryId,
        needs_review: false,
        ...(before.category_id !== categoryId ? { ai_confidence: 1, ai_reason: "Categoria corrigida por você" } : {}),
      });
      const r = recordCorrection(next, {
        expenseId: id,
        rawText: before.raw_text,
        merchantNormalized: before.merchant_normalized,
        from: before.category_id,
        to: categoryId,
      });
      message = r.message;
      return r.state;
    });
    return ok({ message });
  });

export const guestApi: Api = {
  previewExpense: async (rawText) =>
    attempt(() => {
      const text = String(rawText ?? "").trim().slice(0, 300);
      if (!text) return fail("Escreva o gasto, por exemplo: padaria 18,50");
      const s = getGuestState();
      return ok(guestAnalyze(text, todayISO(), s.categories, s.rules));
    }),

  saveExpense,

  createExpenseManual: async (_prev, fd) => {
    const description = field(fd, "description");
    const amount = field(fd, "amount");
    const spentOn = field(fd, "spentOn");
    const categoryId = field(fd, "categoryId") || null;
    const s = getGuestState();
    const draft = guestAnalyze(description, todayISO(), s.categories, s.rules);
    return saveExpense({
      rawText: description,
      description,
      amount,
      spentOn,
      // Categoria escolhida no formulário conta como escolha do usuário, sem correção.
      categoryId: categoryId ?? draft.categoryId,
      paymentMethod: field(fd, "paymentMethod") || null,
      suggestedCategoryId: categoryId ?? draft.categoryId,
      merchant: draft.merchant,
      merchantNormalized: draft.merchantNormalized,
      confidence: categoryId ? 1 : draft.confidence,
      reason: categoryId ? "Categoria escolhida por você" : draft.reason,
      needsReview: categoryId ? false : draft.needsReview,
      ruleId: categoryId ? null : draft.ruleId,
      proposedCategory: null,
    });
  },

  updateExpense: async (_prev, fd) =>
    attempt(() => {
      const id = field(fd, "id");
      const before = getGuestState().expenses.find((e) => e.id === id);
      if (!before) return fail("Gasto não encontrado.");
      const description = field(fd, "description");
      const amountCents = parseAmountToCents(field(fd, "amount"));
      const spentOn = field(fd, "spentOn");
      const categoryId = field(fd, "categoryId");
      if (!description) return fail("Informe a descrição.");
      if (!amountCents || amountCents > MAX_CENTS) return fail("Informe um valor válido, ex.: 18,50");
      if (!isISODate(spentOn)) return fail("Data inválida.");
      if (!categoryId) return fail("Escolha a categoria.");

      const changed = before.category_id !== categoryId;
      let message: string | null = null;
      updateGuestState((s) => {
        const next = patchExpense(s, id, {
          description: description.slice(0, 200),
          amount_cents: amountCents,
          spent_on: spentOn,
          category_id: categoryId,
          payment_method: field(fd, "paymentMethod") || null,
          needs_review: false,
          ...(changed ? { ai_confidence: 1, ai_reason: "Categoria corrigida por você" } : {}),
        });
        if (!changed) return next;
        const r = recordCorrection(next, {
          expenseId: id,
          rawText: before.raw_text,
          merchantNormalized: before.merchant_normalized,
          from: before.category_id,
          to: categoryId,
        });
        message = r.message;
        return r.state;
      });
      return ok({ message });
    }),

  setExpenseCategory,

  confirmExpense: async (id) =>
    attempt(() => {
      updateGuestState((s) => patchExpense(s, id, { needs_review: false }));
      return ok();
    }),

  deleteExpense: async (id) =>
    attempt(() => {
      updateGuestState((s) => ({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }));
      return ok();
    }),

  recategorizeExpense: async (id) =>
    attempt(() => {
      const s = getGuestState();
      const e = s.expenses.find((x) => x.id === id);
      if (!e) return fail("Gasto não encontrado.");
      const draft = guestAnalyze(e.raw_text, todayISO(), s.categories, s.rules);
      if (draft.source === "fallback") return fail("Ainda não sei categorizar esse gasto. Escolha a categoria na lista.");
      updateGuestState((st) =>
        patchExpense(st, id, {
          category_id: draft.categoryId,
          ai_confidence: draft.confidence,
          ai_reason: draft.reason,
          needs_review: draft.needsReview,
        }),
      );
      return ok();
    }),

  saveIncome: async (_prev, fd) =>
    attempt(() => {
      const description = field(fd, "description").slice(0, 80);
      const amountCents = parseAmountToCents(field(fd, "amount"));
      let receivedOn = field(fd, "receivedOn");
      if (/^\d{4}-\d{2}$/.test(receivedOn)) receivedOn = `${receivedOn}-01`;
      const recurring = field(fd, "recurring") === "on";
      const payDay = parsePayDay(field(fd, "payDay"));
      if (!description) return fail("Dê um nome, ex.: Salário");
      if (payDay === undefined) return fail("Dia do pagamento vai de 1 a 31.");
      if (!amountCents || amountCents > 1_000_000_000) return fail("Informe um valor válido, ex.: 4.500,00");
      if (!isISODate(receivedOn)) return fail("Data inválida.");
      updateGuestState((s) => ({
        ...s,
        incomes: [
          {
            id: newId(),
            description,
            amount_cents: amountCents,
            received_on: recurring ? monthOf(receivedOn) : receivedOn,
            recurring,
            ended_on: null,
            pay_day: recurring ? payDay : null,
          },
          ...s.incomes,
        ],
      }));
      return ok();
    }),

  changeSalary: async (_prev, fd) =>
    attempt(() => {
      const id = field(fd, "id");
      const amountCents = parseAmountToCents(field(fd, "amount"));
      if (!amountCents) return fail("Informe o novo valor, ex.: 5.200,00");
      const current = getGuestState().incomes.find((i) => i.id === id && i.recurring);
      if (!current) return fail("Salário não encontrado.");
      const month = monthOf(todayISO());
      updateGuestState((s) =>
        current.received_on >= month
          ? { ...s, incomes: s.incomes.map((i) => (i.id === id ? { ...i, amount_cents: amountCents } : i)) }
          : {
              ...s,
              incomes: [
                {
                  id: newId(),
                  description: current.description,
                  amount_cents: amountCents,
                  received_on: month,
                  recurring: true,
                  ended_on: null,
                  pay_day: current.pay_day ?? null,
                },
                ...s.incomes.map((i) => (i.id === id ? { ...i, ended_on: addDays(month, -1) } : i)),
              ],
            },
      );
      return ok();
    }),

  setPayDay: async (id, day) =>
    attempt(() => {
      const payDay = parsePayDay(day.trim());
      if (payDay === undefined) return fail("Dia do pagamento vai de 1 a 31.");
      updateGuestState((s) => ({
        ...s,
        incomes: s.incomes.map((i) => (i.id === id && i.recurring ? { ...i, pay_day: payDay } : i)),
      }));
      return ok();
    }),

  endIncome: async (id) =>
    attempt(() => {
      const month = monthOf(todayISO());
      updateGuestState((s) => {
        const current = s.incomes.find((i) => i.id === id);
        if (!current) return s;
        return current.received_on >= month
          ? { ...s, incomes: s.incomes.filter((i) => i.id !== id) }
          : { ...s, incomes: s.incomes.map((i) => (i.id === id ? { ...i, ended_on: addDays(month, -1) } : i)) };
      });
      return ok();
    }),

  deleteIncome: async (id) =>
    attempt(() => {
      updateGuestState((s) => ({ ...s, incomes: s.incomes.filter((i) => i.id !== id) }));
      return ok();
    }),

  createCategory: async (_prev, fd) =>
    attempt(() => {
      const name = field(fd, "name").slice(0, 60);
      const color = field(fd, "color");
      if (!name) return fail("Dê um nome à categoria.");
      if (getGuestState().categories.some((c) => sameName(c.name, name))) return fail("Já existe uma categoria com esse nome.");
      updateGuestState((s) => ({
        ...s,
        categories: [
          ...s.categories,
          { id: newId(), name, icon: null, color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#0f766e", origin: "user" as const, archived: false },
        ].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      }));
      return ok();
    }),

  updateCategory: async (_prev, fd) =>
    attempt(() => {
      const id = field(fd, "id");
      const name = field(fd, "name").slice(0, 60);
      const color = field(fd, "color");
      if (!name) return fail("Dê um nome à categoria.");
      if (getGuestState().categories.some((c) => c.id !== id && sameName(c.name, name))) {
        return fail("Já existe uma categoria com esse nome.");
      }
      updateGuestState((s) => ({
        ...s,
        categories: s.categories
          .map((c) => (c.id === id ? { ...c, name, ...(/^#[0-9a-f]{6}$/i.test(color) ? { color } : {}) } : c))
          .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
      }));
      return ok();
    }),

  setCategoryArchived: async (id, archived) =>
    attempt(() => {
      updateGuestState((s) => ({ ...s, categories: s.categories.map((c) => (c.id === id ? { ...c, archived } : c)) }));
      return ok();
    }),

  mergeCategories: async (_prev, fd) =>
    attempt(() => {
      const source = field(fd, "sourceId");
      const target = field(fd, "targetId");
      if (!source || !target) return fail("Escolha a categoria de destino.");
      if (source === target) return fail("Escolha uma categoria diferente.");
      updateGuestState((s) => {
        const targetMerchants = new Set(s.rules.filter((r) => r.category_id === target).map((r) => r.merchant_normalized));
        return {
          ...s,
          categories: s.categories.filter((c) => c.id !== source),
          expenses: s.expenses.map((e) => (e.category_id === source ? { ...e, category_id: target } : e)),
          corrections: s.corrections.map((c) => ({
            ...c,
            to_category_id: c.to_category_id === source ? target : c.to_category_id,
            from_category_id: c.from_category_id === source ? target : c.from_category_id,
          })),
          // Regra duplicada para o mesmo estabelecimento: vale a do destino.
          rules: s.rules
            .filter((r) => !(r.category_id === source && targetMerchants.has(r.merchant_normalized)))
            .map((r) => (r.category_id === source ? { ...r, category_id: target } : r)),
        };
      });
      return ok();
    }),

  saveRule: async (_prev, fd) =>
    attempt(() => {
      const id = field(fd, "id");
      const merchant = normalizeMerchant(field(fd, "merchant"));
      const categoryId = field(fd, "categoryId");
      if (!merchant) return fail("Informe o estabelecimento, ex.: ifood");
      if (!categoryId) return fail("Escolha a categoria.");
      const clash = getGuestState().rules.find((r) => r.merchant_normalized === merchant && r.id !== id);
      if (clash && id) return fail("Já existe uma regra para esse estabelecimento.");
      updateGuestState((s) => {
        const others = s.rules.filter((r) => r.id !== id && r.merchant_normalized !== merchant);
        const prev = s.rules.find((r) => r.id === id || r.merchant_normalized === merchant);
        return {
          ...s,
          rules: [...others, { id: prev?.id ?? newId(), merchant_normalized: merchant, category_id: categoryId, source: "manual" as const, hits: prev?.hits ?? 0 }]
            .sort((a, b) => a.merchant_normalized.localeCompare(b.merchant_normalized)),
        };
      });
      return ok();
    }),

  deleteRule: async (id) =>
    attempt(() => {
      updateGuestState((s) => ({ ...s, rules: s.rules.filter((r) => r.id !== id) }));
      return ok();
    }),

  // Sem IA no modo convidado, não há propostas de categoria nova.
  acceptProposal: async () => fail("Disponível só com conta (sugestões da IA)."),
  rejectProposal: async () => fail("Disponível só com conta (sugestões da IA)."),
};

