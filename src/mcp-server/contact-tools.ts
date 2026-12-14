import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { DRAFT_LIMIT } from "../outreach/drafts.ts";
import { CONNECTION_NOTE_LIMIT } from "../recruiter/contact-action.ts";
import { checkOutreach, CONTACT_STATUSES, dueOutreach, editRecruiter, findRecruiters, recordOutreach, suggestRecruiter, updateOutreach } from "./contacts.ts";
import { READ, read, recordId, run, text, WRITE } from "./tool.ts";

const urn = () => text().regex(/^\d+$/, "Use the numeric LinkedIn company ID.").describe("Numeric LinkedIn company ID, from get_company_profile");
const username = () => text().describe("LinkedIn username: the part after /in/ in the profile link");
const details = {
  title: z.string().optional(),
  location: z.string().optional(),
  degree: z.enum(["1st", "2nd", "3rd"]).optional(),
  mutual_count: z.number().int().min(0).optional(),
  priority: z.number().int().min(1).optional().describe("Rank among the people found; 1 is the best"),
  priority_signal: z.string().optional().describe("Why this person"),
  connection_note: z.string().trim().max(CONNECTION_NOTE_LIMIT).optional().describe("Note drafted for the connection request"),
  note: z.string().optional().describe("Private note for the user; never sent"),
};

function registerRecruiters(server: McpServer): void {
  server.registerTool("find_recruiters", {
    description: "List saved recruiters and contacts by priority. `attempt_id` is the id update_outreach takes.",
    inputSchema: { company: z.string().optional(), status: z.enum(CONTACT_STATUSES).optional(), limit: z.number().int().min(1).max(200).optional().describe("Default 50") },
    annotations: READ,
  }, (input) => read((d) => findRecruiters(d, input)));
  server.registerTool("save_recruiter", {
    description: "Save a person found for a company, before anything is sent, with the connection note you drafted. The user can review and send it from Contacts. Fails for a person blocked for that company. Saving someone again never undoes their progress.",
    inputSchema: { name: text(), username: username(), company: text(), company_urn: urn(), ...details },
    annotations: { ...WRITE, idempotentHint: true },
  }, (input) => run((d) => suggestRecruiter(d, input)));
  server.registerTool("update_recruiter", {
    description: "Correct a contact's details or status. After a request or message was sent use record_outreach_sent instead; when they accept or reply use update_outreach.",
    inputSchema: {
      id: recordId("Contact id"), status: z.enum(CONTACT_STATUSES).optional(), username: username().optional(),
      company: text().optional(), company_urn: urn().optional(), ...details,
    },
    annotations: { ...WRITE, idempotentHint: true },
  }, (input) => run((d) => editRecruiter(d, input)));
}

function registerOutreach(server: McpServer): void {
  server.registerTool("check_outreach", {
    description: "List the people who must not be contacted for a company, with the InMail credits left. Check it before drafting; never go below reserve_floor.",
    inputSchema: { company_urn: urn(), username: username().optional() },
    annotations: READ,
  }, (input) => read((d) => checkOutreach(d, input)));
  server.registerTool("record_outreach_sent", {
    description: "Record a first contact that was already sent on LinkedIn, so its follow-up dates start. This tool sends nothing. Call it once per person, only after LinkedIn confirmed the send.",
    inputSchema: {
      recruiter_id: recordId("Contact id from save_recruiter or find_recruiters"),
      channel: z.enum(["connect_note", "message", "inmail"]),
      message: z.string().trim().optional().describe("The text that was sent"),
      spent_inmail_credit: z.boolean().optional(),
    },
    annotations: WRITE,
  }, (input) => run((d) => recordOutreach(d, input)));
  server.registerTool("list_due_outreach", {
    description: "List outreach that needs an action today: followup (accepted without a reply), withdraw (invitation ignored) or close (no reply to the follow-up). Check LinkedIn for a reply before acting on any of them.",
    annotations: READ,
  }, () => read(dueOutreach));
  server.registerTool("update_outreach", {
    description: "Record what happened to an outreach attempt, or store a follow-up draft for the user to send. States: accepted, engaged (they replied), followed_up (your nudge was sent), invite_ignored (invitation withdrawn), unresponsive, do_not_contact. This tool sends nothing.",
    inputSchema: {
      id: recordId("Attempt id from list_due_outreach or find_recruiters"),
      state: z.enum(["accepted", "engaged", "followed_up", "invite_ignored", "unresponsive", "do_not_contact"]).optional(),
      reason: z.string().optional(),
      draft_message: text().max(DRAFT_LIMIT).optional(),
    },
    annotations: WRITE,
  }, (input) => run((d) => updateOutreach(d, input)));
}

export function registerContactTools(server: McpServer): void {
  registerRecruiters(server);
  registerOutreach(server);
}
