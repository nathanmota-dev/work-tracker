/**
 * Follow-up drafts: the agent saves the nudge it wrote for a due action, and the
 * user sends it from Follow-ups. A run inside Work Tracker cannot wait for a
 * chat reply, so drafts are kept here instead of only in the conversation.
 */
import type { Database } from "../db/sqlite.ts";
import { db, now } from "../db/index.ts";
import { callTool } from "../mcp/linkedin.ts";
import { transition, type OutreachAttempt } from "./store.ts";
import { ContactActionError } from "../recruiter/contact-action.ts";

/** Generous bound for one LinkedIn message; the composer itself allows far more than a nudge needs. */
export const DRAFT_LIMIT = 2000;

function attempt(d: Database, id: number): OutreachAttempt {
  const row = d.query("SELECT * FROM outreach_attempts WHERE id = ?").get(id) as OutreachAttempt | undefined;
  if (!row) throw new ContactActionError(`Outreach attempt #${id} not found.`, 404);
  return row;
}

function validMessage(message: string | undefined): string {
  const text = message?.trim() ?? "";
  if (!text) throw new ContactActionError("The message is empty.", 400);
  if (text.length > DRAFT_LIMIT) throw new ContactActionError(`The message has ${text.length} characters; keep it under ${DRAFT_LIMIT}.`, 400);
  return text;
}

/** Stores (or replaces) the drafted follow-up of an attempt. */
export function saveDraft(id: number, message: string, d: Database = db(), nowIso: string = now()): OutreachAttempt {
  attempt(d, id);
  return d.query("UPDATE outreach_attempts SET draft_message = $m, drafted_at = $now, updated_at = $now WHERE id = $id RETURNING *")
    .get({ $id: id, $m: validMessage(message), $now: nowIso }) as OutreachAttempt;
}

type Deps = { d?: Database; call?: typeof callTool; nowIso?: string };

/**
 * Sends the follow-up of an accepted connection that has not replied, then
 * records it as followed up. Only that due action sends a message; withdrawals
 * and close-outs stay with the agent.
 */
export async function sendFollowup(id: number, rawMessage: string | undefined, deps: Deps = {}): Promise<OutreachAttempt> {
  const d = deps.d ?? db();
  const row = attempt(d, id);
  if (row.state !== "accepted") throw new ContactActionError("Only an accepted connection that has not replied can get a follow-up.", 409);
  const message = validMessage(rawMessage ?? row.draft_message ?? undefined);
  const outcome = (await (deps.call ?? callTool)("send_message", { linkedin_username: row.person_username, message, confirm_send: true })) as { status?: string; message?: string };
  if (outcome?.status !== "sent") throw new ContactActionError(outcome?.message ?? "LinkedIn did not confirm the message. Check the conversation before trying again.", 502);
  const nowIso = deps.nowIso ?? now();
  return d.transaction(() => {
    d.query("UPDATE outreach_attempts SET draft_message = NULL, message_body = $m WHERE id = $id").run({ $id: id, $m: message });
    return transition(id, "followed_up", { reason: "follow-up sent from Work Tracker" }, d, undefined, nowIso);
  })();
}
