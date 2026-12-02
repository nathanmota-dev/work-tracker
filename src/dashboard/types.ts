/** How soon an action needs the user: today, this week, or whenever there is time. */
export type ActionUrgency = "today" | "week" | "later";

export type ActionKind =
  | "outreach"
  | "thank-you"
  | "deadline"
  | "submit"
  | "prep"
  | "stuck"
  | "quiet"
  | "stale"
  | "triage"
  | "inmail";

/**
 * One thing the user can do now, derived on every read from the workspace.
 * `key` is stable while the underlying situation lasts, so a dismissal hides it
 * for the rest of the local day.
 */
export interface DashboardAction {
  key: string;
  kind: ActionKind;
  urgency: ActionUrgency;
  title: string;
  context: string;
  cta: string;
  href: string;
}

export interface ChecklistItem {
  label: string;
  done: boolean;
}

export interface NextInterview {
  id: number;
  company: string;
  role: string | null;
  stage: string | null;
  scheduled_at: string;
  application_id: number | null;
  checklist: ChecklistItem[];
}

export const GOAL_KEYS = ["applications", "connections", "follow_ups"] as const;
export type GoalKey = (typeof GOAL_KEYS)[number];
export type GoalTargets = Record<GoalKey, number>;

export interface WeeklyGoals {
  week_start: string;
  targets: GoalTargets;
  progress: GoalTargets;
  /** Consecutive weeks, ending with the current one when it is met, that met the application goal. */
  streak: number;
}

export interface FunnelStep {
  key: "submitted" | "replied" | "interview" | "offer";
  value: number;
}

export interface OutcomeFacts {
  /** Median whole days from submission to the first reply; null without any reply. */
  median_reply_days: number | null;
  /** Share of this month's submissions that got a reply, 0–100; null when none was sent. */
  reply_rate_month: number | null;
  /** Same share for last month, to show the change. */
  reply_rate_last_month: number | null;
  waiting: number;
}

export interface WeekPoint {
  week_start: string;
  submitted: number;
  replies: number;
}

export interface InsightGroup {
  label: string;
  rate: number;
  total: number;
}

export interface Insight {
  key: "fit" | "contact" | "ats";
  groups: [InsightGroup, InsightGroup];
}

export interface DashboardInsights {
  /** Submitted applications the insights read from. */
  base: number;
  /** Submissions needed before any insight is shown. */
  minimum: number;
  items: Insight[];
}

export interface DashboardData {
  actions: DashboardAction[];
  dismissed_today: number;
  next_interview: NextInterview | null;
  goals: WeeklyGoals;
  outcomes: { funnel: FunnelStep[]; facts: OutcomeFacts; weeks: WeekPoint[] };
  insights: DashboardInsights;
}

export class DashboardError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
  }
}
