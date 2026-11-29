import { existsSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { normalizeResumeData, readResumeData } from "../preparation/resume-data.ts";
import { profileAssets } from "./assets.ts";
import { readProfileData, profileSource } from "./resume-store.ts";
import { cachedImports } from "./store.ts";
import type { ProfileAssetState, ProfileReference, ProfileSources, StructuredSource } from "./types.ts";

type Data = Record<string, unknown>;
/** The name of the resume data file an older version kept in the profile folder; it is moved into the database when the app starts. */
export const DATA_FILE = "resume-data.json";
/**
 * @property data The profile in the data file's shape, its skill and stack
 *   names normalized, with `profileSources.references` when the folder has
 *   resume PDFs; null before the first import.
 * @property raw The profile as saved: the base resume shows its texts unchanged.
 */
export interface ProfileEvidence { data: Data | null; raw: Data | null; source: StructuredSource | null; warnings: string[]; assets: ProfileAssetState[] }

export function isFolder(path: string): boolean {
  try { return isAbsolute(path) && existsSync(path) && statSync(path).isDirectory(); }
  catch { return false; }
}

/** The resume data file an older version kept in the folder: it is moved into the database unless it cannot be read. */
function folderData(dir: string, states: ProfileAssetState[], warnings: string[]): void {
  const path = join(dir, DATA_FILE);
  if (!existsSync(path)) return;
  try {
    readResumeData(readFileSync(path, "utf8"), ".json");
    warnings.push(`${DATA_FILE} in the profile folder is not your profile. Import it in Profile to use it.`);
  } catch (error) {
    const message = (error as Error).message;
    warnings.push(`${DATA_FILE}: ${message}`);
    states.push({ file: DATA_FILE, kind: "data", status: "failed", warnings: [message] });
  }
}

/**
 * The profile as the snapshot records it: the profile saved in the database,
 * imported from a resume data file, a LinkedIn export or a converted resume
 * PDF, plus the text of any other PDF an older version kept in the profile
 * folder as references. Synchronous: a PDF without
 * a valid import is left out with a warning instead of being read here.
 */
export function profileEvidence(dir: string): ProfileEvidence {
  const raw = readProfileData();
  const source = raw ? profileSource() : null;
  // A profile imported from a data file has no file in the folder: it is listed as the source.
  const states: ProfileAssetState[] = source?.kind === "data" ? [{ file: source.file, kind: "data", status: "imported", warnings: [] }] : [];
  const references: ProfileReference[] = [];
  const warnings: string[] = [];
  if (isFolder(dir)) {
    const { assets, warnings: folder } = profileAssets(dir);
    warnings.push(...folder);
    folderData(dir, states, warnings);
    const cached = cachedImports(assets.map(asset => asset.sha256));
    for (const asset of assets) {
      const item = cached.get(asset.sha256);
      if (!item) { warnings.push(`${asset.file} has not been imported yet.`); states.push({ file: asset.file, kind: null, status: "pending", warnings: [] }); continue; }
      // The PDF the profile was imported from is the profile itself, never reference text.
      const isSource = !!source && source.kind !== "data" && source.file === asset.file;
      // A converted resume is the profile even without a text layer: the agent read the PDF itself.
      const converted = isSource && source.kind === "resume";
      if (!converted) warnings.push(...item.warnings.map(warning => `${asset.file}: ${warning}`));
      states.push({ file: asset.file, kind: converted ? "resume" : item.kind, status: item.text || converted ? "imported" : "failed", warnings: converted ? [] : item.warnings });
      if (!item.text || isSource) continue;
      if (item.profile && source) warnings.push(`${asset.file} is a LinkedIn export, but ${source.file} is your profile; the export is used as reference text only.`);
      references.push({ file: asset.file, text: item.text });
    }
  }
  const profileSources: ProfileSources = { references };
  const normalized = raw ? normalizeResumeData(raw) : null;
  const data = references.length ? { ...normalized, profileSources } : normalized;
  return { data, raw, source, warnings, assets: states };
}
