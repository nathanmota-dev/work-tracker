import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Tool permissions written into the private agent workspace so the agent stops
 * asking for routine work. Everything not listed here keeps going through the
 * Work Tracker permission prompt, including LinkedIn tools that send messages,
 * connect, reply, archive or dismiss.
 */

/** LinkedIn MCP tools that only read data. */
export const LINKEDIN_READ_TOOLS = [
  "get_company_employees", "get_company_posts", "get_company_profile", "get_conversation",
  "get_easy_apply_form", "get_feed", "get_inbox", "get_job_apply_url", "get_job_details",
  "get_my_profile", "get_person_profile", "get_saved_jobs", "get_sidebar_profiles",
  "search_companies", "search_conversations", "search_jobs", "search_people", "search_posts",
] as const;

/**
 * Shell commands agents use to inspect and organize files during routine work.
 * They only read, except `mkdir`; paths outside the home keep prompting through
 * each agent's own directory checks. Commands that can run other programs
 * (`find -exec`, `rg --pre`, `xargs`) are deliberately left out.
 */
export const SHELL_READ_COMMANDS = ["cat", "head", "tail", "wc", "ls", "jq", "grep", "mkdir"] as const;

/**
 * @property home Work Tracker home, the only tree agents may read and edit without asking.
 * @property workspace Agent working directory holding the per-agent config folders.
 * @property bin Folder with the `work-tracker` CLI wrapper.
 */
export interface AgentSettingsPaths {
  home: string;
  workspace: string;
  bin: string;
}

const slashes = (path: string) => path.replaceAll("\\", "/").replace(/\/+$/, "");
/** Claude Code writes absolute paths in rules as `//path`, and Windows drives as `//c/...`. */
const claudeAbsolute = (path: string) => "//" + slashes(path).replace(/^([A-Za-z]):/, (_, drive: string) => drive.toLowerCase()).replace(/^\/+/, "");

/** Claude Code `permissions` block: files in the home, the CLI, the browser and LinkedIn reads. */
export function claudePermissions(paths: AgentSettingsPaths) {
  const home = claudeAbsolute(paths.home);
  const browser = slashes(join(paths.bin, "agent-browser"));
  return {
    additionalDirectories: [paths.home],
    allow: [
      `Read(${home}/**)`, `Edit(${home}/**)`, `Write(${home}/**)`,
      "Bash(work-tracker:*)", `Bash(${slashes(join(paths.bin, "work-tracker"))}:*)`,
      "Bash(agent-browser:*)", `Bash(${browser}:*)`,
      ...SHELL_READ_COMMANDS.map(command => `Bash(${command}:*)`),
      ...LINKEDIN_READ_TOOLS.map(tool => `mcp__linkedin__${tool}`),
    ],
  };
}

/** opencode `permission` ruleset. The last matching rule wins, so the catch-all comes first. */
export function opencodePermission(paths: AgentSettingsPaths) {
  const cli = slashes(join(paths.bin, "work-tracker"));
  const browser = slashes(join(paths.bin, "agent-browser"));
  return {
    "*": "ask",
    read: "allow", edit: "allow", glob: "allow", grep: "allow", list: "allow",
    skill: "allow", todoread: "allow", todowrite: "allow",
    external_directory: { "*": "ask", [`${slashes(paths.home)}/*`]: "allow" },
    bash: {
      "*": "ask", "work-tracker *": "allow", [`${cli} *`]: "allow",
      "agent-browser *": "allow", [`${browser} *`]: "allow",
      ...Object.fromEntries(SHELL_READ_COMMANDS.flatMap(command => [[command, "allow"], [`${command} *`, "allow"]])),
    },
    ...Object.fromEntries(LINKEDIN_READ_TOOLS.map(tool => [`linkedin_${tool}`, "allow"])),
  };
}

function readObject(file: string): Record<string, unknown> {
  if (!existsSync(file)) return {};
  try {
    const value: unknown = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    // An unreadable file in the app-owned workspace is replaced instead of blocking every run.
    return {};
  }
}

/** Merge the permission rules into the workspace settings, keeping any other keys. */
export function writeAgentSettings(paths: AgentSettingsPaths): void {
  const claudeFile = join(paths.workspace, ".claude", "settings.json");
  const claude = readObject(claudeFile);
  const previous = claude.permissions && typeof claude.permissions === "object" ? claude.permissions : {};
  writeFileSync(claudeFile, JSON.stringify({ ...claude, permissions: { ...previous, ...claudePermissions(paths) } }, null, 2) + "\n");

  const opencodeFile = join(paths.workspace, ".opencode", "opencode.json");
  const opencode = readObject(opencodeFile);
  writeFileSync(opencodeFile, JSON.stringify({ $schema: "https://opencode.ai/config.json", ...opencode, permission: opencodePermission(paths) }, null, 2) + "\n");
}
