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
let id: number;
const body = Array.from({ length: 70 }, (_, index) => `word${index}`).join(" ");
beforeEach(async () => {
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  mcp = await mcpClient(createServer());
  const sent = { url: "https://jobs.example.test/1", company_name: "Example Corp", role_title: "Engineer", confirmation: "Received", resume_path: "/cv/resume.pdf", applied_at: "2026-01-05" };
  id = (await mcp.call("register_application", sent)).application.id;
  d.query("UPDATE application_events SET occurred_at = '2026-01-05T12:00:00.000Z'").run();
  d.query("UPDATE application_transitions SET occurred_at = '2026-01-05T12:00:00.000Z'").run();
  d.query("UPDATE applications SET submitted_at = '2026-01-05T12:00:00.000Z'").run();
  vi.mocked(notifyChange).mockClear();
});

test("a quiet application is offered, drafted once and shown with its drafts", async () => {
  expect((await mcp.call("list_due_followups")).follow_ups).toMatchObject([{ id, company_name: "Example Corp", sent_count: 0, has_draft: false }]);
  const draft = { application_id: id, kind: "follow_up", channel: "email", subject: "Engineer", body };
  expect(await mcp.call("save_followup", draft)).toEqual({ id: expect.any(Number) });
  expect(notifyChange).toHaveBeenCalledExactlyOnceWith("followup_drafts");
  expect((await mcp.call("list_due_followups", { days: 30 })).follow_ups[0].has_draft).toBe(true);
  expect(await mcp.call("get_application", { id })).toMatchObject({ company: "Example Corp", role: "Engineer", resume_path: "/cv/resume.pdf", followups: [{ kind: "follow_up", status: "draft", body_md: body }] });
});

test("drafts that break the rules are refused", async () => {
  const draft = { application_id: id, kind: "follow_up", channel: "portal", body };
  expect(await mcp.fail("save_followup", { ...draft, body: "Too short" })).toContain("between 60 and 120");
  expect(await mcp.fail("save_followup", { ...draft, stage_event_id: 1 })).toContain("thank-you");
  expect(await mcp.fail("get_application", { id: 99 })).toContain("not found");
  expect(await mcp.fail("list_due_followups", { days: 1 })).toContain("whole number");
  for (let sent = 0; sent < 2; sent++) await mcp.call("save_followup", draft);
  d.query("UPDATE followup_drafts SET status = 'sent'").run();
  expect(await mcp.fail("save_followup", draft)).toContain("do not offer a third");
});
