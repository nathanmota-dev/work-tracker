import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { connectContact, ContactActionError } from "./connect.ts";
import { DEFAULT_OUTREACH_CONFIG } from "../paths.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => "2026-11-30T12:00:00.000Z" }));
vi.mock("../mcp/linkedin.ts", () => ({ callTool: vi.fn() }));
vi.mock("../paths.ts", async (original) => ({
  ...(await original<typeof import("../paths.ts")>()),
  loadOutreachConfig: () => DEFAULT_OUTREACH_CONFIG,
}));

const NOW = "2026-11-30T12:00:00.000Z";
let d: Database;
beforeEach(async () => {
  d = await memoryDatabase();
});
function contact(fields: Record<string, string | number | null> = {}): number {
  const values = { name: "Ana Lima", username: "analima", company: "Acme", company_urn: "123", status: "suggested", connection_note: "Hi Ana", ...fields };
  const columns = Object.keys(values);
  return (d.query(`INSERT INTO recruiters (${columns.join(", ")}) VALUES (${columns.map(() => "?").join(", ")}) RETURNING id`)
    .get(...Object.values(values)) as { id: number }).id;
}
const row = (id: number) => d.query("SELECT * FROM recruiters WHERE id = ?").get(id) as Record<string, unknown>;
const attempts = () => d.query("SELECT * FROM outreach_attempts").all() as Record<string, unknown>[];
const send = (id: number, note: string | undefined, outcome: unknown) => {
  const call = vi.fn().mockResolvedValue(outcome);
  return { call, result: connectContact(id, note, { d, call, nowIso: NOW }) };
};

test("sends the edited note, marks the contact pending and logs the attempt follow-ups track", async () => {
  const id = contact();
  const { call, result } = send(id, "  Hi Ana, edited  ", { status: "connected", note_sent: true });
  await expect(result).resolves.toEqual({ status: "pending", noteSent: true, message: "Connection request sent." });
  expect(call).toHaveBeenCalledWith("connect_with_person", { linkedin_username: "analima", note: "Hi Ana, edited" });
  expect(row(id)).toMatchObject({ status: "pending", date_contacted: NOW, connection_note: "Hi Ana, edited" });
  expect(attempts()).toEqual([expect.objectContaining({ person_username: "analima", company_urn: "123", channel: "connect_note", state: "invited", recruiter_id: id, message_body: "Hi Ana, edited" })]);
});

test("sends without a note when it is cleared, and skips the attempt log without a company URN", async () => {
  const id = contact({ company_urn: null });
  const { call, result } = send(id, " ", { status: "connected" });
  await expect(result).resolves.toMatchObject({ status: "pending", noteSent: false });
  expect(call).toHaveBeenCalledWith("connect_with_person", { linkedin_username: "analima" });
  expect(row(id).connection_note).toBe("Hi Ana");
  expect(attempts()).toEqual([]);
});

test("an invitation already pending or a connection already made is recorded without a new attempt", async () => {
  const pending = contact();
  await expect(send(pending, undefined, { status: "pending" }).result).resolves.toMatchObject({ status: "pending", message: "An invitation to this person was already pending." });
  expect(row(pending).status).toBe("pending");
  const connected = contact({ username: "bob" });
  await expect(send(connected, undefined, { status: "already_connected" }).result).resolves.toMatchObject({ status: "accepted" });
  expect(row(connected)).toMatchObject({ status: "accepted", accepted_at: NOW });
  const invited = contact({ username: "carol" });
  await expect(send(invited, undefined, { status: "accepted" }).result).resolves.toMatchObject({ message: "You accepted this person's invitation." });
  expect(attempts()).toEqual([]);
});

test.each([
  ["custom_note_limit_reached", "no personalized notes left"],
  ["follow_only", "only Follow"],
  ["outcome_unknown", "may have been sent"],
  ["something_new", "LinkedIn said no"],
])("a %s outcome changes nothing and explains it", async (status, message) => {
  const id = contact();
  await expect(send(id, "Hi", { status, message: "LinkedIn said no" }).result).rejects.toThrow(message);
  expect(row(id).status).toBe("suggested");
  expect(attempts()).toEqual([]);
});

test("refuses missing, contacted, profile-less, over-long and blocked contacts before calling LinkedIn", async () => {
  const cases: [number, string | undefined, string, number][] = [
    [999, undefined, "Contact not found.", 404],
    [contact({ username: "sent", status: "pending" }), undefined, "already sent", 409],
    [contact({ username: null }), undefined, "no LinkedIn username", 400],
    [contact({ username: "long" }), "x".repeat(301), "301 characters", 400],
  ];
  const blocked = contact({ username: "blocked" });
  d.query(`INSERT INTO outreach_attempts (person_username, company_urn, state, reason, block_until) VALUES ('blocked', '123', 'unresponsive', 'no reply', '2027-06-01T00:00:00.000Z')`).run();
  cases.push([blocked, undefined, "blocked for Acme: unresponsive until 2027-06-01", 409]);
  for (const [id, note, message, status] of cases) {
    const { call, result } = send(id, note, { status: "connected" });
    const error = await result.catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ContactActionError);
    expect(error).toMatchObject({ status, message: expect.stringContaining(message) });
    expect(call).not.toHaveBeenCalled();
  }
});
