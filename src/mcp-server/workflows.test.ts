import { existsSync, readFileSync } from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";
import { mcpClient } from "../test/mcp-client.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { createServer } from "./server.ts";
import { CLI_TOOLS, WORKFLOWS, workflowText, type Workflow } from "./workflows.ts";
vi.mock("../db/index.ts", () => ({ db: vi.fn(), closeDb: vi.fn(), now: () => new Date().toISOString() }));
vi.mock("../db/notify.ts", () => ({ notifyChange: vi.fn() }));

let d: Database;
let mcp: Awaited<ReturnType<typeof mcpClient>>;
const names = Object.keys(WORKFLOWS) as Workflow[];
beforeEach(async () => {
  const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
  vi.mocked(existsSync).mockImplementation(fs.existsSync);
  vi.mocked(readFileSync).mockImplementation(fs.readFileSync);
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  mcp = await mcpClient(createServer());
});

test("every CLI command a workflow mentions is replaced by an existing tool", async () => {
  const tools = new Set((await mcp.client.listTools()).tools.map((tool) => tool.name));
  for (const name of names) {
    const [guide, ...rest] = workflowText(name).split("\n---\n");
    const commands = new Set([...rest.join("\n---\n").matchAll(/`?work-tracker ([a-z-]+ [a-z-]+)/g)].map((match) => match[1]!));
    expect(commands.size, name).toBeGreaterThan(0);
    for (const command of commands) {
      expect(CLI_TOOLS, `${name}: ${command}`).toHaveProperty([command]);
      expect(guide, `${name}: ${command}`).toContain(`- \`${command}\`: `);
    }
  }
  const mentioned = Object.values(CLI_TOOLS).flatMap((value) => [...value.matchAll(/`([a-z]+_[a-z_]+)`/g)].map((match) => match[1]!));
  const fields = ["job_id", "deal_breakers", "inmail_budget", "draft_message", "invite_ignored"];
  for (const tool of mentioned.filter((value) => !fields.includes(value))) expect(tools, tool).toContain(tool);
});

test("a workflow reads as plain instructions with the approval rule first", async () => {
  const { failed, text } = await mcp.send("get_workflow", { name: "search-jobs" });
  expect(failed).toBe(false);
  expect(text.indexOf("unless the user approved that exact action")).toBeLessThan(text.indexOf("# LinkedIn Job Scout"));
  expect(text).not.toContain("name: work-tracker-job-scout");
  expect(text).not.toContain("Use the private Work Tracker workspace");
  expect(db).not.toHaveBeenCalled();
});

test("each workflow is also a prompt that carries the user's request", async () => {
  expect((await mcp.client.listPrompts()).prompts.map((prompt) => prompt.name)).toEqual(names);
  const prompt = async (args: Record<string, string>) => ((await mcp.client.getPrompt({ name: "search-jobs", arguments: args })).messages[0]!.content as { text: string }).text;
  expect(await prompt({ request: "back-end, remote, no consulting firms" })).toContain("My request: back-end, remote, no consulting firms");
  expect(await prompt({})).toContain("My request: ask me what you need to know");
});

test("a finished run is logged under the activity the app already shows", async () => {
  await mcp.call("log_activity", { workflow: "search-jobs", summary: "Scouted 3 roles" });
  expect(d.query("SELECT kind, skill, summary FROM activity_log").all()).toEqual([{ kind: "scout", skill: "work-tracker-job-scout", summary: "Scouted 3 roles" }]);
  expect(notifyChange).toHaveBeenCalledWith("activity_log");
});
