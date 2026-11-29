import type { Database } from "./sqlite.ts";

/**
 * Profile resume (schema v25): the candidate's profile as the app keeps it,
 * imported from a resume data file, a LinkedIn export or any resume PDF an
 * agent converted (`resume`, schema v27), and edited in Profile.
 * The base resume and tailoring read it from here; the imported file is only
 * the format it came in. `profile_identity` has one row while a profile
 * exists. Lists inside an entry (highlights, stack) are JSON arrays of text.
 * Kept apart so `schema.ts` stays within the file-size limit; see src/profile/.
 */
const PROFILE_IDENTITY_SQL = /* sql */ `
CREATE TABLE IF NOT EXISTS profile_identity (
  id             INTEGER PRIMARY KEY CHECK (id = 1),
  name           TEXT NOT NULL DEFAULT '',
  headline       TEXT NOT NULL DEFAULT '',
  location       TEXT NOT NULL DEFAULT '',
  location_link  TEXT NOT NULL DEFAULT '',
  summary        TEXT NOT NULL DEFAULT '',
  website        TEXT NOT NULL DEFAULT '',
  email          TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL DEFAULT '',
  social_json    TEXT NOT NULL DEFAULT '[]',
  languages_json TEXT NOT NULL DEFAULT '[]',
  source_kind    TEXT NOT NULL CHECK (source_kind IN ('data', 'linkedin', 'resume')),
  source_file    TEXT NOT NULL,
  imported_at    TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
`;

export const RESUME_PROFILE_SCHEMA_SQL = /* sql */ `
${PROFILE_IDENTITY_SQL}CREATE TABLE IF NOT EXISTS profile_work (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sort_order      INTEGER NOT NULL,
  company         TEXT NOT NULL DEFAULT '',
  title           TEXT NOT NULL DEFAULT '',
  location        TEXT NOT NULL DEFAULT '',
  link            TEXT NOT NULL DEFAULT '',
  start_date      TEXT NOT NULL DEFAULT '',
  end_date        TEXT NOT NULL DEFAULT '',
  highlights_json TEXT NOT NULL DEFAULT '[]',
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  hidden          INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);
CREATE TABLE IF NOT EXISTS profile_education (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sort_order INTEGER NOT NULL,
  school     TEXT NOT NULL DEFAULT '',
  degree     TEXT NOT NULL DEFAULT '',
  location   TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  end_date   TEXT NOT NULL DEFAULT '',
  hidden     INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);
CREATE TABLE IF NOT EXISTS profile_skill_groups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sort_order INTEGER NOT NULL,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) > 0)
);
CREATE TABLE IF NOT EXISTS profile_skills (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id   INTEGER NOT NULL REFERENCES profile_skill_groups(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(trim(name)) > 0)
);
CREATE INDEX IF NOT EXISTS idx_profile_skills_group ON profile_skills(group_id, sort_order);
CREATE TABLE IF NOT EXISTS profile_projects (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  sort_order      INTEGER NOT NULL,
  name            TEXT NOT NULL DEFAULT '',
  description     TEXT NOT NULL DEFAULT '',
  date            TEXT NOT NULL DEFAULT '',
  highlights_json TEXT NOT NULL DEFAULT '[]',
  tech_stack_json TEXT NOT NULL DEFAULT '[]',
  github_url      TEXT NOT NULL DEFAULT '',
  deploy_url      TEXT NOT NULL DEFAULT '',
  hidden          INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1))
);
CREATE TABLE IF NOT EXISTS profile_certifications (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  sort_order INTEGER NOT NULL,
  name       TEXT NOT NULL CHECK (length(trim(name)) > 0)
);
`;

const IDENTITY_COLUMNS = "id, name, headline, location, location_link, summary, website, email, phone, social_json, languages_json, source_kind, source_file, imported_at, updated_at";
/**
 * Schema v27: SQLite cannot widen a CHECK, so a `profile_identity` created
 * before `resume` was a source kind is rebuilt with every row kept as it was.
 */
export function allowResumeSource(d: Database): void {
  const table = d.query("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'profile_identity'").get() as { sql: string } | undefined;
  if (!table || table.sql.includes("'resume'")) return;
  d.exec("ALTER TABLE profile_identity RENAME TO profile_identity_v26");
  d.exec(PROFILE_IDENTITY_SQL);
  d.exec(`INSERT INTO profile_identity (${IDENTITY_COLUMNS}) SELECT ${IDENTITY_COLUMNS} FROM profile_identity_v26; DROP TABLE profile_identity_v26;`);
}
