import type { DashboardData } from "@/lib/dashboard"

/** A dashboard read with nothing to do, no interview and no submissions; override what a test needs. */
export function dashboardData(overrides: Partial<DashboardData> = {}): DashboardData {
  return {
    actions: [],
    dismissed_today: 0,
    next_interview: null,
    goals: {
      week_start: "2026-11-30",
      targets: { applications: 5, connections: 10, follow_ups: 3 },
      progress: { applications: 0, connections: 0, follow_ups: 0 },
      streak: 0,
    },
    outcomes: {
      funnel: [
        { key: "submitted", value: 0 },
        { key: "replied", value: 0 },
        { key: "interview", value: 0 },
        { key: "offer", value: 0 },
      ],
      facts: { median_reply_days: null, reply_rate_month: null, reply_rate_last_month: null, waiting: 0 },
      weeks: ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]
        .map((week_start) => ({ week_start, submitted: 0, replies: 0 })),
    },
    insights: { base: 0, minimum: 15, items: [] },
    ...overrides,
  }
}
