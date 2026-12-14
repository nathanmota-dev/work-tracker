import { existsSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";
import { mcpClient } from "../test/mcp-client.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { createServer } from "./server.ts";
vi.mock("../db/index.ts", () => ({ db: vi.fn(), closeDb: vi.fn(), now: () => new Date().toISOString() }));
vi.mock("../db/notify.ts", () => ({ notifyChange: vi.fn() }));

let d: Database;
let mcp: Awaited<ReturnType<typeof mcpClient>>;
const person = { name: "Rita Recruiter", username: "rita", company: "Acme", company_urn: "1586" };
const save = async (fields = {}) => (await mcp.call("save_recruiter", { ...person, ...fields })).recruiter;
const sent = async (fields = {}) => {
  const { id } = await save(fields);
  return (await mcp.call("record_outreach_sent", { recruiter_id: id, channel: "connect_note", message: "Hi Rita" })).recruiter;
};
const credits = () => (d.query("SELECT credits_remaining AS n FROM outreach_budget WHERE id = 1").get() as { n: number }).n;
beforeEach(async () => {
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  // No config.json: the default outreach policy applies.
  vi.mocked(existsSync).mockReturnValue(false);
  vi.mocked(notifyChange).mockClear();
  mcp = await mcpClient(createServer());
});

test("a found person is suggested with the drafted note and nothing counts as contacted", async () => {
  const recruiter = await save({ priority: 2, mutual_count: 3, connection_note: "Hi", degree: "2nd" });
  expect(recruiter).toMatchObject({ ...person, status: "suggested", date_contacted: null, priority: 2, mutual_count: 3, connection_note: "Hi", attempt_id: null });
  expect(notifyChange).toHaveBeenCalledExactlyOnceWith("recruiters");
  expect(await mcp.fail("save_recruiter", { ...person, connection_note: "x".repeat(301) })).toContain("connection_note");
  expect(await mcp.fail("save_recruiter", { ...person, company_urn: "acme" })).toContain("numeric");
});

test("recruiters are listed by priority and filtered by company and status", async () => {
  await save({ priority: 2 });
  await save({ name: "Bruno", username: "bruno", company: "Other Co", company_urn: "2", priority: 1 });
  expect((await mcp.call("find_recruiters")).recruiters.map((row: { name: string }) => row.name)).toEqual(["Bruno", "Rita Recruiter"]);
  expect(await mcp.call("find_recruiters", { company: "acme", status: "suggested" })).toMatchObject({ total: 1, recruiters: [{ name: "Rita Recruiter" }] });
  expect(await mcp.call("find_recruiters", { status: "replied" })).toEqual({ total: 0, recruiters: [] });
});

test("recording a send updates the contact and starts its follow-up, once", async () => {
  const recruiter = await sent();
  expect(recruiter).toMatchObject({ status: "pending", connection_note: "Hi Rita", date_contacted: expect.any(String), attempt_id: expect.any(Number), attempt_state: "invited" });
  expect(d.query("SELECT channel, cost_credits, message_body, source_skill, recruiter_id FROM outreach_attempts").all())
    .toEqual([{ channel: "connect_note", cost_credits: 0, message_body: "Hi Rita", source_skill: "mcp", recruiter_id: recruiter.id }]);
  expect(vi.mocked(notifyChange).mock.calls.flat().slice(-2)).toEqual(["recruiters", "outreach_attempts"]);
  expect(await mcp.fail("record_outreach_sent", { recruiter_id: recruiter.id, channel: "message" })).toContain("already sent");
  // Finding the person again keeps the progress.
  expect((await save()).status).toBe("pending");
});

test("an InMail spends a credit and keeps the drafted connection note", async () => {
  const before = credits();
  const { id } = await save({ connection_note: "Drafted" });
  expect(await mcp.fail("record_outreach_sent", { recruiter_id: id, channel: "message", spent_inmail_credit: true })).toContain("Only an InMail");
  const { recruiter } = await mcp.call("record_outreach_sent", { recruiter_id: id, channel: "inmail", message: "Long text", spent_inmail_credit: true });
  expect(recruiter.connection_note).toBe("Drafted");
  expect(credits()).toBe(Math.max(0, before - 1));
  const missing = d.query("INSERT INTO recruiters (name, username, status) VALUES ('No Company', 'none', 'suggested') RETURNING id").get() as { id: number };
  expect(await mcp.fail("record_outreach_sent", { recruiter_id: missing.id, channel: "message" })).toContain("company_urn");
});

test("an accepted invitation and a reply move the contact with the attempt", async () => {
  const { id, attempt_id } = await sent();
  expect((await mcp.call("update_outreach", { id: attempt_id, state: "accepted", draft_message: "Thanks for connecting" })).attempt).toMatchObject({ state: "accepted", draft_message: "Thanks for connecting" });
  const status = async () => (await mcp.call("find_recruiters")).recruiters[0].status;
  expect(await status()).toBe("accepted");
  d.query("UPDATE outreach_attempts SET first_msg_at = '2026-01-01T00:00:00Z' WHERE id = ?").run(attempt_id);
  expect(await mcp.call("list_due_outreach")).toMatchObject([{ action: "followup", attempt: { id: attempt_id, person_username: "rita" } }]);
  await mcp.call("update_recruiter", { id, status: "interviewing" });
  await mcp.call("update_outreach", { id: attempt_id, state: "engaged" });
  expect(await status()).toBe("interviewing");
  expect(await mcp.call("list_due_outreach")).toEqual([]);
});

test("an attempt recorded without a contact can still be updated", async () => {
  d.query("INSERT INTO outreach_attempts (person_username, company_urn, state, channel, created_at, updated_at) VALUES ('solo', '9', 'invited', 'message', 'now', 'now')").run();
  vi.mocked(notifyChange).mockClear();
  expect((await mcp.call("update_outreach", { id: 1, state: "accepted" })).attempt).toMatchObject({ state: "accepted", recruiter_id: null });
  expect(notifyChange).toHaveBeenCalledExactlyOnceWith("outreach_attempts");
});

test("a withdrawn invitation blocks the person for that company only", async () => {
  const { attempt_id } = await sent();
  expect(await mcp.call("check_outreach", { company_urn: "1586", username: "rita" })).toMatchObject({ blocked: false, blocked_people: [], inmail_budget: { reserve_floor: expect.any(Number) } });
  await mcp.call("update_outreach", { id: attempt_id, state: "invite_ignored", reason: "withdrawn after 8d" });
  expect(await mcp.call("check_outreach", { company_urn: "1586", username: "rita" })).toMatchObject({ blocked: true, blocked_people: [{ username: "rita", reason: "withdrawn after 8d" }] });
  expect(await mcp.call("check_outreach", { company_urn: "2" })).not.toHaveProperty("blocked");
  expect(await mcp.fail("save_recruiter", person)).toContain("is blocked for Acme");
  expect((await save({ company: "New Co", company_urn: "2" })).status).toBe("suggested");
});

test("rejected updates explain the problem and leave nothing behind", async () => {
  const { id, attempt_id } = await sent();
  expect(await mcp.fail("update_recruiter", { id })).toContain("at least one field");
  expect(await mcp.fail("update_recruiter", { id: 99, note: "x" })).toContain("not found");
  expect((await mcp.call("update_recruiter", { id, title: "Sourcer" })).recruiter).toMatchObject({ title: "Sourcer", status: "pending" });
  expect(await mcp.fail("update_outreach", { id: attempt_id })).toContain("state or a draft_message");
  expect(await mcp.fail("update_outreach", { id: attempt_id, state: "followed_up", draft_message: "Hello" })).toContain("illegal outreach transition");
  expect(d.query("SELECT draft_message FROM outreach_attempts").get()).toEqual({ draft_message: null });
});
