import { db } from "../db/index.ts";
import { PreparationError } from "../preparation/resume-data.ts";
import { profileDate } from "./dates.ts";
import {
  hasProfile, insertEducation, insertProjects, insertWork, touchProfile, writeCertifications, writeSkills,
  type EducationRecord, type ProjectRecord, type WorkRecord,
} from "./resume-store.ts";

/** The sections Profile edits, each saved as a whole list. */
export const RESUME_SECTIONS = ["experience", "education", "skills", "certifications", "projects"] as const;
export type ResumeSection = (typeof RESUME_SECTIONS)[number];

type Data = Record<string, unknown>;
const MAX_ITEMS = 200;
const fail = (message: string): never => { throw new PreparationError(message); };
const isObject = (value: unknown): value is Data => !!value && typeof value === "object" && !Array.isArray(value);
function text(value: unknown, label: string, max: number): string {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") fail(`${label} must be text.`);
  const trimmed = (value as string).trim();
  if (trimmed.length > max) fail(`${label} must be ${max} characters or fewer.`);
  return trimmed;
}
function texts(value: unknown, label: string, max: number, count = 50): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > count) fail(`${label} must be a list of up to ${count} items.`);
  return (value as unknown[]).map(item => text(item, label, max)).filter(Boolean);
}
function date(value: unknown, label: string): string {
  const written = text(value, label, 20);
  if (written && !profileDate(written)) fail(`${label} must be a date such as 2024-05 or Present.`);
  return written;
}
function link(value: unknown, label: string): string {
  const url = text(value, label, 500);
  if (url && !/^https?:\/\/\S+$/i.test(url)) fail(`${label} must start with http:// or https://.`);
  return url;
}
const id = (value: unknown) => (Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined);
function items(value: unknown): unknown[] {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) fail(`Send the section as a list of up to ${MAX_ITEMS} items.`);
  return value as unknown[];
}
function entries(value: unknown, label: string): Data[] {
  return items(value).map(item => (isObject(item) ? item : fail(`Each ${label} must be an object.`)));
}

/** A role from the editor: `organization` is the company and `bullets` its highlights. */
function role(item: Data): WorkRecord {
  const record = {
    id: id(item.id), company: text(item.organization, "Company", 200), title: text(item.title, "Title", 200), location: text(item.location, "Location", 200), link: "",
    start: date(item.start, "Start"), end: date(item.end, "End"), highlights: texts(item.bullets, "Each achievement", 2000), techStack: texts(item.skills, "Each stack item", 80), hidden: item.hidden === true,
  };
  if (!record.company && !record.title) fail("Each experience needs a title or a company.");
  return record;
}
function course(item: Data): EducationRecord {
  const record = { id: id(item.id), school: text(item.organization, "School", 200), degree: text(item.title, "Degree", 200), location: text(item.location, "Location", 200), start: date(item.start, "Start"), end: date(item.end, "End"), hidden: item.hidden === true };
  if (!record.school && !record.degree) fail("Each education entry needs a degree or a school.");
  return record;
}
function project(item: Data): ProjectRecord {
  const record = {
    id: id(item.id), name: text(item.name, "Project name", 200), description: text(item.description, "Description", 500), date: date(item.date, "Date"),
    highlights: texts(item.highlights, "Each highlight", 2000), techStack: texts(item.techStack, "Each stack item", 80),
    githubUrl: link(item.githubUrl, "GitHub link"), deployUrl: link(item.deployUrl, "Deploy link"), hidden: item.hidden === true,
  };
  if (!record.name) fail("Each project needs a name.");
  return record;
}
function skills(value: unknown) {
  const seen = new Set<string>();
  return entries(value, "skill").map(item => {
    const name = text(item.name, "Each skill", 80);
    const group = text(item.group, "Each group name", 80);
    if (!name) fail("Each skill needs a name.");
    if (!group) fail(`Choose a group for ${name}.`);
    if (seen.has(name.toLowerCase())) fail(`${name} is listed more than once.`);
    seen.add(name.toLowerCase());
    return { name, group };
  });
}

type Stored = { id: number; start_date?: string; end_date?: string; link?: string };
/**
 * Keep what the editor cannot change: a role's link, and a date the editor
 * showed in its normalized form (such as "08/2023" read as "2023-08").
 */
function keep<T extends { id?: number }>(table: string, rows: T[], merge: (row: T, stored: Stored) => T): T[] {
  const stored = new Map((db().query(`SELECT * FROM ${table}`).all() as Stored[]).map(row => [row.id, row]));
  // An id sent twice, or one no longer saved, is a new entry.
  return rows.map(row => {
    const old = row.id === undefined ? undefined : stored.get(row.id);
    if (!old) return { ...row, id: undefined };
    stored.delete(old.id);
    return merge(row, old);
  });
}
const written = (next: string, old = "") => (next && profileDate(next) === profileDate(old) ? old : next);
const dated = <T extends { start: string; end: string }>(row: T, old: Stored): T => ({ ...row, start: written(row.start, old.start_date), end: written(row.end, old.end_date) });

/**
 * Save one section of the profile as Profile edits it: the list replaces the
 * section, in its order. An entry with the `id` of a saved one updates it and
 * keeps that id; one without is added; a saved entry left out is removed.
 */
export function saveResumeSection(section: ResumeSection, value: unknown): void {
  if (!hasProfile()) throw new PreparationError("Import your resume data or LinkedIn PDF before editing your profile.", 409);
  const d = db();
  const save = {
    experience: () => { const rows = keep("profile_work", entries(value, "experience").map(role), (row, old) => ({ ...dated(row, old), link: old.link ?? "" })); d.exec("DELETE FROM profile_work"); insertWork(rows); },
    education: () => { const rows = keep("profile_education", entries(value, "education entry").map(course), dated); d.exec("DELETE FROM profile_education"); insertEducation(rows); },
    projects: () => { const rows = keep("profile_projects", entries(value, "project").map(project), row => row); d.exec("DELETE FROM profile_projects"); insertProjects(rows); },
    skills: () => writeSkills(skills(value)),
    certifications: () => writeCertifications(texts(items(value), "Each certification", 200, MAX_ITEMS)),
  }[section];
  d.transaction(() => { save(); touchProfile(); })();
}
