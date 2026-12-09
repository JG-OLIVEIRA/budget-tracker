"use client";

import { useSyncExternalStore } from "react";
import type { Category, Expense, Income, MerchantRule } from "../types";

/**
 * Modo convidado: todos os dados ficam no localStorage deste navegador.
 * Nada vai para o servidor; limpar os dados do site apaga tudo.
 */

export const GUEST_KEY = "budget-tracker:convidado:v1";

export type Correction = {
  id: string;
  raw_text: string;
  merchant_normalized: string | null;
  from_category_id: string | null;
  to_category_id: string;
  created_at: string;
};

export type GuestState = {
  version: 1;
  categories: Category[];
  expenses: Expense[];
  incomes: Income[];
  rules: MerchantRule[];
  corrections: Correction[];
};

/** As mesmas categorias base do Supabase (migration inicial, RF2.1). */
const BASE: [string, string, string][] = [
  ["Alimentação", "shopping-basket", "#16a34a"],
  ["Restaurantes & Delivery", "utensils", "#ea580c"],
  ["Transporte", "car", "#2563eb"],
  ["Moradia", "home", "#7c3aed"],
  ["Contas & Serviços", "receipt", "#0891b2"],
  ["Saúde", "heart-pulse", "#dc2626"],
  ["Educação", "graduation-cap", "#4f46e5"],
  ["Lazer", "party-popper", "#db2777"],
  ["Compras", "shopping-bag", "#ca8a04"],
  ["Assinaturas", "repeat", "#9333ea"],
  ["Cuidados pessoais", "sparkles", "#0d9488"],
  ["Pets", "paw-print", "#a16207"],
  ["Presentes & Doações", "gift", "#be123c"],
  ["Outros", "circle-help", "#64748b"],
];

export function newId() {
  return crypto.randomUUID();
}

function seed(): GuestState {
  return {
    version: 1,
    categories: BASE.map(([name, icon, color]) => ({
      id: newId(),
      name,
      icon,
      color,
      origin: "base" as const,
      archived: false,
    })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    expenses: [],
    incomes: [],
    rules: [],
    corrections: [],
  };
}

function parse(raw: string | null): GuestState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as GuestState;
    return data?.version === 1 && Array.isArray(data.categories) ? data : null;
  } catch {
    return null;
  }
}

let state: GuestState | null = null;
const listeners = new Set<() => void>();

function read(): GuestState {
  if (!state) {
    state = parse(localStorage.getItem(GUEST_KEY)) ?? seed();
    if (!localStorage.getItem(GUEST_KEY)) persist(state);
  }
  return state;
}

function persist(next: GuestState) {
  try {
    localStorage.setItem(GUEST_KEY, JSON.stringify(next));
  } catch {
    throw new Error("O navegador não deixou salvar (armazenamento cheio ou bloqueado).");
  }
}

function emit() {
  listeners.forEach((l) => l());
}

/** Lê o estado atual (só no navegador). */
export function getGuestState() {
  return read();
}

/** Aplica uma mudança, salva e avisa a tela. Lança erro se não conseguir salvar. */
export function updateGuestState(fn: (draft: GuestState) => GuestState) {
  const next = fn(read());
  persist(next);
  state = next;
  emit();
}

export function resetGuestState() {
  localStorage.removeItem(GUEST_KEY);
  state = null;
  read();
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Outra aba mudou os dados: recarrega daqui também.
  const onStorage = (e: StorageEvent) => {
    if (e.key !== GUEST_KEY) return;
    state = parse(e.newValue) ?? seed();
    emit();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** null durante a renderização no servidor e antes da hidratação. */
export function useGuestState(): GuestState | null {
  return useSyncExternalStore(subscribe, read, () => null);
}
