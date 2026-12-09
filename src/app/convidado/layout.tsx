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
        <header className="relative pt-3">
          <p className="chapeu absolute top-3 left-0 hidden leading-10 sm:block">Modo convidado</p>
          <Link
            href="/login"
            className="absolute top-3 right-0 -mr-3 inline-flex h-10 items-center px-3 text-sm font-semibold text-grafite underline-offset-4 hover:text-tinta hover:underline"
          >
            Entrar com e-mail
          </Link>
          <p className="marca pt-12 pb-5 text-center sm:pt-5">Budget Tracker</p>
          <nav aria-label="Principal" className="mb-8 w-full overflow-x-auto">
            <NavLinks reviewCount={reviewCount} base="/convidado" />
          </nav>
        </header>

        <p role="note" className="mb-6 border-l-4 border-destaque bg-folha py-2 pr-3 pl-3 text-sm leading-6 text-grafite">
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
