import { accessSync, constants } from "node:fs";
import { delimiter, join, isAbsolute, resolve } from "node:path";
import { mcpServers } from "../mcp/config.ts";
import { loadConfig, paths } from "../paths.ts";
export function executableExists(command: string, env: NodeJS.ProcessEnv = process.env, cwd = process.cwd()): boolean {
  const candidates = isAbsolute(command) || /[/\\]/.test(command) ? [resolve(cwd, command)] : (env.PATH ?? "").split(delimiter).flatMap(dir => process.platform === "win32" ? [join(dir, command), join(dir, command + ".cmd"), join(dir, command + ".exe")] : [join(dir, command)]);
  return candidates.some(path => { try { accessSync(path, constants.X_OK); return true; } catch { return false; } });
}
export function doctor() {
  const browser = { name: "browser", command: loadConfig().browser?.["agent-browser"]?.command ?? "agent-browser" };
  return { node: process.versions.node, home: paths.home, dependencies: [...mcpServers().map(s => ({ name: s.name, command: s.command })), browser, ...["opencode", "claude", "claude-code-acp", "typst", "latexmk", "pdflatex", "xelatex", "lualatex", "pdfinfo", "pdftotext"].map(command => ({ name: command, command }))].map(d => ({ ...d, available: executableExists(d.command) })) };
}
