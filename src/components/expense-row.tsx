"use client";

import { useActionState, useState, useTransition } from "react";
import { useApi } from "./api-context";
import { centsToInput, dateLabel, formatBRL } from "@/lib/format";
import type { Category, Expense } from "@/lib/types";
import { PaymentOptions } from "./quick-add";

export function ExpenseRow({
  expense,
  categories,
  today,
  showReview = false,
}: {
  expense: Expense;
  /** Categorias ativas (para escolher) + a atual, mesmo se arquivada. */
  categories: Category[];
  today: string;
  showReview?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const { api, guest } = useApi();
  const category = categories.find((c) => c.id === expense.category_id);
  const options = categories.filter((c) => !c.archived || c.id === expense.category_id);

  function run(fn: () => Promise<{ ok: boolean; error?: string; data?: { message: string | null } | undefined }>) {
    setMessage(null);
    start(async () => {
      const res = await fn();
      if (!res.ok) setMessage({ text: res.error ?? "Algo deu errado.", error: true });
      else if (res.data?.message) setMessage({ text: res.data.message });
    });
  }

  return (
    <li className="border-b border-pauta py-2 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span
          aria-hidden
          className="size-2.5 shrink-0 rounded-[2px]"
          style={{ background: category?.color ?? "#94a3b8" }}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold leading-6" title={expense.raw_text}>
            {expense.description}
          </p>
          <p className="text-sm leading-5 text-grafite">
            {dateLabel(expense.spent_on, today)}
            {expense.payment_method && ` · ${expense.payment_method}`}
            {expense.needs_review && (
              <span className="font-semibold text-margem">
                {" "}
                · revisar
                {expense.ai_confidence !== null && ` (${Math.round(expense.ai_confidence * 100)}%)`}
              </span>
            )}
          </p>
        </div>
        <span className="valor shrink-0 font-semibold">{formatBRL(expense.amount_cents)}</span>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <label className="sr-only" htmlFor={`cat-${expense.id}`}>
            Categoria de {expense.description}
          </label>
          <select
            id={`cat-${expense.id}`}
            className="campo h-9 flex-1 text-sm sm:w-48"
            value={expense.category_id ?? ""}
            disabled={pending}
            onChange={(e) => e.target.value && run(() => api.setExpenseCategory(expense.id, e.target.value))}
          >
            {!expense.category_id && <option value="">Sem categoria</option>}
            {options.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            className="botao-sec h-9 px-3 text-sm"
            onClick={() => setEditing((v) => !v)}
            aria-expanded={editing}
            aria-label={`Editar ${expense.description}`}
          >
            Editar
          </button>
        </div>
      </div>

      {showReview && expense.needs_review && (
        <div className="mt-2 flex flex-wrap items-center gap-2 pl-5">
          {expense.ai_reason && <p className="w-full text-sm leading-6 text-grafite">{expense.ai_reason}</p>}
          <button className="botao h-9 text-sm" disabled={pending} onClick={() => run(() => api.confirmExpense(expense.id))}>
            Está certo: {category?.name ?? "sem categoria"}
          </button>
          <button
            className="botao-sec h-9 text-sm"
            disabled={pending}
            onClick={() => run(() => api.recategorizeExpense(expense.id))}
          >
            {guest ? "Tentar de novo" : "Perguntar à IA de novo"}
          </button>
        </div>
      )}

      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className={`pl-5 text-sm leading-6 ${message.error ? "text-margem" : "font-semibold text-confirmado"}`}
        >
          {message.text}
        </p>
      )}

      {editing && (
        <EditForm
          expense={expense}
          categories={options}
          today={today}
          onDone={(msg) => {
            setEditing(false);
            if (msg) setMessage({ text: msg });
          }}
          onDelete={() =>
            confirm(`Excluir “${expense.description}”?`) && run(() => api.deleteExpense(expense.id))
          }
        />
      )}
    </li>
  );
}

function EditForm({
  expense,
  categories,
  today,
  onDone,
  onDelete,
}: {
  expense: Expense;
  categories: Category[];
  today: string;
  onDone: (message: string | null) => void;
  onDelete: () => void;
}) {
  const { api } = useApi();
  const [state, action, pending] = useActionState(async (prev: Awaited<ReturnType<typeof api.updateExpense>> | null, fd: FormData) => {
    const res = await api.updateExpense(prev, fd);
    if (res.ok) onDone(res.data.message);
    return res;
  }, null);

  return (
    <form action={action} className="mt-2 grid gap-3 rounded-lg bg-papel/60 p-3 sm:grid-cols-2">
      <input type="hidden" name="id" value={expense.id} />
      <label className="flex flex-col sm:col-span-2">
        <span className="rotulo">Descrição</span>
        <input name="description" className="campo" defaultValue={expense.description} maxLength={200} required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Valor (R$)</span>
        <input
          name="amount"
          className="campo valor"
          inputMode="decimal"
          defaultValue={centsToInput(expense.amount_cents)}
          required
        />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Data</span>
        <input name="spentOn" type="date" className="campo" defaultValue={expense.spent_on} max={today} required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Categoria</span>
        <select name="categoryId" className="campo" defaultValue={expense.category_id ?? ""} required>
          <option value="" disabled>
            Escolha…
          </option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col">
        <span className="rotulo">Pagamento</span>
        <input
          name="paymentMethod"
          className="campo"
          list="formas-pagamento"
          defaultValue={expense.payment_method ?? ""}
          maxLength={30}
        />
        <PaymentOptions />
      </label>
      {state && !state.ok && (
        <p role="alert" className="text-sm text-margem sm:col-span-2">
          {state.error}
        </p>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="botao" disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </button>
        <button type="button" className="botao-sec" onClick={() => onDone(null)}>
          Cancelar
        </button>
        <button type="button" className="botao-sec ml-auto text-margem" onClick={onDelete}>
          Excluir
        </button>
      </div>
    </form>
  );
}
