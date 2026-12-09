import type { Category, MerchantRule } from "@/lib/types";
import { CategoryItem, NewCategoryForm, RuleForm, RuleItem } from "../category-manager";

/** Categorias (criar, renomear, arquivar, mesclar) e regras por estabelecimento. */
export function CategoriesView({
  categories,
  rules,
  counts,
}: {
  categories: Category[];
  rules: MerchantRule[];
  counts: Map<string, number>;
}) {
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
