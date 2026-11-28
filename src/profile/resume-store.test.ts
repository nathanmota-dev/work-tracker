import { beforeEach, expect, test, vi } from "vitest";
import { db, now } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";
import { memoryDatabase } from "../test/memory-db.ts";
import { hasProfile, profileSource, readProfileData, replaceProfile, touchProfile } from "./resume-store.ts";

vi.mock("../db/index.ts", () => ({ db: vi.fn(), now: vi.fn(() => "2026-11-28T12:00:00.000Z") }));

let d: Database;
beforeEach(async () => { d = await memoryDatabase(); d.exec("PRAGMA foreign_keys = ON"); vi.mocked(db).mockReturnValue(d); });

const data = {
  name: "Ada Example", headline: "Engineer", location: "Campinas, SP", summary: "Builds web apps.", personalWebsiteUrl: "https://ada.example",
  contact: { email: "ada@example.com", tel: "(19) 90000-0000", social: [{ name: "GitHub", url: "https://github.com/ada" }, { name: "Empty", url: "" }] },
  languages: [{ name: "English", level: "Fluent" }, "Portuguese"],
  skills: [{ name: "React", group: "Front-End" }, { name: "Node.js", group: "Back-End" }, { name: "TypeScript", group: "Front-End" }, { name: "Git", group: "Outros" }],
  work: [
    { company: "Northwind", link: "https://northwind.example", title: "Developer", start: "2024-01", end: "Present", techStack: ["React"], highlights: ["Built features."], location: "Remote" },
    { name: "Old Shop", position: "Assistant", startDate: "2015-11", endDate: "2016-10", description: "Helped customers.", hidden: true },
  ],
  education: [{ school: "State University", degree: "BSc", start: "2019-08", end: "2023-08" }, { institution: "Bootcamp", studyType: "Course", area: "Web" }],
  projects: [{ name: "Tracker", description: "Full-stack app", date: "2026-05", techStack: ["Next.js"], highlights: ["Imports data."], githubUrl: "https://github.com/ada/tracker", hidden: true }],
  certifications: ["AWS", "AWS", " "],
};

test("an imported profile reads back in the resume data shape, as written", () => {
  expect(hasProfile()).toBe(false);
  expect(readProfileData()).toBeNull();
  expect(profileSource()).toBeNull();
  replaceProfile(data, { kind: "data", file: "resume-data.json" });
  expect(hasProfile()).toBe(true);
  expect(profileSource()).toEqual({ kind: "data", file: "resume-data.json" });
  expect(readProfileData()).toEqual({
    name: "Ada Example", headline: "Engineer", location: "Campinas, SP", summary: "Builds web apps.", personalWebsiteUrl: "https://ada.example",
    contact: { email: "ada@example.com", tel: "(19) 90000-0000", social: [{ name: "GitHub", url: "https://github.com/ada" }] },
    languages: [{ name: "English", level: "Fluent" }, "Portuguese"],
    skills: [{ name: "React", group: "Front-End" }, { name: "TypeScript", group: "Front-End" }, { name: "Node.js", group: "Back-End" }, { name: "Git", group: "Outros" }],
    work: [
      { company: "Northwind", title: "Developer", location: "Remote", link: "https://northwind.example", start: "2024-01", end: "Present", techStack: ["React"], highlights: ["Built features."] },
      { company: "Old Shop", title: "Assistant", start: "2015-11", end: "2016-10", highlights: ["Helped customers."], hidden: true },
    ],
    education: [{ school: "State University", degree: "BSc", start: "2019-08", end: "2023-08" }, { school: "Bootcamp", degree: "Course · Web" }],
    projects: [{ name: "Tracker", description: "Full-stack app", date: "2026-05", techStack: ["Next.js"], highlights: ["Imports data."], githubUrl: "https://github.com/ada/tracker", hidden: true }],
    certifications: ["AWS"],
  });
});

test("ids are added for editing and a new import replaces everything", () => {
  replaceProfile(data, { kind: "data", file: "resume-data.json" });
  const first = readProfileData({ ids: true })!;
  expect((first.work as { id: number }[]).map(role => typeof role.id)).toEqual(["number", "number"]);
  expect((first.projects as { id: number }[])[0]!.id).toEqual(expect.any(Number));
  replaceProfile({ name: "Alex", work: [{ company: "Contoso" }], skills: [{ name: "Go", group: "Back-End" }] }, { kind: "linkedin", file: "export.pdf" });
  expect(readProfileData()).toEqual({ name: "Alex", contact: {}, skills: [{ name: "Go", group: "Back-End" }], work: [{ company: "Contoso" }] });
  expect(profileSource()).toEqual({ kind: "linkedin", file: "export.pdf" });
  expect(d.query("SELECT COUNT(*) AS n FROM profile_skill_groups").get()).toEqual({ n: 1 });
});

test("an edit only moves the profile's update time", () => {
  replaceProfile({ name: "Ada" }, { kind: "data", file: "resume-data.json" });
  vi.mocked(now).mockReturnValueOnce("2026-11-29T08:00:00.000Z");
  touchProfile();
  expect(d.query("SELECT imported_at, updated_at FROM profile_identity").get()).toEqual({ imported_at: "2026-11-28T12:00:00.000Z", updated_at: "2026-11-29T08:00:00.000Z" });
});
