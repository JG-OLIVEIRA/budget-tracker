"use client";

import { useGuestState } from "@/lib/guest/store";
import { CategoriesView } from "@/components/views/categories-view";
import { GuestLoading } from "../loading-state";

export default function GuestCategoriesPage() {
  const state = useGuestState();
  const counts = new Map<string, number>();
  for (const e of state?.expenses ?? []) {
    if (e.category_id) counts.set(e.category_id, (counts.get(e.category_id) ?? 0) + 1);
  }
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Categorias e regras</h1>
      {state ? <CategoriesView categories={state.categories} rules={state.rules} counts={counts} /> : <GuestLoading />}
    </main>
  );
}
