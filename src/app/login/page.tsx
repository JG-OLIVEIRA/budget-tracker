import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { LoginForm } from "./login-form";
import { Roseta } from "@/components/roseta";

export const metadata = { title: "Entrar no Budget Tracker" };

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-12">
      <div className="cedula px-7 py-8">
        <Roseta seed={5} className="cedula-roseta canto" />
        <h1 className="text-[2.5rem]">Budget Tracker</h1>
        <p className="mt-2 text-grafite">Anote seus gastos como fala. Entre com um link enviado por e-mail.</p>
        <div className="mt-8">
          <Suspense fallback={<LoginForm />}>
            <LoginBody searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
      <div className="mt-6 px-1">
        <Link href="/convidado" className="link">
          Entrar como convidado
        </Link>
        <p className="text-sm text-grafite">Sem conta: os dados ficam só neste navegador, sem IA.</p>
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
