import { beforeEach, expect, test, vi } from "vitest";
import * as fs from "node:fs";
import { profileAssets } from "./assets.ts";
import { isFolder, profileEvidence } from "./evidence.ts";
import { profileSource, readProfileData } from "./resume-store.ts";
import { cachedImports } from "./store.ts";
import type { LinkedInProfile, ProfileImport } from "./types.ts";

vi.mock("./assets.ts", () => ({ profileAssets: vi.fn() }));
vi.mock("./store.ts", () => ({ cachedImports: vi.fn() }));
vi.mock("./resume-store.ts", () => ({ readProfileData: vi.fn(), profileSource: vi.fn() }));

const exported = { name: "Alex Example", experience: [] } as unknown as LinkedInProfile;
const stored = (hash: string, fields: Partial<ProfileImport>): ProfileImport => ({ hash, kind: "reference", file: hash, parserVersion: 1, profile: null, text: "Resume", warnings: [], ...fields });
const SAVED = { name: "Dana Data", skills: [{ name: "ReactJs", group: "Front-End" }] };
let legacy: string | null;
beforeEach(() => {
  legacy = null;
  vi.mocked(readProfileData).mockReturnValue(SAVED);
  vi.mocked(profileSource).mockReturnValue({ kind: "linkedin", file: "export.pdf" });
  vi.mocked(fs.existsSync).mockImplementation(path => String(path).endsWith("resume-data.json") ? legacy !== null : true);
  vi.mocked(fs.readFileSync).mockImplementation(() => legacy ?? "");
  vi.spyOn(fs, "statSync").mockReturnValue({ isDirectory: () => true } as fs.Stats);
  vi.mocked(profileAssets).mockReturnValue({ assets: ["export.pdf", "second-export.pdf", "focus.pdf", "scan.pdf", "new.pdf"].map(file => ({ file, path: `/profile/${file}`, sha256: file })), warnings: ["big.pdf exceeds 20 MB and was skipped."] });
  vi.mocked(cachedImports).mockReturnValue(new Map([
    ["export.pdf", stored("export.pdf", { kind: "linkedin", profile: exported, text: "Alex", warnings: ["No summary."] })],
    ["second-export.pdf", stored("second-export.pdf", { kind: "linkedin", profile: exported, text: "Older export" })],
    ["focus.pdf", stored("focus.pdf", {})],
    ["scan.pdf", stored("scan.pdf", { text: "", warnings: ["The PDF has no extractable text."] })],
  ]));
});

test("only an absolute existing folder is a profile folder", () => {
  expect(isFolder("/profile")).toBe(true);
  expect(isFolder("relative")).toBe(false);
  vi.mocked(fs.existsSync).mockImplementation(() => { throw new Error("EACCES"); });
  expect(isFolder("/profile")).toBe(false);
});

test("the saved profile is the structured source and the folder's other PDFs are references", () => {
  const evidence = profileEvidence("/profile");
  expect(evidence.source).toEqual({ kind: "linkedin", file: "export.pdf" });
  expect(evidence.raw).toBe(SAVED);
  expect(evidence.data).toEqual({ name: "Dana Data", skills: [{ name: "React", group: "Front-End" }], profileSources: { references: [{ file: "second-export.pdf", text: "Older export" }, { file: "focus.pdf", text: "Resume" }] } });
  expect(evidence.assets).toEqual([
    { file: "export.pdf", kind: "linkedin", status: "imported", warnings: ["No summary."] },
    { file: "second-export.pdf", kind: "linkedin", status: "imported", warnings: [] },
    { file: "focus.pdf", kind: "reference", status: "imported", warnings: [] },
    { file: "scan.pdf", kind: "reference", status: "failed", warnings: ["The PDF has no extractable text."] },
    { file: "new.pdf", kind: null, status: "pending", warnings: [] },
  ]);
  expect(evidence.warnings).toEqual(["big.pdf exceeds 20 MB and was skipped.", "export.pdf: No summary.", "second-export.pdf is a LinkedIn export, but export.pdf is your profile; the export is used as reference text only.", "scan.pdf: The PDF has no extractable text.", "new.pdf has not been imported yet."]);
});

test("a profile imported from resume data lists that file, and every export in the folder is reference text", () => {
  vi.mocked(profileSource).mockReturnValue({ kind: "data", file: "mine.json" });
  const evidence = profileEvidence("/profile");
  expect(evidence.assets[0]).toEqual({ file: "mine.json", kind: "data", status: "imported", warnings: [] });
  expect((evidence.data!.profileSources as { references: { file: string }[] }).references.map(item => item.file)).toEqual(["export.pdf", "second-export.pdf", "focus.pdf"]);
});

test("a data file left in the folder is reported, and without a folder only the saved profile counts", () => {
  legacy = "{";
  const broken = profileEvidence("/profile");
  expect(broken.assets).toContainEqual(expect.objectContaining({ file: "resume-data.json", kind: "data", status: "failed" }));
  expect(broken.warnings[1]).toMatch(/^resume-data\.json: Invalid resume data/);
  legacy = "{}";
  expect(profileEvidence("/profile").warnings[1]).toBe("resume-data.json in the profile folder is not your profile. Import it in Profile to use it.");
  vi.mocked(fs.existsSync).mockReturnValue(false);
  expect(profileEvidence("/missing")).toEqual({ data: { name: "Dana Data", skills: [{ name: "React", group: "Front-End" }] }, raw: SAVED, source: { kind: "linkedin", file: "export.pdf" }, warnings: [], assets: [] });
  vi.mocked(readProfileData).mockReturnValue(null);
  expect(profileEvidence("/missing")).toEqual({ data: null, raw: null, source: null, warnings: [], assets: [] });
});

test("without a saved profile the PDFs are references and no export is called a duplicate", () => {
  vi.mocked(readProfileData).mockReturnValue(null);
  const evidence = profileEvidence("/profile");
  expect(evidence.source).toBeNull();
  expect(evidence.data).toEqual({ profileSources: { references: [{ file: "export.pdf", text: "Alex" }, { file: "second-export.pdf", text: "Older export" }, { file: "focus.pdf", text: "Resume" }] } });
  expect(evidence.warnings.some(warning => warning.includes("is your profile"))).toBe(false);
});

test("a converted resume is the profile, even without a text layer, and never reference text", () => {
  vi.mocked(profileSource).mockReturnValue({ kind: "resume", file: "scan.pdf" });
  const evidence = profileEvidence("/profile");
  expect(evidence.assets.find(asset => asset.file === "scan.pdf")).toEqual({ file: "scan.pdf", kind: "resume", status: "imported", warnings: [] });
  expect(evidence.warnings).not.toContain("scan.pdf: The PDF has no extractable text.");
  vi.mocked(profileSource).mockReturnValue({ kind: "resume", file: "focus.pdf" });
  expect((profileEvidence("/profile").data!.profileSources as { references: { file: string }[] }).references.map(item => item.file)).toEqual(["export.pdf", "second-export.pdf"]);
});
