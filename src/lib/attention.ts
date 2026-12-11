/**
 * Sinais de atenção (RF4), calculados em código. A IA só explica e prioriza;
 * todo número que ela cita sai daqui.
 */
import { addMonths, daysInMonth, monthOf, shortDate } from "./format";
import type { Category, SignalType } from "./types";

export type ExpenseLite = {
  id: string;
  amount_cents: number;
  spent_on: string;
  category_id: string | null;
  merchant_normalized: string | null;
  description: string;
};

export type Signal = {
  type: SignalType;
  categoryId: string | null;
  score: number;
  /** Frase pronta, com números já calculados. */
  summary: string;
  payload: Record<string, unknown>;
};

export type CategoryStat = {
  categoryId: string;
  name: string;
  color: string;
  actualCents: number;
  projectedCents: number;
  /** Média dos meses de histórico (null sem histórico). */
  meanCents: number | null;
  sdCents: number | null;
  count: number;
  score: number;
  signals: Signal[];
};

export type Analysis = {
  month: string;
  isCurrentMonth: boolean;
  daysElapsed: number;
  daysTotal: number;
  /** Meses anteriores com algum gasto, dentro da janela. */
  historyMonths: number;
  windowMonths: number;
  coldStart: boolean;
  totalCents: number;
  projectedTotalCents: number;
  meanTotalCents: number | null;
  categories: CategoryStat[];
  signals: Signal[];
  /** Top 1–3 categorias com score de atenção ≥ 30 (RF4.3). */
  attention: CategoryStat[];
  /** Totais dos últimos 6 meses, do mais antigo ao atual. */
  trend: { month: string; totalCents: number }[];
};

const MIN_ABS_CENTS = 5_000; // R$ 50 (RF4.1)
const ATTENTION_MIN_SCORE = 30;
/** Gastos que costumam acontecer uma vez por mês: projetar linearmente exagera. */
const FIXED_NAMES = ["moradia", "contas & serviços", "assinaturas", "educação"];

/** Categoria de gasto fixo pelo nome (aluguel, contas, assinaturas, escola). */
export function isFixedCategoryName(name: string) {
  return FIXED_NAMES.includes(name.toLowerCase());
}

const brl = (c: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);

export function analyze(input: {
  month: string;
  today: string;
  categories: Category[];
  /** Gastos do mês analisado e dos 6 meses anteriores. */
  expenses: ExpenseLite[];
}): Analysis {
  const { month, today, categories } = input;
  const daysTotal = daysInMonth(month);
  const currentMonth = monthOf(today);
  const isCurrentMonth = month === currentMonth;
  const daysElapsed = isCurrentMonth ? Number(today.slice(8, 10)) : daysTotal;
  const remaining = daysTotal - daysElapsed;

  const prior = Array.from({ length: 6 }, (_, i) => addMonths(month, -(6 - i))); // mais antigo → mais recente
  const byMonth = new Map<string, ExpenseLite[]>();
  for (const e of input.expenses) {
    const m = monthOf(e.spent_on);
    if (m > month || m < prior[0]) continue;
    (byMonth.get(m) ?? byMonth.set(m, []).get(m)!).push(e);
  }
  const current = byMonth.get(month) ?? [];

  // Janela: 3 meses até existirem 6 meses de dados (questão em aberto do PRD, proposta adotada).
  const withData = prior.filter((m) => byMonth.get(m)?.length);
  const firstDataIdx = withData.length ? prior.indexOf(withData[0]) : prior.length;
  const windowMonths = prior.length - firstDataIdx >= 6 ? 6 : 3;
  const historyWindow = prior.slice(-windowMonths).filter((m) => m >= (withData[0] ?? "9999"));
  const historyMonths = historyWindow.length;
  const coldStart = historyMonths < 2;

  const catName = new Map(categories.map((c) => [c.id, c]));
  const signals: Signal[] = [];
  const stats: CategoryStat[] = [];

  const totalCents = sum(current.map((e) => e.amount_cents));
  const histTotals = historyWindow.map((m) => sum((byMonth.get(m) ?? []).map((e) => e.amount_cents)));
  const meanTotalCents = historyMonths ? Math.round(mean(histTotals)) : null;

  const categoryIds = new Set<string>();
  for (const e of current) if (e.category_id) categoryIds.add(e.category_id);
  for (const m of historyWindow) for (const e of byMonth.get(m) ?? []) if (e.category_id) categoryIds.add(e.category_id);

  for (const categoryId of categoryIds) {
    const cat = catName.get(categoryId);
    if (!cat) continue;
    const mine = current.filter((e) => e.category_id === categoryId);
    const actual = sum(mine.map((e) => e.amount_cents));
    const hist = historyWindow.map((m) =>
      sum((byMonth.get(m) ?? []).filter((e) => e.category_id === categoryId).map((e) => e.amount_cents)),
    );
    const histCounts = historyWindow.map(
      (m) => (byMonth.get(m) ?? []).filter((e) => e.category_id === categoryId).length,
    );
    const mu = historyMonths ? mean(hist) : null;
    const sd = historyMonths ? stdev(hist) : null;
    const isFixed =
      isFixedCategoryName(cat.name) ||
      (historyMonths >= 2 && mean(histCounts) <= 1.2);

    // Projeção: fixos ficam no que já foi pago; variáveis misturam o ritmo do mês
    // com o histórico, pesando o mês atual conforme ele avança.
    let projected = actual;
    if (!isFixed && remaining > 0) {
      const w = daysElapsed / daysTotal;
      const currentRate = actual / Math.max(1, daysElapsed);
      const histRate = mu !== null ? mu / daysTotal : currentRate;
      projected = Math.round(actual + remaining * (w * currentRate + (1 - w) * histRate));
    }

    const catSignals: Signal[] = [];

    if (!coldStart && mu !== null && sd !== null) {
      const over = projected - mu;
      const pct = mu > 0 ? over / mu : 1;
      if ((projected > mu + sd || pct > 0.25) && over >= MIN_ABS_CENTS && projected >= MIN_ABS_CENTS) {
        const z = over / Math.max(sd, mu * 0.1, 1);
        let score = 30 + 40 * Math.min(pct, 1) + 10 * Math.min(z / 3, 1);
        const rising = hist.length >= 3 && hist.every((v, i) => i === 0 || v >= hist[i - 1]) && hist.at(-1)! > hist[0];
        if (rising) score += 10;
        // Sem gasto nenhum no histórico, "X% acima de R$ 0" não diz nada: é categoria nova.
        const isNew = mu === 0;
        if (isNew && mine.length <= 1) score = Math.min(score, 35);
        catSignals.push({
          type: "deviation",
          categoryId,
          score: clampScore(score),
          summary: isNew
            ? `${cat.name}: ${brl(actual)} neste mês, sem gastos nessa categoria nos últimos ${historyMonths} meses.`
            : `${cat.name}: ${isCurrentMonth ? "projeção de" : "total de"} ${brl(projected)} no mês, ${Math.round(pct * 100)}% acima da média de ${brl(Math.round(mu))} dos últimos ${historyMonths} meses${rising ? " (vem subindo mês a mês)" : ""}.`,
          payload: {
            actual_cents: actual,
            projected_cents: projected,
            mean_cents: Math.round(mu),
            sd_cents: Math.round(sd),
            pct_above: round2(pct),
            history_months: historyMonths,
            rising,
          },
        });
      }

      // Frequência anormal (ex.: delivery muito mais vezes que a média).
      const meanCount = mean(histCounts);
      // Mesmo critério da projeção de valor: ritmo do mês misturado ao histórico.
      const w = daysElapsed / daysTotal;
      const projectedCount =
        isCurrentMonth && !isFixed
          ? mine.length + remaining * (w * (mine.length / Math.max(1, daysElapsed)) + (1 - w) * (meanCount / daysTotal))
          : mine.length;
      if (mine.length >= 4 && meanCount > 0 && projectedCount >= 2 * meanCount) {
        catSignals.push({
          type: "frequency",
          categoryId,
          score: clampScore(30 + 10 * Math.min(projectedCount / meanCount - 2, 3)),
          summary: `${cat.name}: ${mine.length} lançamentos até agora${isCurrentMonth ? ` (ritmo de ~${Math.round(projectedCount)} no mês)` : ""}, contra ${round1(meanCount)} em média por mês.`,
          payload: { count: mine.length, projected_count: Math.round(projectedCount), mean_count: round1(meanCount) },
        });
      }
    } else if (coldStart && totalCents > 0) {
      // Arranque a frio (RF4.4): só a distribuição do mês.
      const share = actual / totalCents;
      if (share >= 0.3 && actual >= 20_000 && !isFixed) {
        catSignals.push({
          type: "deviation",
          categoryId,
          score: clampScore(20 + 50 * (share - 0.3) * 2),
          summary: `${cat.name} concentra ${Math.round(share * 100)}% dos gastos do mês (${brl(actual)}).`,
          payload: { mode: "share", actual_cents: actual, share: round2(share) },
        });
      }
    }

    // Gasto individual muito acima do típico da categoria (outlier).
    const histAmounts = historyWindow
      .flatMap((m) => (byMonth.get(m) ?? []).filter((e) => e.category_id === categoryId))
      .map((e) => e.amount_cents);
    const pool = histAmounts.length >= 4 ? histAmounts : [...histAmounts, ...mine.map((e) => e.amount_cents)];
    if (pool.length >= 4) {
      const med = median(pool);
      const threshold = Math.max(med * 3, 10_000);
      for (const e of mine) {
        if (e.amount_cents > threshold && !isFixed) {
          catSignals.push({
            type: "outlier",
            categoryId,
            score: clampScore(35 + 10 * Math.min(e.amount_cents / med / 3 - 1, 3)),
            summary: `${cat.name}: “${e.description}” de ${brl(e.amount_cents)} em ${shortDate(e.spent_on)}, ${round1(e.amount_cents / med)}× o valor típico (${brl(med)}).`,
            payload: { expense_id: e.id, amount_cents: e.amount_cents, median_cents: med },
          });
        }
      }
    }

    stats.push({
      categoryId,
      name: cat.name,
      color: cat.color ?? "#64748b",
      actualCents: actual,
      projectedCents: projected,
      meanCents: mu !== null ? Math.round(mu) : null,
      sdCents: sd !== null ? Math.round(sd) : null,
      count: mine.length,
      score: 0, // calculado no fim, depois dos sinais de duplicidade e assinatura
      signals: catSignals,
    });
    signals.push(...catSignals);
  }

  // Possível duplicidade: mesmo valor e estabelecimento em até 48h (datas sem hora:
  // mesmo dia ou dia seguinte). Se o par se repete 3+ vezes no mês, é hábito, não erro.
  const who = (e: ExpenseLite) => e.merchant_normalized ?? e.description.toLowerCase();
  const comboCount = new Map<string, number>();
  for (const e of current) {
    const k = `${who(e)}|${e.amount_cents}`;
    comboCount.set(k, (comboCount.get(k) ?? 0) + 1);
  }
  const sorted = [...current].sort((a, b) => a.spent_on.localeCompare(b.spent_on));
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i];
      const b = sorted[j];
      if (dayDiff(a.spent_on, b.spent_on) > 1) break;
      if (who(a) === who(b) && a.amount_cents === b.amount_cents && comboCount.get(`${who(a)}|${a.amount_cents}`) === 2) {
        const s: Signal = {
          type: "duplicate",
          categoryId: a.category_id,
          score: 50,
          summary: `Possível gasto duplicado: “${a.description}” de ${brl(a.amount_cents)} em ${shortDate(a.spent_on)} e ${shortDate(b.spent_on)}.`,
          payload: { expense_ids: [a.id, b.id], amount_cents: a.amount_cents },
        };
        signals.push(s);
        stats.find((c) => c.categoryId === a.category_id)?.signals.push(s);
      }
    }
  }

  // Assinaturas recorrentes: um único lançamento por mês, mesmo estabelecimento e
  // valor parecido em meses seguidos. Quem aparece várias vezes no mês (iFood) não conta.
  const months = [...historyWindow, month];
  const byMerchant = new Map<string, Map<string, number[]>>();
  for (const m of months) {
    for (const e of byMonth.get(m) ?? []) {
      if (!e.merchant_normalized) continue;
      const mm = byMerchant.get(e.merchant_normalized) ?? new Map<string, number[]>();
      mm.set(m, [...(mm.get(m) ?? []), e.amount_cents]);
      byMerchant.set(e.merchant_normalized, mm);
    }
  }
  for (const [merchant, perMonthAll] of byMerchant) {
    if ([...perMonthAll.values()].some((v) => v.length > 1)) continue;
    const perMonth = new Map([...perMonthAll].map(([m, v]) => [m, v[0]]));
    const thisMonth = perMonth.get(month);
    const prev = perMonth.get(addMonths(month, -1));
    if (thisMonth === undefined || prev === undefined) continue;
    if (Math.abs(thisMonth - prev) / prev > 0.3) continue; // valores muito diferentes: não é assinatura
    const occurrences = [...perMonth.keys()].length;
    const e = current.find((x) => x.merchant_normalized === merchant)!;
    const increase = (thisMonth - prev) / prev;
    let score = 15;
    let what = `Gasto recorrente: ${e.description} (${brl(thisMonth)}/mês há ${occurrences} meses).`;
    if (increase > 0.05) {
      score = 45;
      what = `Assinatura com aumento: ${e.description} passou de ${brl(prev)} para ${brl(thisMonth)} (+${Math.round(increase * 100)}%).`;
    } else if (occurrences === 2) {
      score = 30;
      what = `Nova assinatura detectada: ${e.description}, ${brl(thisMonth)} neste mês e no anterior.`;
    }
    const s: Signal = {
      type: "subscription",
      categoryId: e.category_id,
      score,
      summary: what,
      payload: { merchant, amount_cents: thisMonth, previous_cents: prev, months: occurrences },
    };
    signals.push(s);
    stats.find((c) => c.categoryId === e.category_id)?.signals.push(s);
  }

  for (const st of stats) {
    const scores = st.signals.map((s) => s.score).sort((a, b) => b - a);
    st.score = scores.length ? clampScore(scores[0] + 0.3 * sum(scores.slice(1))) : 0;
  }
  stats.sort((a, b) => b.actualCents - a.actualCents);

  const projectedTotalCents = sum(stats.map((s) => s.projectedCents));
  const trend = [...prior, month].map((m) => ({
    month: m,
    totalCents: sum((byMonth.get(m) ?? []).map((e) => e.amount_cents)),
  }));

  return {
    month,
    isCurrentMonth,
    daysElapsed,
    daysTotal,
    historyMonths,
    windowMonths,
    coldStart,
    totalCents,
    projectedTotalCents: Math.max(projectedTotalCents, totalCents),
    meanTotalCents,
    categories: stats,
    signals: signals.sort((a, b) => b.score - a.score),
    attention: stats
      .filter((s) => s.score >= ATTENTION_MIN_SCORE)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3),
    trend: trend.slice(-6),
  };
}

/** Impressão digital dos sinais relevantes: muda quando surge um sinal novo (RF5.3). */
export function signalFingerprint(signals: Signal[]) {
  return signals
    .filter((s) => s.score >= ATTENTION_MIN_SCORE)
    .map((s) => `${s.type}:${s.categoryId ?? "-"}`)
    .sort()
    .join("|");
}

function sum(xs: number[]) {
  return xs.reduce((a, b) => a + b, 0);
}
function mean(xs: number[]) {
  return xs.length ? sum(xs) / xs.length : 0;
}
function stdev(xs: number[]) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
}
function median(xs: number[]) {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}
function dayDiff(a: string, b: string) {
  return Math.abs(Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000;
}
function clampScore(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}
function round1(n: number) {
  return Math.round(n * 10) / 10;
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
