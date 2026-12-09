import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { loadCategories } from "@/lib/data";
import type { MerchantRule } from "@/lib/types";
import { CategoriesView } from "@/components/views/categories-view";
import { LoadError } from "@/components/load-error";

export const metadata = { title: "Categorias · Budget Tracker" };

export default function CategoriesPage() {
  return (
    <main className="flex flex-col gap-6">
      <h1 className="text-3xl font-extrabold tracking-tight">Categorias e regras</h1>
      <Suspense fallback={<p className="text-grafite">Carregando categorias…</p>}>
        <CategoriesBody />
      </Suspense>
    </main>
  );
}

async function CategoriesBody() {
  const { supabase } = await requireUser();
  let categories;
  try {
    categories = await loadCategories(supabase, { includeArchived: true });
  } catch (e) {
    return <LoadError error={e} />;
  }
  const [rulesRes, countsRes] = await Promise.all([
    supabase.from("merchant_rules").select("id, merchant_normalized, category_id, source, hits").order("merchant_normalized"),
    supabase.from("expenses").select("category_id").limit(10000),
  ]);
  const rules = (rulesRes.data ?? []) as MerchantRule[];
  const counts = new Map<string, number>();
  for (const r of countsRes.data ?? []) {
    if (r.category_id) counts.set(r.category_id, (counts.get(r.category_id) ?? 0) + 1);
  }
  return <CategoriesView categories={categories} rules={rules} counts={counts} />;
}
