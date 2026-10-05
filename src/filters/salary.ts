// Salary parsing: converts a salary string to an approximate monthly USD upper bound.
// Rates are rough on purpose; only used for a "< $4000/month" cutoff.
const USD_RATE: Record<string, number> = {
  usd: 1,
  eur: 1.08,
  gbp: 1.27,
  chf: 1.12,
  cad: 0.73,
  aud: 0.66,
  pln: 0.25,
  uah: 0.024,
  inr: 0.012,
};

const CURRENCY_ALIASES: [RegExp, string][] = [
  [/^(us\$|\$|usd)$/i, "usd"],
  [/^(€|eur)$/i, "eur"],
  [/^(£|gbp)$/i, "gbp"],
  [/^chf$/i, "chf"],
  [/^(cad|c\$)$/i, "cad"],
  [/^(aud|a\$)$/i, "aud"],
  [/^(zł|pln)$/i, "pln"],
  [/^(₴|грн|uah)$/i, "uah"],
  [/^(₹|inr|rs\.?)$/i, "inr"],
];

const CUR = String.raw`(?:US\$|C\$|A\$|\$|USD|€|EUR|£|GBP|CHF|CAD|AUD|zł|PLN|₴|грн|UAH|₹|INR)`;
const NUM = String.raw`\d[\d,.\s]*\d|\d`;
const SEP = String.raw`\s*(?:-|–|—|to|до)\s*`;
// $3,000 - $4,500 | €60k-80k | 3000-4000 USD | 120 000 грн
const SALARY_RE = new RegExp(
  String.raw`(${CUR})\s?(${NUM})\s?(k)?(?:${SEP}(?:${CUR})?\s?(${NUM})\s?(k)?)?` +
    String.raw`|(${NUM})\s?(k)?(?:${SEP}(${NUM})\s?(k)?)?\s?(${CUR})(?![\p{L}])`,
  "giu"
);
const LPA_RE = /(\d+(?:\.\d+)?)\s*(?:-|–|to)?\s*(\d+(?:\.\d+)?)?\s*(?:lpa|lakhs?)/i;

const SALARY_CONTEXT =
  /salary|compensation|pay\b|paid|rate|per (hour|month|year|annum)|\/(h|hr|hour|mo|month|yr|year)\b|annual|monthly|gross|net|зарплат|зп|оплат|дохід|ставк|gehalt|salaire|salario|wynagrodzenie/i;

function normCurrency(raw: string): string | null {
  for (const [re, code] of CURRENCY_ALIASES) if (re.test(raw.trim())) return code;
  return null;
}

function parseNum(raw: string | undefined, k: string | undefined): number | null {
  if (!raw) return null;
  let s = raw.replace(/\s/g, "");
  // Thousands separators: 120,000 / 3.500 / Indian 8,00,000
  if (/^\d{1,3}([.,]\d{2,3})*[.,]\d{3}$/.test(s)) s = s.replace(/[.,]/g, "");
  else s = s.replace(",", ".");
  const n = parseFloat(s);
  if (!Number.isFinite(n)) return null;
  return k ? n * 1000 : n;
}

type Period = "hour" | "month" | "year" | null;

function detectPeriod(after: string): Period {
  if (/^\W{0,3}(\/\s?(h|hr|hour)\b|per hour|an hour|hourly|\/год|на годину|за годину)/i.test(after)) return "hour";
  if (/^\W{0,3}(\/\s?(yr|year|y)\b|per (year|annum)|a year|annual|yearly|p\.?a\.?\b|\/рік|на рік|brutto\/jahr|par an)/i.test(after))
    return "year";
  if (/^\W{0,3}(\/\s?(mo|month|m)\b|per month|a month|monthly|\/міс|на місяць|monatlich|par mois)/i.test(after)) return "month";
  return null;
}

function toMonthlyUsd(amount: number, currency: string, period: Period): number {
  const usd = amount * (USD_RATE[currency] ?? 1);
  if (period === "hour") return usd * 160;
  if (period === "year") return usd / 12;
  if (period === "month") return usd;
  // No period given: guess by magnitude
  if (usd < 300) return usd * 160;
  if (usd >= 20_000) return usd / 12;
  return usd;
}

/**
 * Returns the upper bound of the salary in USD/month, or null if no salary found.
 * requireContext: only accept amounts with a salary-ish word nearby (for free text,
 * so "$10M funding" doesn't count).
 */
export function parseMonthlyUsd(text: string, requireContext = false): number | null {
  if (!text) return null;
  const results: number[] = [];

  for (const m of text.matchAll(SALARY_RE)) {
    const idx = m.index ?? 0;
    const tail = text.slice(idx + m[0].length, idx + m[0].length + 12);
    if (/^\s?(m|mn|million|b|bn|billion|млн|млрд)\b/i.test(tail)) continue; // "$10M funding"
    const around = text.slice(Math.max(0, idx - 80), idx + m[0].length + 40);
    if (requireContext && !SALARY_CONTEXT.test(around)) continue;

    const [, cur1, n1, k1, n2, k2, n3, k3, n4, k4, cur2] = m;
    const currency = normCurrency(cur1 ?? cur2 ?? "");
    if (!currency) continue;
    const lo = parseNum(n1 ?? n3, k1 ?? k3);
    const hi = parseNum(n2 ?? n4, k2 ?? k4 ?? k1 ?? k3);
    const top = Math.max(lo ?? 0, hi ?? 0);
    if (!top || top < 5) continue; // "$1" noise

    const period = detectPeriod(text.slice(idx + m[0].length, idx + m[0].length + 30));

    results.push(toMonthlyUsd(top, currency, period));
  }

  const lpa = LPA_RE.exec(text);
  if (lpa) {
    const top = Math.max(parseFloat(lpa[1]!), lpa[2] ? parseFloat(lpa[2]) : 0);
    results.push((top * 100_000 * USD_RATE.inr!) / 12);
  }

  if (results.length === 0) return null;
  // Free text may list several numbers (bonus, budget...): trust the first salary mention
  return requireContext ? results[0]! : Math.max(...results);
}
