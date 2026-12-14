import { execFileSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { browserLauncherScript, browserNamespace } from "../../mcp/install/browser-launcher.ts";

let tempDir: string | undefined;
afterEach(() => {
  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
  tempDir = undefined;
});

function setupLauncher() {
  tempDir = mkdtempSync(join(tmpdir(), "wt-launcher-"));
  const home = join(tempDir, "home");
  mkdirSync(join(home, "browsers", "chrome"), { recursive: true });
  mkdirSync(join(home, "tools"), { recursive: true });
  const fakeBin = join(tempDir, "fake-agent-browser");
  writeFileSync(
    fakeBin,
    `#!${process.execPath}\nconsole.log(JSON.stringify({ argv: process.argv.slice(2), ns: process.env.AGENT_BROWSER_NAMESPACE, noCheck: process.env.AGENT_BROWSER_NO_VERSION_CHECK, custom: process.env.CUSTOM_FLAG }));\n`,
  );
  chmodSync(fakeBin, 0o755);
  const launcher = join(tempDir, "launcher.cjs");
  writeFileSync(launcher, browserLauncherScript(fakeBin, home));
  const run = (args: string[], extraEnv: Record<string, string> = {}) =>
    JSON.parse(execFileSync(process.execPath, [launcher, ...args], {
      encoding: "utf8",
      env: { PATH: process.env.PATH ?? "", WORK_TRACKER_HOME: home, ...extraEnv },
    })) as { argv: string[]; ns: string; noCheck: string; custom?: string };
  return { home, run };
}

test("passes metadata commands straight through without browser flags", () => {
  const { home, run } = setupLauncher();
  const out = run(["--version"]);
  expect(out.argv).toEqual(["--version"]);
  expect(out.ns).toBe(browserNamespace(home));
  expect(out.noCheck).toBe("1");
});

test("attaches via CDP when managed Chrome is alive and falls back to headed profile otherwise", () => {
  const { home, run } = setupLauncher();
  const fallback = join(home, "tools", "chrome-bin");
  writeFileSync(fallback, "#!/bin/sh\n");
  writeFileSync(join(home, "tools", "chrome.json"), JSON.stringify({ executablePath: fallback }));
  // Dead PID without system Chrome on PATH -> headed profile + fallback executable
  writeFileSync(join(home, "browsers", "chrome", "cdp.json"), JSON.stringify({ url: "http://127.0.0.1:9999", pid: 99999999 }));
  expect(run(["open", "https://example.com"], { PATH: "" }).argv).toEqual([
    "--session", "work-tracker", "--headed", "--profile", join(home, "browsers", "chrome", "profile"), "--executable-path", fallback, "open", "https://example.com",
  ]);
  // Dead PID with system Chrome on PATH -> prefers system Chrome over fallback/cache
  const sysBin = join(home, "sysbin");
  mkdirSync(sysBin, { recursive: true });
  const sysChrome = join(sysBin, "google-chrome");
  writeFileSync(sysChrome, "#!/bin/sh\n");
  chmodSync(sysChrome, 0o755);
  expect(run(["open", "https://example.com"], { PATH: sysBin }).argv).toEqual([
    "--session", "work-tracker", "--headed", "--profile", join(home, "browsers", "chrome", "profile"), "--executable-path", sysChrome, "open", "https://example.com",
  ]);
  // Live PID -> attaches over CDP
  writeFileSync(join(home, "browsers", "chrome", "cdp.json"), JSON.stringify({ url: "http://127.0.0.1:4321", pid: process.pid }));
  expect(run(["snapshot", "-i"]).argv).toEqual(["--session", "work-tracker", "--cdp", "http://127.0.0.1:4321", "snapshot", "-i"]);
  // Respects explicit AGENT_BROWSER_SESSION for future parallel sessions
  expect(run(["snapshot", "-i"], { AGENT_BROWSER_SESSION: "run-42" }).argv).toEqual(["--cdp", "http://127.0.0.1:4321", "snapshot", "-i"]);
});

test("honors explicit connection flags and config args/env without overriding them", () => {
  const { home, run } = setupLauncher();
  writeFileSync(join(home, "config.json"), JSON.stringify({ browser: { "agent-browser": { command: "agent-browser", args: ["--auto-connect"], env: { CUSTOM_FLAG: "yes" } } } }));
  const out = run(["tab"]);
  expect(out.argv).toEqual(["--session", "work-tracker", "--auto-connect", "tab"]);
  expect(out.custom).toBe("yes");
});
