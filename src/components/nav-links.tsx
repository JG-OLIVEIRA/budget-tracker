"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Painel" },
  { href: "/gastos", label: "Gastos" },
  { href: "/renda", label: "Renda" },
  { href: "/revisar", label: "Revisar" },
  { href: "/categorias", label: "Categorias" },
  { href: "/relatorios", label: "Resumos" },
] as const;

export function NavLinks({ reviewCount, base = "" }: { reviewCount: number; base?: string }) {
  const pathname = usePathname();
  // Convidado: sem resumos mensais (precisam da IA).
  const links = base ? LINKS.filter((l) => l.href !== "/relatorios") : LINKS;
  return (
    <ul className="flex justify-start gap-6 border-y border-tinta/25 sm:justify-center">
      {links.map((l) => {
        const href = l.href === "/" ? base || "/" : `${base}${l.href}`;
        const active = l.href === "/" ? pathname === href : pathname.startsWith(href);
        return (
          <li key={l.href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`-mb-px inline-flex h-11 items-center gap-1.5 border-b-4 pt-1 text-[0.9375rem] font-semibold whitespace-nowrap ${
                active ? "border-destaque text-tinta" : "border-transparent text-grafite hover:border-tinta hover:text-tinta"
              }`}
            >
              {l.label}
              {l.href === "/revisar" && reviewCount > 0 && (
                <span
                  className="valor min-w-5 bg-destaque px-1.5 text-center text-xs leading-5 text-folha"
                >
                  {reviewCount}
                  <span className="sr-only"> para revisar</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
