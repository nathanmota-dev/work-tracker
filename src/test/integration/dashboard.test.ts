/**
 * The dashboard against real SQLite and the HTTP handlers: records created
 * through the board and the interviews endpoint show up as outcomes, weekly
 * progress and actions; goals and dismissals persist in the workspace.
 * The workspace is temporary.
 */
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DashboardData } from "../../dashboard/types.ts";
import type { TrackedApplication } from "../../applications/types.ts";

const home = mkdtempSync(join(tmpdir(), "work-tracker-dashboard-"));
const previousEnv = { ...process.env };
process.env.WORK_TRACKER_HOME = home;
let closeDb: typeof import("../../db/index.ts").closeDb;
let handle: (req: Request) => Promise<Response>;
const broadcast = vi.fn();

const api = (path: string, body?: unknown) =>
  handle(new Request(`http://localhost/api/${path}?token=secret`, body === undefined ? {} : {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  }));
const json = async <T>(path: string, body?: unknown) => (await (await api(path, body)).json()) as T;

beforeAll(async () => {
  ({ closeDb } = await import("../../db/index.ts"));
  const { createRequestHandler } = await import("../../server/index.ts");
  handle = createRequestHandler({ token: "secret", acp: { run: async () => {}, cancel: () => {} }, broadcast });
});
afterAll(() => {
  closeDb();
  rmSync(home, { recursive: true, force: true });
  process.env = previousEnv;
});

test("a new workspace reads an empty dashboard with default goals", async () => {
  const data = await json<DashboardData>("dashboard");
  expect(data).toMatchObject({
    actions: [], dismissed_today: 0, next_interview: null,
    goals: { targets: { applications: 5, connections: 10, follow_ups: 3 }, progress: { applications: 0, connections: 0, follow_ups: 0 }, streak: 0 },
    insights: { base: 0, minimum: 15, items: [] },
  });
  expect(data.outcomes.weeks).toHaveLength(8);
});

test("board submissions, an interview, goals and a dismissal flow through the API", async () => {
  for (const company_name of ["Acme", "Stripe"])
    await json<TrackedApplication>("application-board/create", { company_name, external_url: `https://jobs.example.test/${company_name}`, applied_at: new Date().toISOString() });
  const when = new Date(Date.now() + 2 * 86_400_000).toISOString();
  expect((await api("interviews/create", { company: "Stripe", scheduled_at: when, stage: "technical" })).status).toBe(201);
  let data = await json<DashboardData>("dashboard");
  expect(data.outcomes.funnel[0]).toEqual({ key: "submitted", value: 2 });
  expect(data.outcomes.facts.waiting).toBe(2);
  expect(data.goals.progress.applications).toBe(2);
  expect(data.next_interview).toMatchObject({ company: "Stripe", stage: "technical", scheduled_at: when });
  expect(data.actions).toEqual([expect.objectContaining({ key: "prep:1", title: "Prepare for Stripe · Technical" })]);

  broadcast.mockClear();
  expect(await json("dashboard/goals", { applications: 2, connections: 4, follow_ups: 1 })).toEqual({ applications: 2, connections: 4, follow_ups: 1 });
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "dashboard" });
  expect((await api("dashboard/goals", { applications: 0, connections: 4, follow_ups: 1 })).status).toBe(400);

  expect(await json("dashboard/dismiss", { key: "prep:1" })).toEqual({ changed: true });
  data = await json<DashboardData>("dashboard");
  expect(data).toMatchObject({ actions: [], dismissed_today: 1, goals: { targets: { applications: 2 }, streak: 1 } });
  expect((await api("dashboard", {})).status).toBe(405);
});
