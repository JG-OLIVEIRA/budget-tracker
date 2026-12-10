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

  const siteUrl = await siteUrlForEmail();
  if (!siteUrl) {
    console.error("[requestMagicLink] NEXT_PUBLIC_SITE_URL não definida em produção.");
    return { status: "error", message: "Não foi possível enviar o link agora. Tente de novo." };
  }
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

/**
 * Base do link do e-mail. Em produção vem só da variável de ambiente: o header
 * Origin é controlado por quem faz a requisição. Em dev, cai para o Origin.
 */
async function siteUrlForEmail() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") return null;
  return (await headers()).get("origin");
}
