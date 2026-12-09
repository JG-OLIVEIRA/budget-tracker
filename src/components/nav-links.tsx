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
    <ul className="flex gap-5 border-b border-fio">
      {links.map((l) => {
        const href = l.href === "/" ? base || "/" : `${base}${l.href}`;
        const active = l.href === "/" ? pathname === href : pathname.startsWith(href);
        return (
          <li key={l.href}>
            <Link
              href={href}
              aria-current={active ? "page" : undefined}
              className={`-mb-px inline-flex h-11 items-center gap-1.5 border-b-2 text-sm font-semibold whitespace-nowrap ${
                active ? "border-tinta text-tinta" : "border-transparent text-grafite hover:border-fio hover:text-tinta"
              }`}
            >
              {l.label}
              {l.href === "/revisar" && reviewCount > 0 && (
                <span
                  className="valor min-w-5 rounded-full bg-alerta px-1.5 text-center text-xs leading-5 text-folha"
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
