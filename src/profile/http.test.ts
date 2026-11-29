import { beforeEach, expect, test, vi } from "vitest";
import { sourcesConfig } from "../preparation/sources.ts";
import { isFolder } from "./evidence.ts";
import { syncProfileAnswers } from "./autofill.ts";
import { handleProfileSources } from "./http.ts";
import { importProfileAssets } from "./import.ts";
import { importLinkedInProfile } from "./migrate.ts";
import { profileSourcesState } from "./state.ts";
import type { ProfileSourcesState } from "./types.ts";
import { saveConvertedResume, uploadProfileFile } from "./upload.ts";
import type { ResumeConversionService, SaveConversion } from "./convert/service.ts";
import { importPending, profileImporting, syncProfileWatch } from "./watch.ts";

vi.mock("../preparation/sources.ts", async (original) => ({ ...(await original<typeof import("../preparation/sources.ts")>()), sourcesConfig: vi.fn() }));
vi.mock("./evidence.ts", () => ({ isFolder: vi.fn() }));
vi.mock("./autofill.ts", () => ({ syncProfileAnswers: vi.fn() }));
vi.mock("./import.ts", () => ({ importProfileAssets: vi.fn() }));
vi.mock("./migrate.ts", () => ({ importLinkedInProfile: vi.fn() }));
vi.mock("./state.ts", () => ({ profileSourcesState: vi.fn() }));
vi.mock("./upload.ts", () => ({ uploadProfileFile: vi.fn(), saveConvertedResume: vi.fn(async () => "cv.pdf") }));
vi.mock("./convert/service.ts", () => ({ conversionAgent: vi.fn((body: { provider?: string }) => ({ provider: body.provider ?? "opencode", model: null })) }));
vi.mock("./watch.ts", () => ({ importPending: vi.fn(), profileImporting: vi.fn(() => false), syncProfileWatch: vi.fn() }));

const state = { profileDir: "/profile", source: null, assets: [] } as unknown as ProfileSourcesState;
const broadcast = vi.fn();
const converting = { id: "c1", file: "cv.pdf", phase: "extracting", error: null, warnings: [], startedAt: "2026-11-29T00:00:00.000Z" };
const conversions = { state: null as unknown, start: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() };
const service = conversions as unknown as ResumeConversionService;
/** `conversionsAt` null calls the handler without a conversion service. */
const call = (path: string, method = "GET", body?: unknown, conversionsAt: ResumeConversionService | null = service) =>
  handleProfileSources(`/api/profile-sources${path}`, new Request("http://localhost", { method, ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) }), broadcast, conversionsAt ?? undefined);
beforeEach(() => {
  vi.mocked(profileSourcesState).mockReturnValue(state);
  vi.mocked(sourcesConfig).mockReturnValue({ profileDir: "/profile" } as never);
  vi.mocked(isFolder).mockReturnValue(true);
  conversions.state = null;
});

test("reads the state and imports again, announcing the change", async () => {
  expect(await (await call("")).json()).toEqual({ ...state, importing: false, conversion: null });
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
  expect(await (await call("/upload", "POST", body)).json()).toEqual({ ...state, conversion: null, upload: { file: "cv.pdf", kind: "pdf", status: "added" } });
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

test("a resume PDF starts its conversion and is saved, extracted and announced only once converted", async () => {
  const bytes = Buffer.from("%PDF-1.7");
  vi.mocked(uploadProfileFile).mockResolvedValue({ dir: "/profile", result: { file: "cv.pdf", kind: "pdf", status: "converting" }, linkedin: false, convert: { file: "cv.pdf", bytes } });
  conversions.start.mockImplementation(() => { conversions.state = converting; });
  const response = await (await call("/upload", "POST", { name: "cv.pdf", base64: "JVBERg==", source: "resume", provider: "claude-code" })).json();
  expect(response).toMatchObject({ conversion: converting, upload: { status: "converting" } });
  expect(conversions.start).toHaveBeenCalledWith("cv.pdf", bytes, { provider: "claude-code", model: null }, expect.any(Function));
  expect(importProfileAssets).not.toHaveBeenCalled();
  expect(syncProfileAnswers).not.toHaveBeenCalled();
  broadcast.mockClear();
  const save = conversions.start.mock.calls[0]![3] as SaveConversion;
  expect(await save("/imports/resume.pdf", "cv.pdf", { name: "Ana" })).toBe("cv.pdf");
  expect(saveConvertedResume).toHaveBeenCalledWith("/imports/resume.pdf", "cv.pdf", { name: "Ana" });
  expect(importProfileAssets).toHaveBeenCalledWith("/profile");
  expect(syncProfileAnswers).toHaveBeenCalledOnce();
  expect(broadcast.mock.calls).toEqual([[{ type: "changed", table: "applicant_answers" }], [{ type: "changed", table: "resume_sources" }]]);
  // Without a conversion service the agent is not available.
  const missing = await call("/upload", "POST", { name: "cv.pdf", base64: "JVBERg==", source: "resume" }, null);
  expect([missing.status, await missing.json()]).toEqual([503, { error: "Converting a resume needs an agent, which is not available here." }]);
});

test("cancels the active conversion and clears a finished one", async () => {
  conversions.state = { ...converting, phase: "failed", error: "No JSON." };
  expect(await (await call("/conversion/cancel", "POST", {})).json()).toMatchObject({ conversion: { phase: "failed" } });
  expect(conversions.cancel).toHaveBeenCalledOnce();
  await call("/conversion/dismiss", "POST", {});
  expect(conversions.dismiss).toHaveBeenCalledOnce();
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "profile_imports" });
  const none = await call("/conversion/cancel", "POST", {}, null);
  expect([none.status, await none.json()]).toEqual([409, { error: "No resume is being converted." }]);
});
