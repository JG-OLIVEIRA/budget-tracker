"use client";

import { useActionState, useState } from "react";
import { useApi } from "./api-context";
import { formatBRL } from "@/lib/format";
import type { ActionResult, Category } from "@/lib/types";

/** "IA sugere criar Academia para 'smart fit 99,90'" → Aceitar / Renomear / Recusar (fluxo §8.3). */
export function ProposalCard({
  id,
  proposedName,
  expense,
  categories,
}: {
  id: string;
  proposedName: string;
  expense: { raw_text: string; amount_cents: number } | null;
  categories: Category[];
}) {
  const [mode, setMode] = useState<"idle" | "rename" | "reject">("idle");
  const { api } = useApi();
  const [acceptState, accept, accepting] = useActionState(
    (prev: ActionResult | null, fd: FormData) => api.acceptProposal(prev, fd),
    null,
  );
  const [rejectState, reject, rejecting] = useActionState(
    (prev: ActionResult | null, fd: FormData) => api.rejectProposal(prev, fd),
    null,
  );
  const error = (acceptState && !acceptState.ok && acceptState.error) || (rejectState && !rejectState.ok && rejectState.error);

  return (
    <li className="cartao flex flex-col gap-2">
      <p>
        A IA sugere criar <strong>{proposedName}</strong>
        {expense && (
          <>
            {" "}
            para “{expense.raw_text}” <span className="valor text-grafite">({formatBRL(expense.amount_cents)})</span>
          </>
        )}
      </p>

      {mode === "idle" && (
        <div className="flex flex-wrap gap-2">
          <form action={accept}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="name" value={proposedName} />
            <button className="botao h-9 text-sm" disabled={accepting}>
              {accepting ? "Criando…" : "Aceitar"}
            </button>
          </form>
          <button className="botao-sec h-9 text-sm" onClick={() => setMode("rename")}>
            Renomear
          </button>
          <button className="botao-sec h-9 text-sm" onClick={() => setMode("reject")}>
            Recusar
          </button>
        </div>
      )}

      {mode === "rename" && (
        <form action={accept} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          <label className="flex flex-col">
            <span className="rotulo">Nome da categoria</span>
            <input name="name" className="campo" defaultValue={proposedName} maxLength={60} required autoFocus />
          </label>
          <button className="botao" disabled={accepting}>
            Criar
          </button>
          <button type="button" className="botao-sec" onClick={() => setMode("idle")}>
            Voltar
          </button>
        </form>
      )}

      {mode === "reject" && (
        <form action={reject} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          <label className="flex flex-col">
            <span className="rotulo">Deixar o gasto em</span>
            <select name="categoryId" className="campo" defaultValue="">
              <option value="">Outros (como está)</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <button className="botao" disabled={rejecting}>
            Recusar
          </button>
          <button type="button" className="botao-sec" onClick={() => setMode("idle")}>
            Voltar
          </button>
        </form>
      )}

      {error && (
        <p role="alert" className="text-sm text-margem">
          {error}
        </p>
      )}
    </li>
  );
}
