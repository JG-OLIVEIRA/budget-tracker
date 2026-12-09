"use client";

import { useRef, useState, useTransition } from "react";
import { useApi } from "./api-context";
import { centsToInput, formatBRL } from "@/lib/format";
import type { Draft } from "@/lib/pipeline";
import type { Category } from "@/lib/types";

type Edit = { description: string; amount: string; spentOn: string; categoryId: string; paymentMethod: string };

export function QuickAdd({ categories, today }: { categories: Category[]; today: string }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [edit, setEdit] = useState<Edit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  const { api, guest } = useApi();

  function reset(message?: string | null) {
    setDraft(null);
    setEdit(null);
    setText("");
    setError(null);
    setNotice(message ?? null);
    inputRef.current?.focus();
  }

  function onPreview(e: React.FormEvent) {
    e.preventDefault();
    if (pending || !text.trim()) return;
    setError(null);
    setNotice(null);
    start(async () => {
      const res = await api.previewExpense(text);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setDraft(res.data);
      setEdit({
        description: res.data.description,
        amount: res.data.amountCents ? centsToInput(res.data.amountCents) : "",
        spentOn: res.data.spentOn,
        categoryId: res.data.categoryId ?? "",
        paymentMethod: "",
      });
      // Enter de novo salva (fluxo §8.1); sem valor, o foco vai para o campo de valor.
      requestAnimationFrame(() => {
        if (res.data.amountCents) saveRef.current?.focus();
        else document.getElementById("qa-amount")?.focus();
      });
    });
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || !edit || pending) return;
    start(async () => {
      const res = await api.saveExpense({
        rawText: draft.rawText,
        description: edit.description,
        amount: edit.amount,
        spentOn: edit.spentOn,
        categoryId: edit.categoryId || null,
        paymentMethod: edit.paymentMethod || null,
        suggestedCategoryId: draft.categoryId,
        merchant: draft.merchant,
        merchantNormalized: draft.merchantNormalized,
        confidence: draft.confidence,
        reason: draft.reason,
        needsReview: draft.needsReview,
        ruleId: draft.ruleId,
        proposedCategory: draft.proposedCategory,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      reset(res.data.message ?? `Anotado: ${edit.description} · ${formatAmount(edit.amount)}`);
    });
  }

  const suggested = categories.find((c) => c.id === draft?.categoryId);
  const changed = edit && draft && edit.categoryId !== (draft.categoryId ?? "");

  return (
    <div>
      <form onSubmit={onPreview} className="flex items-end gap-3">
        <div className="flex-1">
          <label htmlFor="qa-text" className="rotulo">
            Anote um gasto
          </label>
          <input
            id="qa-text"
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (draft) {
                setDraft(null);
                setEdit(null);
              }
            }}
            placeholder="ifood sexta 58,40"
            autoComplete="off"
            enterKeyHint="go"
            maxLength={300}
            className="campo-pauta"
            aria-describedby={error ? "qa-erro" : undefined}
          />
        </div>
        {!draft && (
          <button type="submit" disabled={pending || !text.trim()} className="botao mb-[-0.25rem]">
            {pending ? "Lendo…" : "Anotar"}
          </button>
        )}
      </form>

      {error && (
        <p id="qa-erro" role="alert" className="text-sm font-medium text-margem">
          {error}
        </p>
      )}
      {notice && !draft && (
        <p role="status" className="text-sm font-semibold text-confirmado">
          {notice}
        </p>
      )}

      {draft && edit && (
        <form
          onSubmit={onSave}
          onKeyDown={(e) => {
            if (e.key === "Escape") reset();
          }}
          className="mt-4 rounded-lg border border-pauta bg-papel/60 p-3"
          aria-label="Prévia do gasto"
        >
          <p className="text-sm text-grafite">
            {draft.source === "rule" && "Pela sua regra: "}
            {draft.source === "ai" && (guest ? "Sugestão: " : "A IA sugere: ")}
            {draft.source === "fallback" && (guest ? "Sem palpite: " : "Sem IA agora: ")}
            <strong className="text-tinta">{suggested?.name ?? "sem categoria"}</strong>
            {draft.confidence !== null && ` · ${Math.round(draft.confidence * 100)}%`}
            {draft.reason && <span className="block leading-6">{draft.reason}</span>}
          </p>
          {draft.proposedCategory && !changed && (
            <p className="text-sm leading-6">
              A IA sugere criar a categoria <strong>{draft.proposedCategory}</strong>. O gasto entra em Outros e a
              proposta vai para a fila de revisão.
            </p>
          )}
          {draft.needsReview && !draft.proposedCategory && !changed && (
            <p className="text-sm leading-6 text-margem">Confiança baixa: o gasto vai para a fila de revisão.</p>
          )}

          <div className="mt-2 grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Field label="Descrição">
              <input
                className="campo"
                value={edit.description}
                onChange={(e) => setEdit({ ...edit, description: e.target.value })}
                maxLength={200}
                required
              />
            </Field>
            <Field label="Valor (R$)">
              <input
                id="qa-amount"
                className="campo valor"
                inputMode="decimal"
                value={edit.amount}
                onChange={(e) => setEdit({ ...edit, amount: e.target.value })}
                placeholder="0,00"
                required
              />
            </Field>
            <Field label="Data">
              <input
                type="date"
                className="campo"
                value={edit.spentOn}
                max={today}
                onChange={(e) => setEdit({ ...edit, spentOn: e.target.value })}
                required
              />
            </Field>
            <Field label="Categoria">
              <select
                className="campo"
                value={edit.categoryId}
                onChange={(e) => setEdit({ ...edit, categoryId: e.target.value })}
              >
                <option value="">Sem categoria</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Pagamento (opcional)">
              <input
                className="campo"
                list="formas-pagamento"
                value={edit.paymentMethod}
                onChange={(e) => setEdit({ ...edit, paymentMethod: e.target.value })}
                maxLength={30}
                placeholder="Pix, crédito…"
              />
            </Field>
            <div className="flex items-end gap-2">
              <button ref={saveRef} type="submit" disabled={pending} className="botao flex-1">
                {pending ? "Salvando…" : "Salvar ↵"}
              </button>
              <button type="button" onClick={() => reset()} className="botao-sec" disabled={pending}>
                Cancelar
              </button>
            </div>
          </div>
          {changed && (
            <p className="mt-2 text-sm leading-6 text-grafite">
              Sua escolha vai ser registrada como correção, para o app aprender.
            </p>
          )}
          <PaymentOptions />
        </form>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col">
      <span className="rotulo">{label}</span>
      {children}
    </label>
  );
}

export function PaymentOptions() {
  return (
    <datalist id="formas-pagamento">
      <option value="Pix" />
      <option value="Crédito" />
      <option value="Débito" />
      <option value="Dinheiro" />
      <option value="Boleto" />
      <option value="VR/VA" />
    </datalist>
  );
}

function formatAmount(amount: string) {
  const n = Number(amount.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? formatBRL(Math.round(n * 100)) : amount;
}
