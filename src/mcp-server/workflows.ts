import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { findSkillsSource } from "../cli/skills.ts";
import type { Database } from "../db/sqlite.ts";
import { paths } from "../paths.ts";
import { READ, run, text, WRITE, type Outcome } from "./tool.ts";

/**
 * Skills an external agent can follow, by the name it sees. `kind` is the
 * activity the app's screens group each run under.
 */
export const WORKFLOWS = {
  "search-jobs": { skill: "work-tracker-job-scout", kind: "scout", summary: "Search LinkedIn for jobs that match the user and save a shortlist" },
  "rank-jobs": { skill: "work-tracker-job-ranking", kind: "ranking", summary: "Score saved jobs against the user's profile" },
  "check-requirements": { skill: "work-tracker-requirements-check", kind: "requirements_check", summary: "Check saved jobs against the user's language and work-eligibility deal-breakers" },
  "audit-profile": { skill: "work-tracker-profile-optimizer", kind: "skill-run", summary: "Audit the user's LinkedIn profile and record its metrics" },
  "find-recruiters": { skill: "work-tracker-recruiter-outreach", kind: "outreach", summary: "Find recruiters at a company and draft connection notes" },
  "review-outreach": { skill: "work-tracker-outreach-tracker", kind: "outreach", summary: "Review LinkedIn outreach that needs an action today" },
  "write-followup": { skill: "work-tracker-followup", kind: "followup", summary: "Draft a follow-up or thank-you note for an application" },
} as const;
export type Workflow = keyof typeof WORKFLOWS;
const NAMES = Object.keys(WORKFLOWS) as [Workflow, ...Workflow[]];

/** What replaces each CLI command the skills mention; a test keeps it complete. */
export const CLI_TOOLS: Record<string, string> = {
  "job list": "`find_jobs`, then `get_job` for a description",
  "job save": "`save_job`; `job_id` in other tools is the `id` it returns",
  "job update": "`update_job`",
  "job gate": "`save_requirements_check`, or `get_job` to read a stored check",
  "gates profile": "`get_candidate_profile` (`deal_breakers`)",
  "answer list": "`get_candidate_profile` (`answers`); it also replaces the base resume and lists the experience bank",
  "ranking candidates": "`list_ranking_candidates`",
  "ranking save": "`save_ranking`",
  "metric record": "`record_profile_metrics`",
  "recruiter add": "`save_recruiter` before sending, `record_outreach_sent` after sending",
  "recruiter update": "`update_recruiter`",
  "recruiter sync": "no tool: search the 1st-degree connections yourself and call `update_outreach` with `accepted`",
  "outreach check": "`check_outreach`",
  "outreach blocked": "`check_outreach`",
  "outreach budget": "`check_outreach` (`inmail_budget`)",
  "outreach log": "`record_outreach_sent`, which also updates the contact",
  "outreach due": "`list_due_outreach`",
  "outreach update": "`update_outreach`, which also updates the contact",
  "outreach draft": "`update_outreach` with `draft_message`",
  "outreach withdraw": "no tool: withdraw in the browser, then `update_outreach` with `invite_ignored`",
  "application show": "`get_application`",
  "followup list": "`get_application` (`followups`)",
  "followup candidates": "`list_due_followups`",
  "followup save": "`save_followup`",
  "activity log": "`log_activity`",
  "linkedin reset": "skip it: it belongs to the app's own LinkedIn session",
};

/** Skills are written for the agent inside the app, which has a CLI and a private workspace. */
function guide(commands: string[]): string {
  return [
    "# How to follow this workflow from outside Work Tracker",
    "",
    "The instructions below were written for the agent inside the app. These rules replace anything they say to the contrary:",
    "",
    "- Do not run the `work-tracker` command or write temporary files. Call the Work Tracker MCP tools and pass texts and JSON directly as arguments:",
    ...commands.map((command) => `  - \`${command}\`: ${CLI_TOOLS[command]}`),
    `- \`$WORK_TRACKER_HOME\` is ${JSON.stringify(paths.home)}.`,
    "- For LinkedIn and the browser, use the tools your client has. The `agent-browser` command, when your client allows it, is " + JSON.stringify(join(paths.bin, "agent-browser")) + ".",
    "- Use LinkedIn one call at a time. If the app may be using it too, ask the user to close Work Tracker's own agent first.",
    "- Never submit an application, send a message or invitation, or withdraw one unless the user approved that exact action in this conversation.",
    "- If the request lacks something essential, such as the role or location to search, ask the user before starting.",
  ].join("\n");
}

const commandsIn = (skill: string) => Object.keys(CLI_TOOLS).filter((command) => skill.includes(`work-tracker ${command}`));

/** The skill's instructions, preceded by the tools that replace the app's CLI. */
export function workflowText(name: Workflow): string {
  const skill = readFileSync(join(findSkillsSource(), WORKFLOWS[name].skill, "SKILL.md"), "utf8")
    .replace(/^---\n[\s\S]*?\n---\n/, "")
    .replace(/^Use the private Work Tracker workspace.*\n/m, "")
    .trim();
  return `${guide(commandsIn(skill))}\n\n---\n\n${skill}\n`;
}

function logActivity(d: Database, workflow: Workflow, summary: string): Outcome<{ logged: true }> {
  const { kind, skill } = WORKFLOWS[workflow];
  d.query("INSERT INTO activity_log (kind, skill, summary) VALUES (?, ?, ?)").run(kind, skill, summary);
  return { value: { logged: true }, changed: ["activity_log"] };
}

export function registerWorkflows(server: McpServer): void {
  server.registerTool("get_workflow", {
    description: `Read the step-by-step instructions of a task. Call it before starting one of them: ${NAMES.map((name) => `${name} (${WORKFLOWS[name].summary.toLowerCase()})`).join("; ")}.`,
    inputSchema: { name: z.enum(NAMES) },
    annotations: READ,
  }, ({ name }) => ({ content: [{ type: "text", text: workflowText(name) }] }));
  server.registerTool("log_activity", {
    description: "Add a finished workflow to the user's activity history, once per run.",
    inputSchema: { workflow: z.enum(NAMES), summary: text().max(300).describe("e.g. Scouted 8 roles for backend engineer") },
    annotations: WRITE,
  }, ({ workflow, summary }) => run((d) => logActivity(d, workflow, summary)));
  for (const name of NAMES)
    server.registerPrompt(name, {
      description: WORKFLOWS[name].summary,
      argsSchema: { request: z.string().optional().describe("What you want, in your own words") },
    }, ({ request }) => ({
      messages: [{ role: "user", content: { type: "text", text: `${workflowText(name)}\n---\n\nMy request: ${request?.trim() || "ask me what you need to know, then start."}` } }],
    }));
}
