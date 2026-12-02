import type { Database } from "../db/sqlite.ts";
import { readTime } from "./time.ts";

/** Stage categories that mean the company engaged in an interview process. */
const INTERVIEW_CATEGORIES = ["recruiter", "technical", "assessment", "offer"];

/** One submitted application with what happened after it was sent. */
export interface Submission {
  id: number;
  submitted: number | null;
  /** When the company first answered: a stage move past Applied, or a rejection or hire. */
  first_reply: number | null;
  replied: boolean;
  interview: boolean;
  offer: boolean;
  /** Still on the active board and never answered. */
  waiting: boolean;
  verdict: string | null;
  ats_band: string | null;
  contacted: boolean;
}

type Row = {
  id: number; submitted_at: string | null; tracking_status: string | null; archive_reason: string | null;
  archived_at: string | null; current_category: string | null; categories: string | null; first_move_at: string | null;
  verdict: string | null; ats_band: string | null; contacted: number;
};

// A company is matched by its trimmed, lower-case name; an empty name never matches.
const COMPANY = "LOWER(TRIM(COALESCE(a.company_name, j.company_name, '')))";

const SUBMISSIONS_SQL = `
  SELECT a.id, COALESCE(a.submitted_at, a.applied_at) AS submitted_at, a.tracking_status, a.archive_reason, a.archived_at,
    s.category AS current_category,
    (SELECT GROUP_CONCAT(DISTINCT e.stage_category) FROM application_events e WHERE e.application_id = a.id) AS categories,
    (SELECT MIN(e.occurred_at) FROM application_events e WHERE e.application_id = a.id AND e.stage_category != 'applied') AS first_move_at,
    r.verdict,
    (SELECT t.band FROM ats_scores t WHERE t.job_id = a.job_id AND t.band IS NOT NULL ORDER BY t.score DESC LIMIT 1) AS ats_band,
    ${COMPANY} != '' AND (
      EXISTS (SELECT 1 FROM outreach_attempts o WHERE o.sent_at IS NOT NULL AND LOWER(TRIM(COALESCE(o.company_name, ''))) = ${COMPANY})
      OR EXISTS (SELECT 1 FROM recruiters c WHERE c.date_contacted IS NOT NULL AND LOWER(TRIM(COALESCE(c.company, ''))) = ${COMPANY})
    ) AS contacted
  FROM applications a
  LEFT JOIN jobs j ON j.id = a.job_id
  LEFT JOIN application_stages s ON s.id = a.current_stage_id
  LEFT JOIN job_rankings r ON r.job_id = a.job_id AND r.status = 'scored'
  WHERE a.submission_status = 'submitted'
  ORDER BY a.id`;

function toSubmission(row: Row): Submission {
  const reached = new Set([...(row.categories ?? "").split(","), row.current_category ?? ""].filter(Boolean));
  const answered = row.archive_reason === "rejected" || row.archive_reason === "hired";
  const moved = [...reached].some((category) => category !== "applied");
  const replies = [readTime(row.first_move_at), answered ? readTime(row.archived_at) : null].filter((t): t is number => t !== null);
  const replied = moved || answered;
  return {
    id: row.id,
    submitted: readTime(row.submitted_at),
    first_reply: replies.length ? Math.min(...replies) : null,
    replied,
    interview: INTERVIEW_CATEGORIES.some((category) => reached.has(category)) || row.archive_reason === "hired",
    offer: reached.has("offer") || row.archive_reason === "hired",
    waiting: !replied && row.tracking_status === "active",
    verdict: row.verdict,
    ats_band: row.ats_band,
    contacted: !!row.contacted,
  };
}

/** Every submitted application with its outcome, the base of the funnel, trend and insights. */
export function submissions(d: Database): Submission[] {
  return (d.query(SUBMISSIONS_SQL).all() as Row[]).map(toSubmission);
}
