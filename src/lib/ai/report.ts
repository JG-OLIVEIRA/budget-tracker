import "server-only";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic, INSIGHTS_MODEL } from "./client";
import { allowedNumbers, numbersAreGrounded } from "./insights";

/** Números do resumo, calculados em código (RF5.5). */
export type ReportFacts = {
  month: string;
  monthLabel: string;
  totalCents: number;
  incomeCents: number;
  previous: { monthLabel: string; totalCents: number }[];
  meanPreviousCents: number | null;
  rose: { category: string; fromCents: number; toCents: number; pct: number | null }[];
  fell: { category: string; fromCents: number; toCents: number; pct: number | null }[];
  topCategories: { category: string; totalCents: number; share: number }[];
  highlights: string[];
};

export type ReportContent = {
  facts: ReportFacts;
  ai: { summary: string; highlights: string[]; recommendations: string[] } | null;
  generatedAt: string;
};

const SYSTEM = `Você escreve o fechamento mensal de gastos pessoais, em português do Brasil, para a própria pessoa. Tom direto e amigável, sem julgamento.

Você recebe números já calculados. Regras:
- Use SOMENTE números presentes nos dados. Não calcule novos valores nem invente números.
- summary: 2 a 3 frases sobre o mês (total vs meses anteriores, o que mais pesou, saldo frente à renda se houver renda).
- highlights: até 3 destaques ou anomalias, uma frase cada, baseados nos dados.
- recommendations: exatamente 3 recomendações concretas para o próximo mês, uma frase cada.`;

const Output = z.object({
  summary: z.string(),
  highlights: z.array(z.string()),
  recommendations: z.array(z.string()),
});

export async function writeMonthlyReport(facts: ReportFacts): Promise<ReportContent["ai"]> {
  const response = await anthropic().beta.messages.parse(
    {
      model: INSIGHTS_MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Output) },
      messages: [{ role: "user", content: `Dados do mês (JSON):\n${JSON.stringify(facts, null, 1)}` }],
    },
    { timeout: 90_000 },
  );
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`resumo sem resposta válida (stop_reason: ${response.stop_reason})`);
  }
  const out = response.parsed_output;
  const allowed = allowedNumbers(JSON.stringify(factsForGrounding(facts)));
  const grounded = (s: string) => numbersAreGrounded(s, allowed);

  return {
    summary: grounded(out.summary) ? out.summary.trim() : "",
    highlights: out.highlights.filter(grounded).slice(0, 3),
    recommendations: out.recommendations.filter(grounded).slice(0, 3),
  };
}

/** Os mesmos números em reais formatados, como a IA tende a citá-los. */
function factsForGrounding(f: ReportFacts) {
  const r = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  return {
    ...f,
    _reais: [
      r(f.totalCents),
      r(f.incomeCents),
      r(Math.max(0, f.incomeCents - f.totalCents)),
      f.meanPreviousCents !== null ? r(f.meanPreviousCents) : "",
      ...f.previous.map((p) => r(p.totalCents)),
      ...[...f.rose, ...f.fell].flatMap((x) => [r(x.fromCents), r(x.toCents), r(Math.abs(x.toCents - x.fromCents))]),
      ...f.topCategories.flatMap((x) => [r(x.totalCents), String(Math.round(x.share * 100))]),
    ],
  };
}
