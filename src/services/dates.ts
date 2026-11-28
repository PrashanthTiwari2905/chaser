// All date logic lives here. Business dates are YYYY-MM-DD in Asia/Kolkata (UTC+5:30, no DST).
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export const nowISO = (): string => new Date().toISOString();

export function todayIST(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

/** ISO UTC timestamp -> its YYYY-MM-DD date in India. */
export function istDateOf(iso: string): string {
  return new Date(Date.parse(iso) + IST_OFFSET_MS).toISOString().slice(0, 10);
}

export function isYmd(s: string): boolean {
  if (!YMD_RE.test(s)) return false;
  const t = Date.parse(s + "T00:00:00Z");
  return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
}

function ymdToMs(ymd: string): number {
  return Date.parse(ymd + "T00:00:00Z");
}

export function addDays(ymd: string, n: number): string {
  return new Date(ymdToMs(ymd) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a: string, b: string): number {
  return Math.round((ymdToMs(b) - ymdToMs(a)) / DAY_MS);
}

/** "12 Dec 2026" */
export function fmtDate(ymd: string | null | undefined): string {
  if (!ymd || !isYmd(ymd)) return "";
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** ISO UTC timestamp -> "27 Nov 2026, 9:14 PM IST" */
export function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const d = new Date(t + IST_OFFSET_MS);
  const h = d.getUTCHours();
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${h12}:${mm} ${h < 12 ? "AM" : "PM"} IST`;
}

/** First day of the current IST month, as a UTC ISO instant (for comparing against paid_at). */
export function istMonthStartUtcISO(): string {
  const first = todayIST().slice(0, 8) + "01";
  return new Date(ymdToMs(first) - IST_OFFSET_MS).toISOString();
}

/** "in 3 days" / "today" / "3 days ago" relative wording for a reminder date. */
export function relativeDay(ymd: string, today = todayIST()): string {
  const n = daysBetween(today, ymd);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

/** Human label for days_from_due: "2 days before due", "on the due date", "7 days after due". */
export function offsetLabel(daysFromDue: number): string {
  if (daysFromDue === 0) return "on the due date";
  const n = Math.abs(daysFromDue);
  return `${n} day${n === 1 ? "" : "s"} ${daysFromDue < 0 ? "before" : "after"} due`;
}
