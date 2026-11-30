/**
 * Sends a connection request to a contact an agent found, from Contacts.
 *
 * The agent saves each prioritized person as `suggested` with the note it
 * drafted and never sends anything itself; the user reviews the note and sends
 * it here. The request goes through the LinkedIn MCP's `connect_with_person`,
 * after the same blacklist check the agent runs, and the outcome is recorded
 * in both the contact and the outreach log that drives follow-ups.
 */
import type { Database } from "../db/sqlite.ts";
import { db, now } from "../db/index.ts";
import { callTool } from "../mcp/linkedin.ts";
import { checkBlocked, logAttempt } from "../outreach/store.ts";
import { CONNECTION_NOTE_LIMIT, ContactActionError } from "./contact-action.ts";

export { ContactActionError } from "./contact-action.ts";

type Contact = { id: number; name: string; username: string | null; company: string | null; company_urn: string | null; status: string };
type Outcome = { status: string; message?: string; note_sent?: boolean };
export type ConnectResult = { status: "pending" | "accepted"; message: string; noteSent: boolean };
type Deps = { d?: Database; call?: typeof callTool; nowIso?: string };

/** MCP statuses that leave nothing sent, with what the user can do about each. */
const FAILURES: Record<string, string> = {
  follow_only: "LinkedIn offers only Follow for this person, so a connection request cannot be sent.",
  connect_unavailable: "LinkedIn does not offer Connect for this person.",
  unavailable: "LinkedIn did not load this profile. Try again in a moment.",
  send_failed: "LinkedIn did not confirm the request. Check the profile before trying again.",
  note_not_supported: "LinkedIn does not accept a note for this person. Clear the note and send again.",
  custom_note_limit_reached: "Your LinkedIn account has no personalized notes left. Clear the note to send the request without one.",
  outcome_unknown: "LinkedIn did not answer, so the request may have been sent. Check the profile before trying again.",
};

function contact(d: Database, id: number): Contact {
  const row = d.query("SELECT id, name, username, company, company_urn, status FROM recruiters WHERE id = ?").get(id) as Contact | undefined;
  if (!row) throw new ContactActionError("Contact not found.", 404);
  if (!row.username) throw new ContactActionError("This contact has no LinkedIn username.", 400);
  if (row.status !== "suggested") throw new ContactActionError("A request was already sent to this contact.", 409);
  return row;
}

function validNote(note: string | undefined): string | undefined {
  const trimmed = note?.trim();
  if (trimmed && trimmed.length > CONNECTION_NOTE_LIMIT)
    throw new ContactActionError(`The note has ${trimmed.length} characters; LinkedIn allows ${CONNECTION_NOTE_LIMIT}.`, 400);
  return trimmed || undefined;
}

/** Records a sent (or already pending) invitation, and the attempt follow-ups track. */
function recordSent(d: Database, row: Contact, note: string | undefined, sent: boolean, nowIso: string): void {
  d.query(`UPDATE recruiters SET status = 'pending', date_contacted = COALESCE(date_contacted, $now),
      connection_note = COALESCE($note, connection_note), updated_at = datetime('now') WHERE id = $id`)
    .run({ $id: row.id, $now: nowIso, $note: note ?? null });
  if (sent && row.company_urn)
    logAttempt({ username: row.username!, name: row.name, companyUrn: row.company_urn, companyName: row.company ?? undefined,
      channel: "connect_note", messageBody: note, recruiterId: row.id, sourceSkill: "work-tracker-app" }, d, undefined, nowIso);
}

/** Sends the connection request of a suggested contact, with an optional note of up to 300 characters. */
export async function connectContact(id: number, rawNote: string | undefined, deps: Deps = {}): Promise<ConnectResult> {
  const d = deps.d ?? db();
  const nowIso = deps.nowIso ?? now();
  const row = contact(d, id);
  const note = validNote(rawNote);
  if (row.company_urn) {
    const block = checkBlocked(row.username!, row.company_urn, d, nowIso);
    if (block.blocked) throw new ContactActionError(`This contact is blocked for ${row.company ?? "this company"}: ${block.reason}`, 409);
  }
  const outcome = (await (deps.call ?? callTool)("connect_with_person", { linkedin_username: row.username, ...(note && { note }) })) as Outcome;
  const status = String(outcome?.status ?? "");
  if (status === "connected" || status === "pending") {
    d.transaction(() => recordSent(d, row, note, status === "connected", nowIso))();
    return { status: "pending", noteSent: !!outcome.note_sent, message: status === "connected" ? "Connection request sent." : "An invitation to this person was already pending." };
  }
  if (status === "accepted" || status === "already_connected") {
    d.query(`UPDATE recruiters SET status = 'accepted', accepted_at = COALESCE(accepted_at, $now), updated_at = datetime('now') WHERE id = $id`)
      .run({ $id: row.id, $now: nowIso });
    return { status: "accepted", noteSent: false, message: status === "accepted" ? "You accepted this person's invitation." : "You are already connected." };
  }
  throw new ContactActionError(FAILURES[status] ?? outcome?.message ?? "LinkedIn did not send the request.", 502);
}
