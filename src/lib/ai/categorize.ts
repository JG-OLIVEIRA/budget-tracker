import "server-only";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { anthropic, CATEGORIZE_MODEL } from "./client";

export type FewShot = { raw_text: string; category_name: string };

export type AiCategorization = {
  description: string;
  amountCents: number | null;
  spentOn: string | null;
  merchant: string | null;
  category: string;
  confidence: number;
  reason: string;
  newCategory: string | null;
};

const SYSTEM = `Você lê anotações de gastos pessoais escritas em português do Brasil, do jeito que a pessoa falaria ("uber pro trabalho 23,90", "ifood sexta 58,40", "mercado 312"), e devolve os dados estruturados.

Regras:
- description: descrição curta e limpa do gasto, em português, com inicial maiúscula (ex.: "Uber para o trabalho"). Sem valor nem data.
- amount: valor em reais como número (58.4 para "58,40"; vírgula é o separador decimal). null se o texto não tiver valor.
- date: data do gasto no formato YYYY-MM-DD. Interprete "hoje", "ontem", dias da semana (a ocorrência mais recente, sem passar de hoje) e datas como "12/11". null se o texto não indicar data.
- merchant: nome do estabelecimento ou serviço quando identificável (ex.: "iFood", "Uber", "Smart Fit", "Padaria"). null se não houver.
- category: escolha exatamente uma das categorias da lista.
- confidence: de 0 a 1, o quanto você tem certeza da categoria. Use menos de 0.6 quando o texto for ambíguo.
- reason: justificativa curta (até 12 palavras) para a categoria.
- new_category: só quando nenhuma categoria da lista serve bem e uma categoria nova e reutilizável faria sentido (ex.: "Academia"). Nesse caso, use a categoria de reserva indicada em category. Caso contrário, null.
- Os exemplos de correções do usuário mostram como ele categoriza; siga esse padrão quando o gasto for parecido.`;

export async function categorizeWithAi(input: {
  rawText: string;
  today: string;
  categories: string[];
  /** Nome atual da categoria de reserva ("Outros", se o usuário não renomeou). */
  fallbackName: string | null;
  fewShots: FewShot[];
}): Promise<AiCategorization> {
  const categoryNames = input.categories as [string, ...string[]];
  const Output = z.object({
    description: z.string(),
    amount: z.number().nullable(),
    date: z.string().nullable(),
    merchant: z.string().nullable(),
    category: z.enum(categoryNames),
    confidence: z.number(),
    reason: z.string(),
    new_category: z.string().nullable(),
  });

  const examples = input.fewShots.length
    ? `\n\nCorreções anteriores do usuário (texto → categoria correta):\n${input.fewShots
        .map((f) => `- "${f.raw_text}" → ${f.category_name}`)
        .join("\n")}`
    : "";

  const fallback = input.fallbackName ? `\nCategoria de reserva: ${input.fallbackName}` : "";

  const response = await anthropic().messages.parse(
    {
      model: CATEGORIZE_MODEL,
      max_tokens: 1024,
      system: SYSTEM,
      output_config: { effort: "low", format: zodOutputFormat(Output) },
      messages: [
        {
          role: "user",
          content: `Hoje é ${input.today}.\nCategorias: ${input.categories.join(" | ")}${fallback}${examples}\n\nAnotação: ${input.rawText}`,
        },
      ],
    },
    // Lançar um gasto precisa ser rápido (PRD §6): se a IA demorar, salva para revisar.
    { timeout: 10_000, maxRetries: 1 },
  );

  if (response.stop_reason === "refusal" || !response.parsed_output) {
    throw new Error(`categorização sem resposta válida (stop_reason: ${response.stop_reason})`);
  }
  const out = response.parsed_output;
  const amountCents =
    out.amount !== null && Number.isFinite(out.amount) && out.amount > 0
      ? Math.round(out.amount * 100)
      : null;
  const newCategory = out.new_category?.trim().slice(0, 60) || null;

  return {
    description: out.description.trim().slice(0, 200) || input.rawText,
    amountCents,
    spentOn: out.date && /^\d{4}-\d{2}-\d{2}$/.test(out.date) ? out.date : null,
    merchant: out.merchant?.trim().slice(0, 80) || null,
    category: out.category,
    confidence: Math.min(1, Math.max(0, out.confidence)),
    reason: out.reason.trim().slice(0, 200),
    newCategory:
      newCategory && !input.categories.some((c) => c.toLowerCase() === newCategory.toLowerCase())
        ? newCategory
        : null,
  };
}
