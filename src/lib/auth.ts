import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

/**
 * Cliente Supabase + id do usuário logado. Redireciona para /login sem sessão.
 * Server Actions são acessíveis por POST direto, então toda ação chama isto.
 */
export async function requireUser() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims?.sub;
  if (!userId) redirect("/login");
  return { supabase, userId, email: (data.claims.email as string | undefined) ?? null };
}

export type Db = Awaited<ReturnType<typeof requireUser>>["supabase"];
