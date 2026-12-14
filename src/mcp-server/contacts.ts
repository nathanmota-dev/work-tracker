import { now } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";
import type { Channel, OutreachState } from "../outreach/core.ts";
import { saveDraft } from "../outreach/drafts.ts";
import { blockedForCompany, checkBlocked, dueAttempts, getBudget, transition, type OutreachAttempt } from "../outreach/store.ts";
import { ContactActionError, recordSent, unsentContact } from "../recruiter/connect.ts";
import { saveRecruiter, updateRecruiter, type RecruiterFields } from "../recruiter/store.ts";
import type { Outcome } from "./tool.ts";

export const CONTACT_STATUSES = ["suggested", "pending", "accepted", "replied", "interviewing", "closed"] as const;
export type ContactStatus = typeof CONTACT_STATUSES[number];
const SOURCE = "mcp";

type Contact = Record<string, string | number | null> & { id: number; name: string; status: string };

/** Contacts with their latest outreach attempt, whose id the outreach tools take. */
function contacts(d: Database): Contact[] {
  return d.query(`SELECT r.id, r.name, r.username, r.company, r.company_urn, r.title, r.location, r.degree, r.status, r.mutual_count,
      r.priority, r.priority_signal, r.connection_note, r.note, r.date_contacted, o.id AS attempt_id, o.state AS attempt_state
    FROM recruiters r LEFT JOIN outreach_attempts o ON o.id = (SELECT MAX(id) FROM outreach_attempts WHERE recruiter_id = r.id)
    ORDER BY r.priority IS NULL, r.priority, r.id DESC`).all() as Contact[];
}

function contact(d: Database, id: number): Contact {
  const row = contacts(d).find((item) => item.id === id);
  if (!row) throw new ContactActionError(`Contact #${id} not found.`, 404);
  return row;
}

export function findRecruiters(d: Database, input: { company?: string; status?: ContactStatus; limit?: number }) {
  const company = input.company?.trim().toLowerCase();
  const found = contacts(d).filter((row) => (!company || String(row.company ?? "").toLowerCase().includes(company)) && (!input.status || row.status === input.status));
  return { total: found.length, recruiters: found.slice(0, input.limit ?? 50) };
}

export type FoundRecruiter = RecruiterFields & { name: string; username: string; company: string; company_urn: string };

/** Save a person found for a company. Nobody blocked for that company is suggested again. */
export function suggestRecruiter(d: Database, input: FoundRecruiter): Outcome<{ recruiter: Contact }> {
  const block = checkBlocked(input.username, input.company_urn, d);
  if (block.blocked) throw new ContactActionError(`${input.name} is blocked for ${input.company}: ${block.reason}. Do not contact them.`, 409);
  const id = saveRecruiter(d, { ...input, status: "suggested", source_skill: SOURCE });
  return { value: { recruiter: contact(d, id) }, changed: ["recruiters"] };
}

export function editRecruiter(d: Database, { id, ...fields }: RecruiterFields & { id: number; status?: ContactStatus }): Outcome<{ recruiter: Contact }> {
  contact(d, id);
  if (!Object.values(fields).some((value) => value !== undefined)) throw new ContactActionError("Provide at least one field to update.", 400);
  updateRecruiter(d, id, fields);
  return { value: { recruiter: contact(d, id) }, changed: ["recruiters"] };
}

/** Who cannot be contacted for a company, and the InMail credits left. */
export function checkOutreach(d: Database, input: { company_urn: string; username?: string }) {
  const { plan, credits_remaining, reserve_floor } = getBudget(d);
  return {
    ...(input.username ? { username: input.username, blocked: checkBlocked(input.username, input.company_urn, d).blocked } : {}),
    blocked_people: blockedForCompany(input.company_urn, d).map(({ person_username, person_name, state, block_until, reason }) =>
      ({ username: person_username, name: person_name, state, blocked_until: block_until, reason })),
    inmail_budget: { plan, credits_remaining, reserve_floor },
  };
}

export interface SentInput { recruiter_id: number; channel: Channel; message?: string; spent_inmail_credit?: boolean }

/** Record what the agent already sent: the contact becomes pending and its follow-up dates start. */
export function recordOutreach(d: Database, input: SentInput): Outcome<{ recruiter: Contact }> {
  return d.transaction(() => {
    const row = unsentContact(d, input.recruiter_id);
    if (!row.company_urn) throw new ContactActionError("This contact has no company_urn. Add it with update_recruiter first.", 400);
    if (input.spent_inmail_credit && input.channel !== "inmail") throw new ContactActionError("Only an InMail spends a credit.", 400);
    recordSent(d, row, input.message, true, now(), { channel: input.channel, costCredits: input.spent_inmail_credit ? 1 : 0, sourceSkill: SOURCE });
    return { value: { recruiter: contact(d, row.id) }, changed: ["recruiters", "outreach_attempts"] };
  })();
}

const attemptView = ({ id, recruiter_id, person_name, person_username, company_name, company_urn, channel, state, sent_at, next_action_due, message_body, draft_message }: OutreachAttempt) =>
  ({ id, recruiter_id, person_name, person_username, company_name, company_urn, channel, state, sent_at, next_action_due, message_body, draft_message: draft_message ?? null });

export function dueOutreach(d: Database) {
  return dueAttempts(d).map(({ attempt, action }) => ({ action: action.kind, reason: action.reason, attempt: attemptView(attempt) }));
}

/** Contact statuses an outreach state moves forward; later ones, set by the user, are kept. */
const PROGRESS: Partial<Record<OutreachState, { status: ContactStatus; from: string[] }>> = {
  accepted: { status: "accepted", from: ["suggested", "pending"] },
  engaged: { status: "replied", from: ["suggested", "pending", "accepted"] },
};

export interface AttemptUpdate { id: number; state?: OutreachState; reason?: string; draft_message?: string }

/** Move an attempt and its contact together, or store the follow-up the user will review. */
export function updateOutreach(d: Database, input: AttemptUpdate) {
  return d.transaction(() => {
    if (!input.state && input.draft_message === undefined) throw new ContactActionError("Provide a state or a draft_message.", 400);
    const changed = ["outreach_attempts"];
    let attempt: OutreachAttempt | undefined;
    if (input.draft_message !== undefined) attempt = saveDraft(input.id, input.draft_message, d);
    if (input.state) {
      attempt = transition(input.id, input.state, { reason: input.reason }, d);
      const progress = PROGRESS[input.state];
      const linked = attempt.recruiter_id === null ? undefined : contacts(d).find((row) => row.id === attempt!.recruiter_id);
      if (progress && linked && progress.from.includes(linked.status)) {
        updateRecruiter(d, linked.id, { status: progress.status });
        changed.push("recruiters");
      }
    }
    return { value: { attempt: attemptView(attempt!) }, changed };
  })();
}
