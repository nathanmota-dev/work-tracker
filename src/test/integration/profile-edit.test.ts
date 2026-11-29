import { afterAll, beforeAll, expect, test } from "vitest";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ProfileSourcesState, UploadResult } from "../../profile/types.ts";

// The reported bug: experiences removed in Profile came back, because the page never saved them.
const home = mkdtempSync(join(tmpdir(), "work-tracker-profile-edit-"));
const previous = process.env.WORK_TRACKER_HOME;
process.env.WORK_TRACKER_HOME = home;
let database: typeof import("../../db/index.ts");
const events: unknown[] = [];

async function post(path: string, body: unknown) {
  const route = path.startsWith("/api/profile-resume/") ? (await import("../../profile/resume-http.ts")).handleProfileResume : (await import("../../profile/http.ts")).handleProfileSources;
  const response = await route(path, new Request("http://local", { method: "POST", body: JSON.stringify(body) }), event => events.push(event));
  return { status: response.status, body: await response.json() as ProfileSourcesState & { upload: UploadResult; error?: string } };
}
const LEGACY = {
  name: "Ada Example",
  skillGroups: [{ name: "Front-End", items: ["React", "TypeScript"] }, { name: "Back-End", items: ["Node.js"] }],
  work: [
    { company: "Northwind Labs", title: "Full-Stack Developer", start: "2025-07", end: "Present", highlights: ["Built the billing service."] },
    { company: "Contoso", title: "Developer", start: "2023-01", end: "2025-06", highlights: ["Maintained the API."] },
    { company: "Old Shop", title: "Sales Assistant", start: "2015-11", end: "2016-10", highlights: ["Helped customers."] },
    { company: "Older Shop", title: "Cashier", start: "2014-01", end: "2015-10", highlights: ["Handled payments."] },
  ],
};

beforeAll(async () => { database = await import("../../db/index.ts"); });
afterAll(() => {
  database?.closeDb();
  rmSync(home, { recursive: true, force: true });
  if (previous === undefined) delete process.env.WORK_TRACKER_HOME; else process.env.WORK_TRACKER_HOME = previous;
});

test("experiences removed in Profile stay removed from the profile and the base resume, even after importing again", async () => {
  const uploaded = await post("/api/profile-sources/upload", { name: "resume-data.json", base64: Buffer.from(JSON.stringify(LEGACY)).toString("base64") });
  expect([uploaded.status, uploaded.body.source]).toEqual([200, { kind: "data", file: "resume-data.json" }]);
  expect(existsSync(join(home, "profile", "resume-data.json"))).toBe(false);
  const roles = uploaded.body.resume.experience;
  expect(roles.map(role => role.organization)).toEqual(["Northwind Labs", "Contoso", "Old Shop", "Older Shop"]);

  const kept = roles.filter(role => !role.organization.includes("Shop"));
  const saved = await post("/api/profile-resume/experience", { items: kept });
  expect(saved.status).toBe(200);
  expect(saved.body.resume.experience.map(role => [role.organization, role.id])).toEqual(kept.map(role => [role.organization, role.id]));
  expect(events).toContainEqual({ type: "changed", table: "profile_resume" });

  // A later read, a forced import and the base resume all see the edit.
  const { profileSourcesState } = await import("../../profile/state.ts");
  expect(profileSourcesState().resume.experience.map(role => role.organization)).toEqual(["Northwind Labs", "Contoso"]);
  expect((await post("/api/profile-sources/import", { force: true })).body.resume.experience).toHaveLength(2);
  const { baseResumeLatex } = await import("../../resume/base.ts");
  const tex = baseResumeLatex()!;
  expect(tex).toContain("Northwind Labs");
  expect(tex).not.toContain("Old Shop");
  expect(tex).not.toContain("Older Shop");
});

test("experience, education and projects keep the order they were saved in, not their dates", async () => {
  const { profileSourcesState } = await import("../../profile/state.ts");
  const roles = profileSourcesState().resume.experience;
  const reordered = [roles[1]!, roles[0]!];
  expect((await post("/api/profile-resume/experience", { items: reordered })).body.resume.experience.map(role => role.organization)).toEqual(["Contoso", "Northwind Labs"]);
  expect((await post("/api/profile-resume/education", { items: [{ title: "BSc", organization: "Old School", start: "2015", end: "2018" }, { title: "MSc", organization: "New School", start: "2020", end: "Present" }] })).status).toBe(200);
  expect((await post("/api/profile-resume/projects", { items: [{ name: "Old Tool", date: "2019-01" }, { name: "New Tool", date: "2026-01" }] })).status).toBe(200);
  // Reading the profile again, as the page does when it opens, shows the saved order.
  const { resume } = profileSourcesState();
  expect(resume.experience.map(role => role.organization)).toEqual(["Contoso", "Northwind Labs"]);
  expect(resume.education.map(course => course.organization)).toEqual(["Old School", "New School"]);
  expect(resume.projects.map(item => item.name)).toEqual(["Old Tool", "New Tool"]);
  await post("/api/profile-resume/experience", { items: [reordered[1], reordered[0]] });
});

test("skills edited by group are what the base resume lists under each group", async () => {
  expect((await post("/api/profile-resume/skills", { items: [{ name: "Go", group: "Back-End" }, { name: "React", group: "Front-End" }, { name: "Node.js", group: "Back-End" }] })).status).toBe(200);
  const { baseResumeLatex } = await import("../../resume/base.ts");
  const tex = baseResumeLatex()!;
  expect(tex).toMatch(/Back-End\}\{: Go, Node\.js\}/);
  expect(tex).toMatch(/Front-End\}\{: React\}/);
  expect(tex).not.toContain("TypeScript");
  const invalid = await post("/api/profile-resume/skills", { items: [{ name: "Go" }] });
  expect([invalid.status, invalid.body.error]).toEqual([400, "Choose a group for Go."]);
});
