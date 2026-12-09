import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10">
      <header className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Budget Tracker</h1>
          <Suspense fallback={<p className="h-5 text-sm text-neutral-500" />}>
            <UserEmail />
          </Suspense>
        </div>
        <form action="/auth/signout" method="post">
          <button className="rounded-lg border border-neutral-300 px-3 py-1.5 text-sm dark:border-neutral-700">
            Sair
          </button>
        </form>
      </header>

      <section className="rounded-xl border border-dashed border-neutral-300 p-6 text-sm text-neutral-500 dark:border-neutral-700">
        Fase 0 concluída: autenticação e banco prontos. O lançamento de gastos com IA chega na Fase 1.
      </section>

      <section>
        <h2 className="mb-3 font-medium">Categorias</h2>
        <Suspense fallback={<p className="text-sm text-neutral-500">Carregando…</p>}>
          <CategoryList />
        </Suspense>
      </section>
    </main>
  );
}

async function UserEmail() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");
  return <p className="text-sm text-neutral-500">{data.claims.email}</p>;
}

async function CategoryList() {
  const supabase = await createClient();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id, name, color")
    .eq("archived", false)
    .order("name");

  if (error) {
    return <p className="text-sm text-red-600">Erro ao carregar categorias: {error.message}</p>;
  }
  if (!categories?.length) {
    return <p className="text-sm text-neutral-500">Nenhuma categoria encontrada.</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2">
      {categories.map((c) => (
        <li
          key={c.id}
          className="flex items-center gap-2 rounded-full border border-neutral-200 px-3 py-1 text-sm dark:border-neutral-800"
        >
          <span className="size-2.5 rounded-full" style={{ background: c.color ?? "#64748b" }} />
          {c.name}
        </li>
      ))}
    </ul>
  );
}
