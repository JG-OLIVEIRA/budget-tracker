"use server";

import { headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";

export type LoginState = { status: "idle" | "sent" | "error"; message?: string };

const GENERIC_SENT =
  "Se este e-mail estiver autorizado, você vai receber um link de acesso em instantes.";

export async function requestMagicLink(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { status: "error", message: "Informe um e-mail válido." };
  }

  // Uso pessoal: só o dono recebe link. A resposta é a mesma para não revelar quem é o dono.
  const owner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (!owner || email !== owner) {
    return { status: "sent", message: GENERIC_SENT };
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? (await headers()).get("origin") ?? "";
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { emailRedirectTo: `${siteUrl}/auth/confirm` },
  });

  if (error) {
    console.error("signInWithOtp falhou:", error.message);
    return { status: "error", message: "Não foi possível enviar o link agora. Tente de novo." };
  }
  return { status: "sent", message: GENERIC_SENT };
}
