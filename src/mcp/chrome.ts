import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { capture, spawnOwned, stopOwned } from "../acp/process.ts";
import { executableExists } from "../cli/doctor.ts";
import { agentEnvironment } from "../cli/skills.ts";
import { loadConfig, paths } from "../paths.ts";
import { defaultChrome } from "./install/browser.ts";
import { BROWSER_COMMAND } from "./install/chrome.ts";
import type { ChildProcessWithoutNullStreams } from "node:child_process";

let browserUrl: string | undefined;
let opening: Promise<void> | undefined;
let activeChild: ChildProcessWithoutNullStreams | undefined;
/**
 * Chrome saves cookies periodically, so a sign-in made shortly before the app
 * quits is lost if Chrome is killed before its own shutdown. Stays below the
 * desktop shell's five-second backend shutdown limit.
 */
export const chromeShutdownMs = 3000;

/** Only the browser opened by this backend is attached to automatically. */
export function chromeBrowserUrl(): string | undefined { return browserUrl; }

function browserConfig() { return loadConfig().browser?.["agent-browser"]; }

export function hasChromeConnection(args: string[]): boolean {
  return args.some(arg => /^(--cdp|--browser-url|--browserUrl|--ws-endpoint|--wsEndpoint|-u|-w)(=|$)/.test(arg)) || chromeAutoConnect(args);
}
export function chromeAutoConnect(args: string[]): boolean {
  return args.some((arg, index) => /^(--autoConnect|--auto-connect)(=true)?$/.test(arg) && args[index + 1] !== "false");
}
export function chromeLoginOpening(): boolean { return opening !== undefined; }

function writeCdpState(url: string, wsUrl: string, pid: number | undefined): void {
  mkdirSync(dirname(paths.chromeCdp), { recursive: true, mode: 0o700 });
  writeFileSync(paths.chromeCdp, JSON.stringify({ url, wsUrl, pid }) + "\n", { mode: 0o600 });
}

function clearCdpState(): void { rmSync(paths.chromeCdp, { force: true }); }

/** Close the managed agent-browser daemon (if running) and clear the CDP handoff file. */
export async function closeBrowserDaemon(): Promise<void> {
  clearCdpState();
  const cfg = browserConfig();
  const command = cfg?.command ?? BROWSER_COMMAND;
  const env = { ...agentEnvironment(), ...cfg?.env };
  if (!executableExists(command, env, paths.workspace)) return;
  await capture(command, [...(cfg?.args ?? []), "--session", "work-tracker", "close"], 2000, { cwd: paths.workspace, env }).catch(() => null);
}

/** Start regular Chrome, then let agent-browser attach over CDP without a WebDriver launch. */
export async function openChromeLogin(): Promise<void> {
  if (opening) return opening;
  if (browserUrl) return;
  opening = startBrowser("https://www.linkedin.com/login");
  try { await opening; } finally { opening = undefined; }
}

export async function openChromePortal(url: string): Promise<void> {
  if (hasChromeConnection(browserConfig()?.args ?? [])) return;
  if (opening) await opening;
  if (browserUrl) return;
  opening = startBrowser(url);
  try { await opening; } finally { opening = undefined; }
}

function collectChromeArgs(args: string[]): string[] {
  const result = args.flatMap((arg, index) =>
    /^--(?:chrome-arg|chromeArg)=/.test(arg) ? [arg.slice(arg.indexOf("=") + 1)]
      : /^(--chrome-arg|--chromeArg)$/.test(arg) && args[index + 1] ? [args[index + 1]!]
        : /^--args=/.test(arg) ? arg.slice(7).split(",").filter(Boolean)
          : arg === "--args" && args[index + 1] ? args[index + 1]!.split(",").filter(Boolean) : [],
  );
  const proxyIndex = args.findIndex(arg => /^(--proxy|--proxyServer|--proxy-server)(=|$)/.test(arg));
  const proxy = proxyIndex < 0 ? undefined : args[proxyIndex]!.split("=").slice(1).join("=") || args[proxyIndex + 1];
  if (proxy) result.push(`--proxy-server=${proxy}`);
  return result;
}

async function startBrowser(initialUrl: string): Promise<void> {
  const config = browserConfig();
  const args = config?.args ?? [];
  if (hasChromeConnection(args)) throw new Error("Chrome uses an external browser connection. Complete sign-in in that browser.");
  const option = (pattern: RegExp) => {
    const index = args.findIndex(arg => pattern.test(arg));
    return index < 0 ? undefined : args[index]!.split("=").slice(1).join("=") || args[index + 1];
  };
  const channel = option(/^--channel(=|$)/);
  const executable = option(/^(--executablePath|--executable-path|-e)(=|$)/) ?? (channel && channel !== "stable" ? `google-chrome-${channel}` : defaultChrome());
  if (!executable || executable.startsWith("--")) throw new Error("Chrome executable path is missing.");
  const chromeArgs = collectChromeArgs(args);
  if (chromeArgs.some(arg => /^(--user-data-dir|--remote-debugging-port|--remote-debugging-address)(=|$)/.test(arg))) throw new Error("Work Tracker owns the Chrome profile and debugging address.");
  mkdirSync(paths.chromeProfile, { recursive: true, mode: 0o700 });
  const portFile = join(paths.chromeProfile, "DevToolsActivePort");
  // A port from a previous launch must not connect us to an unrelated browser.
  rmSync(portFile, { force: true });
  clearCdpState();
  const child = spawnOwned(executable, [
    ...chromeArgs,
    `--user-data-dir=${paths.chromeProfile}`,
    "--remote-debugging-address=127.0.0.1",
    "--remote-debugging-port=0",
    "--no-first-run",
    "--no-default-browser-check",
    initialUrl,
  ], { env: { ...process.env, ...config?.env }, graceMs: chromeShutdownMs });
  child.stdout.resume();
  child.stderr.resume();
  let failure: Error | undefined;
  child.once("error", error => { failure = new Error(`Could not open Chrome: ${error.message}`); });
  child.once("close", () => {
    if (activeChild === child) { browserUrl = undefined; activeChild = undefined; clearCdpState(); }
    failure ??= new Error("Chrome closed before sign-in could start. Close the Work Tracker Chrome window and try again.");
    stopOwned(child);
  });
  try {
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (failure) throw failure;
      try {
        const [port, wsPath] = readFileSync(portFile, "utf8").trim().split("\n");
        if (/^\d+$/.test(port ?? "") && Number(port) > 0 && Number(port) <= 65535 && wsPath?.startsWith("/devtools/browser/")) {
          const url = `http://127.0.0.1:${port}`;
          const response = await fetch(`${url}/json/version`, { signal: AbortSignal.timeout(1000) });
          const version = await response.json() as { webSocketDebuggerUrl?: string };
          if (response.ok && version.webSocketDebuggerUrl && new URL(version.webSocketDebuggerUrl).pathname === wsPath && !failure) {
            browserUrl = url;
            activeChild = child;
            writeCdpState(url, version.webSocketDebuggerUrl, child.pid);
            return;
          }
        }
      } catch { /* Chrome is still starting. */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error("Chrome did not start its browser connection. Close the Work Tracker Chrome window and try again.");
  } catch (error) {
    clearCdpState();
    stopOwned(child);
    throw error;
  }
}
