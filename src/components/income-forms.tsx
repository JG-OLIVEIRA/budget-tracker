"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { useApi } from "./api-context";
import type { ActionResult } from "@/lib/types";

function Feedback({ state, ok }: { state: ActionResult | null; ok: string }) {
  if (!state) return null;
  return (
    <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "font-semibold text-confirmado" : "text-alerta"}`}>
      {state.ok ? ok : state.error}
    </p>
  );
}

/** Cadastro do salário (recorrente) ou de uma entrada avulsa. */
export function IncomeForm({ recurring, today }: { recurring: boolean; today: string }) {
  const formRef = useRef<HTMLFormElement>(null);
  const { api } = useApi();
  const [state, action, pending] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await api.saveIncome(prev, fd);
    if (res.ok) formRef.current?.reset();
    return res;
  }, null);

  return (
    <form
      ref={formRef}
      action={action}
      className={`grid gap-3 ${recurring ? "sm:grid-cols-[2fr_1fr_1fr_6rem_auto]" : "sm:grid-cols-[2fr_1fr_1fr_auto]"}`}
    >
      {recurring && <input type="hidden" name="recurring" value="on" />}
      <label className="flex flex-col">
        <span className="rotulo">{recurring ? "Nome" : "De onde veio"}</span>
        <input
          name="description"
          className="campo"
          defaultValue={recurring ? "Salário" : ""}
          placeholder={recurring ? "Salário" : "Freela, 13º, reembolso…"}
          maxLength={80}
          required
        />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">{recurring ? "Valor líquido" : "Valor"} (R$)</span>
        <input name="amount" className="campo valor" inputMode="decimal" placeholder="0,00" required />
      </label>
      <label className="flex flex-col">
        <span className="rotulo">{recurring ? "Desde" : "Data"}</span>
        <input
          name="receivedOn"
          type={recurring ? "month" : "date"}
          className="campo"
          defaultValue={recurring ? today.slice(0, 7) : today}
          required
        />
      </label>
      {recurring && (
        <label className="flex flex-col">
          <span className="rotulo">Cai dia</span>
          <input name="payDay" type="number" min={1} max={31} className="campo valor" placeholder="5" />
        </label>
      )}
      <div className="flex items-end">
        <button className="botao w-full" disabled={pending}>
          {pending ? "Salvando…" : recurring ? "Salvar salário" : "Adicionar"}
        </button>
      </div>
      <div className={recurring ? "sm:col-span-5" : "sm:col-span-4"}>
        <Feedback state={state} ok={recurring ? "Salário salvo. Ele conta em todo mês a partir de agora." : "Entrada adicionada."} />
      </div>
    </form>
  );
}

/** Ajusta o valor do salário a partir deste mês, mantendo os meses anteriores. */
export function SalaryActions({ id, description }: { id: string; description: string }) {
  const [open, setOpen] = useState(false);
  const { api } = useApi();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [state, action, saving] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await api.changeSalary(prev, fd);
    if (res.ok) setOpen(false);
    return res;
  }, null);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button className="botao-sec h-9 text-sm" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          Mudou de valor
        </button>
        <button
          className="botao-sec h-9 text-sm"
          disabled={pending}
          onClick={() =>
            confirm(`Parar de contar “${description}” a partir deste mês? Os meses anteriores continuam com ele.`) &&
            start(async () => {
              const res = await api.endIncome(id);
              if (!res.ok) setError(res.error);
            })
          }
        >
          Parar de contar
        </button>
      </div>
      {open && (
        <form action={action} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="id" value={id} />
          <label className="flex flex-col">
            <span className="rotulo">Novo valor a partir deste mês (R$)</span>
            <input name="amount" className="campo valor" inputMode="decimal" placeholder="0,00" required autoFocus />
          </label>
          <button className="botao" disabled={saving}>
            {saving ? "Salvando…" : "Salvar"}
          </button>
        </form>
      )}
      <Feedback state={state} ok="Valor atualizado." />
      {error && (
        <p role="alert" className="text-sm text-alerta">
          {error}
        </p>
      )}
    </div>
  );
}

export function DeleteIncomeButton({ id, description }: { id: string; description: string }) {
  const { api } = useApi();
  const [pending, start] = useTransition();
  return (
    <button
      className="text-sm font-semibold text-grafite underline-offset-4 hover:text-alerta hover:underline"
      disabled={pending}
      onClick={() =>
        confirm(`Apagar “${description}” de todos os meses?`) &&
        start(async () => {
          await api.deleteIncome(id);
        })
      }
    >
      {pending ? "Apagando…" : "Apagar"}
    </button>
  );
}

/** Dia em que o salário cai. Muda só o dia, sem mexer no histórico de valores. */
export function PayDayEditor({ id, payDay }: { id: string; payDay: number | null }) {
  const { api } = useApi();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!editing) {
    return (
      <p className="text-sm text-grafite">
        {payDay ? `Cai todo dia ${payDay}.` : "Dia do pagamento não informado."}{" "}
        <button className="link" onClick={() => setEditing(true)}>
          {payDay ? "Mudar dia" : "Informar dia"}
        </button>
      </p>
    );
  }
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      action={(fd) =>
        start(async () => {
          const res = await api.setPayDay(id, String(fd.get("payDay") ?? ""));
          if (res.ok) {
            setEditing(false);
            setError(null);
          } else setError(res.error);
        })
      }
    >
      <label className="flex flex-col">
        <span className="rotulo">Cai dia</span>
        <input
          name="payDay"
          type="number"
          min={1}
          max={31}
          defaultValue={payDay ?? ""}
          className="campo valor w-24"
          autoFocus
        />
      </label>
      <button className="botao h-9 text-sm" disabled={pending}>
        {pending ? "Salvando…" : "Salvar"}
      </button>
      <button type="button" className="botao-sec h-9 text-sm" onClick={() => setEditing(false)}>
        Cancelar
      </button>
      {error && (
        <p role="alert" className="w-full text-sm text-alerta">
          {error}
        </p>
      )}
    </form>
  );
}
