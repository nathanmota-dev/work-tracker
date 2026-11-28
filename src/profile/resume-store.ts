import { db, now } from "../db/index.ts";
import { resumeSkills, type ResumeSkill } from "../preparation/resume-skills.ts";
import type { StructuredSource } from "./types.ts";

type Data = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const strings = (value: unknown) => (Array.isArray(value) ? value.map(text).filter(Boolean) : []);
const objects = (value: unknown): Data[] => (Array.isArray(value) ? value.filter((item): item is Data => !!item && typeof item === "object" && !Array.isArray(item)) : []);
const list = (value: string) => JSON.parse(value) as string[];
const flag = (item: Data) => (item.hidden === true ? 1 : 0);

/** A role of the profile as stored: dates as written, `highlights` and `techStack` as lists. */
export interface WorkRecord { id?: number; company: string; title: string; location: string; link: string; start: string; end: string; highlights: string[]; techStack: string[]; hidden: boolean }
export interface EducationRecord { id?: number; school: string; degree: string; location: string; start: string; end: string; hidden: boolean }
export interface ProjectRecord { id?: number; name: string; description: string; date: string; highlights: string[]; techStack: string[]; githubUrl: string; deployUrl: string; hidden: boolean }

/** The resume data keys of a role, course or project; old keys such as `position` and `startDate` are read too. */
export const workRecord = (item: Data): WorkRecord => ({
  company: text(item.company) || text(item.name), title: text(item.title) || text(item.position), location: text(item.location), link: text(item.link) || text(item.url),
  start: text(item.start ?? item.startDate), end: text(item.end ?? item.endDate),
  highlights: strings(item.highlights).length ? strings(item.highlights) : strings([item.description ?? item.summary]), techStack: strings(item.techStack), hidden: flag(item) === 1,
});
export const educationRecord = (item: Data): EducationRecord => ({
  school: text(item.school) || text(item.institution), degree: text(item.degree) || [text(item.studyType), text(item.area)].filter(Boolean).join(" · "),
  location: text(item.location), start: text(item.start ?? item.startDate), end: text(item.end ?? item.endDate), hidden: flag(item) === 1,
});
export const projectRecord = (item: Data): ProjectRecord => ({
  name: text(item.name), description: text(item.description), date: text(item.date), highlights: strings(item.highlights), techStack: strings(item.techStack),
  githubUrl: text(item.githubUrl), deployUrl: text(item.deployUrl), hidden: flag(item) === 1,
});

const json = (value: unknown) => JSON.stringify(value);
/** Insert each section's rows in order; the tables must be empty or the ids already removed. */
export function insertWork(rows: WorkRecord[]): void {
  const insert = db().query(`INSERT INTO profile_work (id, sort_order, company, title, location, link, start_date, end_date, highlights_json, tech_stack_json, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  rows.forEach((row, index) => insert.run(row.id ?? null, index, row.company, row.title, row.location, row.link, row.start, row.end, json(row.highlights), json(row.techStack), Number(row.hidden)));
}
export function insertEducation(rows: EducationRecord[]): void {
  const insert = db().query(`INSERT INTO profile_education (id, sort_order, school, degree, location, start_date, end_date, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  rows.forEach((row, index) => insert.run(row.id ?? null, index, row.school, row.degree, row.location, row.start, row.end, Number(row.hidden)));
}
export function insertProjects(rows: ProjectRecord[]): void {
  const insert = db().query(`INSERT INTO profile_projects (id, sort_order, name, description, date, highlights_json, tech_stack_json, github_url, deploy_url, hidden) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  rows.forEach((row, index) => insert.run(row.id ?? null, index, row.name, row.description, row.date, json(row.highlights), json(row.techStack), row.githubUrl, row.deployUrl, Number(row.hidden)));
}
/** Replace every skill: groups in the order their first skill appears, each skill once. */
export function writeSkills(skills: ResumeSkill[]): void {
  db().exec("DELETE FROM profile_skills; DELETE FROM profile_skill_groups;");
  const group = db().query("INSERT INTO profile_skill_groups (sort_order, name) VALUES (?, ?) RETURNING id");
  const skill = db().query("INSERT INTO profile_skills (group_id, sort_order, name) VALUES (?, ?, ?)");
  const ids = new Map<string, number>();
  resumeSkills({ skills }).forEach((item, index) => {
    const key = item.group.toLowerCase();
    if (!ids.has(key)) ids.set(key, (group.get(ids.size, item.group) as { id: number }).id);
    skill.run(ids.get(key)!, index, item.name);
  });
}
export function writeCertifications(names: string[]): void {
  db().exec("DELETE FROM profile_certifications;");
  const insert = db().query("INSERT INTO profile_certifications (sort_order, name) VALUES (?, ?)");
  [...new Set(strings(names))].forEach((name, index) => insert.run(index, name));
}

/** Each language as written: a name, or `{ name, level }`. */
type Language = string | { name: string; level: string };
const language = (item: unknown): Language[] => {
  if (typeof item === "string") return item.trim() ? [item.trim()] : [];
  const name = text((item as Data | null)?.name);
  return name ? [{ name, level: text((item as Data).level) }] : [];
};
const languages = (value: unknown): Language[] => (Array.isArray(value) ? value.flatMap(language) : []);
const social = (value: unknown) => objects(value).flatMap(link => (text(link.url) ? [{ name: text(link.name), url: text(link.url) }] : []));

/**
 * Replace the whole profile with an imported one, in one transaction: `data`
 * is a resume data file as read (`readResumeData`) or a LinkedIn export in
 * that shape. Every edit made in Profile is replaced.
 */
export function replaceProfile(data: Data, source: StructuredSource): void {
  const d = db();
  d.transaction(() => {
    d.exec("DELETE FROM profile_work; DELETE FROM profile_education; DELETE FROM profile_projects;");
    const contact = (data.contact && typeof data.contact === "object" ? data.contact : {}) as Data;
    const at = now();
    d.query(`INSERT INTO profile_identity (id, name, headline, location, location_link, summary, website, email, phone, social_json, languages_json, source_kind, source_file, imported_at, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, headline = excluded.headline, location = excluded.location, location_link = excluded.location_link, summary = excluded.summary,
        website = excluded.website, email = excluded.email, phone = excluded.phone, social_json = excluded.social_json, languages_json = excluded.languages_json,
        source_kind = excluded.source_kind, source_file = excluded.source_file, imported_at = excluded.imported_at, updated_at = excluded.updated_at`)
      .run(text(data.name), text(data.headline), text(data.location), text(data.locationLink), text(data.summary) || text(data.about), text(data.personalWebsiteUrl),
        text(contact.email), text(contact.tel) || text(contact.phone), json(social(contact.social)), json(languages(data.languages)), source.kind, source.file, at, at);
    insertWork(objects(data.work).map(workRecord));
    insertEducation(objects(data.education).map(educationRecord));
    insertProjects(objects(data.projects).map(projectRecord));
    writeSkills(resumeSkills(data));
    writeCertifications(strings(data.certifications));
  })();
}

type IdentityRow = { name: string; headline: string; location: string; location_link: string; summary: string; website: string; email: string; phone: string; social_json: string; languages_json: string; source_kind: StructuredSource["kind"]; source_file: string };
type DatedRow = { id: number; location: string; start_date: string; end_date: string; hidden: number };
type WorkRow = DatedRow & { company: string; title: string; link: string; highlights_json: string; tech_stack_json: string };
type EducationRow = DatedRow & { school: string; degree: string };
type ProjectRow = { id: number; name: string; description: string; date: string; highlights_json: string; tech_stack_json: string; github_url: string; deploy_url: string; hidden: number };

const identity = () => db().query("SELECT * FROM profile_identity WHERE id = 1").get() as IdentityRow | undefined;
/** True once a resume data file or LinkedIn export has been imported. */
export function hasProfile(): boolean { return !!identity(); }
/** The file the profile was imported from, or null before the first import. */
export function profileSource(): StructuredSource | null {
  const row = identity();
  return row ? { kind: row.source_kind, file: row.source_file } : null;
}
/** Mark the profile as changed by an edit in Profile. */
export function touchProfile(): void { db().query("UPDATE profile_identity SET updated_at = ? WHERE id = 1").run(now()); }

/** Drop the fields an entry leaves empty, so the data reads like a hand-written file. */
function compact(entry: Data): Data {
  return Object.fromEntries(Object.entries(entry).filter(([, value]) => value !== "" && value !== false && value !== undefined && !(Array.isArray(value) && !value.length)));
}
const rows = <T>(table: string) => db().query(`SELECT * FROM ${table} ORDER BY sort_order, id`).all() as T[];

/**
 * The profile in the resume data file's shape, with its texts as saved and
 * its skills as `{ name, group }`; null before the first import. `ids` adds
 * each role's, course's and project's id, for editing.
 */
export function readProfileData(options: { ids?: boolean } = {}): Data | null {
  const person = identity();
  if (!person) return null;
  const id = (row: { id: number }) => (options.ids ? { id: row.id } : {});
  const skills = (db().query("SELECT s.name, g.name AS grp FROM profile_skills s JOIN profile_skill_groups g ON g.id = s.group_id ORDER BY g.sort_order, g.id, s.sort_order, s.id").all() as { name: string; grp: string }[])
    .map(row => ({ name: row.name, group: row.grp }));
  return compact({
    name: person.name, headline: person.headline, location: person.location, locationLink: person.location_link, summary: person.summary, personalWebsiteUrl: person.website,
    contact: compact({ email: person.email, tel: person.phone, social: JSON.parse(person.social_json) }), languages: JSON.parse(person.languages_json), skills,
    work: rows<WorkRow>("profile_work").map(row => compact({ ...id(row), company: row.company, title: row.title, location: row.location, link: row.link, start: row.start_date, end: row.end_date, techStack: list(row.tech_stack_json), highlights: list(row.highlights_json), hidden: row.hidden === 1 })),
    education: rows<EducationRow>("profile_education").map(row => compact({ ...id(row), school: row.school, degree: row.degree, location: row.location, start: row.start_date, end: row.end_date, hidden: row.hidden === 1 })),
    projects: rows<ProjectRow>("profile_projects").map(row => compact({ ...id(row), name: row.name, description: row.description, date: row.date, techStack: list(row.tech_stack_json), highlights: list(row.highlights_json), githubUrl: row.github_url, deployUrl: row.deploy_url, hidden: row.hidden === 1 })),
    certifications: (rows<{ name: string }>("profile_certifications")).map(row => row.name),
  });
}
