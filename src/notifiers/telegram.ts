import type { Job } from "../types";

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN!;
const CHAT_ID = process.env.TELEGRAM_CHAT_ID!;

// Quiet hours: messages are sent silently (no sound) in this range.
// QUIET_HOURS="23-7" (start-end, local hours), "off" to disable. QUIET_TZ = IANA timezone.
const QUIET_HOURS = process.env.QUIET_HOURS?.trim() || "23-7";
const QUIET_TZ = process.env.QUIET_TZ?.trim() || "Europe/Kyiv";

function isQuietHours(now = new Date()): boolean {
  if (QUIET_HOURS.toLowerCase() === "off") return false;
  const m = QUIET_HOURS.match(/^(\d{1,2})\s*-\s*(\d{1,2})$/);
  if (!m) {
    console.warn(`Invalid QUIET_HOURS "${QUIET_HOURS}", ignoring`);
    return false;
  }
  const start = Number(m[1]);
  const end = Number(m[2]);
  let hour: number;
  try {
    hour = Number(
      new Intl.DateTimeFormat("en-GB", { timeZone: QUIET_TZ, hour: "2-digit", hourCycle: "h23" }).format(now)
    );
  } catch {
    console.warn(`Invalid QUIET_TZ "${QUIET_TZ}", ignoring`);
    return false;
  }
  return start <= end ? hour >= start && hour < end : hour >= start || hour < end;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function formatMessage(job: Job): string {
  const lines: string[] = [];

  lines.push(`<b>${escapeHtml(job.title)}</b>`);
  lines.push(`🏢 ${escapeHtml(job.company)}`);

  if (job.location) lines.push(`📍 ${escapeHtml(job.location)}`);
  if (job.salary)   lines.push(`💰 ${escapeHtml(job.salary)}`);

  if (job.description) {
    const snippet = job.description.trim().slice(0, 280);
    const text = snippet.length < job.description.trim().length ? `${snippet}…` : snippet;
    lines.push(`\n<i>${escapeHtml(text)}</i>`);
  }

  lines.push(`\n🔗 <a href="${job.url}">View job</a>`);
  lines.push(`<i>${escapeHtml(job.source)}</i>`);

  return lines.join("\n");
}

async function sendMessage(text: string): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: CHAT_ID,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: false,
      disable_notification: isQuietHours(),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Telegram API error ${res.status}: ${body}`);
  }
}

export async function sendJobNotification(job: Job): Promise<void> {
  await sendMessage(formatMessage(job));
}
