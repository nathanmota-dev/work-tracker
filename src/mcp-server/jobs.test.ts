import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";
import { mcpClient } from "../test/mcp-client.ts";
import { insertApplication, insertJob, memoryDatabase } from "../test/memory-db.ts";
import { createServer } from "./server.ts";
vi.mock("../db/index.ts", () => ({ db: vi.fn(), closeDb: vi.fn(), now: () => new Date().toISOString() }));
vi.mock("../db/notify.ts", () => ({ notifyChange: vi.fn() }));

let d: Database;
let mcp: Awaited<ReturnType<typeof mcpClient>>;
const link = (id: number) => `https://www.linkedin.com/jobs/view/${id}/`;
const found = { url: link(101), title: "Back-end Engineer", company_name: "Açaí Labs", description: "Build services in Go.\nEnglish required." };
const stored = (id: number) => d.query("SELECT * FROM jobs WHERE id = ?").get(id) as Record<string, unknown>;
const notified = () => vi.mocked(notifyChange).mock.calls.flat();
beforeEach(async () => {
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  vi.mocked(notifyChange).mockClear();
  mcp = await mcpClient(createServer());
});

test("saving a found job stores the checked posting and refreshes the jobs screen", async () => {
  const { created, job } = await mcp.call("save_job", { ...found, location: "Remote", fit: "strong", deadline: "2099-01-31" });
  expect(created).toBe(true);
  expect(job).toMatchObject({ title: "Back-end Engineer", linkedin_job_id: "101", fit: "strong", deadline: "2099-01-31", archived: false, applied: false, has_description: true, requirements_verdict: "unchecked", ranking_status: null });
  expect(job.guard_verdict).not.toBe("Not checked");
  expect(job).not.toHaveProperty("description");
  expect(notified()).toEqual(["jobs"]);
  expect(await mcp.call("get_job", { id: job.id })).toMatchObject({ description: found.description, requirements_check: null, ranking: null });
});

test("a job found again keeps its content and archive, and only gains what it lacked", async () => {
  const { job } = await mcp.call("save_job", found);
  d.query("UPDATE jobs SET archived_at = '2026-01-01' WHERE id = ?").run(job.id);
  const again = await mcp.call("save_job", { ...found, title: "Other", description: "Changed text", fit: "good" });
  expect(again).toMatchObject({ created: false, job: { id: job.id, title: "Back-end Engineer", archived: true, fit: "good" } });
  expect(stored(job.id).description).toBe(found.description);
  const bare = insertJob(d, { link: link(202), linkedin_job_id: "202" });
  expect(await mcp.call("save_job", { ...found, url: link(202) })).toMatchObject({ created: false, job: { id: bare, has_description: true } });
});

test("a job cannot be saved without its posting text", async () => {
  const { description: _description, ...bare } = found;
  expect(await mcp.fail("save_job", bare)).toContain("description");
  expect(await mcp.fail("save_job", { ...found, description: "​​" })).toContain("no readable text");
  expect(await mcp.fail("save_job", { ...found, url: "careers" })).toContain("valid HTTP");
  expect(d.query("SELECT COUNT(*) AS n FROM jobs").get()).toEqual({ n: 0 });
  expect(notifyChange).not.toHaveBeenCalled();
});

test("looking up search results also reveals archived and applied jobs", async () => {
  const archived = insertJob(d, { link: link(1), linkedin_job_id: "1", archived_at: "2026-01-01" });
  const applied = insertJob(d, { link: "https://jobs.example.test/role?id=2", company_name: "Acme" });
  insertApplication(d, { job_id: applied, submission_status: "submitted" });
  const open = insertJob(d, { link: link(3), title: "Data Analyst" });
  const ids = (result: { jobs: { id: number }[] }) => result.jobs.map((job) => job.id).sort();
  const lookup = await mcp.call("find_jobs", { linkedin_job_ids: ["1", "999"], urls: ["https://jobs.example.test/role?id=2&utm_source=x", link(3)] });
  expect(ids(lookup)).toEqual([archived, applied, open]);
  expect(lookup.jobs.find((job: { id: number }) => job.id === archived)).toMatchObject({ archived: true, applied: false });
  expect(lookup.jobs.find((job: { id: number }) => job.id === applied)).toMatchObject({ archived: false, applied: true });
  expect(ids(await mcp.call("find_jobs"))).toEqual([applied, open]);
  expect(ids(await mcp.call("find_jobs", { include_archived: true }))).toEqual([archived, applied, open]);
  expect(ids(await mcp.call("find_jobs", { query: "ACME engineer" }))).toEqual([applied]);
  expect(await mcp.call("find_jobs", { limit: 1, offset: 1 })).toMatchObject({ total: 2, offset: 1, jobs: [{ id: applied }] });
  expect(await mcp.call("find_jobs", { urls: ["not a link"] })).toEqual({ total: 0, offset: 0, jobs: [] });
});

test("an update corrects details and adds a missing description, but never replaces one", async () => {
  const id = insertJob(d, { title: "Enginer" });
  expect((await mcp.call("update_job", { id, title: "Engineer", url: link(7), description: "Posting" })).job).toMatchObject({ title: "Engineer", linkedin_job_id: "7", has_description: true });
  expect(await mcp.fail("update_job", { id, description: "Other" })).toContain("already has a description");
  expect(stored(id).description).toBe("Posting");
  expect(await mcp.fail("update_job", { id })).toContain("at least one field");
  expect(await mcp.fail("update_job", { id: 99, title: "x" })).toContain("not the LinkedIn ID");
  expect(await mcp.fail("get_job", { id: 99 })).toContain("not found");
});

test("ranking lists what is pending, stores each score and computes the overall in code", async () => {
  const id = insertJob(d, { description: "Go services" });
  insertJob(d, { link: link(5), description: "Other" });
  expect(await mcp.call("list_ranking_candidates", { limit: 1 })).toMatchObject({ eligible: 2, deferred: 1 });
  const saved = await mcp.call("save_ranking", { job_id: id, status: "scored", scores: { technical: 80, experience: 70, career: 75 }, strengths: ["Go in production"], gaps: ["No Kubernetes"] });
  expect(saved).toMatchObject({ job_id: id, status: "scored", overall: expect.any(Number), verdict: expect.any(String) });
  expect(notified()).toEqual(["job_rankings"]);
  expect((await mcp.call("list_ranking_candidates")).already_ranked).toBe(1);
  expect((await mcp.call("list_ranking_candidates", { job_ids: [id], all: true })).items).toHaveLength(1);
  expect(await mcp.call("get_job", { id })).toMatchObject({ ranking_status: "scored", ranking_overall: saved.overall, ranking: { gaps: ["No Kubernetes"] } });
  expect(await mcp.fail("save_ranking", { job_id: id, status: "unreachable" })).toContain("fetch_error");
  expect(await mcp.fail("save_ranking", { job_id: id, status: "scored", scores: { technical: 120, experience: 1, career: 1 } })).toContain("technical");
});

test("a requirements check returns the verdict and keeps the job", async () => {
  const id = insertJob(d, { description: "Fluent Russian is required." });
  d.query("INSERT INTO candidate_languages (language, language_key, level, created_at, updated_at) VALUES ('English', 'english', 'C1', 'now', 'now')").run();
  const silent = { requires_citizenship_or_pr: false, requires_clearance: false, names_permit_or_sponsors: false };
  const check = { job_id: id, languages: [{ language: "Russian", bar_above_declared: true, quote: "Fluent Russian is required." }], eligibility: silent };
  expect(await mcp.call("save_requirements_check", check)).toMatchObject({ job_id: id, verdict: "fail" });
  expect(notified()).toEqual(["jobs"]);
  expect(await mcp.call("get_job", { id })).toMatchObject({ archived: false, requirements_verdict: "fail", requirements_check: { extraction: { languages: [{ language: "Russian" }] } } });
  expect((await mcp.call("list_ranking_candidates")).gate_failed).toMatchObject([{ job_id: id }]);
  expect(await mcp.fail("save_requirements_check", { ...check, languages: [], eligibility: { ...silent, requires_clearance: true } })).toContain("quote");
});
