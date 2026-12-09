import { addDays, isISODate, parseAmountToCents } from "./format";

/**
 * Leitura do texto livre sem IA: usada para aplicar regras por estabelecimento
 * antes de chamar a Claude e como plano B quando a IA falha (PRD §6, resiliência).
 */

const STOPWORDS = new Set([
  "a", "o", "as", "os", "de", "da", "do", "das", "dos", "no", "na", "nos", "nas",
  "em", "pro", "pra", "pros", "pras", "para", "por", "com", "um", "uma", "e",
  "r", "rs", "reais", "real", "gastei", "paguei", "comprei",
]);

const WEEKDAYS: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};

export function stripAccents(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Chave estável do estabelecimento: minúsculas, sem acento, sem pontuação nem sufixos societários. */
export function normalizeMerchant(name: string | null | undefined): string | null {
  if (!name) return null;
  const n = stripAccents(name.toLowerCase())
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(ltda|me|eireli|s ?a|cia)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return n.length >= 2 ? n.slice(0, 60) : null;
}

/** Tipos de lugar: sozinhos não identificam o estabelecimento ("padaria" ≠ "padaria pão quente"). */
const GENERIC_PLACES = new Set([
  "padaria", "mercado", "supermercado", "farmacia", "drogaria", "posto", "loja", "restaurante",
  "lanchonete", "bar", "cafe", "cafeteria", "pizzaria", "acougue", "hortifruti", "academia",
  "salao", "barbearia", "petshop", "pet", "livraria", "hotel", "clinica", "oficina", "lavanderia",
]);

/**
 * Chave do estabelecimento para regras: marca de uma palavra fica só ela ("uber"),
 * tipo de lugar leva o nome junto ("padaria pao quente").
 */
export function merchantKeyFor(keys: string[]): string | null {
  if (!keys.length) return null;
  return GENERIC_PLACES.has(keys[0]) ? keys[keys.length - 1] : keys[0];
}

export type LocalParse = {
  amountCents: number | null;
  spentOn: string;
  description: string;
  /** Candidatos a chave de estabelecimento, do mais curto ao mais longo. */
  merchantKeys: string[];
};

export function parseLocal(raw: string, today: string): LocalParse {
  const tokens = raw.trim().split(/\s+/);
  let amountCents: number | null = null;
  let spentOn = today;
  const rest: string[] = [];

  // O valor costuma ser o último número; percorre de trás para frente.
  for (let i = tokens.length - 1; i >= 0; i--) {
    const t = tokens[i];
    if (amountCents === null && !/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(t)) {
      const cents = parseAmountToCents(t.replace(/^r\$/i, ""));
      if (cents !== null) {
        amountCents = cents;
        continue;
      }
    }
    const date = parseDateWord(t, today);
    if (date) {
      spentOn = date;
      continue;
    }
    if (/^r\$$/i.test(t)) continue;
    rest.unshift(t);
  }

  const description = rest.join(" ").trim() || raw.trim();
  const meaningful = stripAccents(description.toLowerCase())
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w));
  const merchantKeys: string[] = [];
  for (let n = 1; n <= Math.min(3, meaningful.length); n++) {
    const key = normalizeMerchant(meaningful.slice(0, n).join(" "));
    if (key) merchantKeys.push(key);
  }

  return { amountCents, spentOn, description, merchantKeys };
}

function parseDateWord(token: string, today: string): string | null {
  const t = stripAccents(token.toLowerCase()).replace(/[^a-z0-9/]/g, "");
  if (t === "hoje") return today;
  if (t === "ontem") return addDays(today, -1);
  if (t === "anteontem") return addDays(today, -2);

  const weekday = WEEKDAYS[t.replace(/feira$/, "")];
  if (weekday !== undefined) {
    // Dia da semana = a ocorrência mais recente (hoje inclusive).
    const todayDow = new Date(`${today}T12:00:00Z`).getUTCDay();
    return addDays(today, -((todayDow - weekday + 7) % 7));
  }

  const m = t.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/);
  if (m) {
    const [, d, mo, y] = m;
    let year = y ? Number(y.length === 2 ? `20${y}` : y) : Number(today.slice(0, 4));
    let iso = `${year}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    // Sem ano e no futuro: é do ano passado.
    if (!y && iso > today) {
      year -= 1;
      iso = `${year}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }
    return isISODate(iso) ? iso : null;
  }
  return null;
}
