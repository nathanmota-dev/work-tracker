import { beforeEach, expect, test, vi } from "vitest";
import type { Database } from "../db/sqlite.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { saveDraft, sendFollowup, DRAFT_LIMIT } from "./drafts.ts";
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
function attempt(state = "accepted"): number {
  return (d.query(`INSERT INTO outreach_attempts (person_username, company_urn, state, sent_at) VALUES ('analima', '123', ?, '2026-11-20T12:00:00.000Z') RETURNING id`)
    .get(state) as { id: number }).id;
}
const row = (id: number) => d.query("SELECT * FROM outreach_attempts WHERE id = ?").get(id) as Record<string, unknown>;

test("saves and replaces a trimmed draft, rejecting empty, over-long and unknown attempts", () => {
  const id = attempt();
  expect(saveDraft(id, "  First  ", d, NOW)).toMatchObject({ draft_message: "First", drafted_at: NOW });
  expect(saveDraft(id, "Second", d, NOW).draft_message).toBe("Second");
  expect(() => saveDraft(id, "  ", d, NOW)).toThrow("The message is empty.");
  expect(() => saveDraft(id, "x".repeat(DRAFT_LIMIT + 1), d, NOW)).toThrow(`keep it under ${DRAFT_LIMIT}`);
  expect(() => saveDraft(999, "Hi", d, NOW)).toThrow("#999 not found");
});

test("sends the edited follow-up, records it and clears the draft", async () => {
  const id = attempt();
  saveDraft(id, "Drafted", d, NOW);
  const call = vi.fn().mockResolvedValue({ status: "sent" });
  await expect(sendFollowup(id, " Edited ", { d, call, nowIso: NOW })).resolves.toMatchObject({ state: "followed_up", followed_up_at: NOW });
  expect(call).toHaveBeenCalledWith("send_message", { linkedin_username: "analima", message: "Edited", confirm_send: true });
  expect(row(id)).toMatchObject({ draft_message: null, message_body: "Edited", reason: "follow-up sent from Work Tracker" });
});

test("sends the stored draft when no message is given", async () => {
  const id = attempt();
  saveDraft(id, "Drafted", d, NOW);
  const call = vi.fn().mockResolvedValue({ status: "sent" });
  await sendFollowup(id, undefined, { d, call, nowIso: NOW });
  expect(call).toHaveBeenCalledWith("send_message", expect.objectContaining({ message: "Drafted" }));
});

test("only an accepted connection gets a follow-up, and an unconfirmed send changes nothing", async () => {
  const call = vi.fn().mockResolvedValue({ status: "enter_to_send_enabled", message: "Switch to Click Send" });
  await expect(sendFollowup(attempt("invited"), "Hi", { d, call })).rejects.toMatchObject({ status: 409 });
  expect(call).not.toHaveBeenCalled();
  const id = attempt();
  saveDraft(id, "Drafted", d, NOW);
  await expect(sendFollowup(id, "Hi", { d, call })).rejects.toMatchObject({ status: 502, message: "Switch to Click Send" });
  call.mockResolvedValueOnce(undefined);
  await expect(sendFollowup(id, "Hi", { d, call })).rejects.toThrow("did not confirm");
  expect(row(id)).toMatchObject({ state: "accepted", draft_message: "Drafted" });
});
