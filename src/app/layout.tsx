import type { Metadata } from "next";
import { Bodoni_Moda, Libre_Franklin } from "next/font/google";
import "./globals.css";

/* Texto: Franklin, a gótica dos impressos financeiros. */
const texto = Libre_Franklin({
  variable: "--font-texto",
  subsets: ["latin"],
});

/* Títulos e valores grandes: Bodoni com eixo de tamanho óptico, como numa cédula. */
const cedula = Bodoni_Moda({
  variable: "--font-cedula",
  subsets: ["latin"],
  axes: ["opsz"],
});

export const metadata: Metadata = {
  title: "Budget Tracker",
  description: "Anote seus gastos como fala; a IA categoriza e aponta onde o dinheiro está escapando.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${texto.variable} ${cedula.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
