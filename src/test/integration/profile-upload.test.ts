import { afterAll, beforeAll, expect, test } from "vitest";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ProfileSourcesState, UploadResult } from "../../profile/types.ts";
import type { ResumeConversionService } from "../../profile/convert/service.ts";
import { writeTextPdf } from "../../../e2e/fixtures/pdf.ts";

// A user without a repository checkout or any configured source: everything happens in the UI.
const home = mkdtempSync(join(tmpdir(), "work tracker upload "));
const previous = { home: process.env.WORK_TRACKER_HOME, root: process.env.WORK_TRACKER_REPO_ROOT };
process.env.WORK_TRACKER_HOME = home;
process.env.WORK_TRACKER_REPO_ROOT = join(home, "no-repository");
const exportPdf = resolve("src/test/fixtures/profile/linkedin-export.pdf");
const profileDir = join(home, "profile");
let database: typeof import("../../db/index.ts");
let watch: typeof import("../../profile/watch.ts");
const events: unknown[] = [];

async function request(path: string, body?: unknown, conversions?: ResumeConversionService) {
  const { handleProfileSources } = await import("../../profile/http.ts");
  const req = new Request("http://local", body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  const response = await handleProfileSources(path, req, event => events.push(event), conversions);
  return { status: response.status, body: await response.json() as ProfileSourcesState & { upload: UploadResult; error?: string } };
}
const upload = (name: string, bytes: Buffer, replace?: boolean) => request("/api/profile-sources/upload", { name, base64: bytes.toString("base64"), ...(replace && { replace }) });
const files = (state: ProfileSourcesState) => state.assets.map(asset => [asset.file, asset.kind, asset.status]);

beforeAll(async () => {
  database = await import("../../db/index.ts");
  watch = await import("../../profile/watch.ts");
});
afterAll(() => {
  watch?.stopProfileWatch();
  database?.closeDb();
  rmSync(home, { recursive: true, force: true });
  for (const [key, value] of [["WORK_TRACKER_HOME", previous.home], ["WORK_TRACKER_REPO_ROOT", previous.root]] as const) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});

test("an upload creates the profile folder and makes the LinkedIn export the profile", async () => {
  const { status, body } = await upload("My LinkedIn.pdf", readFileSync(exportPdf));
  expect([status, body.upload]).toEqual([200, { file: "My LinkedIn.pdf", kind: "pdf", status: "added" }]);
  expect(body.profileDir).toBe(profileDir);
  expect(files(body)).toEqual([["My LinkedIn.pdf", "linkedin", "imported"]]);
  expect(body.source).toEqual({ kind: "linkedin", file: "My LinkedIn.pdf" });
  expect(body.resume.experience).toHaveLength(4);
  expect(readdirSync(profileDir)).toEqual(["My LinkedIn.pdf"]);
  // Nothing about the profile is saved in the configuration: the folder is always the app's own.
  expect(existsSync(join(home, "config.json")) ? JSON.parse(readFileSync(join(home, "config.json"), "utf8")).resumeSources : undefined).toBeUndefined();
  expect(events).toEqual([{ type: "changed", table: "profile_imports" }, { type: "changed", table: "applicant_answers" }, { type: "changed", table: "resume_sources" }]);
  // The export's contact details filled the empty answers.
  const { listAnswerVariants } = await import("../../answers/store.ts");
  expect(listAnswerVariants().find(row => row.key === "email")).toMatchObject({ value: "alex@example.com", autofill_source: "linkedin" });
  // Uploading the same export again changes nothing.
  expect((await upload("copy.pdf", readFileSync(exportPdf))).body.upload.status).toBe("unchanged");
});

test("resume data is validated and replaces the LinkedIn export, or other data, only when confirmed", async () => {
  const invalid = await upload("data.json", Buffer.from('{"work":{}}'));
  expect([invalid.status, invalid.body.error]).toEqual([400, "work must be an array."]);
  const first = Buffer.from(JSON.stringify({ work: [{ company: "Northwind Labs", start: "2022-11", end: "Present" }] }));
  expect((await upload("cv-data.json", first)).body.upload).toEqual({ file: "cv-data.json", kind: "data", status: "replace_required", replaces: "My LinkedIn.pdf" });
  const { readProfileData } = await import("../../profile/resume-store.ts");
  expect(readProfileData()).toMatchObject({ name: "Alex Example" });
  const added = await upload("cv-data.json", first, true);
  expect([added.body.upload.status, added.body.source]).toEqual(["added", { kind: "data", file: "cv-data.json" }]);
  // The replaced export leaves the folder and the data file is saved in the database, not copied.
  expect(readdirSync(profileDir)).toEqual([]);
  expect(readProfileData()).toEqual({ contact: {}, work: [{ company: "Northwind Labs", start: "2022-11", end: "Present" }] });
  const second = Buffer.from(JSON.stringify({ skills: ["Go"] }));
  expect((await upload("other.json", second)).body.upload).toEqual({ file: "other.json", kind: "data", status: "replace_required", replaces: "cv-data.json" });
  expect(readProfileData()).toMatchObject({ work: [{ company: "Northwind Labs" }] });
  const replaced = await upload("other.json", second, true);
  expect(replaced.body.upload.status).toBe("added");
  expect(readProfileData()).toEqual({ contact: {}, skills: [{ name: "Go", group: "Outros" }] });
  expect(files(replaced.body)[0]).toEqual(["other.json", "data", "imported"]);
});

test("a PDF placed in the folder by hand is imported without any request", async () => {
  watch.startProfileWatch(() => events.push("imported"));
  const { cachedImports } = await import("../../profile/store.ts");
  const { profileAssets } = await import("../../profile/assets.ts");
  const placed = join(profileDir, "placed-by-hand.pdf");
  // A different file: the export with trailing bytes, which PDF readers ignore.
  copyFileSync(exportPdf, placed);
  appendFileSync(placed, "\n%placed\n");
  const hash = profileAssets(profileDir).assets.find(asset => asset.file === "placed-by-hand.pdf")!.sha256;
  await expect.poll(() => cachedImports([hash]).size, { timeout: 15000, interval: 200 }).toBe(1);
  expect(events).toContain("imported");
  const state = (await request("/api/profile-sources")).body;
  expect(state.importing).toBe(false);
  expect(files(state)).toContainEqual(["placed-by-hand.pdf", "linkedin", "imported"]);
}, 30000);

// A resume of any layout, converted by a scripted agent that follows the resume-import skill.
const RESUME = ["Jordan Rivera", "Product Designer - Porto, Portugal - jordan@example.com", "Experience", "Contoso Studio - Senior Product Designer - 2020 - Present",
  "Designed the onboarding flow used by every new customer.", "Education", "University of Porto - BA in Communication Design - 2014 - 2018", "Skills: Figma, Prototyping"];
const CONVERTED = {
  name: "Jordan Rivera", headline: "Product Designer", location: "Porto, Portugal", contact: { email: "jordan@example.com" },
  work: [{ company: "Contoso Studio", title: "Senior Product Designer", start: "2020", end: "Present", highlights: ["Designed the onboarding flow used by every new customer."] }],
  education: [{ school: "University of Porto", degree: "BA in Communication Design", start: "2014", end: "2018" }],
  skills: [{ name: "Figma", group: "Skills" }, { name: "Prototyping", group: "Skills" }],
};
async function converter(answer: (manifest: { mode: string; textPath?: string; pdfPath: string }) => unknown) {
  const { ExecutionSlot } = await import("../../preparation/executor.ts");
  const { ResumeConversionService } = await import("../../profile/convert/service.ts");
  const runs: { skill: string; mode: string; text: string }[] = [];
  const acp = {
    cancel: () => {},
    run: async (_provider: string, skill: string, params: Record<string, string>) => {
      const manifest = JSON.parse(readFileSync(params.manifestPath!, "utf8")) as { mode: string; textPath?: string; pdfPath: string; resultPath: string };
      runs.push({ skill, mode: manifest.mode, text: manifest.textPath ? readFileSync(manifest.textPath, "utf8") : "" });
      writeFileSync(manifest.resultPath, JSON.stringify(answer(manifest)));
      return { status: "done" as const };
    },
  };
  return { runs, service: new ResumeConversionService(new ExecutionSlot(acp), event => events.push(event)) };
}
const resume = (name: string, service: ResumeConversionService, replace = false) =>
  request("/api/profile-sources/upload", { name, base64: readFileSync(join(home, name)).toString("base64"), source: "resume", provider: "opencode", ...(replace && { replace }) }, service);

test("any resume PDF becomes the profile through the agent, from its text, only after the replace is confirmed", async () => {
  writeTextPdf(join(home, "jordan.pdf"), RESUME);
  const { runs, service } = await converter(() => CONVERTED);
  expect((await resume("jordan.pdf", service)).body.upload).toEqual({ file: "jordan.pdf", kind: "pdf", status: "replace_required", replaces: "other.json" });
  expect(runs).toEqual([]);
  const started = await resume("jordan.pdf", service, true);
  expect(started.body).toMatchObject({ upload: { status: "converting" }, conversion: { file: "jordan.pdf" } });
  await expect.poll(() => service.state?.phase, { timeout: 15000, interval: 100 }).toBe("done");
  expect(runs).toEqual([{ skill: "resume-import", mode: "text", text: expect.stringContaining("Contoso Studio - Senior Product Designer") }]);
  const { readProfileData } = await import("../../profile/resume-store.ts");
  expect(readProfileData()).toMatchObject({ name: "Jordan Rivera", work: [{ company: "Contoso Studio", start: "2020", end: "Present" }], education: [{ school: "University of Porto" }] });
  const state = (await request("/api/profile-sources", undefined, service)).body;
  expect(state.source).toEqual({ kind: "resume", file: "jordan.pdf" });
  expect(files(state)).toContainEqual(["jordan.pdf", "resume", "imported"]);
  expect(state.conversion).toMatchObject({ phase: "done", warnings: [] });
  expect(readdirSync(join(home, "profile-imports"))).toEqual([]);
});

test("an invented answer falls back to the PDF, and a conversion that keeps failing leaves the profile as it was", async () => {
  writeTextPdf(join(home, "casey.pdf"), RESUME.map(line => line.replace("Jordan", "Casey")));
  const fallback = await converter(manifest => manifest.mode === "text" ? {
    ...CONVERTED, name: "Casey Rivera",
    work: ["Fabrikam", "Tailspin Toys", "Litware"].map(company => ({ company, title: "Design Director" })), skills: [...CONVERTED.skills, { name: "Sketch" }, { name: "Photoshop" }],
  } : { ...CONVERTED, name: "Casey Rivera" });
  await resume("casey.pdf", fallback.service, true);
  await expect.poll(() => fallback.service.state?.phase, { timeout: 15000, interval: 100 }).toBe("done");
  expect(fallback.runs.map(run => run.mode)).toEqual(["text", "pdf"]);
  expect(fallback.service.state?.warnings[0]).toMatch(/^Reading the text failed \(The agent wrote 5 of 15 values that are not in the resume, such as company "Fabrikam"/);
  const { readProfileData, profileSource } = await import("../../profile/resume-store.ts");
  expect([readProfileData()!.name, profileSource()]).toEqual(["Casey Rivera", { kind: "resume", file: "casey.pdf" }]);
  // The replaced resume left the folder.
  expect(readdirSync(profileDir)).not.toContain("jordan.pdf");
  writeTextPdf(join(home, "invented.pdf"), RESUME.map(line => line.replace("Jordan", "Robin")));
  const failing = await converter(() => ({ name: "Someone Else", work: [{ company: "Initech", title: "Engineer" }] }));
  await resume("invented.pdf", failing.service, true);
  await expect.poll(() => failing.service.state?.phase, { timeout: 15000, interval: 100 }).toBe("failed");
  expect(failing.service.state?.error).toContain("Reading the PDF directly also failed");
  expect([readProfileData()!.name, profileSource()]).toEqual(["Casey Rivera", { kind: "resume", file: "casey.pdf" }]);
  expect(readdirSync(profileDir)).not.toContain("invented.pdf");
});
