import type { Database } from "../db/sqlite.ts";
import { trackedChanges } from "./archive.ts";
import type { ApplicationOrigin, JourneyActor } from "./journey.ts";
import { openApplication, resolveJob, startTracking, transition } from "./journey-store.ts";
import { application } from "./records.ts";
import { refreshReview } from "./review.ts";
import type { ApplicationFields, TrackedApplication } from "./types.ts";
import { fields, id, optionalText, type Body } from "./validation.ts";

const cardColumns = ["company_name", "external_url", "role_title", "role_type", "stack_json", "comp", "company_url", "notes", "deadline", "applied_at"] as const;
type CardRow = Record<(typeof cardColumns)[number], string | null>;

/**
 * Register an application sent outside the app. With `job_id`, the saved job's
 * existing application is reused (its stored card fields win), so changing
 * screens never creates a second application for the same job. Must run inside
 * the caller's transaction.
 */
export function register(
  d: Database,
  body: Body,
  by: { origin: ApplicationOrigin; actor: JourneyActor },
): { value: TrackedApplication; changed: string[] } {
  const data = fields(body, false) as ApplicationFields;
  const jobId = body.job_id == null ? null : resolveJob(d, { jobId: id(body.job_id) });
  const { record: opened, created } = openApplication(d, {
    jobId,
    origin: by.origin,
    idempotencyKey: optionalText(body.request_id),
  });
  if (!created && opened.tracking_status !== null) return { value: application(d, opened.id), changed: [] };
  const input: CardRow = { ...data, stack_json: JSON.stringify(data.stack) };
  const stored = d.query(`SELECT ${cardColumns.join(", ")} FROM applications WHERE id = ?`).get(opened.id) as CardRow;
  const values = cardColumns.map((column) => (created ? input[column] : stored[column] ?? input[column]));
  d.query(`UPDATE applications SET ${cardColumns.map((column) => `${column} = ?`).join(", ")} WHERE id = ?`).run(...values, opened.id);
  // Registering an application sent outside the app records its submission.
  transition(d, opened.id, "submit", by.actor, { at: data.applied_at });
  startTracking(d, opened.id);
  refreshReview(d, opened.id);
  return { value: application(d, opened.id), changed: [...trackedChanges] };
}
