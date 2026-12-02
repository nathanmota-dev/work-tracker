import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { insertApplication, insertJob, memoryDatabase } from "../test/memory-db.ts";
import { AT, ago, move, sent } from "../test/dashboard.ts";
import { dashboardActions, inDays, stageName } from "./actions.ts";
import { upcomingInterviews } from "./interviews.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => new Date(2026, 11, 2, 12, 0).toISOString() }));
vi.mock("../paths.ts", async (original) => {
  const actual = await original<typeof import("../paths.ts")>();
  return { ...actual, loadOutreachConfig: () => actual.DEFAULT_OUTREACH_CONFIG };
});

let d: Database;
beforeEach(async () => { d = await memoryDatabase(); });

const actions = () => dashboardActions(d, AT, upcomingInterviews(d, AT));
const keys = () => actions().map((action) => action.key);
const attempt = (fields: Record<string, string | number | null>) => {
  const columns = Object.keys(fields);
  d.query(`INSERT INTO outreach_attempts (person_username, company_urn, ${columns.join(", ")}) VALUES ('ana', 'urn:1', ${columns.map(() => "?").join(", ")})`)
    .run(...Object.values(fields));
};

test("an empty workspace has nothing to do", () => {
  expect(actions()).toEqual([]);
});

test("inDays and stageName read naturally", () => {
  expect([inDays(0), inDays(1), inDays(4)]).toEqual(["today", "tomorrow", "in 4 days"]);
  expect([stageName("technical"), stageName("hiring-manager"), stageName("panel")]).toEqual(["Technical", "Hiring manager", "Panel"]);
});

test("due outreach is listed one by one, and summarized when there are many", () => {
  attempt({ person_name: "Ana Souza", company_name: "Nubank", state: "accepted", sent_at: ago(10), accepted_at: ago(9), first_msg_at: ago(8) });
  expect(actions()).toEqual([expect.objectContaining({
    key: "outreach:1:followup", kind: "outreach", urgency: "today", title: "Follow up with Ana Souza · Nubank", href: "#/contacts?tab=follow-ups",
  })]);
  for (let i = 0; i < 3; i += 1) attempt({ person_name: `Person ${i}`, state: "invited", sent_at: ago(40) });
  expect(actions()).toEqual([expect.objectContaining({ key: "outreach", title: "4 contacts need a follow-up" })]);
});

test("a recent interview stage asks for a thank-you, quiet applications for a follow-up, and stale ones for closing", () => {
  const met = sent(d, "Mercado Livre", 20);
  move(d, met, "recruiter", ago(1));
  sent(d, "Quiet", 12);
  sent(d, "Recent", 2);
  sent(d, "Stale", 70);
  sent(d, "Staler", 90);
  const list = actions();
  expect(list.map((action) => [action.kind, action.urgency, action.title])).toEqual([
    ["thank-you", "today", "Send a thank-you to Mercado Livre"],
    ["quiet", "week", "1 application without a reply for 10+ days"],
    ["stale", "week", "2 applications quiet for 60+ days"],
  ]);
  expect(list[1].href).toMatch(/^#\/applications\?view=board&highlight=\d+$/);
});

test("filled applications wait for a submit, and prepared ones get stuck after three days", () => {
  insertApplication(d, { company_name: "Filled", fill_status: "filled", preparation_status: "ready" });
  insertApplication(d, { company_name: "Input", fill_status: "needs_input", preparation_status: "ready" });
  insertApplication(d, { company_name: "Stuck", preparation_status: "ready", updated_at: ago(4) });
  insertApplication(d, { company_name: "Fresh", preparation_status: "ready", updated_at: ago(1) });
  insertApplication(d, { company_name: "Archived", preparation_status: "ready", updated_at: ago(9), tracking_status: "archived" });
  const list = actions();
  expect(list.map((action) => action.key)).toEqual(["submit", "stuck"]);
  expect(list[0]).toMatchObject({ title: "2 applications filled and waiting for you to submit", href: "#/applications?status=filled",
    context: "1 portal still needs an answer from you before sending." });
  expect(list[1]).toMatchObject({ title: "1 application stuck in Prepared", href: expect.stringMatching(/^#\/apply\?applicationId=\d+$/) });
});

test("a recent journey transition keeps a prepared application from counting as stuck", () => {
  const id = insertApplication(d, { company_name: "Moving", preparation_status: "ready", updated_at: ago(10) });
  d.query(`INSERT INTO application_transitions (application_id, dimension, action, from_state, to_state, actor, occurred_at)
    VALUES (?, 'preparation', 'approve', 'in_progress', 'ready', 'api', ?)`).run(id, ago(1));
  expect(keys()).toEqual([]);
});

test("deadlines become actions, the closest due today", () => {
  insertJob(d, { title: "Backend", company_name: "Acme", deadline: "2026-12-03" });
  insertJob(d, { title: "Frontend", company_name: "Beta", deadline: "2026-12-06" });
  const list = actions();
  expect(list.map((action) => [action.urgency, action.title, action.context])).toEqual([
    ["today", "Apply to Backend · Acme", "The deadline is tomorrow."],
    ["week", "Apply to Frontend · Beta", "The deadline is in 4 days."],
  ]);
  expect(list[0].href).toMatch(/^#\/jobs\?selected=\d+$/);
});

test("an interview within a week and without a prep pack asks for preparation", () => {
  const job = insertJob(d, { title: "Platform", company_name: "Stripe" });
  const app = sent(d, "Stripe", 5, { job_id: job });
  const at = (days: number) => new Date(AT.getTime() + days * 86_400_000).toISOString();
  d.query("INSERT INTO interviews (company, job_id, scheduled_at, stage, status) VALUES ('Stripe', ?, ?, 'technical', 'scheduled')").run(job, at(1.5));
  d.query("INSERT INTO interviews (company, scheduled_at, stage, status) VALUES ('Later', ?, NULL, 'scheduled')").run(at(10));
  d.query("INSERT INTO interviews (company, scheduled_at, status) VALUES ('Cancelled', ?, 'cancelled')").run(at(1));
  expect(actions()).toEqual([expect.objectContaining({
    key: "prep:1", urgency: "today", title: "Prepare for Stripe · Technical", context: "Interview tomorrow and no prep pack yet.",
    href: "#/interview-prep?q=Stripe",
  })]);
  d.query("INSERT INTO interview_preps (application_id, stage, body_md, created_at) VALUES (?, 'Technical', 'Notes', ?)").run(app, ago(0));
  expect(keys()).toEqual([]);
});

test("new Strong Fit jobs and closing InMail refund windows come last", () => {
  for (const [company, verdict, overall] of [["Vercel", "Strong Fit", 88], ["Datadog", "Strong Fit", 95], ["Weak", "Weak Fit", 99]] as const) {
    const job = insertJob(d, { company_name: company });
    d.query("INSERT INTO job_rankings (job_id, status, overall, verdict, ranked_at) VALUES (?, 'scored', ?, ?, ?)").run(job, overall, verdict, ago(1));
  }
  const soon = new Date(AT.getTime() + 3 * 86_400_000).toISOString();
  attempt({ state: "invited", sent_at: ago(5), cost_credits: 1, refund_eligible_until: soon });
  attempt({ state: "engaged", sent_at: ago(5), cost_credits: 1, refund_eligible_until: soon });
  expect(actions().map((action) => [action.key, action.urgency, action.title, action.context])).toEqual([
    ["triage", "later", "2 new Strong Fit jobs to triage", "Including Datadog, Vercel."],
    ["inmail", "later", "1 InMail credit closes the refund window this week", "A reply before then returns the credit. A gentle nudge may be worth it."],
  ]);
});
