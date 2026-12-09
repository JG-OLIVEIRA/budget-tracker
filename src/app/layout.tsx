import type { Metadata } from "next";
import { Source_Sans_3, Source_Serif_4 } from "next/font/google";
import "./globals.css";

/* Texto: grotesca limpa, de jornal de economia. */
const texto = Source_Sans_3({
  variable: "--font-texto",
  subsets: ["latin"],
});

/* Manchetes e valores grandes: serifa transicional com tamanho óptico. */
const manchete = Source_Serif_4({
  variable: "--font-manchete",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "Budget Tracker",
  description: "Anote seus gastos como fala; a IA categoriza e aponta onde o dinheiro está escapando.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${manchete.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
