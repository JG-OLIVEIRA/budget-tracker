"use client";

import { useActionState } from "react";
import { requestMagicLink, type LoginState } from "./actions";

const initial: LoginState = { status: "idle" };

export function LoginForm({ error }: { error?: string }) {
  const [state, action, pending] = useActionState(requestMagicLink, initial);

  if (state.status === "sent") {
    return (
      <div role="status">
        <p className="font-semibold text-confirmado">Link enviado.</p>
        <p>{state.message}</p>
      </div>
    );
  }

  const message = state.status === "error" ? state.message : error;

  return (
    <form action={action} className="flex flex-col">
      <label htmlFor="email" className="rotulo">
        Seu e-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder="voce@exemplo.com"
        aria-invalid={message ? true : undefined}
        aria-describedby={message ? "email-erro" : undefined}
        className="campo-grande"
      />
      {message && (
        <p id="email-erro" role="alert" className="mt-2 text-sm font-medium text-alerta">
          {message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="botao mt-6 self-start"
      >
        {pending ? "Enviando link…" : "Enviar link de acesso"}
      </button>
    </form>
  );
}
