import { Suspense } from "react";
import { requireUser } from "@/lib/auth";
import { loadIncomes } from "@/lib/data";
import { monthEnd, monthOf, todayISO } from "@/lib/format";
import { IncomeView } from "@/components/views/income-view";
import { LoadError } from "@/components/load-error";

export const metadata = { title: "Renda · Budget Tracker" };

export default function IncomePage() {
  return (
    <main className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight">Renda</h1>
        <p className="text-grafite">Seu salário e outras entradas, para o painel mostrar quanto sobra no mês.</p>
      </div>
      <Suspense fallback={<p className="text-grafite">Carregando renda…</p>}>
        <IncomeBody />
      </Suspense>
    </main>
  );
}

async function IncomeBody() {
  const { supabase } = await requireUser();
  const today = todayISO();
  const month = monthOf(today);

  let incomes;
  try {
    incomes = await loadIncomes(supabase);
  } catch (e) {
    return <LoadError error={e} />;
  }
  const { data: spentRows } = await supabase
    .from("expenses")
    .select("amount_cents")
    .gte("spent_on", month)
    .lte("spent_on", monthEnd(month));
  const spent = (spentRows ?? []).reduce((s, r) => s + r.amount_cents, 0);

  return <IncomeView base="" today={today} incomes={incomes} spent={spent} />;
}
