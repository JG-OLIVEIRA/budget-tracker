import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { loadCategories } from "@/lib/data";
import type { MerchantRule } from "@/lib/types";
import { CategoryItem, NewCategoryForm, RuleForm, RuleItem } from "@/components/category-manager";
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
  const active = categories.filter((c) => !c.archived);
  const sorted = [...active, ...categories.filter((c) => c.archived)];

  return (
    <>
      <section className="cartao flex flex-col gap-3" aria-labelledby="cat-titulo">
        <h2 id="cat-titulo" className="text-xl font-bold">
          Categorias
        </h2>
        <NewCategoryForm />
        <ul>
          {sorted.map((c) => (
            <CategoryItem
              key={c.id}
              category={c}
              others={active.filter((o) => o.id !== c.id)}
              count={counts.get(c.id) ?? 0}
            />
          ))}
        </ul>
        <p className="text-sm text-grafite">
          Arquivar esconde a categoria das listas sem apagar os gastos antigos. Mesclar move tudo para outra e apaga esta.
        </p>
      </section>

      <section className="cartao flex flex-col gap-3" aria-labelledby="regras-titulo">
        <div>
          <h2 id="regras-titulo" className="text-xl font-bold">
            Regras por estabelecimento
          </h2>
          <p className="text-sm text-grafite">
            Quando você corrige o mesmo estabelecimento 2 vezes para a mesma categoria, nasce uma regra: os próximos
            gastos dele são categorizados na hora, sem IA.
          </p>
        </div>
        <RuleForm categories={active} />
        {rules.length ? (
          <ul>
            {rules.map((r) => (
              <RuleItem key={r.id} rule={r} categories={categories} />
            ))}
          </ul>
        ) : (
          <p className="text-grafite">Nenhuma regra ainda.</p>
        )}
      </section>
    </>
  );
}
