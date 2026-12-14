import { isAbsolute } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ARCHIVE_REASONS, ROLE_TYPES, type ArchiveReason, type RoleType } from "../applications/types.ts";
import { findApplication, registerApplication, updateApplication } from "./applications.ts";
import { keys, READ, read, recordId, run, text, WRITE } from "./tool.ts";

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
  id: recordId("Application id returned by the other tools"),
  stage: text().optional().describe("Name of the board stage to move to; find_application lists them in stages"),
  note: text().optional().describe("Added after the existing notes; with archive_reason, saved as the closing note"),
  archive_reason: z.enum(keys<ArchiveReason>(ARCHIVE_REASONS)).optional().describe("Closes the application with this outcome"),
};

export function registerApplicationTools(server: McpServer): void {
  server.registerTool("find_application", {
    description: "Check whether the user already applied to a job. `match` is the application for the same posting; `same_company` lists other applications to the company, for judgement only.",
    inputSchema: findInput,
    annotations: READ,
  }, (input) => read((d) => findApplication(d, input)));
  server.registerTool("register_application", {
    description: "Record an application that was already submitted: saves the job and adds the application to the board. Repeating it for the same url returns the existing application unchanged.",
    inputSchema: registerInput,
    annotations: { ...WRITE, idempotentHint: true },
  }, (input) => run((d) => registerApplication(d, input)));
  server.registerTool("update_application", {
    description: "Move an application to another stage, add a note, or archive it with an outcome.",
    inputSchema: updateInput,
    annotations: WRITE,
  }, (input) => run((d) => updateApplication(d, input)));
}
