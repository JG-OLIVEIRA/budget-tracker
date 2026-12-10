"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { generateReport, insightFeedback, refreshInsights, regenerateInsights } from "@/app/actions/insights";
import { formatBRL } from "@/lib/format";
import type { Insight, InsightFeedback } from "@/lib/types";

export function InsightCard({ insight, categoryName }: { insight: Insight; categoryName?: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function send(feedback: InsightFeedback) {
    start(async () => {
      const res = await insightFeedback(insight.id, feedback);
      if (!res.ok) setError(res.error);
    });
  }

  return (
    <article className="cartao flex flex-col gap-1 border-l-[3px] border-l-alerta">
      {categoryName && <p className="rotulo leading-6">{categoryName}</p>}
      <h3 className="text-lg font-bold leading-7">{insight.title}</h3>
      <p className="leading-6">{insight.body}</p>
      {insight.estimated_saving_cents ? (
        <p className="text-sm font-semibold text-confirmado">
          Economia estimada: <span className="valor">{formatBRL(insight.estimated_saving_cents)}</span>/mês
        </p>
      ) : null}
      <div className="mt-1 flex flex-wrap gap-2" aria-label="Esta sugestão foi útil?">
        {insight.feedback === "useful" ? (
          <p className="text-sm text-grafite">Você marcou como útil.</p>
        ) : (
          <>
            <button className="botao-sec h-9 text-sm" disabled={pending} onClick={() => send("useful")}>
              <span aria-hidden>👍</span> Útil
            </button>
            <button className="botao-sec h-9 text-sm" disabled={pending} onClick={() => send("not_useful")}>
              <span aria-hidden>👎</span> Não útil
            </button>
          </>
        )}
        <button className="botao-sec h-9 text-sm" disabled={pending} onClick={() => send("resolved")}>
          Já resolvi
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-alerta">
          {error}
        </p>
      )}
    </article>
  );
}

/**
 * Ao abrir o painel, pede ao servidor para recalcular os sinais e regenerar os cards
 * se algo relevante mudou (o servidor decide e mantém o cache de 1 dia).
 */
export function InsightsRefresher({ month, enabled }: { month: string; enabled: boolean }) {
  const [pending, start] = useTransition();
  const [status, setStatus] = useState<string | null>(null);
  const ran = useRef(false);

  useEffect(() => {
    if (!enabled || ran.current) return;
    ran.current = true;
    start(async () => {
      const res = await refreshInsights(month);
      if (!res.ok) setStatus(res.error);
    });
  }, [enabled, month]);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        className="botao-sec h-9 text-sm"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setStatus(null);
            const res = await regenerateInsights(month);
            setStatus(
              !res.ok
                ? res.error
                : res.data.generated
                  ? null
                  : res.data.reason === "em andamento"
                    ? "Acabei de analisar este mês. Tente de novo em um minuto."
                    : "Nenhum sinal novo para comentar.",
            );
          })
        }
      >
        {pending ? "Analisando…" : "Atualizar sugestões"}
      </button>
      {status && (
        <p role="status" className="text-sm text-grafite">
          {status}
        </p>
      )}
    </div>
  );
}

/** Gera o resumo de um mês (sob demanda ou automaticamente no dia 1º). */
export function ReportButton({
  month,
  label,
  auto = false,
}: {
  month: string;
  label: string;
  auto?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);

  const run = () =>
    start(async () => {
      setError(null);
      const res = await generateReport(month);
      if (!res.ok) setError(res.error);
    });

  useEffect(() => {
    if (auto && !ran.current) {
      ran.current = true;
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);

  return (
    <div className="flex flex-col items-start gap-1">
      <button className="botao" disabled={pending} onClick={run}>
        {pending ? "Gerando resumo…" : label}
      </button>
      {error && (
        <p role="alert" className="text-sm text-alerta">
          {error}
        </p>
      )}
    </div>
  );
}
