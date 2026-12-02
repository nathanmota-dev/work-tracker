export const DAY_MS = 86_400_000;

/** Local calendar date (YYYY-MM-DD) of a moment. */
export function localDate(at: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

/** Local midnight of the Monday that starts the week of `at`. */
export function weekStart(at: Date): Date {
  const start = new Date(at.getFullYear(), at.getMonth(), at.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/** The Monday `weeks` weeks before (negative) or after the week of `at`. */
export function shiftWeeks(start: Date, weeks: number): Date {
  const next = new Date(start);
  next.setDate(next.getDate() + weeks * 7);
  return next;
}

/** Milliseconds of a stored date, or null when it is missing or unreadable. */
export function readTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/** Local month key (YYYY-MM) of a moment. */
export function monthKey(at: Date): string {
  return localDate(at).slice(0, 7);
}
