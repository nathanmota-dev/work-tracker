import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/** An MCP client connected to `server` in memory; `call` parses the JSON a tool returns, `fail` its error text. */
export async function mcpClient(server: McpServer) {
  const client = new Client({ name: "test", version: "1" });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(far), client.connect(near)]);
  const send = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args }) as { isError?: boolean; content: { text: string }[] };
    return { failed: !!result.isError, text: result.content[0]!.text };
  };
  return {
    client,
    send,
    async call(name: string, args: Record<string, unknown> = {}) {
      const { failed, text } = await send(name, args);
      if (failed) throw new Error(text);
      return JSON.parse(text);
    },
    async fail(name: string, args: Record<string, unknown> = {}) {
      const { failed, text } = await send(name, args);
      if (!failed) throw new Error(`${name} did not fail: ${text}`);
      return text;
    },
  };
}
