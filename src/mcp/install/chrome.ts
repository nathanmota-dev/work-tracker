import { randomUUID } from "node:crypto";
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { executableExists } from "../../cli/doctor.ts";
import { agentEnvironment } from "../../cli/skills.ts";
import { paths } from "../../paths.ts";
import { ensureChromeBrowser } from "./browser.ts";
import { browserLauncherScript } from "./browser-launcher.ts";

export const BROWSER_COMMAND = "agent-browser";
const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";

function platformPackageNames(platform = process.platform, arch = process.arch): string[] {
  const cpu = arch === "arm64" ? "arm64" : "x64";
  if (platform === "linux") return [`cli-linux-${cpu}-gnu`, `cli-linux-${cpu}-musl`];
  if (platform === "darwin") return [`cli-darwin-${cpu}`];
  if (platform === "win32") return ["cli-win32-x64-msvc"];
  return [];
}

/**
 * The native `agent-browser` binary shipped with the app: its resources when
 * packaged, or the checkout's `node_modules` in development and for the CLI.
 */
export function bundledBrowserCli(): { binary: string; version: string } | null {
  const roots = [
    process.env.WORK_TRACKER_RESOURCES && join(process.env.WORK_TRACKER_RESOURCES, "browser"),
    process.env.WORK_TRACKER_REPO_ROOT && join(process.env.WORK_TRACKER_REPO_ROOT, "node_modules"),
    resolve(process.cwd(), "node_modules"),
    resolve(__dirname, "../../node_modules"),
  ].filter((root): root is string => !!root);
  const exe = process.platform === "win32" ? "agent-browser.exe" : "agent-browser";
  const pkgs = platformPackageNames();
  for (const root of roots) {
    for (const pkg of pkgs) {
      const dir = join(root, "@agent-browser", pkg);
      const binary = join(dir, "bin", exe);
      try {
        const { version } = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as { version?: unknown };
        if (typeof version === "string" && existsSync(binary)) return { binary, version };
      } catch { /* not in this location */ }
    }
  }
  return null;
}

/**
 * Copy the bundled native binary out of the application (an AppImage mounts at
 * a new path on every launch) and write the managed CDP/profile launcher into
 * `~/.work-tracker/bin/agent-browser`.
 */
function installBinary(): boolean {
  const bundled = bundledBrowserCli();
  if (!bundled) throw new Error("The agent-browser binary shipped with Work Tracker is missing. Reinstall the app.");
  const targetDir = join(paths.tools, BROWSER_COMMAND, bundled.version);
  const targetBin = join(targetDir, BROWSER_COMMAND);
  if (!existsSync(targetBin)) {
    const work = `${targetDir}.${randomUUID()}.tmp`;
    try {
      mkdirSync(work, { recursive: true, mode: 0o700 });
      copyFileSync(bundled.binary, join(work, BROWSER_COMMAND));
      chmodSync(join(work, BROWSER_COMMAND), 0o755);
      rmSync(targetDir, { recursive: true, force: true });
      renameSync(work, targetDir);
    } finally { rmSync(work, { recursive: true, force: true }); }
  }
  const launcherPath = join(targetDir, "launcher.cjs");
  const launcher = browserLauncherScript(targetBin, paths.home);
  const launcherChanged = !existsSync(launcherPath) || readFileSync(launcherPath, "utf8") !== launcher;
  if (launcherChanged) writeFileSync(launcherPath, launcher, { mode: 0o644 });
  const wrapper = join(paths.bin, BROWSER_COMMAND);
  const script = `#!/bin/sh\nexec node ${quote(launcherPath)} "$@"\n`;
  const wrapperChanged = !existsSync(wrapper) || readFileSync(wrapper, "utf8") !== script;
  if (wrapperChanged) {
    mkdirSync(paths.bin, { recursive: true, mode: 0o700 });
    writeFileSync(wrapper, script, { mode: 0o755 });
  }
  return launcherChanged || wrapperChanged;
}

/**
 * Make `agent-browser` and a Chrome/Chromium browser available. Always installs
 * Work Tracker's CDP/profile wrapper when the bundled binary is present so a
 * global `agent-browser` on PATH never bypasses managed Chrome attachment.
 * @returns true when something was installed or updated.
 */
export async function installChrome(): Promise<boolean> {
  if (process.platform === "win32") throw new Error("Automatic installation is not available on Windows. Install agent-browser, then test the integration.");
  const cli = bundledBrowserCli()
    ? installBinary()
    : executableExists(BROWSER_COMMAND, agentEnvironment()) ? false : installBinary();
  const browser = await ensureChromeBrowser();
  return cli || browser;
}
