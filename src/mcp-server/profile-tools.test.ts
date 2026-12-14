import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";
import { paths } from "../paths.ts";
import { mcpClient } from "../test/mcp-client.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { createServer } from "./server.ts";
vi.mock("../db/index.ts", () => ({ db: vi.fn(), closeDb: vi.fn(), now: () => "2026-10-10T12:00:00Z" }));
vi.mock("../db/notify.ts", () => ({ notifyChange: vi.fn() }));

let d: Database;
let mcp: Awaited<ReturnType<typeof mcpClient>>;
const answer = (key: string, value: string, category: string) =>
  d.query("INSERT INTO applicant_answers (key, value, category, updated_at) VALUES (?, ?, ?, 'now')").run(key, value, category);
beforeEach(async () => {
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  vi.mocked(existsSync).mockReturnValue(false);
  mcp = await mcpClient(createServer());
});

test("the candidate profile joins the saved facts and leaves demographic answers out", async () => {
  expect(await mcp.call("get_candidate_profile")).toEqual({
    linkedin_username: null, resume: null, answers: [], deal_breakers: { languages: [], eligibility: null }, experience_files: [],
  });
  answer("full_name", "Ada Example", "contact");
  answer("salary_expectation", " ", "profile");
  answer("eeo_gender", "Female", "eeo");
  d.query("INSERT INTO candidate_languages (language, language_key, level, created_at, updated_at) VALUES ('English', 'english', 'C1', 'now', 'now')").run();
  vi.mocked(existsSync).mockReturnValue(true);
  vi.mocked(readFileSync).mockReturnValue('{"username":"ada"}');
  vi.mocked(readdirSync).mockReturnValue(["index.md", "draft.txt", "api.md"] as never);
  const profile = await mcp.call("get_candidate_profile");
  expect(profile).toMatchObject({
    linkedin_username: "ada",
    answers: [{ key: "full_name", value: "Ada Example", language: "default" }],
    deal_breakers: { languages: [{ language: "English", level: "C1", notes: null }] },
    experience_files: ["api.md", "index.md"].map((name) => join(paths.home, "experience", name)),
  });
  expect(JSON.stringify(profile)).not.toContain("Female");
});

test("metrics keep missing values empty and list the newest snapshot first", async () => {
  await mcp.call("record_profile_metrics", { profile_views: 0, score: 70, breakdown: { headline: "strong" } });
  expect(notifyChange).toHaveBeenCalledWith("profile_metrics");
  d.query("INSERT INTO profile_metrics (captured_at, score, breakdown_json) VALUES ('2026-11-01', 80, 'legacy text'), ('2026-09-01', 60, NULL)").run();
  expect(await mcp.call("list_profile_metrics")).toEqual([
    expect.objectContaining({ score: 80, breakdown: "legacy text" }),
    { captured_at: "2026-10-10T12:00:00Z", search_appearances: null, profile_views: 0, post_impressions: null, connections: null, score: 70, breakdown: { headline: "strong" } },
    expect.objectContaining({ score: 60, breakdown: null }),
  ]);
  expect(await mcp.call("list_profile_metrics", { limit: 1 })).toHaveLength(1);
  expect(await mcp.fail("record_profile_metrics", { breakdown: { headline: "weak" } })).toContain("actually retrieved");
});
