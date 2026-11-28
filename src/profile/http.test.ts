import { beforeEach, expect, test, vi } from "vitest";
import { sourcesConfig } from "../preparation/sources.ts";
import { isFolder } from "./evidence.ts";
import { syncProfileAnswers } from "./autofill.ts";
import { handleProfileSources } from "./http.ts";
import { importProfileAssets } from "./import.ts";
import { importLinkedInProfile } from "./migrate.ts";
import { profileSourcesState } from "./state.ts";
import type { ProfileSourcesState } from "./types.ts";
import { uploadProfileFile } from "./upload.ts";
import { importPending, profileImporting, syncProfileWatch } from "./watch.ts";

vi.mock("../preparation/sources.ts", async (original) => ({ ...(await original<typeof import("../preparation/sources.ts")>()), sourcesConfig: vi.fn() }));
vi.mock("./evidence.ts", () => ({ isFolder: vi.fn() }));
vi.mock("./autofill.ts", () => ({ syncProfileAnswers: vi.fn() }));
vi.mock("./import.ts", () => ({ importProfileAssets: vi.fn() }));
vi.mock("./migrate.ts", () => ({ importLinkedInProfile: vi.fn() }));
vi.mock("./state.ts", () => ({ profileSourcesState: vi.fn() }));
vi.mock("./upload.ts", () => ({ uploadProfileFile: vi.fn() }));
vi.mock("./watch.ts", () => ({ importPending: vi.fn(), profileImporting: vi.fn(() => false), syncProfileWatch: vi.fn() }));

const state = { profileDir: "/profile", source: null, assets: [] } as unknown as ProfileSourcesState;
const broadcast = vi.fn();
const call = (path: string, method = "GET", body?: unknown) =>
  handleProfileSources(`/api/profile-sources${path}`, new Request("http://localhost", { method, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), broadcast);
beforeEach(() => {
  vi.mocked(profileSourcesState).mockReturnValue(state);
  vi.mocked(sourcesConfig).mockReturnValue({ profileDir: "/profile" } as never);
  vi.mocked(isFolder).mockReturnValue(true);
});

test("reads the state and imports again, announcing the change", async () => {
  expect(await (await call("")).json()).toEqual({ ...state, importing: false });
  expect(await (await call("/import", "POST", { force: true })).json()).toEqual(state);
  expect(importProfileAssets).toHaveBeenCalledWith("/profile", { force: true });
  await call("/import", "POST", {});
  expect(importProfileAssets).toHaveBeenLastCalledWith("/profile", { force: false });
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "profile_imports" });
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "applicant_answers" });
  expect(syncProfileAnswers).toHaveBeenCalledTimes(2);
});

test("without a profile folder, a sync still fills answers but Import again is refused", async () => {
  vi.mocked(isFolder).mockReturnValue(false);
  expect((await call("/import", "POST", {})).status).toBe(200);
  expect(importProfileAssets).not.toHaveBeenCalled();
  expect(syncProfileAnswers).toHaveBeenCalledOnce();
  const missing = await call("/import", "POST", { force: true });
  expect([missing.status, await missing.json()]).toEqual([409, { error: "Add a file to your profile first." }]);
});

test("rejects other bodies, methods and paths", async () => {
  expect((await call("/import", "POST", "[]")).status).toBe(400);
  expect((await call("/import", "DELETE")).status).toBe(405);
  expect((await call("/choice", "POST", { key: "k1", source: "data" })).status).toBe(404);
  expect(broadcast).not.toHaveBeenCalled();
});

test("a read follows the folder and picks up files waiting for an import", async () => {
  const pending = { ...state, assets: [{ file: "new.pdf", kind: null, status: "pending", warnings: [] }] } as ProfileSourcesState;
  vi.mocked(profileSourcesState).mockReturnValue(pending);
  expect(await (await call("")).json()).toMatchObject({ importing: true });
  expect(syncProfileWatch).toHaveBeenCalled();
  expect(importPending).toHaveBeenCalledWith("/profile");
  vi.mocked(importPending).mockClear();
  vi.mocked(profileImporting).mockReturnValue(true);
  expect(await (await call("")).json()).toMatchObject({ importing: true });
  expect(importPending).not.toHaveBeenCalled();
});

test("uploads a file, imports it and announces the profile and the sources", async () => {
  vi.mocked(uploadProfileFile).mockResolvedValue({ dir: "/profile", result: { file: "cv.pdf", kind: "pdf", status: "added" }, linkedin: false });
  const body = { name: "cv.pdf", base64: "JVBERg==" };
  expect(await (await call("/upload", "POST", body)).json()).toEqual({ ...state, upload: { file: "cv.pdf", kind: "pdf", status: "added" } });
  expect(uploadProfileFile).toHaveBeenCalledWith(body);
  expect(importProfileAssets).toHaveBeenCalledWith("/profile");
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "resume_sources" });
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "applicant_answers" });
  expect(syncProfileAnswers).toHaveBeenCalledOnce();
  expect(importLinkedInProfile).not.toHaveBeenCalled();
  vi.mocked(importProfileAssets).mockClear();
  vi.mocked(uploadProfileFile).mockResolvedValue({ dir: "/profile", result: { file: "mine.json", kind: "data", status: "replace_required" }, linkedin: false });
  expect(((await (await call("/upload", "POST", body)).json()) as { upload: { status: string } }).upload.status).toBe("replace_required");
  expect(importProfileAssets).not.toHaveBeenCalled();
  expect(syncProfileAnswers).toHaveBeenCalledOnce();
});

test("an uploaded LinkedIn export becomes the profile once it is extracted", async () => {
  vi.mocked(uploadProfileFile).mockResolvedValue({ dir: "/profile", result: { file: "export.pdf", kind: "pdf", status: "added" }, linkedin: true });
  await call("/upload", "POST", { name: "export.pdf", base64: "JVBERg==" });
  expect(importProfileAssets).toHaveBeenCalledWith("/profile");
  expect(importLinkedInProfile).toHaveBeenCalledWith("/profile", "export.pdf");
  expect(vi.mocked(importProfileAssets).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(importLinkedInProfile).mock.invocationCallOrder[0]!);
});
