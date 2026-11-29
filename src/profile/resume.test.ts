import { expect, test } from "vitest";
import { profileResume } from "./resume.ts";

test("lists the entries in their saved order, not by date, marking hidden ones", () => {
  const data = {
    work: [
      { company: "Northwind Labs", title: "Developer", start: "2024-11", end: "2025-07", techStack: ["PHP"], highlights: ["Modernized the app."] },
      { company: "Old Shop", title: "Assistant", start: "2015-11", end: "2016-10", hidden: true },
      { company: "Northwind Labs", title: "Full-Stack Developer", start: "2025-07", end: "Present" },
    ],
    education: [{ school: "Technical School", degree: "IT Technician", start: "2015", end: "2016" }, { school: "State University", degree: "BSc Information Systems", start: "2019-08", end: "08/2025", location: "Monte Carmelo, MG" }],
  };
  const resume = profileResume(data);
  expect(resume.experience).toEqual([
    { title: "Developer", organization: "Northwind Labs", start: "2024-11", end: "2025-07", location: "", bullets: ["Modernized the app."], skills: ["PHP"] },
    { title: "Assistant", organization: "Old Shop", start: "2015-11", end: "2016-10", location: "", bullets: [], skills: [], hidden: true },
    { title: "Full-Stack Developer", organization: "Northwind Labs", start: "2025-07", end: "Present", location: "", bullets: [], skills: [] },
  ]);
  expect(resume.education.map(entry => [entry.organization, entry.end, entry.location])).toEqual([["Technical School", "2016", ""], ["State University", "2025-08", "Monte Carmelo, MG"]]);
});

test("carries each saved entry's id and lists the skills by group", () => {
  const resume = profileResume({ work: [{ id: 4, company: "Northwind" }], skills: [{ name: "Go", group: "Back-End" }, { name: "React", group: "Front-End" }, { name: "SQL", group: "Back-End" }] });
  expect(resume.experience[0]).toMatchObject({ id: 4, organization: "Northwind" });
  expect(resume.skills).toEqual([{ name: "Back-End", items: ["Go", "SQL"] }, { name: "Front-End", items: ["React"] }]);
  expect(profileResume({ projects: [{ id: 2, name: "Tracker", date: "2026-05", techStack: ["Next.js"], githubUrl: "https://github.com/ada/tracker", hidden: true }, { description: "No name" }] }).projects)
    .toEqual([{ id: 2, name: "Tracker", description: "", date: "2026-05", highlights: [], techStack: ["Next.js"], githubUrl: "https://github.com/ada/tracker", deployUrl: "", hidden: true }]);
});

test("reads other field names and ignores malformed entries", () => {
  expect(profileResume({ work: [null, "x", {}, { position: "Analyst", name: "Fabrikam", startDate: "2020-05-10", summary: "Reports" }], education: "none" })).toEqual({
    experience: [{ title: "Analyst", organization: "Fabrikam", start: "2020-05", end: "", location: "", bullets: ["Reports"], skills: [] }],
    education: [], projects: [], skills: [],
  });
  expect(profileResume(null)).toEqual({ experience: [], education: [], projects: [], skills: [] });
});
