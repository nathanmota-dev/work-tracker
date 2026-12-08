/**
 * The built CLI as an MCP server over real stdio and SQLite: an external agent
 * registers, finds and updates an application without the app running, and the
 * process ends when the agent disconnects. The workspace is temporary.
 */
import { afterAll, expect, test } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const home = mkdtempSync(join(tmpdir(), "work tracker mcp "));
const cli = resolve("out/cli/work-tracker.cjs");
const env = { ...process.env, WORK_TRACKER_HOME: home } as Record<string, string>;
afterAll(() => rmSync(home, { recursive: true, force: true }));

test("an external agent records an application through the packaged command", async () => {
  const client = new Client({ name: "agent", version: "1" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "mcp"], env }));
  const call = async (name: string, args: Record<string, unknown>) =>
    JSON.parse(((await client.callTool({ name, arguments: args })).content as { text: string }[])[0]!.text);
  try {
    const url = "https://jobs.example.test/42";
    expect(await call("find_application", { url })).toMatchObject({ already_applied: false, match: null });
    const sent = { url, company_name: "Example Corp", role_title: "Engineer", confirmation: "Received" };
    const { application } = await call("register_application", sent);
    expect(await call("register_application", sent)).toEqual({ already_registered: true, application });
    const { already_applied, stages } = await call("find_application", { url });
    expect(already_applied).toBe(true);
    expect((await call("update_application", { id: application.id, stage: stages[1] })).application.stage).toBe(stages[1]);
    const shown = spawnSync(process.execPath, [cli, "application", "show", "--id", String(application.id)], { env, encoding: "utf8" });
    expect(JSON.parse(shown.stdout)).toMatchObject({ company: "Example Corp", status: "submitted", stage: stages[1] });
  } finally { await client.close(); }
});

test("the server exits when its input closes", () => {
  const ended = spawnSync(process.execPath, [cli, "mcp"], { env, input: "", encoding: "utf8", timeout: 10_000 });
  expect(ended).toMatchObject({ status: 0, stdout: "" });
});
