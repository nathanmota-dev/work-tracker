import { profileDate } from "../dates.ts";
import { objects, strings, text } from "../values.ts";

type Data = Record<string, unknown>;

/** Share of checked values an agent may leave ungrounded before its whole answer is rejected. */
export const MAX_DROPPED = 0.2;
/** Share of a sentence's words that must appear in the resume for it to count as copied. */
const PROSE_RATIO = 0.85;

/** The agent's profile has more values that are not in the resume than {@link MAX_DROPPED} allows. */
export class GroundingError extends Error {}

const fold = (value: string) => value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const squash = (value: string) => fold(value).replace(/[^\p{L}\p{N}]+/gu, "");
const words = (value: string) => fold(value).split(/[^\p{L}\p{N}]+/u).filter(word => word.length > 1);
const digits = (value: string) => value.replace(/\D+/g, "");
/** A URL as resumes usually print it: without the scheme or `www.`. */
const bare = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/+$/, "");

/**
 * Checks each value of an agent's profile against the resume text it came from.
 * Values are compared without case, accents, spaces or punctuation, so line
 * breaks and layout of the PDF text do not matter. Every value it rejects is
 * counted and named in `warnings`. Without a text (`null`, a scanned PDF)
 * every value is accepted and only dates are normalized.
 */
class Grounding {
  private readonly squashed: string;
  private readonly vocabulary: Set<string>;
  private readonly numbers: string;
  checked = 0;
  dropped: string[] = [];
  constructor(private readonly source: string | null) {
    this.squashed = squash(source ?? "");
    this.vocabulary = new Set(words(source ?? ""));
    this.numbers = digits(source ?? "");
  }
  private count(ok: boolean, label: string): boolean {
    if (this.source === null) return true;
    this.checked++;
    if (!ok) this.dropped.push(label);
    return ok;
  }
  /** A name, title or address written in the resume, whole. */
  exact(value: string, label: string): boolean {
    const key = squash(value);
    return !key || this.count(this.squashed.includes(key), `${label} "${value}"`);
  }
  /** A sentence copied from the resume: most of its words appear in it. */
  prose(value: string, label: string): boolean {
    const list = words(value);
    if (!list.length) return true;
    const found = list.filter(word => this.vocabulary.has(word)).length;
    return this.count(this.squashed.includes(squash(value)) || found / list.length >= PROSE_RATIO, `${label} "${value.slice(0, 80)}"`);
  }
  phone(value: string): boolean {
    const key = digits(value);
    return !key || this.count(this.numbers.includes(key.slice(-8)), `phone "${value}"`);
  }
  /** A date in the profile's format whose year is in the resume; "" when it is not. */
  date(value: unknown, label: string): string {
    const date = profileDate(value);
    if (!date || date === "Present") return date;
    return this.count(this.numbers.includes(date.slice(0, 4)), `${label} date "${date}"`) ? date : "";
  }
  texts(value: unknown, label: string, check: "exact" | "prose"): string[] {
    return strings(value).filter(item => this[check](item, label));
  }
}

function contact(value: unknown, g: Grounding): Data {
  const item = (value && typeof value === "object" ? value : {}) as Data;
  const email = text(item.email), phone = text(item.phone) || text(item.tel);
  const social = objects(item.social).flatMap(link => {
    const url = text(link.url);
    return url && g.exact(bare(url), "link") ? [{ name: text(link.name), url }] : [];
  });
  return { email: email && g.exact(email, "email") ? email : "", phone: phone && g.phone(phone) ? phone : "", social };
}
function work(value: unknown, g: Grounding): Data[] {
  return objects(value).flatMap(item => {
    const company = text(item.company), title = text(item.title);
    if (!g.exact(company, "company") || !g.exact(title, "title") || !(company || title)) return [];
    return [{
      company, title, location: g.exact(text(item.location), "location") ? text(item.location) : "",
      start: g.date(item.start, company || title), end: g.date(item.end, company || title),
      highlights: g.texts(item.highlights, "highlight", "prose"), techStack: g.texts(item.techStack, "technology", "exact"),
    }];
  });
}
function education(value: unknown, g: Grounding): Data[] {
  return objects(value).flatMap(item => {
    const school = text(item.school), degree = text(item.degree);
    if (!school || !g.exact(school, "school")) return [];
    return [{
      school, degree: g.prose(degree, "degree") ? degree : "", location: g.exact(text(item.location), "location") ? text(item.location) : "",
      start: g.date(item.start, school), end: g.date(item.end, school),
    }];
  });
}
function projects(value: unknown, g: Grounding): Data[] {
  return objects(value).flatMap(item => {
    const name = text(item.name);
    if (!name || !g.exact(name, "project")) return [];
    const url = (key: string) => (g.exact(bare(text(item[key])), "link") ? text(item[key]) : "");
    return [{
      name, description: g.prose(text(item.description), "description") ? text(item.description) : "", date: g.date(item.date, name),
      highlights: g.texts(item.highlights, "highlight", "prose"), techStack: g.texts(item.techStack, "technology", "exact"), githubUrl: url("githubUrl"), deployUrl: url("deployUrl"),
    }];
  });
}
/** Skill groups only organize the list, so only the skill names are checked. */
function skills(value: unknown, g: Grounding): Data[] {
  return objects(value).flatMap(item => (text(item.name) && g.exact(text(item.name), "skill") ? [{ name: text(item.name), group: text(item.group) }] : []));
}
function languages(value: unknown, g: Grounding): Data[] {
  return objects(value).flatMap(item => {
    const name = text(item.name), level = text(item.level);
    return name && g.exact(name, "language") ? [{ name, level: level && g.prose(level, "language level") ? level : "" }] : [];
  });
}
const field = (g: Grounding, value: unknown, label: string, check: "exact" | "prose") => (g[check](text(value), label) ? text(value) : "");

/**
 * The agent's profile with only what the resume text supports: entries whose
 * company, school or project name is not in the resume are dropped, and so is
 * any other value missing from it. `source` null (no text to compare) keeps
 * every value. Throws a {@link GroundingError} when more than
 * {@link MAX_DROPPED} of the values were dropped, or nothing is left.
 */
export function groundProfile(data: Data, source: string | null): { data: Data; warnings: string[] } {
  const g = new Grounding(source);
  const result: Data = {
    name: field(g, data.name, "name", "exact"), headline: field(g, data.headline, "headline", "prose"), location: field(g, data.location, "location", "exact"),
    summary: field(g, data.summary, "summary", "prose"), personalWebsiteUrl: g.exact(bare(text(data.personalWebsiteUrl)), "website") ? text(data.personalWebsiteUrl) : "",
    contact: contact(data.contact, g), languages: languages(data.languages, g),
    work: work(data.work, g), education: education(data.education, g), projects: projects(data.projects, g),
    skills: skills(data.skills, g), certifications: g.texts(data.certifications, "certification", "prose"),
  };
  if (g.checked && g.dropped.length / g.checked > MAX_DROPPED) throw new GroundingError(`The agent wrote ${g.dropped.length} of ${g.checked} values that are not in the resume, such as ${g.dropped.slice(0, 3).join("; ")}.`);
  if (!hasContent(result)) throw new GroundingError("The agent found no name, experience, education or project in the resume.");
  return { data: result, warnings: g.dropped.map(label => `Left out ${label}: it is not in the resume.`) };
}

/** True when a profile has a name and at least one role, course or project. */
export function hasContent(data: Data): boolean {
  return !!text(data.name) && ["work", "education", "projects"].some(key => objects(data[key]).length > 0);
}
