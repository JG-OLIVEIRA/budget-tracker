import "server-only";
import Anthropic from "@anthropic-ai/sdk";

/** Modelos definidos no PRD §7: leve para categorizar, mais capaz para insights e resumo. */
export const CATEGORIZE_MODEL = "claude-haiku-5-5";
export const INSIGHTS_MODEL = "claude-sonnet-5-5";

let client: Anthropic | null = null;

export function aiEnabled() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export function anthropic() {
  client ??= new Anthropic();
  return client;
}

/** Mensagem curta para logs, sem despejar o objeto de erro inteiro. */
export function describeAiError(error: unknown) {
  if (error instanceof Anthropic.RateLimitError) return "limite de requisições da Claude API";
  if (error instanceof Anthropic.AuthenticationError) return "ANTHROPIC_API_KEY inválida";
  if (error instanceof Anthropic.APIConnectionTimeoutError) return "tempo esgotado";
  if (error instanceof Anthropic.APIConnectionError) return "sem conexão com a Claude API";
  if (error instanceof Anthropic.APIError) return `Claude API ${error.status}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}
