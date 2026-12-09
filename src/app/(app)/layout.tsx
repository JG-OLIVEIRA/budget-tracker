import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { NavLinks } from "@/components/nav-links";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-20 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-x-4 pt-4">
        <p className="font-display text-xl font-semibold">Budget Tracker</p>
        <form action="/auth/signout" method="post">
          <button className="-mr-3 h-10 rounded-md px-3 text-sm font-semibold text-grafite underline-offset-4 hover:text-tinta hover:underline">
            Sair
          </button>
        </form>
        <nav aria-label="Principal" className="mt-2 mb-6 w-full overflow-x-auto">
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
