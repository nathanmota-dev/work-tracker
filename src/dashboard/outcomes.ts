import type { Submission } from "./submissions.ts";
import { DAY_MS, localDate, monthKey, shiftWeeks, weekStart } from "./time.ts";
import type { FunnelStep, OutcomeFacts, WeekPoint } from "./types.ts";

/** Weeks shown in the trend, the current one included. */
export const TREND_WEEKS = 8;

export function funnel(items: Submission[]): FunnelStep[] {
  return [
    { key: "submitted", value: items.length },
    { key: "replied", value: items.filter((item) => item.replied).length },
    { key: "interview", value: items.filter((item) => item.interview).length },
    { key: "offer", value: items.filter((item) => item.offer).length },
  ];
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

/** Share of the month's submissions that got a reply, or null when none was sent that month. */
function replyRate(items: Submission[], month: string): number | null {
  const sent = items.filter((item) => item.submitted !== null && monthKey(new Date(item.submitted)) === month);
  return sent.length ? Math.round((sent.filter((item) => item.replied).length / sent.length) * 100) : null;
}

export function facts(items: Submission[], at: Date): OutcomeFacts {
  const days = items.flatMap((item) =>
    item.submitted !== null && item.first_reply !== null && item.first_reply >= item.submitted
      ? [Math.floor((item.first_reply - item.submitted) / DAY_MS)]
      : []);
  const lastMonth = new Date(at.getFullYear(), at.getMonth() - 1, 1);
  return {
    median_reply_days: median(days),
    reply_rate_month: replyRate(items, monthKey(at)),
    reply_rate_last_month: replyRate(items, monthKey(lastMonth)),
    waiting: items.filter((item) => item.waiting).length,
  };
}

/** Submissions and first replies per week, oldest first, ending with the current week. */
export function weeks(items: Submission[], at: Date): WeekPoint[] {
  const current = weekStart(at);
  const points = Array.from({ length: TREND_WEEKS }, (_, index) => {
    const start = shiftWeeks(current, index - TREND_WEEKS + 1);
    return { start: start.getTime(), end: shiftWeeks(start, 1).getTime(), point: { week_start: localDate(start), submitted: 0, replies: 0 } };
  });
  const bucket = (time: number | null) => time === null ? undefined : points.find((week) => time >= week.start && time < week.end);
  for (const item of items) {
    const sent = bucket(item.submitted);
    if (sent) sent.point.submitted += 1;
    const reply = bucket(item.first_reply);
    if (reply) reply.point.replies += 1;
  }
  return points.map((week) => week.point);
}
