import { homedir } from "node:os";
import { join } from "node:path";
import { loadConfig } from "../paths.ts";

export function mcpServers() {
  const cfg = loadConfig();
  return (["linkedin"] as const).map(name => {
    const custom = cfg.mcp?.[name];
    const legacy = cfg.linkedinMcpCommand;
    const command = custom?.command ?? legacy?.[0] ?? "mcp-server-linkedin";
    const args = [...(custom?.args ?? legacy?.slice(1) ?? [])];
    // LinkedIn owns its persistent session, just as in Mercury. In particular,
    // do not force a fresh app profile or disable the server's session import.
    // ACP providers have private XDG directories. Browser discovery and cookie
    // storage must instead see the desktop environment, including over ACP.
    const env = {
      XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config"),
      XDG_DATA_HOME: process.env.XDG_DATA_HOME ?? join(homedir(), ".local", "share"),
      UV_HTTP_TIMEOUT: "300",
      ...custom?.env,
    };
    return { name, command, args, env };
  });
}
export function acpMcpServers() {
  return mcpServers().map(s => ({ ...s, env: Object.entries(s.env).map(([name, value]) => ({ name, value })) }));
}
