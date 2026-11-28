import { beforeEach, expect, test, vi } from "vitest";
import { PreparationError } from "../preparation/resume-data.ts";
import { handleProfileResume } from "./resume-http.ts";
import { saveResumeSection } from "./resume-sections.ts";
import { profileSourcesState } from "./state.ts";
import type { ProfileSourcesState } from "./types.ts";

vi.mock("./resume-sections.ts", () => ({ RESUME_SECTIONS: ["experience", "education", "skills", "certifications", "projects"], saveResumeSection: vi.fn() }));
vi.mock("./state.ts", () => ({ profileSourcesState: vi.fn() }));

const state = { profileDir: "/profile", source: { kind: "data", file: "resume-data.json" } } as unknown as ProfileSourcesState;
const broadcast = vi.fn();
const call = (section: string, method = "POST", body: unknown = { items: [] }) =>
  handleProfileResume(`/api/profile-resume/${section}`, new Request("http://localhost", { method, ...(method === "POST" && { body: JSON.stringify(body) }) }), broadcast);
beforeEach(() => { vi.mocked(profileSourcesState).mockReturnValue(state); });

test("saves a section, answers the new state and announces the profile and the base resume", async () => {
  const items = [{ title: "Developer", organization: "Northwind" }];
  const response = await call("experience", "POST", { items });
  expect([response.status, await response.json()]).toEqual([200, state]);
  expect(saveResumeSection).toHaveBeenCalledWith("experience", items);
  expect(broadcast.mock.calls).toEqual([[{ type: "changed", table: "profile_resume" }], [{ type: "changed", table: "resume_sources" }]]);
});

test("refuses unknown sections, other methods and invalid lists", async () => {
  expect((await call("photos")).status).toBe(404);
  expect((await call("skills", "GET")).status).toBe(405);
  vi.mocked(saveResumeSection).mockImplementationOnce(() => { throw new PreparationError("Each skill needs a name."); });
  const invalid = await call("skills", "POST", { items: [{}] });
  expect([invalid.status, await invalid.json()]).toEqual([400, { error: "Each skill needs a name." }]);
  expect(broadcast).not.toHaveBeenCalled();
});
