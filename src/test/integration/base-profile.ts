import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A synthetic profile imported as a resume data file, as Profile → Import
 * resume saves it: the base resume is generated from it, with `summary` as its
 * only paragraph unless a test adds more. It replaces the saved profile; the
 * modules are the current workspace's, imported after its home is set.
 */
export async function writeProfile(home: string, fields: Record<string, unknown> = {}): Promise<void> {
  mkdirSync(join(home, "profile"), { recursive: true });
  const { readResumeData } = await import("../../preparation/resume-data.ts");
  const { replaceProfile } = await import("../../profile/resume-store.ts");
  replaceProfile(readResumeData(JSON.stringify({ name: "Jordan Sample", summary: "Generic project with React and Node.js.", ...fields }), ".json"), { kind: "data", file: "resume-data.json" });
}
/** The generated LaTeX of the workspace's base resume. */
export const baseResumeFile = (home: string) => join(home, "resume", "resume.tex");
/** A fake agent's tailoring: the run's copy of the base resume with `from` replaced. */
export function tailorCopy(manifest: { project: string; mainFile: string }, from: string, to: string): void {
  const path = join(manifest.project, manifest.mainFile);
  writeFileSync(path, readFileSync(path, "utf8").replace(from, to));
}
