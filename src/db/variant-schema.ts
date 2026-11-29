/**
 * Resume variants (schema v20): resumes generated once per role and stack, or
 * imported as ready PDFs, and reused across applications. A document version
 * made from a variant records it in `document_versions.variant_id`. Kept apart
 * so `schema.ts` stays within the file-size limit; see src/variants/.
 *
 * `deleted_saved_resumes` (schema v26): approved tailored versions whose saved
 * resume the candidate deleted, so starting the app does not save them again.
 */
export const VARIANT_SCHEMA_SQL = /* sql */ `
CREATE TABLE IF NOT EXISTS resume_variants (
  id              TEXT PRIMARY KEY,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  role            TEXT NOT NULL CHECK (role IN ('frontend', 'backend', 'fullstack', 'other')),
  stacks_json     TEXT NOT NULL DEFAULT '[]',
  focus           TEXT CHECK (focus IS NULL OR length(focus) <= 1000),
  language        TEXT NOT NULL DEFAULT 'auto' CHECK (language IN ('auto', 'pt', 'en')),
  origin          TEXT NOT NULL CHECK (origin IN ('generated', 'imported')),
  status          TEXT NOT NULL CHECK (status IN ('generating', 'ready', 'failed', 'cancelled', 'interrupted', 'waiting_for_sign_in')),
  phase           TEXT,
  provider        TEXT,
  model           TEXT,
  error           TEXT,
  report          TEXT,
  source_version  TEXT,
  events_json     TEXT NOT NULL DEFAULT '[]',
  manifest_json   TEXT NOT NULL DEFAULT '{}',
  pdf_artifact_id TEXT REFERENCES pdf_artifacts(id),
  archived_at     TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_resume_variants_role ON resume_variants(archived_at, role);
CREATE TABLE IF NOT EXISTS deleted_saved_resumes (
  document_version_id TEXT PRIMARY KEY REFERENCES document_versions(id),
  deleted_at          TEXT NOT NULL
);
`;

/**
 * `document_versions.variant_id`: the saved resume a document version came from;
 * null for a tailored version. `resume_variants.job_id`, `application_id` and
 * `document_version_id` (schema v23): the application whose approved tailored
 * resume this saved resume was copied from; null for generated and imported ones.
 */
export const VARIANT_COLUMNS: Record<string, Record<string, string>> = {
  document_versions: { variant_id: "TEXT REFERENCES resume_variants(id)" },
  resume_variants: {
    job_id: "INTEGER REFERENCES jobs(id)",
    application_id: "INTEGER REFERENCES applications(id)",
    document_version_id: "TEXT REFERENCES document_versions(id)",
  },
};

/** One saved resume per application. Runs after the column migrations, since older workspaces gain the column there. */
export const VARIANT_INDEX_SQL = /* sql */ `
CREATE UNIQUE INDEX IF NOT EXISTS idx_resume_variants_application ON resume_variants(application_id) WHERE application_id IS NOT NULL;
`;
