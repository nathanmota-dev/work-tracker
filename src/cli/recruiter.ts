import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import { type Flags, str, int, reqStr } from "./flags.ts";
import { CONNECTION_NOTE_LIMIT } from "../recruiter/contact-action.ts";
import { saveRecruiter, updateRecruiter, type RecruiterFields } from "../recruiter/store.ts";

function connectionNote(flags: Flags): string | null {
  const note = str(flags, "connection-note")?.trim();
  if (!note) return null;
  if (note.length > CONNECTION_NOTE_LIMIT) {
    console.error(`error: --connection-note has ${note.length} characters; LinkedIn allows ${CONNECTION_NOTE_LIMIT}`);
    process.exit(1);
  }
  return note;
}

/** The contact fields given as flags; an omitted flag stays undefined. */
function contactFields(flags: Flags): RecruiterFields {
  return {
    note: str(flags, "note"),
    username: str(flags, "username"),
    company: str(flags, "company"),
    title: str(flags, "title"),
    location: str(flags, "location"),
    degree: str(flags, "degree"),
    company_urn: str(flags, "company-urn"),
    mutual_count: int(flags, "mutual-count"),
    priority: int(flags, "priority"),
    priority_signal: str(flags, "signal"),
    connection_note: connectionNote(flags) ?? undefined,
  };
}

async function addRecruiter(flags: Flags): Promise<void> {
  const name = reqStr(flags, "name");
  const id = saveRecruiter(db(), {
    ...contactFields(flags),
    name,
    status: str(flags, "status") ?? "pending",
    mutuals_json: str(flags, "mutuals"),
    date: str(flags, "date"),
    source_skill: str(flags, "source-skill") ?? "recruiter-outreach",
  });
  await notifyChange("recruiters");
  console.log(`recruiter #${id} (${name}) saved`);
}

/** work-tracker recruiter add|update|sync */
export async function recruiterCmd(sub: string, flags: Flags): Promise<void> {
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
    updateRecruiter(db(), id, { ...contactFields(flags), status: str(flags, "status") });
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
