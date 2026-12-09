"use client";

import Link from "next/link";
import { ApiProvider } from "@/components/api-context";
import { NavLinks } from "@/components/nav-links";
import { guestApi } from "@/lib/guest/api";
import { resetGuestState, useGuestState } from "@/lib/guest/store";

const VALUE = { api: guestApi, base: "/convidado", guest: true };

/** Modo convidado: o mesmo app, com os dados só neste navegador (localStorage). */
export default function GuestLayout({ children }: { children: React.ReactNode }) {
  const state = useGuestState();
  const reviewCount = state?.expenses.filter((e) => e.needs_review).length ?? 0;

  return (
    <ApiProvider value={VALUE}>
      <div className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 pb-20 sm:px-6">
        <header className="flex flex-wrap items-center justify-between gap-x-4 pt-4">
          <p className="font-display text-xl font-semibold">
            Budget Tracker <span className="hidden font-sans text-sm font-semibold text-grafite sm:inline">modo convidado</span>
          </p>
          <Link
            href="/login"
            className="-mr-3 inline-flex h-10 items-center rounded-md px-3 text-sm font-semibold text-grafite underline-offset-4 hover:text-tinta hover:underline"
          >
            Entrar com e-mail
          </Link>
          <nav aria-label="Principal" className="mt-2 mb-6 w-full overflow-x-auto">
            <NavLinks reviewCount={reviewCount} base="/convidado" />
          </nav>
        </header>

        <p role="note" className="mb-6 border-l-2 border-guilhoche pl-3 text-sm leading-6 text-grafite">
          Seus dados ficam só neste navegador. Sem IA: a
          categoria vem de palavras-chave e das correções que você fizer.{" "}
          <button
            type="button"
            className="font-semibold text-tinta underline underline-offset-4 hover:text-alerta"
            onClick={() => {
              if (confirm("Apagar todos os dados do modo convidado neste navegador?")) resetGuestState();
            }}
          >
            Apagar dados
          </button>
        </p>

        {children}
      </div>
    </ApiProvider>
  );
}
