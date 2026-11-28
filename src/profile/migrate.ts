import { existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { readResumeData } from "../preparation/resume-data.ts";
import { resumeSkills } from "../preparation/resume-skills.ts";
import { profileAssets } from "./assets.ts";
import { DATA_FILE, isFolder } from "./evidence.ts";
import { linkedinData } from "./linkedin-data.ts";
import { hasProfile, readProfileData, replaceProfile } from "./resume-store.ts";
import { cachedImports } from "./store.ts";
import type { StructuredSource } from "./types.ts";

type Data = Record<string, unknown>;
const count = (value: unknown) => (Array.isArray(value) ? value.filter(item => !!item && typeof item === "object").length : 0);
/** True when the saved profile has every role, course, project and skill of `data`. */
function complete(data: Data): boolean {
  const saved = readProfileData();
  return !!saved && (["work", "education", "projects"] as const).every(key => count(saved[key]) === count(data[key]))
    && count(saved.skills) === resumeSkills(data).length;
}

/**
 * Make the cached extraction of one LinkedIn export in the folder the profile,
 * replacing the current one. False when the file is not an extracted export.
 */
export function importLinkedInProfile(dir: string, file: string): boolean {
  const asset = profileAssets(dir).assets.find(item => item.file === file);
  const profile = asset && cachedImports([asset.sha256]).get(asset.sha256)?.profile;
  if (!profile) return false;
  replaceProfile(linkedinData(profile), { kind: "linkedin", file });
  return true;
}

/**
 * Without a saved profile, take it from the profile folder: the resume data
 * file an older version kept there, or else the first LinkedIn export already
 * extracted. The data file is removed only once the database holds all of
 * it; a file that cannot be read stays where it is and shows as a warning.
 * Returns the source it imported, or null.
 */
export function adoptFolderProfile(dir: string): StructuredSource | null {
  if (hasProfile() || !isFolder(dir)) return null;
  const path = join(dir, DATA_FILE);
  if (existsSync(path)) {
    let data: Data;
    try { data = readResumeData(readFileSync(path, "utf8"), ".json"); }
    catch { return null; }
    const source: StructuredSource = { kind: "data", file: DATA_FILE };
    replaceProfile(data, source);
    if (complete(data)) rmSync(path, { force: true });
    return source;
  }
  const { assets } = profileAssets(dir);
  const cached = cachedImports(assets.map(asset => asset.sha256));
  const exported = assets.find(asset => cached.get(asset.sha256)?.profile);
  return exported && importLinkedInProfile(dir, exported.file) ? { kind: "linkedin", file: exported.file } : null;
}
