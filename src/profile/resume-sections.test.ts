import { beforeEach, expect, test, vi } from "vitest";
import { db } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { saveResumeSection } from "./resume-sections.ts";
import { readProfileData, replaceProfile } from "./resume-store.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: () => "2026-11-28T12:00:00.000Z" }));

let d: Database;
beforeEach(async () => {
  d = await memoryDatabase();
  d.exec("PRAGMA foreign_keys = ON");
  vi.mocked(db).mockReturnValue(d);
  replaceProfile({
    name: "Ada",
    work: [
      { company: "Northwind", title: "Developer", link: "https://northwind.example", start: "07/2025", end: "Present", highlights: ["Built features."] },
      { company: "Old Shop", title: "Assistant", start: "2015-11", end: "2016-10" },
      { company: "Older Shop", title: "Clerk", start: "2014-01", end: "2015-01" },
    ],
    education: [{ school: "State University", degree: "BSc", start: "2019", end: "2023" }],
    skills: [{ name: "React", group: "Front-End" }],
    certifications: ["AWS"],
  }, { kind: "data", file: "resume-data.json" });
});
type Saved = { id: number; company: string; start?: string; link?: string };
const work = () => readProfileData({ ids: true })!.work as Saved[];
const entry = (saved: Saved, patch: Record<string, unknown> = {}) => ({ id: saved.id, title: "", organization: saved.company, start: "", end: "", location: "", bullets: [], skills: [], ...patch });

test("removed experiences stay removed, kept ones keep their id, link and written date", () => {
  const [current, , older] = work();
  saveResumeSection("experience", [entry(current!, { title: "Senior Developer", start: "2025-07", bullets: ["Led the team.", " "] }), entry(older!, { title: "Clerk" }), { title: "Intern", organization: "New Co" }]);
  const saved = work();
  expect(saved.map(role => role.company)).toEqual(["Northwind", "Older Shop", "New Co"]);
  expect(saved[0]).toEqual({ id: current!.id, company: "Northwind", title: "Senior Developer", link: "https://northwind.example", start: "07/2025", highlights: ["Led the team."] });
  expect(saved[1]!.id).toBe(older!.id);
  expect(saved[2]!.id).toEqual(expect.any(Number));
  // Nothing brings the removed role back when the profile is read again.
  expect((readProfileData()!.work as Saved[]).some(role => role.company === "Old Shop")).toBe(false);
});

test("an id sent twice or no longer saved becomes a new entry", () => {
  const [current] = work();
  saveResumeSection("experience", [entry(current!), entry(current!, { organization: "Copy" }), { id: 999, organization: "Ghost" }]);
  expect(work().map(role => [role.company, role.id === current!.id])).toEqual([["Northwind", true], ["Copy", false], ["Ghost", false]]);
});

test("education, skills and certifications are saved as whole lists", () => {
  const [course] = readProfileData({ ids: true })!.education as { id: number }[];
  saveResumeSection("education", [{ id: course!.id, title: "BSc Computer Science", organization: "State University", start: "2019", end: "2023" }]);
  saveResumeSection("skills", [{ name: "Node.js", group: "Back-End" }, { name: "React", group: "Front-End" }, { name: "Vue", group: "Front-End" }]);
  saveResumeSection("certifications", ["AWS Cloud Practitioner", "AWS Cloud Practitioner", ""]);
  expect(readProfileData()).toMatchObject({
    education: [{ school: "State University", degree: "BSc Computer Science", start: "2019", end: "2023" }],
    skills: [{ name: "Node.js", group: "Back-End" }, { name: "React", group: "Front-End" }, { name: "Vue", group: "Front-End" }],
    certifications: ["AWS Cloud Practitioner"],
  });
  saveResumeSection("skills", []);
  expect(readProfileData()!.skills).toBeUndefined();
  expect(d.query("SELECT COUNT(*) AS n FROM profile_skill_groups").get()).toEqual({ n: 0 });
});

test("projects are saved with their links", () => {
  saveResumeSection("projects", [{ name: "Tracker", description: "Full-stack app", date: "2026-05", highlights: ["Imports data."], techStack: ["Next.js"], githubUrl: "https://github.com/ada/tracker", hidden: true }]);
  const [saved] = readProfileData({ ids: true })!.projects as { id: number }[];
  expect(saved).toEqual({ id: expect.any(Number), name: "Tracker", description: "Full-stack app", date: "2026-05", highlights: ["Imports data."], techStack: ["Next.js"], githubUrl: "https://github.com/ada/tracker", hidden: true });
  saveResumeSection("projects", [{ id: saved!.id, name: "Tracker 2" }]);
  expect(readProfileData({ ids: true })!.projects).toEqual([{ id: saved!.id, name: "Tracker 2" }]);
});

test("invalid sections are refused and change nothing", () => {
  const before = readProfileData();
  for (const [section, items, message] of [
    ["experience", {}, "Send the section as a list"],
    ["experience", ["text"], "Each experience must be an object."],
    ["experience", [{ title: " ", organization: "" }], "Each experience needs a title or a company."],
    ["experience", [{ title: "Dev", start: "someday" }], "Start must be a date"],
    ["experience", [{ title: "Dev", bullets: "one" }], "Each achievement must be a list"],
    ["experience", [{ title: 3 }], "Title must be text."],
    ["experience", [{ title: "x".repeat(201) }], "Title must be 200 characters or fewer."],
    ["education", [{ location: "Remote" }], "Each education entry needs a degree or a school."],
    ["skills", [{ name: "Go" }], "Choose a group for Go."],
    ["skills", [{ name: "", group: "Back-End" }], "Each skill needs a name."],
    ["skills", [{ name: "Go", group: "Back-End" }, { name: "go", group: "Other" }], "go is listed more than once."],
    ["projects", [{ description: "No name" }], "Each project needs a name."],
    ["projects", [{ name: "Site", deployUrl: "javascript:alert(1)" }], "Deploy link must start with http"],
    ["certifications", [3], "Each certification must be text."],
  ] as const) expect(() => saveResumeSection(section, items)).toThrow(message);
  expect(readProfileData()).toEqual(before);
});

test("a profile must be imported before it is edited", () => {
  d.exec("DELETE FROM profile_identity");
  expect(() => saveResumeSection("experience", [])).toThrow("Import your resume data or LinkedIn PDF before editing your profile.");
});
