/**
 * Columns that keep what a contact search found before anything is sent, kept
 * apart so `schema.ts` stays within the file-size limit.
 *
 * - `recruiters`: an agent saves each prioritized person as `suggested` with the
 *   company URN (for blacklist checks), the mutual count, its ranking, why the
 *   person was ranked, and the connection note it drafted. The user sends the
 *   note from Contacts (src/recruiter/connect.ts).
 * - `outreach_attempts`: the follow-up the agent drafted for a due action, sent
 *   from Follow-ups (src/outreach/send.ts).
 */
export const CONTACT_COLUMNS: Record<string, Record<string, string>> = {
  recruiters: {
    company_urn: "TEXT",
    mutual_count: "INTEGER",
    priority: "INTEGER",
    priority_signal: "TEXT",
    connection_note: "TEXT",
  },
  outreach_attempts: {
    draft_message: "TEXT",
    drafted_at: "TEXT",
  },
};
