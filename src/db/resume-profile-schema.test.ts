import { expect, test } from "vitest";
import { databaseDouble } from "../test/doubles.ts";
import { allowResumeSource, RESUME_PROFILE_SCHEMA_SQL } from "./resume-profile-schema.ts";

test("new profiles accept a converted resume as their source", () => {
  expect(RESUME_PROFILE_SCHEMA_SQL).toContain("CHECK (source_kind IN ('data', 'linkedin', 'resume'))");
});

test("rebuilds only a profile table created before the resume source, keeping every column", () => {
  const d = databaseDouble();
  d.statement.get.mockReturnValueOnce(undefined).mockReturnValueOnce({ sql: "CREATE TABLE profile_identity (source_kind TEXT CHECK (source_kind IN ('data', 'linkedin', 'resume')))" });
  allowResumeSource(d.asDatabase);
  allowResumeSource(d.asDatabase);
  expect(d.exec).not.toHaveBeenCalled();
  d.statement.get.mockReturnValueOnce({ sql: "CREATE TABLE profile_identity (source_kind TEXT CHECK (source_kind IN ('data', 'linkedin')))" });
  allowResumeSource(d.asDatabase);
  const [rename, create, copy] = d.exec.mock.calls.map(([sql]) => sql as string);
  expect(rename).toBe("ALTER TABLE profile_identity RENAME TO profile_identity_v25");
  expect(create).toContain("CREATE TABLE IF NOT EXISTS profile_identity (");
  expect(create).toContain("'resume'");
  expect(copy).toBe("INSERT INTO profile_identity (id, name, headline, location, location_link, summary, website, email, phone, social_json, languages_json, source_kind, source_file, imported_at, updated_at) SELECT id, name, headline, location, location_link, summary, website, email, phone, social_json, languages_json, source_kind, source_file, imported_at, updated_at FROM profile_identity_v25; DROP TABLE profile_identity_v25;");
});
