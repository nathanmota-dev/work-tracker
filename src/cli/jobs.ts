import { readFileSync } from "node:fs";
import { db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import { saveJob } from "../jobs/store.ts";
import { guardVerdict } from "../postings/description.ts";
import { rankingState } from "../rankings/list.ts";
import type { RankingStatus } from "../rankings/types.ts";
import { gateVerdict } from "../gates/stored.ts";
import { type Flags, str } from "./flags.ts";

const columns: Record<string, string> = {
  "linkedin-id": "linkedin_job_id", title: "title", company: "company_name", location: "location",
  "work-type": "work_type", comp: "comp", fit: "fit", requirements: "requirements_json",
  status: "status", link: "link", description: "description", source: "source", "source-id": "source_job_id", deadline: "deadline",
};

/**
 * `--description-file` reads the posting text from disk, so agents save it with a
 * plain `work-tracker` command instead of a `$(cat …)` substitution that agent
 * permission rules cannot pre-approve.
 */
function descriptionFrom(flags: Flags): string | undefined {
  const file = str(flags, "description-file");
  if (file === undefined) return str(flags, "description");
  if (str(flags, "description") !== undefined) throw new Error("Use either --description or --description-file, not both.");
  return readFileSync(file, "utf8");
}

/** CLI writes use exactly the same validation and identity rules as the manual form. */
export async function jobCmd(sub: string, flags: Flags): Promise<void> {
  if (sub === "list") {
    // Agents see the verdicts only: the stored excerpts quote content hidden from the reader.
    const jobs = db().query(`SELECT j.*, r.status AS ranking_status, r.overall AS ranking_overall
      FROM jobs j LEFT JOIN job_rankings r ON r.job_id = j.id ORDER BY j.scouted_at DESC, j.id DESC`).all() as Record<string, unknown>[];
    console.log(JSON.stringify(jobs.map(({ description_guard_json, gate_json, ranking_status, ...job }) => ({
      ...job,
      guard_verdict: guardVerdict(description_guard_json),
      gate_verdict: gateVerdict(gate_json),
      // A passed deadline reads as expired, exactly like the dashboard.
      ranking_status: rankingState((ranking_status ?? null) as RankingStatus | null, (job.deadline ?? null) as string | null).status,
    })), null, 2));
    return;
  }
  if (sub === "gate") {
    const { jobGateCmd } = await import("./gates.ts");
    return jobGateCmd(flags);
  }
  if (sub === "save" || sub === "update") {
    const id = str(flags, "id");
    if (sub === "update" && (!id || !/^\d+$/.test(id) || !Number.isSafeInteger(Number(id)) || Number(id) < 1))
      throw new Error("Expected a positive job id (--id).");
    const body = Object.fromEntries(Object.entries(columns).flatMap(([flag, column]) => {
      const value = flag === "description" ? descriptionFrom(flags) : str(flags, flag);
      return value === undefined ? [] : [[column, value]];
    }));
    let result;
    try { result = saveJob(db(), body, sub === "update" ? Number(id) : undefined, sub === "save"); }
    catch (error) {
      if (sub === "save") await notifyChange("jobs", { key: body.link ?? body.linkedin_job_id ?? body.title ?? "unknown", status: "failed", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
    await notifyChange("jobs", sub === "save" ? { key: String(result.job.id), status: result.existing ? "existing" : "saved", job: result.job } : undefined);
    console.log(result.job.archived_at ? `job #${result.job.id} remains archived`
      : `job #${result.job.id} ${result.existing ? "already exists" : sub === "update" ? "updated" : "saved"}`);
    if (body.description && result.job.description_guard_json && !result.existing) console.log(guardVerdict(result.job.description_guard_json));
    return;
  }
  console.error(`unknown job subcommand: ${sub}`);
  process.exit(1);
}
