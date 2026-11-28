import { beforeEach, expect, test, vi } from "vitest";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { LINKEDIN_READ_TOOLS, claudePermissions, opencodePermission, writeAgentSettings } from "./agent-settings.ts";

const paths = { home: "/private", workspace: "/private/workspace", bin: "/private/bin" };
const written = (file: string) => {
  const call = vi.mocked(writeFileSync).mock.calls.find(([path]) => path === file);
  if (!call) throw new Error(`${file} was not written`);
  return JSON.parse(String(call[1])) as Record<string, unknown>;
};

beforeEach(() => {
  vi.mocked(existsSync).mockReturnValue(false);
  vi.mocked(writeFileSync).mockReturnValue(undefined);
});

test("linkedin allowlist only contains read tools", () => {
  for (const tool of LINKEDIN_READ_TOOLS) expect(tool).toMatch(/^(get|search)_/);
  for (const tool of ["send_message", "connect_with_person", "reply_to_conversation", "archive_conversation", "dismiss_job"])
    expect(LINKEDIN_READ_TOOLS).not.toContain(tool);
});

test("claude code may use the home, the CLI, the browser and linkedin reads without asking", () => {
  const { allow, additionalDirectories } = claudePermissions(paths);
  expect(additionalDirectories).toEqual(["/private"]);
  expect(allow).toEqual(expect.arrayContaining([
    "Read(//private/**)", "Edit(//private/**)", "Write(//private/**)",
    "Bash(work-tracker:*)", "Bash(/private/bin/work-tracker:*)",
    "mcp__chrome", "mcp__linkedin__get_person_profile", "mcp__linkedin__search_jobs",
  ]));
  expect(allow.some(rule => /send_message|connect_with_person|reply_to/.test(rule))).toBe(false);
  expect(allow).not.toContain("Bash");
  expect(allow).not.toContain("mcp__linkedin");
});

test("windows homes become claude code drive paths", () => {
  const { allow } = claudePermissions({ home: "C:\\Users\\me\\.work-tracker", workspace: "C:\\w", bin: "C:\\Users\\me\\.work-tracker\\bin" });
  expect(allow).toContain("Read(//c/Users/me/.work-tracker/**)");
});

test("opencode asks by default and the catch-all is evaluated first", () => {
  const rules = opencodePermission(paths);
  expect(Object.keys(rules)[0]).toBe("*");
  expect(rules["*"]).toBe("ask");
  expect(rules.bash).toEqual({ "*": "ask", "work-tracker *": "allow", "/private/bin/work-tracker *": "allow" });
  expect(Object.keys(rules.bash)[0]).toBe("*");
  expect(rules.external_directory).toEqual({ "*": "ask", "/private/*": "allow" });
  expect(rules).toMatchObject({ "chrome_*": "allow", linkedin_get_job_details: "allow", edit: "allow" });
  expect(rules).not.toHaveProperty("linkedin_send_message");
  expect(rules).not.toHaveProperty("linkedin_*");
});

test("settings are merged into existing workspace files", () => {
  vi.mocked(existsSync).mockReturnValue(true);
  vi.mocked(readFileSync).mockImplementation(path => String(path).endsWith("settings.json")
    ? JSON.stringify({ env: { A: "1" }, permissions: { deny: ["Read(./secret)"], allow: ["Bash"] } })
    : JSON.stringify({ model: "x/y", permission: "allow" }));
  writeAgentSettings(paths);
  const claude = written("/private/workspace/.claude/settings.json");
  expect(claude.env).toEqual({ A: "1" });
  expect(claude.permissions).toEqual({ deny: ["Read(./secret)"], ...claudePermissions(paths) });
  const opencode = written("/private/workspace/.opencode/opencode.json");
  expect(opencode).toEqual({ $schema: "https://opencode.ai/config.json", model: "x/y", permission: opencodePermission(paths) });
});

test("missing or broken files are replaced with fresh settings", () => {
  writeAgentSettings(paths);
  expect(written("/private/workspace/.claude/settings.json")).toEqual({ permissions: claudePermissions(paths) });
  vi.mocked(writeFileSync).mockClear();
  vi.mocked(existsSync).mockReturnValue(true);
  vi.mocked(readFileSync).mockImplementation(path => String(path).endsWith("settings.json") ? "{broken" : "[]");
  writeAgentSettings(paths);
  expect(written("/private/workspace/.claude/settings.json")).toEqual({ permissions: claudePermissions(paths) });
  expect(written("/private/workspace/.opencode/opencode.json")).toEqual({ $schema: "https://opencode.ai/config.json", permission: opencodePermission(paths) });
});
