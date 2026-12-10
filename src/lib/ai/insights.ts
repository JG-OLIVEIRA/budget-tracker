import "server-only";
import { z } from "zod";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { anthropic, INSIGHTS_MODEL } from "./client";
import type { Analysis } from "../attention";
import { formatBRL, monthLabel } from "../format";

export type InsightDraft = {
  categoryId: string | null;
  title: string;
  body: string;
  estimatedSavingCents: number | null;
  signalIndexes: number[];
};

/** Sinais abaixo disso não viram card nem vão para a IA. */
export const SIGNAL_MIN_SCORE = 15;

const SYSTEM = `Você é um consultor financeiro pessoal, direto e prático, escrevendo em português do Brasil para uma única pessoa que quer gastar menos.

Você recebe agregados do mês e sinais de atenção já calculados. Escreva de 1 a 3 cards de sugestão, priorizando os sinais de maior score.

Regras obrigatórias:
- Use SOMENTE números que aparecem nos dados recebidos (valores em R$, porcentagens, contagens). Não calcule, não arredonde de outro jeito e não invente números.
- estimated_saving_reais: economia mensal estimada em reais. Deve ser no máximo a diferença entre a projeção e a média da categoria, ou o valor citado no sinal. Use null quando não der para estimar com os dados.
- title: até 6 palavras (ex.: "Delivery acima do normal").
- diagnosis: uma frase com o fato e o número (ex.: "Delivery está 42% acima da sua média de 4 meses.").
- suggestion: uma ação concreta e específica para este mês, em uma ou duas frases. Nada genérico como "controle seus gastos".
- category: nome exato da categoria do sinal, ou null para cards sem categoria.
- signal_refs: índices dos sinais em que o card se baseia.
- Não repita sugestões que o usuário já dispensou, marcou como não úteis ou disse que já resolveu.
- Se não houver sinais relevantes, devolva uma lista vazia.`;

const Card = z.object({
  title: z.string(),
  diagnosis: z.string(),
  suggestion: z.string(),
  estimated_saving_reais: z.number().nullable(),
  category: z.string().nullable(),
  signal_refs: z.array(z.number()),
});
const Output = z.object({ cards: z.array(Card) });

export async function generateInsights(input: {
  analysis: Analysis;
  incomeCents: number;
  pastFeedback: { title: string; feedback: string }[];
}): Promise<InsightDraft[]> {
  const { analysis } = input;
  const signals = analysis.signals.filter((s) => s.score >= SIGNAL_MIN_SCORE).slice(0, 12);
  if (!signals.length) return [];

  const data = {
    mes: monthLabel(analysis.month),
    mes_em_andamento: analysis.isCurrentMonth,
    dias_decorridos: `${analysis.daysElapsed} de ${analysis.daysTotal}`,
    analise_aprendendo: analysis.coldStart,
    renda_do_mes: input.incomeCents ? formatBRL(input.incomeCents) : "não informada",
    gasto_ate_agora: formatBRL(analysis.totalCents),
    projecao_do_mes: formatBRL(analysis.projectedTotalCents),
    media_mensal_historica:
      analysis.meanTotalCents !== null ? formatBRL(analysis.meanTotalCents) : "sem histórico",
    categorias: analysis.categories.slice(0, 10).map((c) => ({
      categoria: c.name,
      gasto: formatBRL(c.actualCents),
      projecao: formatBRL(c.projectedCents),
      media: c.meanCents !== null ? formatBRL(c.meanCents) : null,
      lancamentos: c.count,
      score_atencao: c.score,
    })),
    sinais: signals.map((s, i) => ({ indice: i, tipo: s.type, score: s.score, fato: s.summary })),
    feedback_anterior: input.pastFeedback.slice(0, 15),
  };

  const response = await anthropic().beta.messages.parse(
    {
      model: INSIGHTS_MODEL,
      max_tokens: 4000,
      system: SYSTEM,
      // Recusa por engano em conteúdo financeiro comum: a API refaz no modelo reserva.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(Output) },
      messages: [{ role: "user", content: `Dados do mês (JSON):\n${JSON.stringify(data, null, 1)}` }],
    },
    { timeout: 60_000 },
  );
  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`insights sem resposta válida (stop_reason: ${response.stop_reason})`);
  }

  const allowed = allowedNumbers(JSON.stringify(data));
  const byName = new Map(analysis.categories.map((c) => [c.name.toLowerCase(), c]));

  return response.parsed_output.cards
    .slice(0, 3)
    .flatMap((card): InsightDraft[] => {
      const body = `${card.diagnosis.trim()} ${card.suggestion.trim()}`;
      const cat = card.category ? byName.get(card.category.toLowerCase()) : undefined;
      const refs = card.signal_refs.filter((i) => Number.isInteger(i) && i >= 0 && i < signals.length);
      const cap = cat
        ? Math.max(cat.projectedCents - (cat.meanCents ?? 0), Math.round(cat.projectedCents * 0.5))
        : analysis.projectedTotalCents;
      const saving =
        card.estimated_saving_reais !== null && card.estimated_saving_reais > 0
          ? Math.min(Math.round(card.estimated_saving_reais * 100), cap)
          : null;
      // RF5.2 / §10: card que cita número fora dos dados é descartado. A economia
      // estimada (já limitada acima) é o único número novo permitido.
      const citable = new Set(allowed);
      if (saving !== null) citable.add(saving / 100);
      if (!numbersAreGrounded(`${card.title} ${body}`, citable)) return [];
      return [
        {
          categoryId: cat?.categoryId ?? signals[refs[0]]?.categoryId ?? null,
          title: card.title.trim().slice(0, 80),
          body: body.slice(0, 600),
          estimatedSavingCents: saving,
          signalIndexes: refs,
        },
      ];
    });
}

/** Números citáveis: tudo que aparece nos dados enviados. */
export function allowedNumbers(text: string) {
  return new Set(extractNumbers(text));
}

/**
 * Aceita números pequenos (1–12: meses, "2 pedidos por semana") e qualquer um presente nos dados,
 * com folga de arredondamento: até 0,5 (R$ 450,50 → "R$ 451") ou 1% em valores grandes.
 * Uma contagem errada por 1 ("18 pedidos" quando são 17) não passa.
 */
export function numbersAreGrounded(text: string, allowed: Set<number>) {
  const allowedList = [...allowed];
  return extractNumbers(text).every(
    (n) => n <= 12 || allowed.has(n) || allowedList.some((a) => Math.abs(a - n) <= Math.max(0.5, a * 0.01)),
  );
}

function extractNumbers(text: string) {
  return [...text.matchAll(/\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?/g)].map((m) =>
    Number(m[0].replace(/\./g, "").replace(",", ".")),
  );
}
