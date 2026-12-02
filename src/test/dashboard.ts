import type { Database } from "../db/sqlite.ts";
import { insertApplication } from "./memory-db.ts";

/** Wednesday 2 December 2026 at local noon: the week starts on Monday 30 November. */
export const AT = new Date(2026, 11, 2, 12, 0);

/** ISO text of a local moment `days` days (and `hours` hours) before AT. */
export const ago = (days: number, hours = 0) => new Date(AT.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();

export function stage(d: Database, key: string) {
  return d.query("SELECT id, name, category FROM application_stages WHERE key = ?").get(key) as { id: number; name: string; category: string };
}

/** A submitted, active application sent `days` days ago, in the Applied stage unless overridden. */
export function sent(d: Database, company_name: string, days: number, fields: Record<string, string | number | null> = {}) {
  return insertApplication(d, {
    company_name, role_title: "Engineer", status: "submitted", submission_status: "submitted", submitted_at: ago(days),
    applied_at: ago(days), tracking_status: "active", current_stage_id: stage(d, "applied").id, ...fields,
  });
}

/** Record a move of an application into a board stage. */
export function move(d: Database, applicationId: number, key: string, occurred_at: string) {
  const { id, name, category } = stage(d, key);
  d.query(`INSERT INTO application_events (application_id, event_type, to_stage_id, stage_name, stage_category, occurred_at)
    VALUES (?, 'moved', ?, ?, ?, ?)`).run(applicationId, id, name, category, occurred_at);
  d.query("UPDATE applications SET current_stage_id = ? WHERE id = ?").run(id, applicationId);
}
