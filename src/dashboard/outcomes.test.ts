import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { insertApplication, insertJob, memoryDatabase } from "../test/memory-db.ts";
import { submissions } from "./submissions.ts";
import { facts, funnel, weeks } from "./outcomes.ts";
import { insights, INSIGHT_MINIMUM } from "./insights.ts";
import { AT, ago, move, sent } from "../test/dashboard.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => new Date(2026, 11, 2, 12, 0).toISOString() }));

let d: Database;
beforeEach(async () => { d = await memoryDatabase(); });

test("the funnel counts replies, interviews and offers among submitted applications only", () => {
  const replied = sent(d, "Rejected", 20, { tracking_status: "archived", archive_reason: "rejected", archived_at: ago(15) });
  const interview = sent(d, "Interview", 18);
  move(d, interview, "technical", ago(10));
  const offer = sent(d, "Offer", 30);
  move(d, offer, "recruiter", ago(25));
  move(d, offer, "offer", ago(5));
  sent(d, "Silent", 3);
  insertApplication(d, { company_name: "Draft", submission_status: "not_submitted" });
  const items = submissions(d);
  expect(funnel(items)).toEqual([
    { key: "submitted", value: 4 },
    { key: "replied", value: 3 },
    { key: "interview", value: 2 },
    { key: "offer", value: 1 },
  ]);
  expect(items.find((item) => item.id === replied)).toMatchObject({ replied: true, interview: false, waiting: false });
});

test("facts give the median days to a first reply, the month's reply rate and what is still waiting", () => {
  const fast = sent(d, "Fast", 9);
  move(d, fast, "recruiter", ago(7));
  const slow = sent(d, "Slow", 1, { submitted_at: new Date(2026, 10, 10, 12).toISOString() });
  move(d, slow, "technical", new Date(2026, 10, 22, 12).toISOString());
  sent(d, "Waiting", 1);
  sent(d, "Archived", 1, { tracking_status: "archived", archive_reason: "withdrawn", archived_at: ago(0) });
  expect(facts(submissions(d), AT)).toEqual({
    // 2 and 12 days.
    median_reply_days: 7,
    // December: Waiting and Archived, neither replied. November: Fast and Slow, both replied.
    reply_rate_month: 0,
    reply_rate_last_month: 100,
    waiting: 1,
  });
});

test("facts stay empty without any submission", () => {
  expect(facts([], AT)).toEqual({ median_reply_days: null, reply_rate_month: null, reply_rate_last_month: null, waiting: 0 });
});

test("the trend buckets submissions and first replies into the last eight local weeks", () => {
  const replied = sent(d, "This week", 1);
  move(d, replied, "recruiter", ago(0, 1));
  sent(d, "Last week", 7);
  sent(d, "Too old", 60);
  const points = weeks(submissions(d), AT);
  expect(points.map((point) => point.week_start)).toEqual(
    ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"]);
  expect(points.at(-1)).toEqual({ week_start: "2026-11-30", submitted: 1, replies: 1 });
  expect(points.at(-2)).toEqual({ week_start: "2026-11-23", submitted: 1, replies: 0 });
  expect(points.slice(0, -2).every((point) => point.submitted === 0 && point.replies === 0)).toBe(true);
});

test("insights stay locked below the minimum number of submissions", () => {
  for (let i = 0; i < INSIGHT_MINIMUM - 1; i += 1) sent(d, `Company ${i}`, 5);
  expect(insights(submissions(d))).toEqual({ base: INSIGHT_MINIMUM - 1, minimum: INSIGHT_MINIMUM, items: [] });
});

test("insights compare reply rates by fit, recruiter contact and ATS match when both sides are large enough", () => {
  const ranked = (company: string, verdict: string, band: string, reply: boolean) => {
    const job = insertJob(d, { company_name: company });
    d.query("INSERT INTO job_rankings (job_id, status, overall, verdict, ranked_at) VALUES (?, 'scored', 80, ?, ?)").run(job, verdict, ago(30));
    d.query(`INSERT INTO ats_scores (job_id, document_key, description_hash, pdf_hash, ats_version, score, band, computed_at)
      VALUES (?, 'resume', 'h', 'p', 1, 70, ?, ?)`).run(job, band, ago(30));
    const id = sent(d, company, 20, { job_id: job });
    if (reply) move(d, id, "recruiter", ago(10));
  };
  for (let i = 0; i < 6; i += 1) ranked(`Strong ${i}`, "Strong Fit", "strong", i < 3);
  for (let i = 0; i < 9; i += 1) ranked(`Moderate ${i}`, "Moderate Fit", "weak", i < 1);
  d.query("INSERT INTO recruiters (name, company, date_contacted) VALUES ('Ana', 'strong 0', ?)").run(ago(15));
  d.query(`INSERT INTO outreach_attempts (person_username, company_urn, company_name, state, sent_at)
    VALUES ('bia', 'urn:1', ' Strong 1 ', 'invited', ?), ('caio', 'urn:2', 'Strong 2', 'invited', ?)`).run(ago(15), ago(15));
  expect(insights(submissions(d))).toEqual({
    base: 15,
    minimum: INSIGHT_MINIMUM,
    items: [
      { key: "fit", groups: [{ label: "Strong Fit", total: 6, rate: 50 }, { label: "Other fits", total: 9, rate: 11 }] },
      { key: "contact", groups: [{ label: "With a contact", total: 3, rate: 100 }, { label: "Without", total: 12, rate: 8 }] },
      { key: "ats", groups: [{ label: "Strong ATS match", total: 6, rate: 50 }, { label: "Partial or weak", total: 9, rate: 11 }] },
    ],
  });
});

test("a comparison with fewer than three applications on a side is left out", () => {
  for (let i = 0; i < INSIGHT_MINIMUM; i += 1) sent(d, `Company ${i}`, 5);
  expect(insights(submissions(d)).items).toEqual([]);
});
