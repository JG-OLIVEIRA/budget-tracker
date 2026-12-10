import "server-only";

/** Códigos do Postgres que o app trata de forma específica. */
export const PG = {
  uniqueViolation: "23505",
  checkViolation: "23514",
  foreignKeyViolation: "23503",
  raised: "P0001",
  notFound: "P0002",
} as const;

type DbError = { code?: string; message: string };

/**
 * Registra o erro do banco no log do servidor e devolve só uma mensagem amigável
 * para a tela, sem expor nomes de tabela ou constraint.
 */
export function actionFailure(context: string, error: DbError, userMessage: string) {
  console.error(`[${context}]`, error.code ?? "-", error.message);
  return { ok: false as const, error: userMessage };
}
