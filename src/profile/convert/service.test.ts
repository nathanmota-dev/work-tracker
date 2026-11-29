import * as fs from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { loadConfig } from "../../paths.ts";
import { runCommand } from "../../preparation/command.ts";
import { ExecutionSlot, type PreparationAgent } from "../../preparation/executor.ts";
import { deferred } from "../../test/doubles.ts";
import { conversionFolder, readResult, removeConversionFolder, writeManifest } from "./manifest.ts";
import { conversionAgent, resumeText, ResumeConversionService, type SaveConversion } from "./service.ts";

vi.mock("../../paths.ts", () => ({ loadConfig: vi.fn(() => ({})) }));
vi.mock("../../preparation/command.ts", () => ({ runCommand: vi.fn() }));
vi.mock("./manifest.ts", () => ({
  conversionFolder: vi.fn(() => ({ root: "/imports/c1", pdfPath: "/imports/c1/resume.pdf" })),
  writeManifest: vi.fn((_root: string, manifest: { mode: string }) => `/imports/c1/manifest-${manifest.mode}.json`),
  readResult: vi.fn(),
  removeConversionFolder: vi.fn(),
}));

const TEXT = `Ana Souza\nAcme Ltda — Desenvolvedora Front-End  2021 – atual\n${"Experiência em React e TypeScript. ".repeat(8)}`;
const PROFILE = { name: "Ana Souza", work: [{ company: "Acme Ltda", title: "Desenvolvedora Front-End", start: "2021", end: "Present" }] };
const agent = { provider: "claude-code", model: "sonnet" };
const broadcast = vi.fn();
let acp: { run: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn>; isRunning: boolean };
let slot: ExecutionSlot, service: ResumeConversionService, save: ReturnType<typeof vi.fn<SaveConversion>>;
const settled = () => vi.waitFor(() => expect(service.running).toBe(false));
const modes = () => vi.mocked(writeManifest).mock.calls.map(([, manifest]) => manifest.mode);

beforeEach(() => {
  acp = { run: vi.fn(async () => ({ status: "done" })), cancel: vi.fn(), isRunning: false };
  slot = new ExecutionSlot(acp as unknown as PreparationAgent);
  service = new ResumeConversionService(slot, broadcast);
  save = vi.fn<SaveConversion>(async () => "cv.pdf");
  vi.mocked(fs.writeFileSync).mockReturnValue(undefined);
  vi.mocked(runCommand).mockResolvedValue(TEXT);
  vi.mocked(readResult).mockReturnValue(PROFILE);
});

test("converts the resume text first and saves the profile it checked against it", async () => {
  const started = service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  expect(started).toMatchObject({ file: "cv.pdf", phase: "extracting", error: null });
  expect(slot.isBusy).toBe(true);
  await settled();
  expect(conversionFolder).toHaveBeenCalledWith(started.id, Buffer.from("%PDF"));
  expect(runCommand).toHaveBeenCalledWith("pdftotext", ["-q", "-enc", "UTF-8", "/imports/c1/resume.pdf", "-"], undefined, expect.any(AbortSignal), 30000);
  expect(fs.writeFileSync).toHaveBeenCalledWith("/imports/c1/source.txt", TEXT.trim(), { mode: 0o600 });
  expect(writeManifest).toHaveBeenCalledWith("/imports/c1", { mode: "text", file: "cv.pdf", textPath: "/imports/c1/source.txt", pdfPath: "/imports/c1/resume.pdf" });
  expect(acp.run).toHaveBeenCalledWith("claude-code", "resume-import", { runId: started.id, manifestPath: "/imports/c1/manifest-text.json" }, "sonnet");
  expect(save).toHaveBeenCalledWith("/imports/c1/resume.pdf", "cv.pdf", expect.objectContaining({ name: "Ana Souza", work: [expect.objectContaining({ company: "Acme Ltda", start: "2021", end: "Present" })] }));
  expect(service.state).toMatchObject({ phase: "done", file: "cv.pdf", warnings: [] });
  expect(removeConversionFolder).toHaveBeenCalledWith("/imports/c1");
  expect(slot.isBusy).toBe(false);
  expect(broadcast).toHaveBeenCalledWith({ type: "changed", table: "profile_imports" });
});

test("falls back to the PDF when the text attempt fails, checking the result against the text", async () => {
  vi.mocked(readResult).mockImplementationOnce(() => { throw new Error("The agent did not write the profile."); });
  const phases: string[] = [];
  broadcast.mockImplementation(() => phases.push(service.state?.phase ?? "none"));
  service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  await settled();
  expect(modes()).toEqual(["text", "pdf"]);
  expect(writeManifest).toHaveBeenLastCalledWith("/imports/c1", { mode: "pdf", file: "cv.pdf", pdfPath: "/imports/c1/resume.pdf" });
  expect(phases).toEqual(expect.arrayContaining(["extracting", "converting", "fallback", "done"]));
  expect(service.state?.warnings).toEqual(["Reading the text failed (The agent did not write the profile.), so the agent read the PDF directly."]);
  expect(save).toHaveBeenCalledOnce();
});

test("an invented profile fails both attempts and keeps the saved profile", async () => {
  vi.mocked(readResult).mockReturnValue({ name: "John Smith", work: [{ company: "Initech", title: "Engineer" }] });
  service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  await settled();
  expect(modes()).toEqual(["text", "pdf"]);
  expect(save).not.toHaveBeenCalled();
  expect(service.state).toMatchObject({ phase: "failed", error: expect.stringMatching(/^The agent wrote 2 of 2 values that are not in the resume, such as name "John Smith"; company "Initech"\. Reading the PDF directly also failed: The agent wrote 2 of 2/) });
  expect(removeConversionFolder).toHaveBeenCalledWith("/imports/c1");
});

test("a scanned PDF goes straight to the PDF attempt, which cannot be checked against a text", async () => {
  vi.mocked(runCommand).mockResolvedValue("  \f ");
  service.start("scan.pdf", Buffer.from("%PDF"), agent, save);
  await settled();
  expect(modes()).toEqual(["pdf"]);
  expect(fs.writeFileSync).not.toHaveBeenCalled();
  expect(service.state).toMatchObject({ phase: "done", warnings: ["The PDF has no readable text, so the agent read it directly. Review your profile before using it."] });
  // pdftotext missing is the same as no text.
  vi.mocked(runCommand).mockRejectedValue(new Error("Could not run pdftotext"));
  service.start("scan.pdf", Buffer.from("%PDF"), agent, save);
  await settled();
  expect(modes()).toEqual(["pdf", "pdf"]);
  expect(service.state?.phase).toBe("done");
});

test("an agent error or a pending sign-in fails the attempt", async () => {
  acp.run.mockResolvedValueOnce({ status: "error", message: "Model unavailable" }).mockResolvedValueOnce({ status: "waiting_for_sign_in" });
  service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  await settled();
  expect(service.state).toMatchObject({ phase: "failed", error: "Model unavailable Reading the PDF directly also failed: The agent is waiting for a sign-in." });
});

test("cancelling stops the agent, clears the conversion and saves nothing", async () => {
  const run = deferred<{ status: string }>();
  acp.run.mockReturnValueOnce(run.promise);
  acp.cancel.mockImplementation(() => run.resolve({ status: "cancelled" }));
  service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  await vi.waitFor(() => expect(acp.run).toHaveBeenCalled());
  await service.cancel();
  expect(acp.cancel).toHaveBeenCalled();
  expect(service.state).toBeNull();
  expect(save).not.toHaveBeenCalled();
  await expect(service.cancel()).rejects.toThrow("No resume is being converted.");
});

test("waits for the other agent executions and diagnostics, and keeps an outcome until it is dismissed", async () => {
  acp.isRunning = true;
  expect(() => service.start("cv.pdf", Buffer.from("%PDF"), agent, save)).toThrow("Finish or cancel the active execution first.");
  acp.isRunning = false;
  expect(() => new ResumeConversionService(slot, broadcast, () => true).start("cv.pdf", Buffer.from("%PDF"), agent, save)).toThrow("Finish or cancel the active execution or diagnostic first.");
  expect(conversionFolder).not.toHaveBeenCalled();
  service.start("cv.pdf", Buffer.from("%PDF"), agent, save);
  service.dismiss();
  expect(service.state).not.toBeNull();
  await settled();
  service.dismiss();
  expect(service.state).toBeNull();
});

test("keeps the lines of the PDF text and drops page breaks and runs of blank lines", () => {
  expect(resumeText("Ana Souza   \nDev\f\n\n\n\nAcme\n")).toBe("Ana Souza\nDev\n\nAcme");
});

test("uses the agent the upload names, else the workspace default", () => {
  expect(conversionAgent({ provider: " claude-code ", model: "opus" })).toEqual({ provider: "claude-code", model: "opus" });
  expect(conversionAgent({ provider: "", model: "" })).toEqual({ provider: "opencode", model: null });
  vi.mocked(loadConfig).mockReturnValue({ provider: "claude-code" });
  expect(conversionAgent({})).toEqual({ provider: "claude-code", model: null });
});
