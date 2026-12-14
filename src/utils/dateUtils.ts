/**
 * IST / Local-Timezone-Safe Date Helpers
 *
 * Never use `new Date().toISOString().split('T')[0]` for local dates, because
 * between 12:00 AM and 5:30 AM IST (UTC+05:30) UTC is still the previous calendar day.
 */

function pad2(n: number): string {
  return String(Math.trunc(n)).padStart(2, '0');
}

/**
 * Formats a JS Date into local `YYYY-MM-DD` using local calendar fields.
 */
export function toLocalIsoDate(date: Date): string {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    const fallback = new Date();
    return `${fallback.getFullYear()}-${pad2(fallback.getMonth() + 1)}-${pad2(fallback.getDate())}`;
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/**
 * Returns today's date in local timezone as `YYYY-MM-DD`.
 */
export function getTodayLocalDate(now: Date = new Date()): string {
  return toLocalIsoDate(now);
}
