import { isAbsolute } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { ARCHIVE_REASONS, ROLE_TYPES, type ArchiveReason, type RoleType } from "../applications/types.ts";
import { closeDb, db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";
import { VERSION } from "../version.gen.ts";
import { findApplication, registerApplication, updateApplication, type Outcome } from "./applications.ts";

const INSTRUCTIONS = `Work Tracker is the user's record of job applications.
Before applying to a job, call find_application with its url and company; skip it when already_applied is true.
Call register_application once per job, only after the portal confirmed the submission. Never register an application that was only filled, failed or is uncertain: report it to the user instead.
These tools only keep records. They never submit anything to an employer.`;

const keys = <T extends string>(choices: Record<T, string>) => Object.keys(choices) as [T, ...T[]];
const text = () => z.string().trim().min(1);

const findInput = {
  url: z.string().optional().describe("Link of the job posting"),
  company_name: z.string().optional().describe("Also list applications to this company, whatever the role"),
};
const registerInput = {
  url: text().describe("Link that identifies this one posting, not a general careers page. Use the same link as in find_application"),
  company_name: text(),
  role_title: text(),
  confirmation: text().describe("What the portal showed after submitting, e.g. the 'Application received' text or the confirmation number"),
  applied_at: z.string().optional().describe("YYYY-MM-DD or ISO date-time; defaults to now"),
  description: z.string().optional().describe("Full text of the posting"),
  location: z.string().optional(),
  work_type: z.string().optional().describe("e.g. Remote, Hybrid, On-site"),
  comp: z.string().optional().describe("Compensation as published"),
  role_type: z.enum(keys<RoleType>(ROLE_TYPES)).optional(),
  stack: z.array(z.string()).optional().describe("Main technologies of the role"),
  notes: z.string().optional(),
  resume_path: z.string().trim().refine(isAbsolute, "Use an absolute path.").optional().describe("Absolute path of the resume file that was sent"),
  answers: z.record(z.string(), z.string()).optional().describe("Form questions and the answers sent. Leave out passwords and demographic answers"),
};
const updateInput = {
  id: z.number().int().positive().describe("Application id returned by the other tools"),
  stage: text().optional().describe("Name of the board stage to move to; find_application lists them in stages"),
  note: text().optional().describe("Added after the existing notes; with archive_reason, saved as the closing note"),
  archive_reason: z.enum(keys<ArchiveReason>(ARCHIVE_REASONS)).optional().describe("Closes the application with this outcome"),
};

/**
 * Run one call on a fresh connection. An agent can keep this process open for
 * hours, while the app may migrate the database or restore a backup over it.
 */
async function run<T>(call: (d: Database) => Outcome<T>) {
  let outcome: Outcome<T>;
  try { outcome = call(db()); } finally { closeDb(); }
  for (const table of outcome.changed) await notifyChange(table);
  return { content: [{ type: "text" as const, text: JSON.stringify(outcome.value, null, 2) }] };
}

export function createServer(): McpServer {
  const server = new McpServer({ name: "work-tracker", version: VERSION }, { instructions: INSTRUCTIONS });
  server.registerTool("find_application", {
    description: "Check whether the user already applied to a job. `match` is the application for the same posting; `same_company` lists other applications to the company, for judgement only.",
    inputSchema: findInput,
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, (input) => run((d) => ({ value: findApplication(d, input), changed: [] })));
  server.registerTool("register_application", {
    description: "Record an application that was already submitted: saves the job and adds the application to the board. Repeating it for the same url returns the existing application unchanged.",
    inputSchema: registerInput,
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, (input) => run((d) => registerApplication(d, input)));
  server.registerTool("update_application", {
    description: "Move an application to another stage, add a note, or archive it with an outcome.",
    inputSchema: updateInput,
    annotations: { destructiveHint: false, openWorldHint: false },
  }, (input) => run((d) => updateApplication(d, input)));
  return server;
}

/** Serve until the client closes stdin. Stdout carries the protocol, so nothing else may print to it. */
export async function serveMcp(): Promise<void> {
  await createServer().connect(new StdioServerTransport());
}
