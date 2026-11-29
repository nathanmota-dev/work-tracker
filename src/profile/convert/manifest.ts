import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { paths } from "../../paths.ts";
import { readResumeData } from "../../preparation/resume-data.ts";

/**
 * What the `resume-import` skill reads. In `text` mode the agent structures the
 * text extracted from the PDF (`textPath`); in `pdf` mode, the fallback, it
 * reads the PDF itself (`pdfPath`). Either way it writes only `resultPath`.
 */
export interface ConversionManifest {
  mode: "text" | "pdf";
  file: string;
  textPath?: string;
  pdfPath: string;
  resultPath: string;
}

/** The working folder of one conversion, with the uploaded PDF as `resume.pdf`. */
export function conversionFolder(id: string, pdf: Buffer): { root: string; pdfPath: string } {
  const root = join(paths.profileImports, id);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const pdfPath = join(root, "resume.pdf");
  writeFileSync(pdfPath, pdf, { mode: 0o600 });
  return { root, pdfPath };
}
export function removeConversionFolder(root: string): void { rmSync(root, { recursive: true, force: true }); }

/** Write the manifest of one attempt; a result left by an earlier attempt is removed first. */
export function writeManifest(root: string, manifest: Omit<ConversionManifest, "resultPath">): string {
  const resultPath = join(root, "result.json");
  rmSync(resultPath, { force: true });
  const manifestPath = join(root, `manifest-${manifest.mode}.json`);
  writeFileSync(manifestPath, JSON.stringify({ ...manifest, resultPath }, null, 2), { mode: 0o600 });
  return manifestPath;
}

/** The resume data the agent wrote, as {@link readResumeData} reads it; throws when it is missing or malformed. */
export function readResult(root: string): Record<string, unknown> {
  const path = join(root, "result.json");
  if (!existsSync(path)) throw new Error("The agent did not write the profile.");
  const text = readFileSync(path, "utf8").trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/, "$1");
  return readResumeData(text, ".json");
}
