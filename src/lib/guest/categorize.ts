import { merchantKeyFor, parseLocal, stripAccents } from "../parse-local";
import type { Draft } from "../pipeline";
import type { Category, MerchantRule } from "../types";

/**
 * Categorização do modo convidado, sem IA: regra aprendida → palavras-chave
 * → "Outros / revisar". Mesmo formato de prévia do modo logado.
 */

const KEYWORDS: Record<string, string[]> = {
  "Alimentação": ["mercado", "supermercado", "padaria", "hortifruti", "sacolao", "acougue", "feira", "atacadao", "assai", "carrefour", "pao de acucar", "quitanda", "emporio"],
  "Restaurantes & Delivery": ["ifood", "rappi", "restaurante", "lanche", "lanchonete", "pizza", "pizzaria", "hamburguer", "burger", "mcdonalds", "mc donalds", "bk", "sushi", "bar", "almoco", "jantar", "cafe", "cafeteria", "delivery", "acai", "boteco", "churrascaria", "sorvete"],
  "Transporte": ["uber", "99", "99pop", "taxi", "gasolina", "combustivel", "etanol", "posto", "estacionamento", "metro", "onibus", "pedagio", "bilhete", "trem", "brt", "sem parar", "conectcar"],
  "Moradia": ["aluguel", "condominio", "iptu", "reforma", "moveis", "faxina", "diarista"],
  "Contas & Serviços": ["luz", "energia", "enel", "cemig", "agua", "sabesp", "internet", "vivo", "claro", "tim", "oi", "celular", "gas", "telefone", "boleto", "tarifa"],
  "Saúde": ["farmacia", "drogaria", "drogasil", "raia", "medico", "consulta", "exame", "dentista", "plano de saude", "remedio", "hospital", "academia", "smart fit", "smartfit", "psicologo", "terapia"],
  "Educação": ["curso", "faculdade", "escola", "livro", "livraria", "mensalidade", "udemy", "alura", "material escolar"],
  "Lazer": ["cinema", "show", "teatro", "ingresso", "viagem", "hotel", "airbnb", "jogo", "steam", "parque", "passeio", "balada", "festa"],
  "Compras": ["amazon", "mercado livre", "shopee", "shein", "roupa", "loja", "magalu", "americanas", "tenis", "renner", "riachuelo", "eletronico"],
  "Assinaturas": ["netflix", "spotify", "disney", "hbo", "max", "prime", "youtube", "icloud", "google one", "chatgpt", "assinatura", "globoplay", "deezer", "paramount", "crunchyroll"],
  "Cuidados pessoais": ["barbeiro", "barbearia", "cabeleireiro", "cabelo", "salao", "manicure", "perfume", "cosmetico", "maquiagem", "depilacao"],
  "Pets": ["petshop", "pet", "racao", "veterinario", "vet", "cobasi", "petz", "banho e tosa"],
  "Presentes & Doações": ["presente", "doacao", "vaquinha", "dizimo", "oferta"],
};

function findRule(rules: MerchantRule[], keys: string[], active: Set<string>) {
  return rules
    .filter((r) => keys.includes(r.merchant_normalized) && active.has(r.category_id))
    .sort((a, b) => b.merchant_normalized.length - a.merchant_normalized.length)[0];
}

export function guestAnalyze(rawText: string, today: string, categories: Category[], rules: MerchantRule[]): Draft {
  const local = parseLocal(rawText, today);
  const active = categories.filter((c) => !c.archived);
  const activeIds = new Set(active.map((c) => c.id));
  const byName = new Map(active.map((c) => [c.name.toLowerCase(), c]));
  const outros = byName.get("outros") ?? null;
  const description = local.description ? local.description.charAt(0).toUpperCase() + local.description.slice(1) : rawText;
  const base = {
    rawText,
    description,
    amountCents: local.amountCents,
    spentOn: local.spentOn,
    proposedCategory: null,
  };

  const rule = findRule(rules, local.merchantKeys, activeIds);
  if (rule) {
    return {
      ...base,
      merchant: rule.merchant_normalized,
      merchantNormalized: rule.merchant_normalized,
      categoryId: rule.category_id,
      confidence: 1,
      reason: `Regra aprendida: ${rule.merchant_normalized} → ${categories.find((c) => c.id === rule.category_id)?.name}`,
      needsReview: false,
      source: "rule",
      ruleId: rule.id,
    };
  }

  // Palavras inteiras do texto (sem valor e data), sem acento.
  const text = ` ${stripAccents(local.description.toLowerCase()).replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ")} `;
  const hits: { category: Category; keyword: string }[] = [];
  for (const [name, words] of Object.entries(KEYWORDS)) {
    const category = byName.get(name.toLowerCase());
    if (!category) continue;
    const keyword = words.find((w) => text.includes(` ${w} `));
    if (keyword) hits.push({ category, keyword });
  }
  const distinct = new Set(hits.map((h) => h.category.id));
  const first = hits[0];

  if (first) {
    const ambiguous = distinct.size > 1;
    return {
      ...base,
      merchant: null,
      merchantNormalized: merchantKeyFor(local.merchantKeys),
      categoryId: first.category.id,
      confidence: ambiguous ? 0.5 : 0.75,
      reason: ambiguous
        ? `“${first.keyword}” sugere ${first.category.name}, mas o texto também combina com outras categorias.`
        : `“${first.keyword}” costuma ser ${first.category.name}.`,
      needsReview: ambiguous,
      source: "ai",
      ruleId: null,
    };
  }

  return {
    ...base,
    merchant: null,
    merchantNormalized: merchantKeyFor(local.merchantKeys),
    categoryId: outros?.id ?? null,
    confidence: 0.3,
    reason: "Não reconheci o gasto; escolha a categoria para eu aprender.",
    needsReview: true,
    source: "fallback",
    ruleId: null,
  };
}
