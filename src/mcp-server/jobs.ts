import type { Database } from "../db/sqlite.ts";
import { localToday } from "../deadlines/urgency.ts";
import { parseStoredGate } from "../gates/store.ts";
import { gateVerdict } from "../gates/stored.ts";
import { linkedinJobId, normalizeLink } from "../jobs/identity.ts";
import { JobError, saveJob, type Job } from "../jobs/store.ts";
import { guardDescription, guardVerdict, saveGuardedDescription } from "../postings/description.ts";
import { rankingState } from "../rankings/list.ts";
import { getRanking } from "../rankings/store.ts";
import type { RankingStatus } from "../rankings/types.ts";
import type { Outcome } from "./tool.ts";

type Row = Job & { gate_json: string | null; scouted_at: string | null; ranking_status: RankingStatus | null; overall: number | null; applied: number };

/** What a list shows of a job; the description is left to `get_job` because it can be long. */
export interface AgentJob {
  id: number;
  title: string | null;
  company_name: string | null;
  url: string | null;
  linkedin_job_id: string | null;
  location: string | null;
  work_type: string | null;
  comp: string | null;
  fit: string | null;
  deadline: string | null;
  saved_at: string | null;
  archived: boolean;
  applied: boolean;
  has_description: boolean;
  guard_verdict: string;
  requirements_verdict: string;
  ranking_status: string | null;
  ranking_overall: number | null;
}

function rows(d: Database): Row[] {
  return d.query(`SELECT j.*, r.status AS ranking_status, r.overall,
      EXISTS (SELECT 1 FROM applications a WHERE a.job_id = j.id AND a.submission_status = 'submitted') AS applied
    FROM jobs j LEFT JOIN job_rankings r ON r.job_id = j.id ORDER BY j.scouted_at DESC, j.id DESC`).all() as Row[];
}

function view(row: Row): AgentJob {
  return {
    id: row.id, title: row.title, company_name: row.company_name, url: row.link, linkedin_job_id: row.linkedin_job_id,
    location: row.location, work_type: row.work_type, comp: row.comp, fit: row.fit, deadline: row.deadline, saved_at: row.scouted_at,
    archived: row.archived_at !== null, applied: !!row.applied, has_description: !!row.description?.trim(),
    guard_verdict: guardVerdict(row.description_guard_json), requirements_verdict: gateVerdict(row.gate_json),
    ranking_status: rankingState(row.ranking_status, row.deadline, localToday()).status, ranking_overall: row.overall,
  };
}

function job(d: Database, id: number): Row {
  const row = rows(d).find((item) => item.id === id);
  if (!row) throw new JobError(`Job #${id} not found. Use the id returned by find_jobs, not the LinkedIn ID.`, 404);
  return row;
}

const plain = (value: string | null) => (value ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export interface FindJobsInput {
  urls?: string[];
  linkedin_job_ids?: string[];
  query?: string;
  include_archived?: boolean;
  limit?: number;
  offset?: number;
}

/**
 * Saved jobs, newest first. A lookup by link or LinkedIn ID always includes
 * archived jobs: the agent must learn that the user already turned them down.
 */
export function findJobs(d: Database, input: FindJobsInput) {
  const links = new Set((input.urls ?? []).map((url) => normalizeLink(url)).filter(Boolean));
  const external = new Set([...(input.linkedin_job_ids ?? []), ...(input.urls ?? []).map(linkedinJobId)].filter(Boolean));
  const lookup = !!(input.urls?.length || input.linkedin_job_ids?.length);
  const words = plain(input.query ?? "").split(/\s+/).filter(Boolean);
  const found = rows(d).filter((row) => {
    if (lookup && !external.has(row.linkedin_job_id) && !external.has(linkedinJobId(row.link)) && !links.has(normalizeLink(row.link))) return false;
    if (!lookup && !input.include_archived && row.archived_at) return false;
    const name = plain(`${row.title ?? ""} ${row.company_name ?? ""}`);
    return words.every((word) => name.includes(word));
  });
  const offset = input.offset ?? 0;
  const jobs = found.slice(offset, offset + (input.limit ?? 50)).map(view);
  return { total: found.length, offset, jobs };
}

/** One job with its cleaned description, requirements check and ranking. */
export function getJob(d: Database, id: number) {
  const row = job(d, id);
  return { ...view(row), description: row.description, requirements_check: parseStoredGate(row.gate_json), ranking: getRanking(id, d) };
}

export interface JobFields {
  url?: string;
  title?: string;
  company_name?: string;
  description?: string;
  location?: string;
  work_type?: string;
  comp?: string;
  fit?: string;
  deadline?: string;
}

/** The posting check can leave nothing to read; saving that would look like a job without a description. */
function requireReadable(description: string | undefined): void {
  if (description !== undefined && !guardDescription(description).description)
    throw new JobError("The description has no readable text. Copy the posting's text as it appears on the page.");
}

/**
 * Save a job the agent found. A job already saved keeps its content and its
 * archive; only the fit is refreshed, and a missing description is filled in.
 */
export function saveFoundJob(d: Database, input: JobFields & { url: string; description: string }): Outcome<{ created: boolean; job: AgentJob }> {
  requireReadable(input.description);
  const { url, ...fields } = input;
  return d.transaction(() => {
    const { job: saved, created } = saveJob(d, { ...fields, link: url }, undefined, true);
    if (!created && !saved.description?.trim()) saveGuardedDescription(d, saved.id, input.description);
    return { value: { created, job: view(job(d, saved.id)) }, changed: ["jobs"] };
  })();
}

/** Correct a saved job. Its description is only ever added, never replaced. */
export function updateFoundJob(d: Database, input: JobFields & { id: number }): Outcome<{ job: AgentJob }> {
  requireReadable(input.description);
  const { id, url, ...fields } = input;
  return d.transaction(() => {
    const current = job(d, id);
    if (![url, ...Object.values(fields)].some((value) => value !== undefined)) throw new JobError("Provide at least one field to update.");
    if (fields.description !== undefined && current.description?.trim())
      throw new JobError(`Job #${id} already has a description. Only the user replaces it, in Work Tracker.`, 409);
    saveJob(d, { ...fields, ...(url === undefined ? {} : { link: url }) }, id);
    return { value: { job: view(job(d, id)) }, changed: ["jobs"] };
  })();
}
