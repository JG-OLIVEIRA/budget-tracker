import { Suspense } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";

export const metadata = { title: "Entrar no Budget Tracker" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-linha">
      <div className="folha">
        <h1 className="text-[2rem] leading-[calc(var(--linha)*2)] font-extrabold tracking-tight">
          Budget Tracker
        </h1>
        <p className="text-grafite">Sua caderneta de gastos. Entre com um link enviado por e-mail.</p>
        <div className="mt-linha">
          <Suspense fallback={<LoginForm />}>
            <LoginBody searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}

async function LoginBody({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (data?.claims) redirect("/");

  const { error } = await searchParams;
  const message = error === "link" ? "Este link expirou ou já foi usado. Peça um novo abaixo." : undefined;
  return <LoginForm error={message} />;
}
