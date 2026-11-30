import { db, now } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import { type Flags, str, int, reqStr } from "./flags.ts";
import { CONNECTION_NOTE_LIMIT } from "../recruiter/contact-action.ts";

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

function connectionNote(flags: Flags): string | null {
  const note = str(flags, "connection-note")?.trim();
  if (!note) return null;
  if (note.length > CONNECTION_NOTE_LIMIT) {
    console.error(`error: --connection-note has ${note.length} characters; LinkedIn allows ${CONNECTION_NOTE_LIMIT}`);
    process.exit(1);
  }
  return note;
}

/** Flags `recruiter update` accepts, with the column each one sets. */
const UPDATABLE = [["note", "note"], ["username", "username"], ["company", "company"], ["title", "title"], ["location", "location"],
  ["degree", "degree"], ["company-urn", "company_urn"], ["mutual-count", "mutual_count"], ["priority", "priority"],
  ["signal", "priority_signal"], ["connection-note", "connection_note"]] as const;
const INTEGER_COLUMNS = new Set<string>(["mutual_count", "priority"]);

async function addRecruiter(flags: Flags): Promise<void> {
  const name = reqStr(flags, "name");
  const status = str(flags, "status") ?? "pending";
  const row = db().query(ADD_RECRUITER_SQL).get({
    $name: name,
    $username: str(flags, "username") ?? null,
    $company: str(flags, "company") ?? null,
    $title: str(flags, "title") ?? null,
    $location: str(flags, "location") ?? null,
    $degree: str(flags, "degree") ?? null,
    $mutuals: str(flags, "mutuals") ?? null,
    $status: status,
    // A suggested person has not been contacted yet.
    $date: str(flags, "date") ?? (status === "suggested" ? null : now()),
    $note: str(flags, "note") ?? null,
    $skill: str(flags, "source-skill") ?? "recruiter-outreach",
    $companyUrn: str(flags, "company-urn") ?? null,
    $mutualCount: int(flags, "mutual-count") ?? null,
    $priority: int(flags, "priority") ?? null,
    $signal: str(flags, "signal") ?? null,
    $connectionNote: connectionNote(flags),
  }) as { id: number };
  await notifyChange("recruiters");
  console.log(`recruiter #${row.id} (${name}) saved`);
}

/** work-tracker recruiter add|update|sync */
export async function recruiterCmd(sub: string, flags: Flags): Promise<void> {
  const d = db();
  if (sub === "add") {
    await addRecruiter(flags);
    return;
  }
  if (sub === "update") {
    const id = int(flags, "id");
    if (id === undefined) {
      console.error("error: missing --id");
      process.exit(1);
    }
    const status = str(flags, "status");
    const sets: string[] = ["updated_at = datetime('now')"];
    const params: Record<string, string | number | null> = { $id: id };
    if (status) {
      sets.push("status = $status");
      params.$status = status;
      if (status === "accepted") sets.push("accepted_at = COALESCE(accepted_at, datetime('now'))");
      if (status === "replied") sets.push("replied_at = COALESCE(replied_at, datetime('now'))");
    }
    // Only supplied fields are updated, leaving omitted values unchanged.
    for (const [flag, column] of UPDATABLE) {
      const v = flag === "connection-note" ? connectionNote(flags) ?? undefined : str(flags, flag);
      if (v !== undefined) {
        sets.push(`${column} = $${column}`);
        params[`$${column}`] = INTEGER_COLUMNS.has(column) ? Number.parseInt(v, 10) : v;
      }
    }
    d.query(`UPDATE recruiters SET ${sets.join(", ")} WHERE id = $id`).run(params);
    await notifyChange("recruiters");
    console.log(`recruiter #${id} updated`);
    return;
  }
  if (sub === "sync") {
    await recruiterSyncCmd(flags);
    return;
  }
  console.error(`unknown recruiter subcommand: ${sub}\nusage: work-tracker recruiter add|update|sync`);
  process.exit(1);
}

/**
 * `work-tracker recruiter sync` — reconcile pending recruiters with LinkedIn by
 * detecting which ones are now first-degree connections (i.e. accepted).
 *
 *   --apply      write the pending→accepted transitions (default: dry-run)
 *   --json       emit machine-readable JSON
 *
 * Requires the LinkedIn MCP to be reachable (it drives `search_people`). On a
 * machine without it configured, detection errors are reported per-company as
 * "skipped" rather than crashing.
 */
async function recruiterSyncCmd(flags: Flags): Promise<void> {
  const { runSync } = await import("../recruiter/sync.ts");
  const apply = flags.apply === true;
  const asJson = flags.json === true;

  let result;
  try {
    result = await runSync({ apply });
  } catch (err) {
    console.error(`error: recruiter sync failed — ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }

  if (apply && result.changes.length) {
    await notifyChange("recruiters");
    const names = result.changes.map((c) => c.name).join(", ");
    const { activityCmd } = await import("./records.ts");
    await activityCmd({
      kind: "recruiter_sync",
      skill: "recruiter-sync",
      summary: `Sync: ${result.changes.length} accepted (${names})`,
    });
  }

  if (asJson) {
    console.log(JSON.stringify(result, null, 2));
    return;
  }

  const verb = apply ? "applied" : "would apply (dry-run)";
  console.log(
    `recruiter sync — scanned ${result.scanned} pending across ${result.companiesQueried} compan${result.companiesQueried === 1 ? "y" : "ies"}`,
  );
  if (!result.changes.length) {
    console.log("  no new acceptances detected");
  } else {
    console.log(`  ${result.changes.length} ${verb}:`);
    for (const c of result.changes) {
      console.log(`    #${c.id} ${c.name} @ ${c.company ?? "?"} — ${c.from} → ${c.to} (by ${c.matchedBy})`);
    }
  }
  if (result.skipped.length) {
    console.log(`  skipped (detection error): ${result.skipped.join(", ")}`);
  }
  if (!apply && result.changes.length) {
    console.log(`\n  re-run with --apply to write these changes.`);
  }
}
