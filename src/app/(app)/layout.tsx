import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { NavLinks } from "@/components/nav-links";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-20 sm:px-6">
      <header className="relative pt-3">
        <form action="/auth/signout" method="post" className="absolute top-3 right-0">
          <button className="-mr-3 h-10 px-3 text-sm font-semibold text-grafite underline-offset-4 hover:text-tinta hover:underline">
            Sair
          </button>
        </form>
        <p className="marca py-5 text-center">Budget Tracker</p>
        <nav aria-label="Principal" className="mb-8 w-full overflow-x-auto">
          <Suspense fallback={<NavLinks reviewCount={0} />}>
            <NavWithCount />
          </Suspense>
        </nav>
      </header>
      {children}
    </div>
  );
}

async function NavWithCount() {
  const { supabase } = await requireUser();
  const [expenses, proposals] = await Promise.all([
    supabase.from("expenses").select("id", { count: "exact", head: true }).eq("needs_review", true),
    supabase.from("category_proposals").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);
  return <NavLinks reviewCount={(expenses.count ?? 0) + (proposals.count ?? 0)} />;
}
