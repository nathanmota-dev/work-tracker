import type { FunnelStep, GoalKey, Insight, OutcomeFacts } from "../../../src/dashboard/types"
export type {
  ActionKind, ActionUrgency, DashboardAction, DashboardData, DashboardInsights, GoalKey, GoalTargets,
  Insight, NextInterview, OutcomeFacts, WeekPoint, WeeklyGoals,
} from "../../../src/dashboard/types"
export { GOAL_KEYS } from "../../../src/dashboard/types"

export const GOAL_LABELS: Record<GoalKey, string> = {
  applications: "Applications submitted",
  connections: "Recruiter outreach sent",
  follow_ups: "Follow-ups sent",
}

export const FUNNEL_LABELS: Record<FunnelStep["key"], { label: string; hint: string }> = {
  submitted: { label: "Submitted", hint: "Confirmed as sent" },
  replied: { label: "Replied", hint: "Any answer from the company" },
  interview: { label: "Interviewing", hint: "Reached an interview stage" },
  offer: { label: "Offer", hint: "Offer received" },
}

/** Each step's share of the step before it, as a whole percentage; null for the first or after an empty step. */
export function stepRate(steps: FunnelStep[], index: number): number | null {
  const previous = index > 0 ? steps[index - 1].value : 0
  return previous ? Math.round((steps[index].value / previous) * 100) : null
}

export function factItems(facts: OutcomeFacts): { label: string; value: string; delta?: string; tone?: "up" | "down" }[] {
  const { median_reply_days: days, reply_rate_month: month, reply_rate_last_month: last } = facts
  const change = month !== null && last !== null ? month - last : null
  return [
    { label: "Median time to first reply", value: days === null ? "—" : `${days} ${days === 1 ? "day" : "days"}` },
    {
      label: "Reply rate this month", value: month === null ? "—" : `${month}%`,
      ...(change !== null && change !== 0 ? { delta: `${change > 0 ? "+" : ""}${change} pts vs last month`, tone: change > 0 ? "up" as const : "down" as const } : {}),
    },
    { label: "Waiting for a reply", value: String(facts.waiting) },
  ]
}

/** Short label of a week from its local Monday, such as "Nov 30". */
export function weekLabel(weekStart: string): string {
  const [year, month, day] = weekStart.split("-").map(Number)
  return new Date(year, month - 1, day).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

const SUBJECTS: Record<Insight["key"], string> = {
  fit: "Strong Fit roles",
  contact: "Applications with a recruiter contact",
  ats: "Resumes with a strong ATS match",
}
const DETAILS: Record<Insight["key"], string> = {
  fit: "Reply rate by the ranking verdict of the role.",
  contact: "Reply rate when you also reached someone at the company.",
  ats: "Reply rate by how well the resume matched the posting.",
}

/** A plain-language headline comparing the first group's reply rate with the second's. */
export function insightTitle({ key, groups: [first, second] }: Insight): string {
  const subject = SUBJECTS[key]
  if (first.rate === second.rate) return `${subject} reply at the same rate`
  if (second.rate === 0) return `${subject} are the only ones getting replies`
  if (first.rate === 0) return `${subject} have no replies yet`
  const ratio = first.rate / second.rate
  if (ratio >= 1.5) return `${subject} reply ${ratio >= 10 ? Math.round(ratio) : Math.round(ratio * 10) / 10}× more`
  if (ratio > 1) return `${subject} reply a bit more`
  return ratio <= 1 / 1.5 ? `${subject} reply less often` : `${subject} reply a bit less`
}

export const insightDetail = (insight: Insight) => DETAILS[insight.key]
