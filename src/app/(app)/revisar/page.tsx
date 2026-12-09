import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { loadCategories } from "@/lib/data";
import { todayISO } from "@/lib/format";
import { EXPENSE_COLUMNS, type Expense } from "@/lib/types";
import { ExpenseRow } from "@/components/expense-row";
import { ProposalCard } from "@/components/proposal-card";
import { LoadError } from "@/components/load-error";

export const metadata = { title: "Revisar · Budget Tracker" };

export default function ReviewPage() {
  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Revisar</h1>
        <p className="text-grafite">
          Gastos em que a IA ficou em dúvida e sugestões de categoria nova. Cada correção ensina a IA.
        </p>
      </div>
      <Suspense fallback={<p className="text-grafite">Carregando fila…</p>}>
        <ReviewBody />
      </Suspense>
    </main>
  );
}

async function ReviewBody() {
  const { supabase } = await requireUser();
  const today = todayISO();
  let categories;
  try {
    categories = await loadCategories(supabase, { includeArchived: true });
  } catch (e) {
    return <LoadError error={e} />;
  }

  const [proposalsRes, expensesRes] = await Promise.all([
    supabase
      .from("category_proposals")
      .select("id, proposed_name, expense_id, expense:expenses(raw_text, amount_cents)")
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("expenses")
      .select(EXPENSE_COLUMNS)
      .eq("needs_review", true)
      .order("spent_on", { ascending: false })
      .limit(200),
  ]);
  if (expensesRes.error) return <LoadError error={new Error(expensesRes.error.message)} />;

  const proposals = (proposalsRes.data ?? []) as unknown as {
    id: string;
    proposed_name: string;
    expense_id: string | null;
    expense: { raw_text: string; amount_cents: number } | null;
  }[];
  const expenses = expensesRes.data as Expense[];
  const proposalExpenseIds = new Set(proposals.map((p) => p.expense_id));
  const active = categories.filter((c) => !c.archived);

  if (!proposals.length && !expenses.length) {
    return <p className="cartao text-grafite">Tudo revisado. Nada esperando por você.</p>;
  }

  return (
    <>
      {proposals.length > 0 && (
        <section aria-labelledby="prop-titulo" className="flex flex-col gap-3">
          <h2 id="prop-titulo" className="text-xl font-bold">
            Novas categorias sugeridas
          </h2>
          <ul className="flex flex-col gap-3">
            {proposals.map((p) => (
              <ProposalCard
                key={p.id}
                id={p.id}
                proposedName={p.proposed_name}
                expense={p.expense}
                categories={active}
              />
            ))}
          </ul>
        </section>
      )}

      {expenses.length > 0 && (
        <section aria-labelledby="gastos-rev-titulo" className="cartao">
          <h2 id="gastos-rev-titulo" className="text-xl font-bold">
            Gastos para conferir
          </h2>
          <p className="text-sm text-grafite">Confirme a categoria ou escolha outra na lista.</p>
          <ul>
            {expenses
              .filter((e) => !proposalExpenseIds.has(e.id))
              .map((e) => (
                <ExpenseRow key={e.id} expense={e} categories={categories} today={today} showReview />
              ))}
          </ul>
        </section>
      )}
    </>
  );
}
