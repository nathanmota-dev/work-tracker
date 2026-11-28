import { canonicalSkill } from "../ats/vocabulary.ts";
import { resumeSkills, skillsShapeError } from "./resume-skills.ts";

export class PreparationError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/**
 * A resume data file with its texts as written, its skills in the current
 * `skills: [{ name, group }]` shape: the old `skillGroups` and flat `skills`
 * list are converted. Throws a {@link PreparationError} for a malformed file.
 */
export function readResumeData(text: string, extension: string): Record<string, unknown> {
  if (extension !== ".json") throw new PreparationError("Choose a .json resume data file.");
  let value: unknown;
  try { value = JSON.parse(text); }
  catch (error) { throw new PreparationError(`Invalid resume data: ${(error as Error).message}`); }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new PreparationError("Resume data must be an object.");
  const result = value as Record<string, unknown>;
  for (const key of ["education", "work", "projects", "techStack"]) {
    if (result[key] !== undefined && !Array.isArray(result[key])) throw new PreparationError(`${key} must be an array.`);
  }
  const shape = skillsShapeError(result);
  if (shape) throw new PreparationError(shape);
  const { skillGroups: _groups, ...rest } = result;
  return result.skills === undefined && _groups === undefined ? rest : { ...rest, skills: resumeSkills(result) };
}

const LIBRARIES = /^(shadcn[./]ui|nextauth|three\.js|react-icons|@next\/mdx|styled-components|remixicon|swiperjs|scrollreveal|next-intl|framer(?: motion)?)$/i;
const technologies = (names: string[]) => [...new Set(names.map(canonicalSkill).filter(item => item && !LIBRARIES.test(item)))];

/**
 * The resume data agents and the ATS read: skill and stack names in their
 * canonical spelling, without UI libraries, each skill once.
 */
export function normalizeResumeData(data: Record<string, unknown>): Record<string, unknown> {
  const result = structuredClone(data);
  function normalize(obj: unknown): void {
    if (!obj || typeof obj !== "object") return;
    for (const [key, entry] of Object.entries(obj)) {
      if (key === "techStack" && Array.isArray(entry)) {
        if (!entry.every(item => typeof item === "string")) throw new PreparationError(`${key} must contain technology names.`);
        (obj as Record<string, unknown>)[key] = technologies(entry);
      } else if (Array.isArray(entry)) entry.forEach(normalize);
      else if (entry && typeof entry === "object") normalize(entry);
    }
  }
  normalize(result);
  if (Array.isArray(result.skills)) {
    const seen = new Set<string>();
    result.skills = resumeSkills(result).flatMap(skill => {
      const [name] = technologies([skill.name]);
      if (!name || seen.has(name.toLowerCase())) return [];
      seen.add(name.toLowerCase());
      return [{ name, group: skill.group }];
    });
  }
  return result;
}

/** A resume data file as agents read it: {@link readResumeData}, then {@link normalizeResumeData}. */
export function parseResumeData(text: string, extension: string): Record<string, unknown> {
  return normalizeResumeData(readResumeData(text, extension));
}
