import type { Job } from "../types";
import { isLanguageOk } from "./language";
import { parseMonthlyUsd } from "./salary";

// Sources that are already geographically filtered — skip location check
const TRUSTED_SOURCES = new Set(["DOU", "Djinni"]);

// Companies from the PDF — apply looser keyword filter for these
const WHITELISTED_COMPANIES = new Set([
  "macpaw",
  "genesis",
  "preply",
  "jooble",
  "petcube",
  "skelar",
  "kiss my apps",
  "kissmyapps",
  "grammarly",
  "softserve",
  "langate",
  "langate software",
  "codeminders",
  "canonical",
  "automattic",
  "efficiency leaders",
  "hygge",
]);

const ALLOW_KEYWORDS = [
  "angular",
  "react",
  "vue",
  "typescript",
  "frontend",
  "front-end",
  "front end",
  "fullstack",
  "full-stack",
  "full stack",
  "javascript",
  "next.js",
  "nuxt",
  "svelte",
  "фронтенд",
  "фронт-енд",
  // AI application roles (LLM apps, not ML research)
  "ai engineer",
  "applied ai",
  "llm",
  "agentic",
  "generative ai",
  "genai",
];

const BLOCK_KEYWORDS = [
  // Mobile / other platforms
  "ios developer",
  "ios engineer",
  "android developer",
  "android engineer",
  "mobile developer",
  "react native",
  "flutter",
  "swift",
  "kotlin",
  // Other backend languages
  " java ",
  "java developer",
  "java engineer",
  ".net",
  "c#",
  "php",
  "ruby",
  "python developer",
  "django",
  // Low-level / embedded
  "embedded",
  "firmware",
  "fpga",
  // Junior / intern
  "junior",
  "джуніор",
  "стажер",
  "intern",
  // QA / testing
  " qa ",
  "тестувальник",
  "quality assurance",
  "test engineer",
  "automation engineer",
  // Infra / ops
  "devops",
  "sysadmin",
  "site reliability",
  "cloud engineer",
  // Data / ML research (AI application roles are allowed above)
  "data scientist",
  "data engineer",
  "data analyst",
  "machine learning",
  "machine learning researcher",
  "ml engineer",
  "research scientist",
  "mlops",
  // Non-tech roles
  "designer",
  "motion designer",
  "graphic designer",
  "ux designer",
  "ui designer",
  "product manager",
  "project manager",
  "program manager",
  "sales",
  "marketing",
  "smm",
  "social media",
  "copywriter",
  "content manager",
  "hr ",
  "hr manager",
  "hr specialist",
  "human resources",
  "recruiter",
  "talent acquisition",
  "scrum master",
  "accountant",
  "accounting",
  "finance manager",
  "financial analyst",
  "office manager",
  "office administrator",
  "customer support",
  "customer success",
  "customer service",
  "support agent",
  "support specialist",
  "lawyer",
  "legal counsel",
  "operations manager",
  "supply chain",
  "florist",
  "nurse",
  "doctor",
];

const LOCATION_ALLOW = [
  "remote",
  "віддален",    // відdaleno
  "дистанційн",  // dystantsiyno
  "lviv",
  "львів",
  "worldwide",
  "anywhere",
  "home-based",
  "distributed",
  "по всій україн", // "across Ukraine" = effectively remote
  "ukraine",
  "україн",
];

// LinkedIn cards are all "Remote (<city/region>)", so "remote" alone says nothing:
// require the region to be open to someone in Ukraine
const LINKEDIN_LOCATION_OK =
  /\b(ukrain\w*|lviv|europe\w*|eastern europe|emea|cet|worldwide|anywhere)\b|україн|львів/i;

const MIN_MONTHLY_USD = 4000;

// Location/title only: descriptions often say "offices in India" for non-India roles
const INDIA_LOCATION =
  /\b(india|bengaluru|bangalore|mumbai|delhi|new delhi|gurgaon|gurugram|noida|hyderabad|chennai|pune|kolkata|ahmedabad|jaipur|chandigarh|kochi|indore|coimbatore|mohali|lucknow|bhubaneswar|nagpur|thiruvananthapuram|vadodara|surat)\b/i;
// Anywhere in the text: INR salaries or explicit India-only hiring
const INDIA_TEXT = /₹|\binr\b|\blpa\b|\blakhs?\b|\b(based|located|residing) in india\b|\bindia only\b|\bonly (candidates )?from india\b/i;

function isIndia(job: Job): boolean {
  return INDIA_LOCATION.test(`${job.title} ${job.location}`) || INDIA_TEXT.test(job.description);
}

// null = salary unknown (keep the job)
function monthlySalaryUsd(job: Job): number | null {
  return parseMonthlyUsd(job.salary) ?? parseMonthlyUsd(job.description, true);
}

function normalize(text: string): string {
  return ` ${text.toLowerCase()} `;
}

function hasAny(text: string, keywords: string[]): boolean {
  const n = normalize(text);
  return keywords.some((kw) => n.includes(kw));
}

function isWhitelisted(company: string): boolean {
  return WHITELISTED_COMPANIES.has(company.toLowerCase().trim());
}

export function isLocationOk(job: Job): boolean {
  // DOU/Djinni are Ukrainian boards — location already scoped, skip check
  if (TRUSTED_SOURCES.has(job.source)) return true;
  // Whitelisted companies assumed remote
  if (isWhitelisted(job.company)) return true;
  const text = `${job.title} ${job.location} ${job.description.slice(0, 500)}`;
  if (job.source === "LinkedIn") return LINKEDIN_LOCATION_OK.test(text);
  return hasAny(text, LOCATION_ALLOW);
}

export type FilterResult =
  | { pass: true }
  | { pass: false; reason: string }
  | { pass: "ambiguous"; text: string };

export function keywordFilter(job: Job): FilterResult {
  // Only the start of the description: full texts mention "designers", "junior devs" etc. in passing
  const searchText = `${job.title} ${job.description.slice(0, 500)}`;

  if (hasAny(searchText, BLOCK_KEYWORDS)) {
    return { pass: false, reason: `blocked keyword in "${job.title}"` };
  }

  if (isIndia(job)) {
    return { pass: false, reason: `India - location: "${job.location}"` };
  }

  const salary = monthlySalaryUsd(job);
  if (salary !== null && salary < MIN_MONTHLY_USD) {
    return { pass: false, reason: `salary ~$${Math.round(salary)}/mo < $${MIN_MONTHLY_USD} - "${job.title}"` };
  }

  if (!isLocationOk(job)) {
    return { pass: false, reason: `location mismatch — location: "${job.location}"` };
  }

  if (hasAny(searchText, ALLOW_KEYWORDS)) {
    return { pass: true };
  }

  return { pass: "ambiguous", text: `${job.title}\n${job.description.slice(0, 400)}` };
}

async function scoreWithGrok(text: string): Promise<number> {
  const apiKey = process.env.GROK_API_KEY;
  if (!apiKey) return 0;

  try {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-3-mini",
        messages: [
          {
            role: "system",
            content:
              'You are a job relevance classifier. Reply ONLY with a JSON object like {"score": 8}. Score 0-10 where 10 = perfect match.',
          },
          {
            role: "user",
            content: `Is this job relevant for a Senior Full-Stack / Angular / AI Engineer (LLM applications: TypeScript, Node.js, Python, LangChain, RAG), remote from Ukraine?\n\n${text}`,
          },
        ],
        max_tokens: 20,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) return 0;
    const data = (await res.json()) as { choices: { message: { content: string } }[] };
    const content = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content.match(/\{.*\}/s)?.[0] ?? "{}") as { score?: number };
    return parsed.score ?? 0;
  } catch {
    return 0;
  }
}

export async function isRelevant(job: Job, verbose = false): Promise<boolean> {
  const result = keywordFilter(job);

  if (result.pass === false) {
    if (verbose) console.log(`  SKIP — ${result.reason}`);
    return false;
  }

  const lang = await isLanguageOk(job);
  if (!lang.ok) {
    if (verbose) console.log(`  SKIP - language (${lang.reason}): "${job.title}" @ ${job.company}`);
    return false;
  }

  if (result.pass === true) {
    if (verbose) console.log(`  PASS — keyword match: "${job.title}" @ ${job.company}`);
    return true;
  }

  // Ambiguous — ask Grok
  const score = await scoreWithGrok(result.text);
  if (verbose) console.log(`  GROK score ${score}/10 — "${job.title}" @ ${job.company}`);
  return score >= 7;
}
