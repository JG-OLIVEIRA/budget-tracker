"use client";

import { useActionState, useRef } from "react";
import { useApi } from "./api-context";
import type { Category } from "@/lib/types";
import { PaymentOptions } from "./quick-add";

/** Formulário estruturado (RF1.3). Sem categoria escolhida, a IA categoriza pela descrição. */
export function ManualExpenseForm({ categories, today }: { categories: Category[]; today: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { api, guest } = useApi();
  const [state, action, pending] = useActionState(
    async (prev: Awaited<ReturnType<typeof api.createExpenseManual>> | null, fd: FormData) => {
      const res = await api.createExpenseManual(prev, fd);
      if (res.ok) formRef.current?.reset();
      return res;
    },
    null,
  );

  return (
    <form ref={formRef} action={action} className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col sm:col-span-2">
        <span className="rotulo">Descrição</span>
        <input name="description" className="campo" placeholder="Mercado Extra" maxLength={200} required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Valor (R$)</span>
        <input name="amount" className="campo valor" inputMode="decimal" placeholder="0,00" required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Data</span>
        <input name="spentOn" type="date" className="campo" defaultValue={today} max={today} required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Categoria</span>
        <select name="categoryId" className="campo" defaultValue="">
          <option value="">{guest ? "Escolher automaticamente" : "Deixar a IA escolher"}</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Pagamento (opcional)</span>
        <input name="paymentMethod" className="campo" list="formas-pagamento" maxLength={30} />
        <PaymentOptions />
      </label>
      {state && (
        <p
          role={state.ok ? "status" : "alert"}
          className={`text-sm sm:col-span-2 ${state.ok ? "font-semibold text-confirmado" : "text-alerta"}`}
        >
          {state.ok ? (state.data.message ?? "Gasto salvo.") : state.error}
        </p>
      )}
      <div className="sm:col-span-2">
        <button className="botao" disabled={pending}>
          {pending ? "Salvando…" : "Salvar gasto"}
        </button>
      </div>
    </form>
  );
}
