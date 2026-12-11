export type CategoryOrigin = "base" | "user" | "ai";
export type SignalType = "deviation" | "outlier" | "duplicate" | "subscription" | "frequency";
export type InsightFeedback = "useful" | "not_useful" | "resolved";

export type Category = {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  origin: CategoryOrigin;
  archived: boolean;
};

export type Expense = {
  id: string;
  raw_text: string;
  description: string;
  merchant: string | null;
  merchant_normalized: string | null;
  amount_cents: number;
  spent_on: string;
  category_id: string | null;
  ai_confidence: number | null;
  ai_reason: string | null;
  needs_review: boolean;
  payment_method: string | null;
  created_at: string;
};

export type Income = {
  id: string;
  description: string;
  amount_cents: number;
  received_on: string;
  recurring: boolean;
  ended_on: string | null;
  /** Dia do mês em que o salário cai (1–31). Null = não informado; vale como dia 1. */
  pay_day: number | null;
};

export type MerchantRule = {
  id: string;
  merchant_normalized: string;
  category_id: string;
  source: "learned" | "manual";
  hits: number;
};

export type Proposal = {
  id: string;
  expense_id: string | null;
  proposed_name: string;
  status: "pending" | "accepted" | "rejected";
};

export type Insight = {
  id: string;
  month: string;
  category_id: string | null;
  title: string;
  body: string;
  estimated_saving_cents: number | null;
  signal_ids: string[];
  feedback: InsightFeedback | null;
  dismissed: boolean;
  created_at: string;
};

export type ActionResult<T = undefined> =
  | ({ ok: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { ok: false; error: string };

export const EXPENSE_COLUMNS =
  "id, raw_text, description, merchant, merchant_normalized, amount_cents, spent_on, category_id, ai_confidence, ai_reason, needs_review, payment_method, created_at";
export const CATEGORY_COLUMNS = "id, name, icon, color, origin, archived";
export const INCOME_COLUMNS = "id, description, amount_cents, received_on, recurring, ended_on, pay_day";
