/** Contact writes shared by the CLI and the MCP server. */
import { now } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";

/**
 * A found person never replaces a contact that already moved on: saving someone
 * again as `suggested` keeps their status and contact date, and fills in only
 * the values the new run supplied.
 */
const ADD_RECRUITER_SQL = `
  INSERT INTO recruiters (name, username, company, title, location, degree, mutuals_json, status, date_contacted, note, source_skill,
                          company_urn, mutual_count, priority, priority_signal, connection_note)
  VALUES ($name, $username, $company, $title, $location, $degree, $mutuals, $status, $date, $note, $skill,
          $companyUrn, $mutualCount, $priority, $signal, $connectionNote)
  ON CONFLICT(username, company) DO UPDATE SET
    status = CASE WHEN excluded.status = 'suggested' AND recruiters.status <> 'suggested' THEN recruiters.status ELSE excluded.status END,
    date_contacted = COALESCE(recruiters.date_contacted, excluded.date_contacted),
    note = COALESCE(excluded.note, recruiters.note),
    title = COALESCE(excluded.title, recruiters.title),
    location = COALESCE(excluded.location, recruiters.location),
    degree = COALESCE(excluded.degree, recruiters.degree),
    mutuals_json = COALESCE(excluded.mutuals_json, recruiters.mutuals_json),
    company_urn = COALESCE(excluded.company_urn, recruiters.company_urn),
    mutual_count = COALESCE(excluded.mutual_count, recruiters.mutual_count),
    priority = COALESCE(excluded.priority, recruiters.priority),
    priority_signal = COALESCE(excluded.priority_signal, recruiters.priority_signal),
    connection_note = COALESCE(excluded.connection_note, recruiters.connection_note),
    updated_at = datetime('now')
  RETURNING id
`;

/** Columns an update may set, besides `status`. */
export const RECRUITER_COLUMNS = ["note", "username", "company", "title", "location", "degree", "company_urn", "mutual_count", "priority",
  "priority_signal", "connection_note"] as const;
export type RecruiterFields = Partial<Record<Exclude<typeof RECRUITER_COLUMNS[number], "mutual_count" | "priority">, string>> & { mutual_count?: number; priority?: number };
/**
 * @property status `suggested` means found and not contacted yet.
 * @property [date] When the person was contacted; defaults to now unless `suggested`.
 */
export type NewRecruiter = RecruiterFields & { name: string; status: string; mutuals_json?: string; date?: string; source_skill: string };

export function saveRecruiter(d: Database, input: NewRecruiter): number {
  const row = d.query(ADD_RECRUITER_SQL).get({
    $name: input.name,
    $username: input.username ?? null,
    $company: input.company ?? null,
    $title: input.title ?? null,
    $location: input.location ?? null,
    $degree: input.degree ?? null,
    $mutuals: input.mutuals_json ?? null,
    $status: input.status,
    // A suggested person has not been contacted yet.
    $date: input.date ?? (input.status === "suggested" ? null : now()),
    $note: input.note ?? null,
    $skill: input.source_skill,
    $companyUrn: input.company_urn ?? null,
    $mutualCount: input.mutual_count ?? null,
    $priority: input.priority ?? null,
    $signal: input.priority_signal ?? null,
    $connectionNote: input.connection_note ?? null,
  }) as { id: number };
  return row.id;
}

/** Only supplied fields are updated, leaving omitted values unchanged. */
export function updateRecruiter(d: Database, id: number, fields: RecruiterFields & { status?: string }): void {
  const sets: string[] = ["updated_at = datetime('now')"];
  const params: Record<string, string | number | null> = { $id: id };
  if (fields.status) {
    sets.push("status = $status");
    params.$status = fields.status;
    if (fields.status === "accepted") sets.push("accepted_at = COALESCE(accepted_at, datetime('now'))");
    if (fields.status === "replied") sets.push("replied_at = COALESCE(replied_at, datetime('now'))");
  }
  for (const column of RECRUITER_COLUMNS) {
    const value = fields[column];
    if (value === undefined) continue;
    sets.push(`${column} = $${column}`);
    params[`$${column}`] = value;
  }
  d.query(`UPDATE recruiters SET ${sets.join(", ")} WHERE id = $id`).run(params);
}
