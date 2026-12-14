import { beforeEach, expect, test, vi } from "vitest";
import { loadConfig } from "../paths.ts";
import { acpMcpServers, mcpServers } from "./config.ts";
vi.mock("../paths.ts", () => ({
  loadConfig: vi.fn(),
  paths: { linkedinProfile: "/private/linkedin", chromeProfile: "/private/chrome" },
}));
beforeEach(() => {
  vi.stubEnv("XDG_CONFIG_HOME", "/desktop/config");
  vi.stubEnv("XDG_DATA_HOME", "/desktop/data");
  vi.mocked(loadConfig).mockReturnValue({});
});
test("LinkedIn is the only MCP server and inherits the desktop environment", () => {
  expect(mcpServers()).toEqual([
    {
      name: "linkedin",
      command: "mcp-server-linkedin",
      args: [],
      env: { XDG_CONFIG_HOME: "/desktop/config", XDG_DATA_HOME: "/desktop/data", UV_HTTP_TIMEOUT: "300" },
    },
  ]);
});
test("custom commands take precedence over legacy commands and translate environment for ACP", () => {
  const args = ["--headless"];
  vi.mocked(loadConfig).mockReturnValue({
    linkedinMcpCommand: ["legacy", "old"],
    mcp: { linkedin: { command: "custom", args, env: { TOOL_TIMEOUT: "180" } } },
  });
  expect(acpMcpServers()).toEqual([
    {
      name: "linkedin",
      command: "custom",
      args: ["--headless"],
      env: [
        { name: "XDG_CONFIG_HOME", value: "/desktop/config" },
        { name: "XDG_DATA_HOME", value: "/desktop/data" },
        { name: "UV_HTTP_TIMEOUT", value: "300" },
        { name: "TOOL_TIMEOUT", value: "180" },
      ],
    },
  ]);
  expect(args).toEqual(["--headless"]);
  vi.mocked(loadConfig).mockReturnValue({ linkedinMcpCommand: ["legacy", "old"] });
  expect(mcpServers()[0]).toMatchObject({ command: "legacy", args: ["old"] });
});
test("explicit LinkedIn arguments and environment override server defaults", () => {
  const args = ["--user-data-dir", "/chosen/linkedin/profile", "--no-auto-import"];
  vi.mocked(loadConfig).mockReturnValue({ mcp: { linkedin: { command: "local", args, env: { XDG_CONFIG_HOME: "/chosen/config", UV_HTTP_TIMEOUT: "600" } } } });
  expect(mcpServers()[0]).toMatchObject({ args, env: { XDG_CONFIG_HOME: "/chosen/config", XDG_DATA_HOME: "/desktop/data", UV_HTTP_TIMEOUT: "600" } });
  expect(args).toHaveLength(3);
});
