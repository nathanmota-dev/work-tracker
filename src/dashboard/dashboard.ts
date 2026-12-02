import type { Database } from "../db/sqlite.ts";
import { dashboardActions } from "./actions.ts";
import { weeklyGoals } from "./goals.ts";
import { insights } from "./insights.ts";
import { upcomingInterviews } from "./interviews.ts";
import { facts, funnel, weeks } from "./outcomes.ts";
import { submissions } from "./submissions.ts";
import { localDate } from "./time.ts";
import { DashboardError, type DashboardData } from "./types.ts";

const DISMISSED_KEY = "dashboard_dismissed";
/** Longest action key accepted when dismissing. */
const MAX_KEY_LENGTH = 120;

type Dismissed = { date: string; keys: string[] };

/** Keys hidden on the given local day; a dismissal from an earlier day no longer applies. */
function dismissedOn(d: Database, today: string): string[] {
  const row = d.query("SELECT value FROM meta WHERE key = ?").get(DISMISSED_KEY) as { value: string | null } | undefined;
  try {
    const saved = JSON.parse(row?.value ?? "null") as Partial<Dismissed> | null;
    return saved?.date === today && Array.isArray(saved.keys) ? saved.keys.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/** Hide one action until the next local day. Repeating it changes nothing. */
export function dismissAction(d: Database, key: unknown, at: Date): { changed: boolean } {
  if (typeof key !== "string" || !key.trim() || key.length > MAX_KEY_LENGTH) throw new DashboardError("Expected the key of an action to dismiss.");
  const today = localDate(at);
  const keys = dismissedOn(d, today);
  if (keys.includes(key)) return { changed: false };
  d.query("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")
    .run(DISMISSED_KEY, JSON.stringify({ date: today, keys: [...keys, key] } satisfies Dismissed));
  return { changed: true };
}

/** The whole dashboard in one read: what to do now, this week's pace and how the search is going. */
export function dashboard(d: Database, at: Date = new Date()): DashboardData {
  const items = submissions(d);
  const interviews = upcomingInterviews(d, at);
  const hidden = new Set(dismissedOn(d, localDate(at)));
  const actions = dashboardActions(d, at, interviews);
  const next = interviews[0];
  return {
    actions: actions.filter((action) => !hidden.has(action.key)),
    dismissed_today: actions.filter((action) => hidden.has(action.key)).length,
    next_interview: next ? (({ time: _time, has_prep: _prep, ...rest }) => rest)(next) : null,
    goals: weeklyGoals(d, items, at),
    outcomes: { funnel: funnel(items), facts: facts(items, at), weeks: weeks(items, at) },
    insights: insights(items),
  };
}
