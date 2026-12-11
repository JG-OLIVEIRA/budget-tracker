"use client";

import { createContext, useContext } from "react";
import * as expenses from "@/app/actions/expenses";
import * as incomes from "@/app/actions/incomes";
import * as categories from "@/app/actions/categories";

/**
 * Operações que os componentes de tela usam. Logado = Server Actions (Supabase);
 * convidado = implementação local em localStorage, com as mesmas assinaturas.
 */
export const serverApi = {
  previewExpense: expenses.previewExpense,
  saveExpense: expenses.saveExpense,
  createExpenseManual: expenses.createExpenseManual,
  updateExpense: expenses.updateExpense,
  setExpenseCategory: expenses.setExpenseCategory,
  confirmExpense: expenses.confirmExpense,
  deleteExpense: expenses.deleteExpense,
  recategorizeExpense: expenses.recategorizeExpense,
  saveIncome: incomes.saveIncome,
  changeSalary: incomes.changeSalary,
  setPayDay: incomes.setPayDay,
  endIncome: incomes.endIncome,
  deleteIncome: incomes.deleteIncome,
  createCategory: categories.createCategory,
  updateCategory: categories.updateCategory,
  setCategoryArchived: categories.setCategoryArchived,
  mergeCategories: categories.mergeCategories,
  saveRule: categories.saveRule,
  deleteRule: categories.deleteRule,
  acceptProposal: categories.acceptProposal,
  rejectProposal: categories.rejectProposal,
};

export type Api = typeof serverApi;

type ApiContextValue = {
  api: Api;
  /** Prefixo das rotas: "" logado, "/convidado" no modo convidado. */
  base: string;
  guest: boolean;
};

const ApiContext = createContext<ApiContextValue>({ api: serverApi, base: "", guest: false });

export function ApiProvider({ value, children }: { value: ApiContextValue; children: React.ReactNode }) {
  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi() {
  return useContext(ApiContext);
}
