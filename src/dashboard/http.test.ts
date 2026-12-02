import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import { dashboard, dismissAction } from "./dashboard.ts";
import { saveGoals } from "./goals.ts";
import { handleDashboard } from "./http.ts";
import { DashboardError } from "./types.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(() => "db"), now: () => "now" }));
vi.mock("./dashboard.ts", () => ({ dashboard: vi.fn(), dismissAction: vi.fn() }));
vi.mock("./goals.ts", () => ({ saveGoals: vi.fn() }));

const broadcast = vi.fn();
beforeEach(() => {
  vi.mocked(db).mockReturnValue("db" as never);
  vi.mocked(dashboard).mockReturnValue({ actions: [] } as never);
});
const call = (path: string, method = "GET", body?: unknown) =>
  handleDashboard(path, new Request(`http://localhost${path}`, { method, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), broadcast);
const error = async (response: Response) => [response.status, ((await response.json()) as { error: string }).error];

test("reads the whole dashboard", async () => {
  expect(await (await call("/api/dashboard")).json()).toEqual({ actions: [] });
  expect(dashboard).toHaveBeenCalledWith("db");
});

test("saves goals and broadcasts the change", async () => {
  vi.mocked(saveGoals).mockReturnValueOnce({ applications: 4, connections: 8, follow_ups: 2 });
  const response = await call("/api/dashboard/goals", "POST", { applications: 4, connections: 8, follow_ups: 2 });
  expect(await response.json()).toEqual({ applications: 4, connections: 8, follow_ups: 2 });
  expect(saveGoals).toHaveBeenCalledWith("db", { applications: 4, connections: 8, follow_ups: 2 });
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "dashboard" });
});

test("dismisses an action, broadcasting only a real change", async () => {
  vi.mocked(dismissAction).mockReturnValueOnce({ changed: true }).mockReturnValueOnce({ changed: false });
  expect(await (await call("/api/dashboard/dismiss", "POST", { key: "submit" })).json()).toEqual({ changed: true });
  expect(dismissAction).toHaveBeenCalledWith("db", "submit", expect.any(Date));
  expect(broadcast).toHaveBeenCalledTimes(1);
  await call("/api/dashboard/dismiss", "POST", { key: "submit" });
  expect(broadcast).toHaveBeenCalledTimes(1);
});

test("answers unknown paths, wrong methods and bad bodies", async () => {
  expect((await call("/api/dashboard/other", "POST", {})).status).toBe(404);
  expect((await call("/api/dashboard", "POST", {})).status).toBe(405);
  expect((await call("/api/dashboard/goals")).status).toBe(405);
  expect(await error(await call("/api/dashboard/dismiss", "POST", "not json"))).toEqual([400, "Expected a JSON object."]);
  expect(await error(await call("/api/dashboard/goals", "POST", [1]))).toEqual([400, "Expected a JSON object."]);
  vi.mocked(saveGoals).mockImplementationOnce(() => { throw new DashboardError("bad goal"); });
  expect(await error(await call("/api/dashboard/goals", "POST", {}))).toEqual([400, "bad goal"]);
  vi.mocked(dismissAction).mockImplementationOnce(() => { throw new Error("boom"); });
  await expect(call("/api/dashboard/dismiss", "POST", { key: "x" })).rejects.toThrow("boom");
});
