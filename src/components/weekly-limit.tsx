import Link from "next/link";
import { formatBRL, shortDate } from "@/lib/format";
import { RESERVE_RATE, type WeeklyBudget } from "@/lib/weekly";

function weekday(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`))
    .replace(".", "");
}

/** Quanto dá para gastar no dia a dia nesta semana, dentro do ciclo de pagamento. */
export function WeeklyLimitCard({ budget: b, base }: { budget: WeeklyBudget; base: string }) {
  const left = b.weekLimitCents - b.weekSpentCents;
  const over = left < 0;
  const pct = b.weekLimitCents > 0 ? Math.min(100, (b.weekSpentCents / b.weekLimitCents) * 100) : over ? 100 : 0;
  const cycleLeft = b.freeCents - b.variableSpentCents;
  const range = `${weekday(b.weekStart)} ${shortDate(b.weekStart)} a ${weekday(b.weekEnd)} ${shortDate(b.weekEnd)}`;

  return (
    <section className="cartao flex flex-col gap-2" aria-labelledby="semana-titulo">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="semana-titulo" className="text-xl">
          Limite desta semana
        </h2>
        <span className="text-sm text-grafite">{range}</span>
      </div>

      <p className="flex flex-wrap items-baseline gap-x-2">
        <span className={`valor font-display text-[1.75rem] leading-tight font-semibold ${over ? "text-alerta" : ""}`}>
          {formatBRL(over ? -left : left)}
        </span>
        <span className="text-grafite">
          {over ? "acima do limite de " : "livres, de "}
          <strong className="valor text-tinta">{formatBRL(b.weekLimitCents)}</strong>
        </span>
      </p>

      <div
        className="h-3 bg-folha"
        role="meter"
        aria-label="Gasto da semana em relação ao limite"
        aria-valuemin={0}
        aria-valuemax={b.weekLimitCents / 100}
        aria-valuenow={b.weekSpentCents / 100}
        aria-valuetext={`${formatBRL(b.weekSpentCents)} de ${formatBRL(b.weekLimitCents)}`}
      >
        <div className={`h-full ${over ? "bg-alerta" : "bg-acao"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className="text-sm">
        Gasto no dia a dia esta semana: <strong className="valor">{formatBRL(b.weekSpentCents)}</strong>.
        {over && " O que passar sai das próximas semanas até o próximo pagamento."}
      </p>

      <p className="text-sm leading-6 text-grafite">
        {b.payDaysKnown ? `Do que entrou desde ${shortDate(b.cycleStart)}` : "Do que entrou neste mês"} (
        <span className="valor">{formatBRL(b.incomeCents)}</span>),{" "}
        <span className="valor">{formatBRL(b.reserveCents)}</span> ficam na reserva ({Math.round(RESERVE_RATE * 100)}%)
        {b.fixedCents > 0 && (
          <>
            {" "}
            e <span className="valor">{formatBRL(b.fixedCents)}</span> vão para os fixos (moradia, contas, assinaturas,
            educação)
          </>
        )}
        .{" "}
        {b.freeCents > 0 ? (
          <>
            Sobram <span className="valor">{formatBRL(b.freeCents)}</span> para o dia a dia até{" "}
            {shortDate(b.cycleEnd)}; já foram <span className="valor">{formatBRL(b.variableSpentCents)}</span> e restam{" "}
            <span className={`valor ${cycleLeft < 0 ? "text-alerta" : ""}`}>{formatBRL(cycleLeft)}</span>.
          </>
        ) : (
          <span className="text-alerta">Reserva e fixos já levam tudo o que entrou neste ciclo.</span>
        )}
      </p>
      {!b.payDaysKnown && (
        <p className="text-sm">
          Recebe em datas certas (ex.: dia 15 e dia 30)?{" "}
          <Link href={`${base}/renda`} className="link">
            Informe o dia do pagamento
          </Link>{" "}
          e o limite passa a seguir cada pagamento.
        </p>
      )}
    </section>
  );
}
