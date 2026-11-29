import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { paths } from "../paths.ts";
import { PreparationError, readResumeData } from "../preparation/resume-data.ts";
import { MAX_ASSETS, MAX_ASSET_BYTES, profileAssets } from "./assets.ts";
import { readBbox } from "./linkedin/bbox.ts";
import { isLinkedInExport } from "./linkedin/detect.ts";
import { profileSource, replaceProfile } from "./resume-store.ts";
import type { ProfileSourceChoice, StructuredSource, UploadResult } from "./types.ts";
export type { UploadResult } from "./types.ts";

const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const MAX_BASE64 = Math.ceil(MAX_ASSET_BYTES / 3) * 4;

/** Only the base name, without control characters, separators or a leading dot. */
export function safeName(name: unknown): string {
  // eslint-disable-next-line no-control-regex
  const value = basename(String(name ?? "").replaceAll("\\", "/")).replace(/[\u0000-\u001f\u007f/]/g, "").replace(/^\.+/, "").trim();
  if (!value || value.length > 200) throw new PreparationError("Choose a file with a valid name.");
  return value;
}
function decode(base64: unknown): Buffer {
  if (typeof base64 !== "string" || !base64) throw new PreparationError("The file is empty.");
  if (base64.length > MAX_BASE64) throw new PreparationError("Files must be 20 MB or smaller.");
  const bytes = Buffer.from(base64, "base64");
  if (!bytes.length) throw new PreparationError("The file is empty.");
  if (bytes.length > MAX_ASSET_BYTES) throw new PreparationError("Files must be 20 MB or smaller.");
  return bytes;
}
/** Write next to the target, so the folder never shows a partial file; `publish` renames it into place. */
async function staged<T>(dir: string, bytes: Buffer, use: (temporary: string, publish: (path: string) => void) => Promise<T>): Promise<T> {
  const temporary = join(dir, `.upload-${randomUUID()}.tmp`);
  try {
    writeFileSync(temporary, bytes, { mode: 0o600, flag: "wx" });
    return await use(temporary, path => renameSync(temporary, path));
  } finally { rmSync(temporary, { force: true }); }
}
/** A readable export of LinkedIn's "Save to PDF"; any other PDF is a resume an agent converts. */
async function isLinkedInPdf(path: string): Promise<boolean> {
  try { return isLinkedInExport(await readBbox(path)); }
  catch { return false; }
}
/** The app's profile folder, created on the first upload. */
function profileFolder(): string {
  mkdirSync(paths.profile, { recursive: true, mode: 0o700 });
  return paths.profile;
}

function freeName(dir: string, name: string): string {
  const extension = extname(name);
  const stem = name.slice(0, name.length - extension.length);
  for (let n = 1; ; n++) {
    const candidate = n === 1 ? name : `${stem} (${n})${extension}`;
    if (!existsSync(join(dir, candidate))) return candidate;
  }
}
/**
 * The profile has one source: a new data file or LinkedIn export replaces the
 * saved profile, with every edit made to it, and only after a confirmation (`replace`).
 */
function replaces(replace: boolean, file: string, kind: UploadResult["kind"]): { result: UploadResult | null; previous: StructuredSource | null } {
  const previous = profileSource();
  if (previous && !replace) return { result: { file, kind, status: "replace_required", replaces: previous.file }, previous };
  return { result: null, previous };
}
/** The PDF a new source replaces leaves the folder, so it does not stay as reference text. */
const remove = (dir: string, source: StructuredSource | null) => { if (source && source.kind !== "data") rmSync(join(dir, source.file), { force: true }); };
/**
 * `linkedin` is a LinkedIn export to import once extracted; `convert` is a
 * resume PDF the agent turns into the profile (`ResumeConversionService`).
 */
type Added = { result: UploadResult; linkedin: boolean; convert?: { file: string; bytes: Buffer } };
const RESUME_INSTEAD = "This PDF is a LinkedIn export, so it was imported directly, without the agent.";

async function addPdf(dir: string, name: string, bytes: Buffer, replace: boolean, choice: Exclude<ProfileSourceChoice, "data">): Promise<Added> {
  if (bytes.subarray(0, 5).toString("latin1") !== "%PDF-") throw new PreparationError(`${name} is not a PDF.`);
  const { assets } = profileAssets(dir);
  const same = assets.find(asset => asset.sha256 === sha256(bytes));
  if (same && (choice === "linkedin" || profileSource()?.file === same.file)) return { result: { file: same.file, kind: "pdf", status: "unchanged" }, linkedin: false };
  if (!same && assets.length >= MAX_ASSETS) throw new PreparationError(`The profile already has ${MAX_ASSETS} PDFs. Remove one from the profile folder first.`, 409);
  const file = same?.file ?? freeName(dir, name.replace(/\.pdf$/i, ".pdf"));
  return staged(dir, bytes, async (temporary, publish) => {
    const linkedin = await isLinkedInPdf(temporary);
    if (!linkedin && choice === "linkedin") throw new PreparationError(`${name} is not a LinkedIn "Save to PDF" export. Choose Resume PDF to import any other resume.`);
    const { result, previous } = replaces(replace, file, "pdf");
    if (result) return { result, linkedin: false };
    if (!linkedin) return { result: { file, kind: "pdf", status: "converting" }, linkedin: false, convert: { file, bytes } };
    publish(join(dir, file));
    if (previous?.file !== file) remove(dir, previous);
    return { result: { file, kind: "pdf", status: "added", ...(choice === "resume" && { warnings: [RESUME_INSTEAD] }) }, linkedin };
  });
}
/**
 * Save a profile an agent converted from a resume PDF: the PDF goes into the
 * profile folder (or keeps the name it already has there) and becomes the
 * profile's source, replacing the previous one. Returns its name.
 */
export async function saveConvertedResume(pdfPath: string, name: string, data: Record<string, unknown>): Promise<string> {
  const dir = profileFolder();
  const bytes = readFileSync(pdfPath);
  const same = profileAssets(dir).assets.find(asset => asset.sha256 === sha256(bytes));
  const file = same?.file ?? freeName(dir, name);
  if (!same) await staged(dir, bytes, async (_temporary, publish) => publish(join(dir, file)));
  const previous = profileSource();
  try { replaceProfile(data, { kind: "resume", file }); }
  catch (error) {
    if (!same) rmSync(join(dir, file), { force: true });
    throw error;
  }
  if (previous?.file !== file) remove(dir, previous);
  return file;
}
/** A resume data file is not kept: its profile is saved in the database. */
function addData(dir: string, name: string, bytes: Buffer, replace: boolean): Added {
  const data = readResumeData(bytes.toString("utf8"), ".json");
  const { result, previous } = replaces(replace, name, "data");
  if (result) return { result, linkedin: false };
  replaceProfile(data, { kind: "data", file: name });
  remove(dir, previous);
  return { result: { file: name, kind: "data", status: "added" }, linkedin: false };
}

const CHOICES: Record<ProfileSourceChoice, { pattern: RegExp; message: string }> = {
  linkedin: { pattern: /\.pdf$/i, message: "Choose your LinkedIn PDF (profile → More → Save to PDF)." },
  data: { pattern: /\.json$/i, message: "Choose a .json resume data file." },
  resume: { pattern: /\.pdf$/i, message: "Choose your resume as a PDF." },
};
/** The source the user chose; without one, a data file for .json and the LinkedIn export for a PDF. */
function sourceChoice(value: unknown, name: string): ProfileSourceChoice {
  const choice = value === undefined ? (/\.json$/i.test(name) ? "data" : "linkedin") : value;
  if (typeof choice !== "string" || !Object.hasOwn(CHOICES, choice)) throw new PreparationError("Choose LinkedIn PDF, resume data or resume PDF.");
  if (!CHOICES[choice as ProfileSourceChoice].pattern.test(name)) throw new PreparationError(CHOICES[choice as ProfileSourceChoice].message);
  return choice as ProfileSourceChoice;
}

/**
 * Import one uploaded file as the profile, from the source the user chose
 * (`source`): a resume data file is saved as the profile; a LinkedIn export is
 * copied into the profile folder and becomes the profile once extracted
 * (`linkedin`); any other resume PDF is returned as `convert` for the agent.
 * Each replaces the saved profile only after `replace` confirms it.
 */
export async function uploadProfileFile(body: Record<string, unknown>): Promise<{ dir: string } & Added> {
  const name = safeName(body.name);
  const choice = sourceChoice(body.source, name);
  const bytes = decode(body.base64);
  const dir = profileFolder();
  const replace = body.replace === true;
  return { dir, ...(choice === "data" ? addData(dir, name, bytes, replace) : await addPdf(dir, name, bytes, replace, choice)) };
}
