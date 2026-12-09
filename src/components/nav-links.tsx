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

export function NavLinks({ reviewCount }: { reviewCount: number }) {
  const pathname = usePathname();
  return (
    <ul className="flex gap-1">
      {LINKS.map((l) => {
        const active = l.href === "/" ? pathname === "/" : pathname.startsWith(l.href);
        return (
          <li key={l.href}>
            <Link
              href={l.href}
              aria-current={active ? "page" : undefined}
              className={`inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold whitespace-nowrap ${
                active ? "bg-tinta text-folha" : "text-grafite hover:text-tinta"
              }`}
            >
              {l.label}
              {l.href === "/revisar" && reviewCount > 0 && (
                <span
                  className={`rounded-full px-1.5 text-xs leading-5 ${active ? "bg-folha text-tinta" : "bg-margem text-white"}`}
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
