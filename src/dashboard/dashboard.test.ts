import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { insertApplication, insertJob, memoryDatabase } from "../test/memory-db.ts";
import { AT, ago, sent } from "../test/dashboard.ts";
import { dashboard, dismissAction } from "./dashboard.ts";
import { DEFAULT_GOALS, readGoals, saveGoals, weeklyGoals } from "./goals.ts";
import { upcomingInterviews } from "./interviews.ts";
import { submissions } from "./submissions.ts";
import { DashboardError } from "./types.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => new Date(2026, 11, 2, 12, 0).toISOString() }));
vi.mock("../paths.ts", async (original) => {
  const actual = await original<typeof import("../paths.ts")>();
  return { ...actual, loadOutreachConfig: () => actual.DEFAULT_OUTREACH_CONFIG };
});

let d: Database;
beforeEach(async () => { d = await memoryDatabase(); });

const later = (days: number) => new Date(AT.getTime() + days * 86_400_000).toISOString();

test("goals default, save whole numbers from 1 to 100, and refuse anything else", () => {
  expect(readGoals(d)).toEqual(DEFAULT_GOALS);
  expect(saveGoals(d, { applications: 8, connections: 20, follow_ups: 1 })).toEqual({ applications: 8, connections: 20, follow_ups: 1 });
  expect(readGoals(d)).toEqual({ applications: 8, connections: 20, follow_ups: 1 });
  for (const body of [null, { applications: 0, connections: 1, follow_ups: 1 }, { applications: 1.5, connections: 1, follow_ups: 1 },
    { applications: 101, connections: 1, follow_ups: 1 }, { applications: 1, connections: 1 }])
    expect(() => saveGoals(d, body)).toThrow(DashboardError);
  expect(readGoals(d)).toEqual({ applications: 8, connections: 20, follow_ups: 1 });
});

test("unreadable saved goals fall back to the defaults", () => {
  d.query("INSERT INTO meta (key, value) VALUES ('dashboard_goals', ?)").run("{nope");
  expect(readGoals(d)).toEqual(DEFAULT_GOALS);
  d.query("UPDATE meta SET value = ? WHERE key = 'dashboard_goals'").run(JSON.stringify({ applications: 3, connections: -1 }));
  expect(readGoals(d)).toEqual({ ...DEFAULT_GOALS, applications: 3 });
});

test("weekly progress counts this local week's submissions, outreach and follow-ups, with the streak", () => {
  saveGoals(d, { applications: 2, connections: 5, follow_ups: 2 });
  // This week (Monday 30 November onwards): one submission; the two weeks before met the goal.
  sent(d, "Now", 1);
  for (const days of [3, 4, 10, 11]) sent(d, `Past ${days}`, days);
  sent(d, "Old", 30);
  d.query(`INSERT INTO outreach_attempts (person_username, company_urn, state, sent_at, followed_up_at)
    VALUES ('a', 'urn:1', 'followed_up', ?, ?), ('b', 'urn:2', 'invited', ?, NULL)`).run(ago(1), ago(0, 2), ago(9));
  const app = insertApplication(d, { company_name: "Follow" });
  d.query(`INSERT INTO followup_drafts (application_id, kind, channel, body_md, status, created_at, sent_at)
    VALUES (?, 'follow_up', 'email', 'x', 'sent', ?, ?), (?, 'follow_up', 'email', 'x', 'draft', ?, NULL)`).run(app, ago(1), ago(1), app, ago(1));
  expect(weeklyGoals(d, submissions(d), AT)).toEqual({
    week_start: "2026-11-30",
    targets: { applications: 2, connections: 5, follow_ups: 2 },
    progress: { applications: 1, connections: 1, follow_ups: 2 },
    streak: 2,
  });
  sent(d, "Second", 0);
  expect(weeklyGoals(d, submissions(d), AT).streak).toBe(3);
});

test("upcoming interviews link their application and show what is ready", () => {
  const job = insertJob(d, { title: "Payments Engineer", company_name: "Stripe" });
  const app = insertApplication(d, { job_id: job, company_name: "Stripe", preparation_status: "ready" });
  d.query("INSERT INTO interviews (company, job_id, scheduled_at, stage, status) VALUES ('Stripe', ?, ?, 'Technical', 'scheduled')").run(job, later(2));
  d.query("INSERT INTO interviews (company, scheduled_at, stage, status) VALUES ('Beta', ?, 'Recruiter', 'scheduled')").run(later(1));
  d.query("INSERT INTO interviews (company, scheduled_at, status) VALUES ('Past', ?, 'scheduled')").run(ago(1));
  d.query("INSERT INTO interviews (company, scheduled_at, status) VALUES ('Undated', NULL, 'scheduled')").run();
  d.query(`INSERT INTO company_research (company_key, company_name, fetched_at, sources_json) VALUES ('stripe', 'Stripe', ?, '{}')`).run(ago(2));
  const [first, second] = upcomingInterviews(d, AT);
  expect(upcomingInterviews(d, AT)).toHaveLength(2);
  expect(first).toMatchObject({ company: "Beta", application_id: null, role: null, has_prep: false });
  expect(second).toMatchObject({
    company: "Stripe", stage: "Technical", role: "Payments Engineer", application_id: app, has_prep: false,
    checklist: [
      { label: "Company research", done: true },
      { label: "Interview prep pack", done: false },
      { label: "Tailored resume to review", done: true },
    ],
  });
});

test("an interview without a job finds its application by company name", () => {
  const app = insertApplication(d, { company_name: " Acme " });
  d.query("INSERT INTO interview_preps (application_id, stage, body_md, created_at) VALUES (?, 'Recruiter', 'Notes', ?)").run(app, ago(1));
  d.query("INSERT INTO interviews (company, scheduled_at, status) VALUES ('acme', ?, 'scheduled')").run(later(3));
  expect(upcomingInterviews(d, AT)[0]).toMatchObject({ application_id: app, has_prep: true });
});

test("a dismissed action stays hidden for the rest of the local day only", () => {
  insertApplication(d, { company_name: "Filled", fill_status: "filled", preparation_status: "ready" });
  expect(dashboard(d, AT)).toMatchObject({ actions: [expect.objectContaining({ key: "submit" })], dismissed_today: 0 });
  expect(dismissAction(d, "submit", AT)).toEqual({ changed: true });
  expect(dismissAction(d, "submit", AT)).toEqual({ changed: false });
  expect(dashboard(d, AT)).toMatchObject({ actions: [], dismissed_today: 1 });
  const tomorrow = new Date(2026, 11, 3, 9, 0);
  expect(dashboard(d, tomorrow)).toMatchObject({ actions: [expect.objectContaining({ key: "submit" })], dismissed_today: 0 });
  for (const key of [undefined, "", " ", "x".repeat(121), 42]) expect(() => dismissAction(d, key, AT)).toThrow(DashboardError);
});

test("an unreadable dismissal list counts as nothing dismissed", () => {
  insertApplication(d, { company_name: "Filled", fill_status: "filled", preparation_status: "ready" });
  d.query("INSERT INTO meta (key, value) VALUES ('dashboard_dismissed', 'oops')").run();
  expect(dashboard(d, AT).dismissed_today).toBe(0);
  expect(dismissAction(d, "submit", AT)).toEqual({ changed: true });
});

test("the dashboard read puts every block together", () => {
  const job = insertJob(d, { company_name: "Stripe" });
  sent(d, "Stripe", 2, { job_id: job });
  d.query("INSERT INTO interviews (company, job_id, scheduled_at, stage, status) VALUES ('Stripe', ?, ?, 'Technical', 'scheduled')").run(job, later(20));
  const data = dashboard(d, AT);
  expect(data.next_interview).toEqual({
    id: 1, company: "Stripe", role: "Engineer", stage: "Technical", scheduled_at: later(20), application_id: 1,
    checklist: expect.any(Array),
  });
  expect(data.outcomes.funnel[0]).toEqual({ key: "submitted", value: 1 });
  expect(data.outcomes.facts.waiting).toBe(1);
  expect(data.goals.progress.applications).toBe(1);
  expect(data.insights).toEqual({ base: 1, minimum: 15, items: [] });
  expect(data.actions).toEqual([]);
});
