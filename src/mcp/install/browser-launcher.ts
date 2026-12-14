import { createHash } from "node:crypto";

/** Namespace for daemon sockets so separate Work Tracker homes never collide. */
export function browserNamespace(homeDir: string): string {
  return `work-tracker-${createHash("sha256").update(homeDir).digest("hex").slice(0, 12)}`;
}

/**
 * Standalone Node launcher installed alongside the native `agent-browser` binary.
 * Injects the managed Chrome CDP endpoint (when alive) or the Work Tracker headed
 * profile with system Chrome preference, plus isolated session/namespace defaults,
 * without requiring agents to know internal ports or browser paths.
 */
export function browserLauncherScript(binaryPath: string, homeDir: string): string {
  const ns = browserNamespace(homeDir);
  return [
    `"use strict";`,
    `const { spawn } = require("node:child_process");`,
    `const { accessSync, constants, existsSync, readFileSync } = require("node:fs");`,
    `const { delimiter, join } = require("node:path");`,
    `const BINARY = ${JSON.stringify(binaryPath)};`,
    `const DEFAULT_HOME = ${JSON.stringify(homeDir)};`,
    `const DEFAULT_NS = ${JSON.stringify(ns)};`,
    `const home = process.env.WORK_TRACKER_HOME || DEFAULT_HOME;`,
    `const cliArgs = process.argv.slice(2);`,
    `const META = new Set(["--version", "-V", "--help", "-h", "install", "upgrade", "skills"]);`,
    `const hasFlag = (list, re) => list.some(a => re.test(a));`,
    `function readJson(file) { try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; } }`,
    `function alive(pid) { if (typeof pid !== "number" || pid <= 0) return false; try { process.kill(pid, 0); return true; } catch { return false; } }`,
    `function findSystemChrome() {`,
    `  if (process.platform === "darwin") { const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"; if (existsSync(mac)) return mac; }`,
    `  const dirs = (process.env.PATH || "").split(delimiter).filter(Boolean);`,
    `  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {`,
    `    for (const dir of dirs) { const full = join(dir, name); try { accessSync(full, constants.X_OK); return full; } catch {} }`,
    `  }`,
    `  return null;`,
    `}`,
    `function buildArgs() {`,
    `  if (!cliArgs.length || cliArgs.some(a => META.has(a))) return { args: cliArgs, env: {} };`,
    `  const cfg = readJson(join(home, "config.json"))?.browser?.["agent-browser"] || {};`,
    `  const cfgArgs = Array.isArray(cfg.args) ? cfg.args.filter(a => typeof a === "string") : [];`,
    `  const all = [...cfgArgs, ...cliArgs];`,
    `  const prefix = [];`,
    `  if (!process.env.AGENT_BROWSER_SESSION && !hasFlag(all, /^(--session|-s)(=|$)/)) prefix.push("--session", "work-tracker");`,
    `  const explicit = hasFlag(all, /^(--cdp|--auto-connect|--autoConnect|--profile|--user-data-dir|--provider|--engine)(=|$)/);`,
    `  if (!explicit) {`,
    `    const cdp = readJson(join(home, "browsers", "chrome", "cdp.json"));`,
    `    if (cdp && typeof cdp.url === "string" && alive(cdp.pid)) {`,
    `      prefix.push("--cdp", cdp.url);`,
    `    } else {`,
    `      if (!hasFlag(all, /^--headed(=|$)/)) prefix.push("--headed");`,
    `      prefix.push("--profile", join(home, "browsers", "chrome", "profile"));`,
    `      if (!hasFlag(all, /^(--executable-path|--executablePath|-e)(=|$)/)) {`,
    `        const sys = findSystemChrome();`,
    `        const fallback = readJson(join(home, "tools", "chrome.json"))?.executablePath;`,
    `        const execPath = sys || (typeof fallback === "string" && existsSync(fallback) ? fallback : null);`,
    `        if (execPath) prefix.push("--executable-path", execPath);`,
    `      }`,
    `    }`,
    `  }`,
    `  return { args: [...prefix, ...cfgArgs, ...cliArgs], env: cfg.env && typeof cfg.env === "object" ? cfg.env : {} };`,
    `}`,
    `const { args, env: cfgEnv } = buildArgs();`,
    `const env = { AGENT_BROWSER_NO_VERSION_CHECK: "1", AGENT_BROWSER_NAMESPACE: DEFAULT_NS, ...cfgEnv, ...process.env };`,
    `const child = spawn(BINARY, args, { stdio: "inherit", env });`,
    `child.on("error", err => { console.error(err.message); process.exit(1); });`,
    `child.on("exit", (code, signal) => { if (signal) process.kill(process.pid, signal); process.exit(code ?? 1); });`,
    ``,
  ].join("\n");
}
