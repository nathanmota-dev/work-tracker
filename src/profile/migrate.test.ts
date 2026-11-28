import { beforeEach, expect, test, vi } from "vitest";
import * as fs from "node:fs";
import { db } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { profileAssets } from "./assets.ts";
import { adoptFolderProfile, importLinkedInProfile } from "./migrate.ts";
import { profileSource, readProfileData, replaceProfile } from "./resume-store.ts";
import { cachedImports } from "./store.ts";
import type { LinkedInProfile, ProfileImport } from "./types.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => "2026-11-28T12:00:00.000Z" }));
vi.mock("./assets.ts", () => ({ profileAssets: vi.fn() }));
vi.mock("./store.ts", () => ({ cachedImports: vi.fn() }));

const LEGACY = {
  name: "Ada Example",
  skillGroups: [{ name: "Front-End", items: ["React", "TypeScript"] }, { name: "Back-End", items: ["Node.js"] }],
  work: [{ company: "Northwind", title: "Developer", start: "2024-01", end: "Present", highlights: ["Built features."] }, { company: "Old Shop", hidden: true }],
  education: [{ school: "State University", degree: "BSc" }],
  projects: [{ name: "Tracker", highlights: ["Imports data."] }],
};
const exported = { name: "Alex Example", headline: "", location: "", summary: "", topSkills: ["Go"], languages: [], certifications: [], publications: [], warnings: [], education: [],
  contact: { email: "", phone: "", linkedin: "", github: "", website: "" }, experience: [{ company: "Contoso", title: "Engineer", start: "2020-01", end: "Present", location: "", bullets: [] }] } as LinkedInProfile;
const files = new Map<string, string>();
let d: Database;
beforeEach(async () => {
  d = await memoryDatabase();
  vi.mocked(db).mockReturnValue(d);
  files.clear();
  vi.mocked(fs.existsSync).mockImplementation(path => String(path) === "/profile" || files.has(String(path)));
  vi.spyOn(fs, "statSync").mockReturnValue({ isDirectory: () => true } as fs.Stats);
  vi.mocked(fs.readFileSync).mockImplementation(((path: string) => files.get(String(path))!) as unknown as typeof fs.readFileSync);
  vi.mocked(fs.rmSync).mockImplementation(path => { files.delete(String(path)); });
  vi.mocked(profileAssets).mockReturnValue({ assets: [{ file: "cv.pdf", path: "/profile/cv.pdf", sha256: "cv" }, { file: "export.pdf", path: "/profile/export.pdf", sha256: "export" }], warnings: [] });
  vi.mocked(cachedImports).mockReturnValue(new Map<string, ProfileImport>([
    ["cv", { hash: "cv", kind: "reference", file: "cv.pdf", parserVersion: 1, profile: null, text: "Resume", warnings: [] }],
    ["export", { hash: "export", kind: "linkedin", file: "export.pdf", parserVersion: 1, profile: exported, text: "Alex", warnings: [] }],
  ]));
});

test("an older version's resume data file moves into the database in the grouped format and is then removed", () => {
  files.set("/profile/resume-data.json", JSON.stringify(LEGACY));
  expect(adoptFolderProfile("/profile")).toEqual({ kind: "data", file: "resume-data.json" });
  expect(files.has("/profile/resume-data.json")).toBe(false);
  expect(profileSource()).toEqual({ kind: "data", file: "resume-data.json" });
  expect(readProfileData()).toMatchObject({
    name: "Ada Example",
    skills: [{ name: "React", group: "Front-End" }, { name: "TypeScript", group: "Front-End" }, { name: "Node.js", group: "Back-End" }],
    work: [{ company: "Northwind" }, { company: "Old Shop", hidden: true }], education: [{ school: "State University" }], projects: [{ name: "Tracker" }],
  });
  // With a saved profile, nothing in the folder replaces it.
  files.set("/profile/resume-data.json", JSON.stringify({ name: "Someone Else" }));
  expect(adoptFolderProfile("/profile")).toBeNull();
  expect(readProfileData()).toMatchObject({ name: "Ada Example" });
});

test("a data file that cannot be read stays in the folder and nothing is imported", () => {
  files.set("/profile/resume-data.json", "{");
  expect(adoptFolderProfile("/profile")).toBeNull();
  expect(files.has("/profile/resume-data.json")).toBe(true);
  expect(readProfileData()).toBeNull();
});

test("without a data file the first extracted LinkedIn export becomes the profile and stays in the folder", () => {
  expect(adoptFolderProfile("/profile")).toEqual({ kind: "linkedin", file: "export.pdf" });
  expect(readProfileData()).toMatchObject({ name: "Alex Example", skills: [{ name: "Go", group: "Outros" }], work: [{ company: "Contoso" }] });
  vi.mocked(fs.existsSync).mockReturnValue(false);
  d.exec("DELETE FROM profile_identity");
  expect(adoptFolderProfile("/missing")).toBeNull();
});

test("an uploaded export replaces the saved profile; a reference PDF or an unknown file does not", () => {
  replaceProfile({ name: "Dana Data" }, { kind: "data", file: "mine.json" });
  expect(importLinkedInProfile("/profile", "cv.pdf")).toBe(false);
  expect(importLinkedInProfile("/profile", "missing.pdf")).toBe(false);
  expect(readProfileData()).toMatchObject({ name: "Dana Data" });
  expect(importLinkedInProfile("/profile", "export.pdf")).toBe(true);
  expect(profileSource()).toEqual({ kind: "linkedin", file: "export.pdf" });
  expect(readProfileData()).toMatchObject({ name: "Alex Example" });
});
