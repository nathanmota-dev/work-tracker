import type { Database } from "../db/sqlite.ts";
import type { Submission } from "./submissions.ts";
import { localDate, readTime, shiftWeeks, weekStart } from "./time.ts";
import { DashboardError, GOAL_KEYS, type GoalTargets, type WeeklyGoals } from "./types.ts";

const GOALS_KEY = "dashboard_goals";
export const DEFAULT_GOALS: GoalTargets = { applications: 5, connections: 10, follow_ups: 3 };
/** Largest weekly target accepted for any goal. */
export const MAX_GOAL = 100;
/** Weeks looked back when counting the streak. */
const STREAK_WEEKS = 52;

/** Saved weekly targets, falling back to the defaults for anything missing or unreadable. */
export function readGoals(d: Database): GoalTargets {
  const row = d.query("SELECT value FROM meta WHERE key = ?").get(GOALS_KEY) as { value: string | null } | undefined;
  let saved: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(row?.value ?? "{}");
    if (parsed && typeof parsed === "object") saved = parsed;
  } catch { /* Unreadable settings fall back to the defaults. */ }
  return Object.fromEntries(GOAL_KEYS.map((key) => {
    const value = saved[key];
    return [key, typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_GOAL ? value : DEFAULT_GOALS[key]];
  })) as GoalTargets;
}

/** Validate and save every weekly target; each is a whole number from 1 to MAX_GOAL. */
export function saveGoals(d: Database, body: unknown): GoalTargets {
  if (!body || typeof body !== "object") throw new DashboardError("Expected the weekly goals as a JSON object.");
  const input = body as Record<string, unknown>;
  const targets = Object.fromEntries(GOAL_KEYS.map((key) => {
    const value = input[key];
    if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > MAX_GOAL)
      throw new DashboardError(`Goal "${key}" must be a whole number from 1 to ${MAX_GOAL}.`);
    return [key, value];
  })) as GoalTargets;
  d.query("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(GOALS_KEY, JSON.stringify(targets));
  return targets;
}

function times(d: Database, sql: string): number[] {
  return (d.query(sql).all() as { at: string | null }[]).flatMap((row) => {
    const time = readTime(row.at);
    return time === null ? [] : [time];
  });
}

const within = (values: number[], start: Date, end: Date) =>
  values.filter((time) => time >= start.getTime() && time < end.getTime()).length;

/** Consecutive weeks meeting the application goal, counting back from this week (or last, while this one is open). */
function streak(sent: number[], target: number, current: Date): number {
  let count = 0;
  for (let back = 0; back < STREAK_WEEKS; back += 1) {
    const start = shiftWeeks(current, -back);
    const met = within(sent, start, shiftWeeks(start, 1)) >= target;
    if (met) count += 1;
    else if (back > 0) break;
  }
  return count;
}

/** This week's progress on each goal: submissions, outreach sent, and follow-ups sent. */
export function weeklyGoals(d: Database, items: Submission[], at: Date): WeeklyGoals {
  const targets = readGoals(d);
  const start = weekStart(at);
  const end = shiftWeeks(start, 1);
  const sent = items.flatMap((item) => item.submitted === null ? [] : [item.submitted]);
  const outreach = times(d, "SELECT sent_at AS at FROM outreach_attempts WHERE sent_at IS NOT NULL");
  const followUps = [
    ...times(d, "SELECT sent_at AS at FROM followup_drafts WHERE status = 'sent'"),
    ...times(d, "SELECT followed_up_at AS at FROM outreach_attempts WHERE followed_up_at IS NOT NULL"),
  ];
  return {
    week_start: localDate(start),
    targets,
    progress: {
      applications: within(sent, start, end),
      connections: within(outreach, start, end),
      follow_ups: within(followUps, start, end),
    },
    streak: streak(sent, targets.applications, start),
  };
}
