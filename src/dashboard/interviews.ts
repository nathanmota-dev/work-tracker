import type { Database } from "../db/sqlite.ts";
import { companyKey } from "../company-research/key.ts";
import { readTime } from "./time.ts";
import type { NextInterview } from "./types.ts";

/** A scheduled interview still ahead, with what the user has ready for it. */
export interface UpcomingInterview extends NextInterview {
  time: number;
  has_prep: boolean;
}

type Row = {
  id: number; company: string; stage: string | null; scheduled_at: string | null; role: string | null;
  application_id: number | null; resume_ready: number | null; has_prep: number;
};

// The interview's application: the latest attempt for its job, else the latest one at the same company.
const APPLICATION = `COALESCE(
  (SELECT a.id FROM applications a WHERE i.job_id IS NOT NULL AND a.job_id = i.job_id ORDER BY COALESCE(a.attempt, 0) DESC, a.id DESC LIMIT 1),
  (SELECT a.id FROM applications a LEFT JOIN jobs j ON j.id = a.job_id
    WHERE LOWER(TRIM(COALESCE(a.company_name, j.company_name, ''))) = LOWER(TRIM(i.company))
    ORDER BY a.id DESC LIMIT 1))`;

const UPCOMING_SQL = `
  WITH linked AS (SELECT i.*, ${APPLICATION} AS application_id FROM interviews i WHERE i.status = 'scheduled' AND i.scheduled_at IS NOT NULL)
  SELECT l.id, l.company, l.stage, l.scheduled_at, l.application_id,
    COALESCE(a.role_title, j.title, jl.title) AS role,
    a.preparation_status = 'ready' AS resume_ready,
    EXISTS (SELECT 1 FROM interview_preps p WHERE p.application_id = l.application_id) AS has_prep
  FROM linked l
  LEFT JOIN applications a ON a.id = l.application_id
  LEFT JOIN jobs j ON j.id = a.job_id
  LEFT JOIN jobs jl ON jl.id = l.job_id`;

/** Scheduled interviews from now on, soonest first. */
export function upcomingInterviews(d: Database, at: Date): UpcomingInterview[] {
  // Research is keyed by a normalized company name computed in TypeScript, so it is matched here.
  const research = new Set((d.query("SELECT company_key FROM company_research").all() as { company_key: string }[]).map((row) => row.company_key));
  return (d.query(UPCOMING_SQL).all() as Row[]).flatMap((row) => {
    const time = readTime(row.scheduled_at);
    if (time === null || time < at.getTime()) return [];
    return [{
      id: row.id,
      company: row.company,
      role: row.role,
      stage: row.stage,
      scheduled_at: row.scheduled_at!,
      application_id: row.application_id,
      time,
      has_prep: !!row.has_prep,
      checklist: [
        { label: "Company research", done: research.has(companyKey(row.company)) },
        { label: "Interview prep pack", done: !!row.has_prep },
        { label: "Tailored resume to review", done: !!row.resume_ready },
      ],
    }];
  }).sort((a, b) => a.time - b.time);
}
