import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { insertApplication, insertJob, memoryDatabase } from "../test/memory-db.ts";
import { findApplication, registerApplication, updateApplication, type RegisterInput } from "./applications.ts";

let d: Database;
const url = "https://jobs.example.test/role?id=7";
const input: RegisterInput = { url, company_name: "Example Corp", role_title: "Platform Engineer", confirmation: "Application received" };
const count = (table: string) => (d.query(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const row = (table: string, id: number) => d.query(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown>;
const add = (fields: Partial<RegisterInput> = {}) => registerApplication(d, { ...input, ...fields }).value.application;
beforeEach(async () => { d = await memoryDatabase(); });

test("registering saves the job, submits the application and puts it on the board", () => {
  const { value, changed } = registerApplication(d, {
    ...input, description: "Build services", location: "Remote", stack: ["Go"], notes: "Referred",
    resume_path: "/cv/resume.pdf", answers: { "Years of Go?": "5" }, applied_at: "2026-01-05",
  });
  expect(value).toMatchObject({ already_registered: false, application: { company_name: "Example Corp", submitted: true, url, notes: "Referred" } });
  expect(value.application.stage).toBeTruthy();
  expect(changed).toEqual(["applications", "application_events", "jobs", "activity_log"]);
  expect(row("applications", value.application.id)).toMatchObject({
    origin: "agent", tracking_status: "active", resume_path: "/cv/resume.pdf", fields_filled_json: '{"Years of Go?":"5"}',
    stack_json: '["Go"]', applied_at: new Date("2026-01-05T12:00:00").toISOString(),
  });
  expect(row("jobs", value.application.job_id!)).toMatchObject({ title: "Platform Engineer", description: "Build services", location: "Remote" });
  expect(d.query("SELECT actor, action FROM application_transitions").all()).toEqual([{ actor: "agent", action: "submit" }]);
  const log = d.query("SELECT summary, payload_json FROM activity_log").get() as { summary: string; payload_json: string };
  expect(log.summary).toContain("Platform Engineer at Example Corp");
  expect(JSON.parse(log.payload_json).confirmation).toBe("Application received");
});

test("repeating a registration returns the same application and writes nothing", () => {
  const first = add();
  const again = registerApplication(d, { ...input, url: `${url}&utm_source=mail`, notes: "Other" });
  expect(again).toEqual({ value: { already_registered: true, application: first }, changed: [] });
  expect([count("applications"), count("jobs"), count("application_events"), count("activity_log")]).toEqual([1, 1, 1, 1]);
});

test("an application prepared in the app is submitted instead of duplicated and keeps its data", () => {
  const job = insertJob(d, { link: url });
  const id = insertApplication(d, { job_id: job, external_url: "https://ats.example.test/form", resume_path: "/app/tailored.pdf" });
  const { application } = registerApplication(d, { ...input, description: "Posting text", resume_path: "/other.pdf" }).value;
  expect(application).toMatchObject({ id, job_id: job, submitted: true, url: "https://ats.example.test/form" });
  expect(row("applications", id).resume_path).toBe("/app/tailored.pdf");
  expect(row("jobs", job).description).toBe("Posting text");
  registerApplication(d, { ...input, description: "Changed" });
  expect(row("jobs", job).description).toBe("Posting text");
});

test("a saved description is kept and an application without a job gets linked", () => {
  const job = insertJob(d, { link: url, description: "Saved" });
  const id = insertApplication(d, { external_url: url });
  expect(add({ description: "New" })).toMatchObject({ id, job_id: job, submitted: true });
  expect(row("jobs", job).description).toBe("Saved");
  expect(count("applications")).toBe(1);
});

test("a tracked application of the job wins over a newer record without a job", () => {
  const tracked = add();
  insertApplication(d, { external_url: url });
  const { value, changed } = registerApplication(d, input);
  expect(value).toEqual({ already_registered: true, application: tracked });
  expect(changed).toEqual([]);
});

test("invalid registrations write nothing", () => {
  for (const [fields, message] of [
    [{ confirmation: " " }, "confirmation"], [{ url: "careers" }, "valid HTTP"], [{ applied_at: "soon" }, "Invalid application date"],
    [{ applied_at: "2999-01-01" }, "future"], [{ role_title: " " }, "role title"],
  ] as const) expect(() => add(fields)).toThrow(message);
  // The job is saved first, so a later failure must undo it too.
  expect(() => add({ role_type: "wizard" as never })).toThrow("role type");
  expect([count("applications"), count("jobs")]).toEqual([0, 0]);
});

test("a date without time is the local day", () => {
  vi.useFakeTimers({ now: new Date(2026, 4, 10, 9) });
  try {
    expect(add({ applied_at: "2026-05-10" }).applied_at).toBe(new Date(2026, 4, 10, 9).toISOString());
    expect(add({ url: "https://jobs.example.test/b", applied_at: "2026-05-09T10:00:00Z" }).applied_at).toBe("2026-05-09T10:00:00.000Z");
  } finally { vi.useRealTimers(); }
});

test("finding matches by link or LinkedIn ID and lists the company separately", () => {
  const linkedin = add({ url: "https://www.linkedin.com/jobs/view/123/", company_name: "Açme, Inc." });
  const draft = insertApplication(d, { job_id: insertJob(d, { company_name: "ACME", link: "https://acme.example.test/1" }) });
  insertApplication(d, { company_name: "Acmeville" });
  insertApplication(d, {});
  const found = findApplication(d, { url: "https://linkedin.com/jobs/search?currentJobId=123", company_name: "acme" });
  expect(found).toMatchObject({ already_applied: true, match: linkedin, same_company_total: 1, same_company: [{ id: draft, submitted: false, stage: null }] });
  expect(found.stages).toContain(linkedin.stage);
  expect(findApplication(d, { url: "https://acme.example.test/1" })).toMatchObject({ already_applied: false, match: { id: draft }, same_company: [] });
  expect(findApplication(d, { url: "https://acme.example.test/2" })).toMatchObject({ already_applied: false, match: null });
  expect(findApplication(d, { company_name: "!!!" }).same_company).toEqual([]);
  expect(() => findApplication(d, { url: " " })).toThrow("Provide the job url");
});

test("updating moves by stage name and appends notes once", () => {
  const { id } = add({ notes: "Mine" });
  const { stages } = findApplication(d, { url });
  const moved = updateApplication(d, { id, stage: stages[1]!.toUpperCase(), note: "Recruiter replied" });
  expect(moved.value.application).toMatchObject({ stage: stages[1], notes: "Mine\n\nRecruiter replied" });
  expect(moved.changed).toEqual(["applications", "application_events"]);
  expect(updateApplication(d, { id, stage: stages[1], note: "Recruiter replied" }).changed).toEqual([]);
  const bare = add({ url: "https://jobs.example.test/bare" });
  expect(updateApplication(d, { id: bare.id, note: "First" }).value.application.notes).toBe("First");
});

test("archiving saves the note with the outcome and closes the application", () => {
  const { id } = add();
  expect(updateApplication(d, { id, archive_reason: "rejected", note: "Position filled" }).value.application).toMatchObject({ archive_reason: "rejected", notes: null });
  expect(d.query("SELECT reason, note FROM application_events WHERE event_type = 'archived'").get()).toEqual({ reason: "rejected", note: "Position filled" });
  expect(() => updateApplication(d, { id, archive_reason: "hired" })).toThrow("Reopen");
});

test("rejected updates explain the problem and leave nothing behind", () => {
  const { id, stage } = add();
  const { stages } = findApplication(d, { url });
  expect(() => updateApplication(d, { id })).toThrow("Provide a stage");
  expect(() => updateApplication(d, { id, stage: "Nowhere" })).toThrow(`Use one of: ${stages.join(", ")}`);
  expect(() => updateApplication(d, { id: 99, note: "x" })).toThrow("not found");
  expect(() => updateApplication(d, { id: insertApplication(d), note: "x" })).toThrow("register_application");
  expect(() => updateApplication(d, { id, stage: stages[1], archive_reason: "lost" as never })).toThrow("archive reason");
  expect(findApplication(d, { url }).match!.stage).toBe(stage);
  d.query("UPDATE application_stages SET name = 'Same' WHERE name IN (?, ?)").run(stages[1]!, stages[2]!);
  expect(() => updateApplication(d, { id, stage: "same" })).toThrow("Several stages");
});
