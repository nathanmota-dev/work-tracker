import { expect, test } from "vitest";
import { normalizeResumeData, parseResumeData, readResumeData } from "./resume-data.ts";
import { resumeSkills, skillGroups } from "./resume-skills.ts";

const json = (value: unknown) => JSON.stringify(value);

test("reads grouped skills as written and converts the old skill groups and flat list", () => {
  expect(readResumeData(json({ skills: [{ name: "ReactJs", group: "Front-End" }, { name: " Go ", group: " " }] }), ".json"))
    .toEqual({ skills: [{ name: "ReactJs", group: "Front-End" }, { name: "Go", group: "Outros" }] });
  expect(readResumeData(json({ name: "Ada", skillGroups: [{ name: "Back-End", items: ["Node.js", "SQL"] }], skills: ["Git", "sql"] }), ".json"))
    .toEqual({ name: "Ada", skills: [{ name: "Node.js", group: "Back-End" }, { name: "SQL", group: "Back-End" }, { name: "Git", group: "Outros" }] });
  expect(readResumeData(json({ name: "Ada" }), ".json")).toEqual({ name: "Ada" });
});

test("rejects skills that are not names or groups of names", () => {
  for (const [value, message] of [
    [{ skills: {} }, "skills must be an array"],
    [{ skills: [{ group: "Back-End" }] }, "technology names"],
    [{ skills: [{ name: "Go", group: 1 }] }, "technology names"],
    [{ skillGroups: {} }, "skillGroups must be an array"],
    [{ skillGroups: [{ name: "Back-End", items: [1] }] }, "skillGroups must contain groups"],
    [{ skillGroups: [{ name: "Back-End" }] }, "skillGroups must contain groups"],
  ] as const) expect(() => readResumeData(json(value), ".json")).toThrow(message);
  expect(() => readResumeData("[]", ".json")).toThrow("must be an object");
  expect(() => readResumeData("{}", ".txt")).toThrow("Choose a .json");
});

test("normalizes skill and stack names for agents without changing what was read", () => {
  const read = readResumeData(json({ skills: [{ name: "ReactJs", group: "Front-End" }, { name: "React", group: "Other" }, { name: "Shadcn/ui", group: "Front-End" }], work: [{ techStack: ["Node"] }], contact: { social: [] } }), ".json");
  expect(normalizeResumeData(read)).toEqual({ skills: [{ name: "React", group: "Front-End" }], work: [{ techStack: ["Node.js"] }], contact: { social: [] } });
  expect(read.skills).toEqual([{ name: "ReactJs", group: "Front-End" }, { name: "React", group: "Other" }, { name: "Shadcn/ui", group: "Front-End" }]);
  expect(() => normalizeResumeData({ projects: [{ techStack: [1] }] })).toThrow("techStack must contain technology names");
  expect(parseResumeData(json({ skills: ["NextJs"] }), ".json")).toEqual({ skills: [{ name: "Next.js", group: "Outros" }] });
});

test("lists skills once, by group in the order each group first appears", () => {
  expect(resumeSkills(null)).toEqual([]);
  expect(resumeSkills({ skills: [{ name: "Go", group: "Back-End" }, "", { name: "GO", group: "Other" }, 3] })).toEqual([{ name: "Go", group: "Back-End" }]);
  expect(skillGroups([{ name: "Go", group: "Back-End" }, { name: "React", group: "Front-End" }, { name: "SQL", group: "back-end" }]))
    .toEqual([{ name: "Back-End", items: ["Go", "SQL"] }, { name: "Front-End", items: ["React"] }]);
});
