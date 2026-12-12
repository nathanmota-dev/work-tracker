import { beforeEach, expect, test, vi } from "vitest";
import { processDouble } from "../test/doubles.ts";
import { diagnosticUsername, failureCheck, probeIntegration } from "./probe.ts";
const fake = vi.hoisted(() => ({
  start: vi.fn(), stop: vi.fn(), availableModels: ["fixture/model"], connect: vi.fn(), listTools: vi.fn(), callTool: vi.fn(), close: vi.fn(), transportClose: vi.fn(), prepare: vi.fn(),
  spawnOwned: vi.fn(), stopOwned: vi.fn(), executableExists: vi.fn(), chromeBrowserUrl: vi.fn(),
  browserCmd: { command: "agent-browser", args: [] as string[], env: {} as Record<string, string> },
  answer: undefined as { value: string } | undefined, username: "synthetic" as string | undefined,
}));
vi.mock("../acp/client.ts", () => ({ AcpClient: class { start = fake.start; stop = fake.stop; availableModels = fake.availableModels } }));
vi.mock("../acp/process.ts", () => ({ spawnOwned: fake.spawnOwned, stopOwned: fake.stopOwned }));
vi.mock("../cli/doctor.ts", () => ({ executableExists: fake.executableExists }));
vi.mock("../mcp/chrome.ts", async original => ({ ...await original<typeof import("../mcp/chrome.ts")>(), chromeBrowserUrl: fake.chromeBrowserUrl }));
vi.mock("../mcp/install/browser.ts", () => ({ defaultChrome: () => "google-chrome" }));
vi.mock("./config.ts", async original => ({ ...await original<typeof import("./config.ts")>(), configuredCommand: () => fake.browserCmd }));
vi.mock("@modelcontextprotocol/sdk/client/index.js", () => ({ Client: class { connect = fake.connect; listTools = fake.listTools; callTool = fake.callTool; close = fake.close } }));
vi.mock("../mcp/transport.ts", () => ({ OwnedStdioTransport: class { close = fake.transportClose } }));
vi.mock("../db/index.ts", () => ({ db: () => ({ query: () => ({ get: () => fake.answer }) }) }));
vi.mock("../paths.ts", () => ({ paths: { workspace: "/fixture" }, loadConfig: () => ({ username: fake.username }) }));
vi.mock("../mcp/config.ts", () => ({ mcpServers: () => [{ name: "linkedin", command: "fixture", args: [], env: {} }] }));
vi.mock("../acp/providers.ts", () => ({ getProvider: () => ({ command: () => ({ cmd: ["fixture"] }) }) }));
vi.mock("../cli/skills.ts", () => ({ agentEnvironment: () => ({}), prepareWorkspace: () => fake.prepare() }));
function emitProcess(code: number | null, stdout = "agent-browser 0.45.0\n", stderr = "", error?: Error) {
  const proc = processDouble();
  queueMicrotask(() => {
    if (error) { proc.child.emit("error", error); return; }
    if (stdout) proc.child.stdout.emit("data", Buffer.from(stdout));
    if (stderr) proc.child.stderr.emit("data", Buffer.from(stderr));
    if (code !== null) proc.child.emit("close", code);
  });
  return proc.asChild;
}
beforeEach(() => {
  vi.clearAllMocks(); fake.username = "synthetic"; fake.answer = undefined;
  fake.browserCmd = { command: "agent-browser", args: [], env: {} };
  fake.chromeBrowserUrl.mockReturnValue(undefined);
  fake.executableExists.mockReturnValue(true);
  fake.spawnOwned.mockImplementation(() => emitProcess(0));
  fake.start.mockResolvedValue(undefined); fake.connect.mockResolvedValue(undefined); fake.listTools.mockResolvedValue({ tools: [{ name: "get_person_profile" }] });
  fake.callTool.mockResolvedValue({ content: [{ type: "text", text: "synthetic profile" }] }); fake.close.mockResolvedValue(undefined); fake.transportClose.mockResolvedValue(undefined);
});
test.each([["timeout secret-token", "timeout"], ["401 Bearer secret-token", "authentication_required"], ["login pending secret-token", "authentication_required"], ["failed secret-token", "failed"]])("classifies errors privately", (message, state) => {
  const check = failureCheck(new Error(message), "connection"); expect(check.state).toBe(state); expect(JSON.stringify(check)).not.toContain("secret-token");
});
test("unknown thrown values remain private", () => expect(failureCheck("secret", "connection").state).toBe("failed"));
test("successful ACP probes validate advertised models without prompting", async () => {
  expect((await probeIntegration("acp/opencode", "fixture/model")).slice(0, 2).every(check => check.state === "ready")).toBe(true);
  expect(fake.start).toHaveBeenCalledWith(expect.objectContaining({ mcpServers: [] }));
  expect((await probeIntegration("acp/opencode", "invalid"))[1]?.state).toBe("invalid_model");
  expect((await probeIntegration("acp/claude-code"))[1]?.state).toBe("ready");
  expect(fake.stop).toHaveBeenCalledTimes(3);
});
test("failed ACP sessions stop and keep output private", async () => {
  fake.start.mockRejectedValue(new Error("auth required secret"));
  expect((await probeIntegration("acp/opencode"))[0]?.state).toBe("authentication_required");
  expect(fake.stop).toHaveBeenCalled();
});
test("Browser CLI checks version and Chrome availability without establishing LinkedIn auth", async () => {
  const checks = await probeIntegration("browser/agent-browser");
  expect(checks).toMatchObject([{ stage: "connection", state: "ready" }, { stage: "browser", state: "ready" }]);
  expect(checks[1]?.message).toContain("does not verify LinkedIn");
  expect(fake.spawnOwned).toHaveBeenCalledWith("agent-browser", ["--version"], expect.objectContaining({ cwd: "/fixture" }));
  fake.executableExists.mockReturnValue(false);
  expect((await probeIntegration("browser/agent-browser"))[1]?.state).toBe("failed");
});
test("Browser CLI checks live CDP tabs when Chrome is already open or configured externally", async () => {
  fake.chromeBrowserUrl.mockReturnValue("http://127.0.0.1:4321");
  const checks = await probeIntegration("browser/agent-browser");
  expect(checks).toMatchObject([{ stage: "connection", state: "ready" }, { stage: "browser", state: "ready" }]);
  expect(fake.spawnOwned).toHaveBeenLastCalledWith("agent-browser", ["--cdp", "http://127.0.0.1:4321", "tab"], expect.anything());
  fake.spawnOwned.mockImplementationOnce(() => emitProcess(1, "", "boom secret"));
  const failed = await probeIntegration("browser/agent-browser");
  expect(failed).toMatchObject([{ stage: "connection", state: "failed" }]);
  expect(JSON.stringify(failed)).not.toContain("secret");
});
test("Browser CLI timeouts and spawn errors are classified privately", async () => {
  fake.spawnOwned.mockImplementationOnce(() => emitProcess(null, "", "", new Error("ENOENT secret")));
  expect(await probeIntegration("browser/agent-browser")).toMatchObject([{ stage: "connection", state: "failed" }]);
  vi.useFakeTimers();
  try {
    fake.spawnOwned.mockImplementationOnce(() => processDouble().asChild);
    const pending = probeIntegration("browser/agent-browser", "", 50);
    await vi.advanceTimersByTimeAsync(60);
    expect(await pending).toMatchObject([{ stage: "connection", state: "timeout" }]);
  } finally { vi.useRealTimers(); }
});
test("LinkedIn reads its own profile and untestable sessions stay unverified", async () => {
  expect((await probeIntegration("mcp/linkedin"))[1]?.state).toBe("ready");
  fake.callTool.mockResolvedValue({ content: [{ type: "text", text: "LinkedIn login is still in progress secret" }] });
  expect((await probeIntegration("mcp/linkedin"))[1]?.state).toBe("authentication_required");
  fake.username = undefined;
  expect((await probeIntegration("mcp/linkedin"))[1]?.state).toBe("unverified");
  fake.listTools.mockResolvedValue({ tools: [] });
  expect((await probeIntegration("mcp/linkedin"))[1]?.state).toBe("unverified");
});
test("MCP errors and cleanup failures never expose raw output", async () => {
  fake.callTool.mockResolvedValue({ isError: true, content: [{ type: "text", text: "failure secret" }] });
  expect((await probeIntegration("mcp/linkedin"))[1]?.state).toBe("failed");
  fake.connect.mockRejectedValue(new Error("timeout secret")); fake.close.mockRejectedValue(new Error("secret")); fake.transportClose.mockRejectedValue(new Error("secret"));
  expect(await probeIntegration("mcp/linkedin")).toMatchObject([{ stage: "connection", state: "timeout" }]);
});
test("provider model errors are classified separately from authentication", () => {
  expect(failureCheck(new Error("unknown model secret"), "connection")).toMatchObject({ stage: "model", state: "invalid_model" });
});
test("authentication diagnostics use the LinkedIn username saved through Profile", () => {
  fake.answer = { value: "https://www.linkedin.com/in/synthetic-person/" };
  expect(diagnosticUsername()).toBe("synthetic-person");
});
