import { archive } from "../applications/archive.ts";
import { JourneyError } from "../applications/journey.ts";
import { journeyRecord, latestForJob } from "../applications/journey-store.ts";
import { linkJob } from "../applications/job-link.ts";
import { stages } from "../applications/records.ts";
import { register } from "../applications/register.ts";
import { executeApplicationAction } from "../applications/store.ts";
import type { ArchiveReason, RoleType } from "../applications/types.ts";
import { ApplicationBoardError } from "../applications/validation.ts";
import type { Database } from "../db/sqlite.ts";
import { localToday, parseDeadline } from "../deadlines/urgency.ts";
import { linkedinJobId, normalizeLink } from "../jobs/identity.ts";
import { saveJob } from "../jobs/store.ts";
import { saveGuardedDescription } from "../postings/description.ts";

/** What an agent sees of an application; `stage` is null before it reaches the board. */
export interface AgentApplication {
  id: number;
  job_id: number | null;
  company_name: string | null;
  role_title: string | null;
  url: string | null;
  submitted: boolean;
  applied_at: string | null;
  stage: string | null;
  archive_reason: string | null;
  notes: string | null;
}
interface Row extends Omit<AgentApplication, "submitted" | "url"> {
  submission_status: string;
  external_url: string | null;
  link: string | null;
  linkedin_job_id: string | null;
}
/** Result of a write; `changed` lists the tables whose screens must refresh. */
export interface Outcome<T> { value: T; changed: string[] }

/** Most same-company applications returned by one search. */
const COMPANY_LIMIT = 20;

/** Newest first, so the first match of a job is its latest attempt. A deleted job reads as no job. */
function rows(d: Database): Row[] {
  return d.query(`SELECT a.id, j.id AS job_id, COALESCE(a.company_name, j.company_name) AS company_name,
      COALESCE(a.role_title, j.title) AS role_title, a.external_url, j.link, j.linkedin_job_id, a.submission_status,
      a.applied_at, s.name AS stage, a.archive_reason, a.notes
    FROM applications a LEFT JOIN jobs j ON j.id = a.job_id LEFT JOIN application_stages s ON s.id = a.current_stage_id
    ORDER BY a.id DESC`).all() as Row[];
}

function view({ submission_status, external_url, link, linkedin_job_id: _external, ...row }: Row): AgentApplication {
  return { ...row, url: external_url ?? link, submitted: submission_status === "submitted" };
}

function viewById(d: Database, id: number): AgentApplication {
  return view(rows(d).find((row) => row.id === id)!);
}

/** The latest application for the same posting link or LinkedIn job ID; titles never match. */
function byUrl(d: Database, url: string): Row | undefined {
  const link = normalizeLink(url);
  if (!link) throw new ApplicationBoardError("Enter a valid HTTP or HTTPS URL without credentials.");
  const external = linkedinJobId(url);
  return rows(d).find((row) => [row.external_url, row.link].some((value) => normalizeLink(value) === link)
    || (external !== null && [row.linkedin_job_id, linkedinJobId(row.external_url), linkedinJobId(row.link)].includes(external)));
}

/** Whole words only, ignoring case, accents and punctuation: "Acme" finds "ACME, Inc." but not "Acmeville". */
function words(name: string | null): string {
  const text = (name ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return text && ` ${text} `;
}

function byCompany(d: Database, company: string): Row[] {
  const wanted = words(company);
  return rows(d).filter((row) => {
    const name = words(row.company_name);
    return name && wanted && (name.includes(wanted) || wanted.includes(name));
  });
}

export function findApplication(d: Database, input: { url?: string; company_name?: string }) {
  if (!input.url?.trim() && !input.company_name?.trim()) throw new ApplicationBoardError("Provide the job url, the company_name, or both.");
  const match = input.url?.trim() ? byUrl(d, input.url) : undefined;
  const company = input.company_name ? byCompany(d, input.company_name).filter((row) => row.id !== match?.id) : [];
  return {
    already_applied: match?.submission_status === "submitted",
    match: match ? view(match) : null,
    same_company: company.slice(0, COMPANY_LIMIT).map(view),
    same_company_total: company.length,
    stages: stages(d).filter((stage) => !stage.is_archived).map((stage) => stage.name),
  };
}

export interface RegisterInput {
  url: string;
  company_name: string;
  role_title: string;
  confirmation: string;
  applied_at?: string;
  description?: string;
  location?: string;
  work_type?: string;
  comp?: string;
  role_type?: RoleType;
  stack?: string[];
  notes?: string;
  resume_path?: string;
  answers?: Record<string, string>;
}

/** A date without time is a local day: today means now, an earlier day its noon. */
function appliedAt(value: string | undefined): string | undefined {
  const day = parseDeadline(value);
  if (!value?.trim() || day === localToday()) return undefined;
  const at = new Date(day ? `${day}T12:00:00` : value);
  if (Number.isNaN(at.getTime())) throw new ApplicationBoardError("Invalid application date.");
  if (at.getTime() > Date.now()) throw new ApplicationBoardError("The application date cannot be in the future.");
  return at.toISOString();
}

/** The saved job behind the posting, created when needed. A stored description is never replaced. */
function jobFor(d: Database, input: RegisterInput, current: Row | undefined): { id: number; changed: boolean } {
  const saved = current?.job_id ? { id: current.job_id, created: false } : (() => {
    const { job, created } = saveJob(d, {
      link: input.url, title: input.role_title, company_name: input.company_name, description: input.description,
      location: input.location, work_type: input.work_type, comp: input.comp,
    });
    return { id: job.id, created };
  })();
  if (saved.created || !input.description?.trim()) return { id: saved.id, changed: saved.created };
  const { description } = d.query("SELECT description FROM jobs WHERE id = ?").get(saved.id) as { description: string | null };
  return { id: saved.id, changed: !description && saveGuardedDescription(d, saved.id, input.description).description !== null };
}

/**
 * Record an application the agent already sent: save its job and put it on the
 * board in one transaction. A posting already on the board is returned
 * untouched, so a retry never creates a second card.
 */
export function registerApplication(d: Database, input: RegisterInput): Outcome<{ already_registered: boolean; application: AgentApplication }> {
  return d.transaction(() => {
    const confirmation = input.confirmation.trim();
    if (!confirmation) throw new ApplicationBoardError("Describe the confirmation the portal showed after submitting.");
    const applied_at = appliedAt(input.applied_at);
    const current = byUrl(d, input.url);
    if (current?.stage && current.submission_status === "submitted")
      return { value: { already_registered: true, application: view(current) }, changed: [] };
    const job = jobFor(d, input, current);
    // An application saved without a job continues as this job's application.
    if (current && !current.job_id && !latestForJob(d, job.id)) linkJob(d, { id: current.id, job_id: job.id });
    const { role_title, company_name, role_type, stack, comp, notes } = input;
    const { value, changed } = register(d, {
      job_id: job.id, external_url: input.url, role_title, company_name, role_type, stack, comp, notes, applied_at,
    }, { origin: "agent", actor: "agent" });
    if (!changed.length) return { value: { already_registered: true, application: viewById(d, value.id) }, changed: job.changed ? ["jobs"] : [] };
    const answers = input.answers && Object.keys(input.answers).length ? JSON.stringify(input.answers) : null;
    d.query("UPDATE applications SET resume_path = COALESCE(resume_path, ?), fields_filled_json = COALESCE(fields_filled_json, ?) WHERE id = ?")
      .run(input.resume_path?.trim() || null, answers, value.id);
    d.query("INSERT INTO activity_log (kind, skill, summary, payload_json) VALUES ('application', 'mcp', ?, ?)")
      .run(`Agent registered application #${value.id}: ${value.role_title} at ${value.company_name}`, JSON.stringify({ applicationId: value.id, jobId: job.id, confirmation }));
    return { value: { already_registered: false, application: viewById(d, value.id) }, changed: [...changed, "jobs", "activity_log"] };
  })();
}

export interface UpdateInput { id: number; stage?: string; note?: string; archive_reason?: ArchiveReason }

function stageId(d: Database, name: string): number {
  const visible = stages(d).filter((stage) => !stage.is_archived);
  const matches = visible.filter((stage) => stage.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (matches.length === 1) return matches[0]!.id;
  throw new ApplicationBoardError(matches.length
    ? `Several stages are named "${name}". Move this application in Work Tracker.`
    : `Unknown stage "${name}". Use one of: ${visible.map((stage) => stage.name).join(", ")}.`);
}

/** Add a line to the notes; the user's text is kept and a repeated line is not added twice. */
function addNote(d: Database, id: number, note: string): string[] {
  const { notes } = viewById(d, id);
  if (notes?.split("\n\n").includes(note)) return [];
  return executeApplicationAction("update", { id, notes: notes ? `${notes}\n\n${note}` : note }, d).changed;
}

/** Move, annotate and archive in one transaction: a rejected change leaves nothing behind. */
export function updateApplication(d: Database, input: UpdateInput): Outcome<{ application: AgentApplication }> {
  return d.transaction(() => {
    const { id, stage, archive_reason: reason } = input;
    const note = input.note?.trim();
    if (!stage && !note && !reason) throw new ApplicationBoardError("Provide a stage, a note or an archive_reason.");
    if (journeyRecord(d, id).tracking_status === null)
      throw new JourneyError(`Application #${id} is not on the board yet. Use register_application after it is submitted.`);
    const changed = new Set<string>();
    const add = (tables: string[]) => tables.forEach((table) => changed.add(table));
    if (stage) add(executeApplicationAction("move", { id, stage_id: stageId(d, stage) }, d).changed);
    if (reason) add(archive(d, { id, reason, note }).changed);
    else if (note) add(addNote(d, id, note));
    return { value: { application: viewById(d, id) }, changed: [...changed] };
  })();
}
