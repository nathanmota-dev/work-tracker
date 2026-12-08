import { beforeEach, expect, test, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { closeDb, db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { createServer, serveMcp } from "./server.ts";
vi.mock("../db/index.ts", () => ({ db: vi.fn(), closeDb: vi.fn(), now: () => new Date().toISOString() }));
vi.mock("../db/notify.ts", () => ({ notifyChange: vi.fn() }));

let client: Client;
const call = async (name: string, args: Record<string, unknown>) => {
  const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
  return { failed: !!result.isError, text: result.content[0]!.text };
};
const sent = { url: "https://jobs.example.test/1", company_name: "Example Corp", role_title: "Engineer", confirmation: "Thank you for applying" };
beforeEach(async () => {
  vi.mocked(db).mockReturnValue(await memoryDatabase());
  client = new Client({ name: "test", version: "1" });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer().connect(far), client.connect(near)]);
});

test("offers the three tools with instructions to register only confirmed submissions", async () => {
  expect((await client.listTools()).tools.map((tool) => tool.name)).toEqual(["find_application", "register_application", "update_application"]);
  expect(client.getInstructions()).toContain("only after the portal confirmed");
});

test("each call uses its own connection and refreshes only the changed screens", async () => {
  const registered = JSON.parse((await call("register_application", sent)).text);
  expect(vi.mocked(notifyChange).mock.calls.flat()).toEqual(["applications", "application_events", "jobs", "activity_log"]);
  vi.mocked(notifyChange).mockClear();
  expect(JSON.parse((await call("find_application", { url: sent.url })).text)).toMatchObject({ already_applied: true, match: registered.application });
  expect(notifyChange).not.toHaveBeenCalled();
  expect(JSON.parse((await call("update_application", { id: registered.application.id, note: "Replied" })).text).application.notes).toBe("Replied");
  expect(notifyChange).toHaveBeenCalledExactlyOnceWith("applications");
  expect(closeDb).toHaveBeenCalledTimes(3);
});

test("rejected input and failures reach the agent as tool errors", async () => {
  const { confirmation: _confirmation, ...unconfirmed } = sent;
  expect(await call("register_application", unconfirmed)).toMatchObject({ failed: true, text: expect.stringContaining("confirmation") });
  expect(await call("register_application", { ...sent, resume_path: "cv.pdf" })).toMatchObject({ failed: true, text: expect.stringContaining("absolute path") });
  expect(db).not.toHaveBeenCalled();
  expect(await call("update_application", { id: 9, note: "x" })).toEqual({ failed: true, text: "Application not found." });
  expect(closeDb).toHaveBeenCalledOnce();
  expect(notifyChange).not.toHaveBeenCalled();
});

test("serves over stdio", async () => {
  const connect = vi.spyOn(McpServer.prototype, "connect").mockResolvedValue();
  await serveMcp();
  expect(connect).toHaveBeenCalledWith(expect.any(StdioServerTransport));
});
