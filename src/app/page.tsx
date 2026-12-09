import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const EXEMPLOS = [
  { texto: "uber pro trabalho 23,90", categoria: "Transporte", cor: "#2563eb" },
  { texto: "padaria 18,50", categoria: "Alimentação", cor: "#16a34a" },
  { texto: "ifood sexta 58,40", categoria: "Restaurantes & Delivery", cor: "#ea580c" },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-linha px-4 py-linha">
      <header>
        <div className="flex items-center justify-between gap-4">
          <p className="text-sm font-semibold text-grafite">Budget Tracker</p>
          <form action="/auth/signout" method="post">
            <button className="-mr-3 h-linha rounded-full px-3 text-sm font-semibold text-grafite underline-offset-4 hover:text-tinta hover:underline">
              Sair
            </button>
          </form>
        </div>
        <Suspense fallback={<div className="h-[calc(var(--linha)*3)]" />}>
          <Cabecalho />
        </Suspense>
      </header>

      <section className="folha" aria-labelledby="gastos-titulo">
        <h2 id="gastos-titulo" className="text-xl font-bold">
          Nenhum gasto anotado este mês
        </h2>
        <p className="max-w-[60ch] text-grafite">
          Em breve você vai anotar gastos aqui do jeito que falaria. A categoria é preenchida sozinha:
        </p>
        <ul aria-label="Exemplos de anotação">
          {EXEMPLOS.map((e) => (
            <li key={e.texto} className="flex flex-wrap items-center justify-between gap-x-4">
              <span className="text-lg">{e.texto}</span>
              <span className="flex shrink-0 items-center gap-2 text-sm text-grafite">
                <span aria-hidden className="size-2 rounded-[2px]" style={{ background: e.cor }} />
                {e.categoria}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="categorias-titulo">
        <h2 id="categorias-titulo" className="font-bold">
          Suas categorias
        </h2>
        <Suspense fallback={<p className="text-grafite">Carregando categorias…</p>}>
          <ListaCategorias />
        </Suspense>
      </section>
    </main>
  );
}

async function Cabecalho() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login");

  const mes = new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    year: "numeric",
    timeZone: "America/Sao_Paulo",
  }).format(new Date());

  return (
    <div>
      <h1 className="text-[2.5rem] leading-[calc(var(--linha)*2)] font-extrabold tracking-tight first-letter:uppercase">
        {mes}
      </h1>
      <p className="truncate text-sm text-grafite">{data.claims.email}</p>
    </div>
  );
}

async function ListaCategorias() {
  const supabase = await createClient();
  const { data: categories, error } = await supabase
    .from("categories")
    .select("id, name, color")
    .eq("archived", false)
    .order("name");

  if (error) {
    return (
      <p role="alert" className="text-margem">
        Não foi possível carregar as categorias ({error.message}). Recarregue a página.
      </p>
    );
  }
  if (!categories?.length) {
    return (
      <p className="text-grafite">
        Nenhuma categoria ativa. Os gastos sem categoria vão para Outros.
      </p>
    );
  }

  return (
    <ul className="grid border-t border-pauta sm:grid-cols-2 sm:gap-x-8">
      {categories.map((c) => (
        <li key={c.id} className="flex items-center gap-3 border-b border-pauta leading-[calc(var(--linha)-1px)]">
          <span aria-hidden className="size-2.5 shrink-0 rounded-[2px]" style={{ background: c.color ?? "#64748b" }} />
          {c.name}
        </li>
      ))}
    </ul>
  );
}
