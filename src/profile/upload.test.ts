import { createHash } from "node:crypto";
import * as fs from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { profileAssets } from "./assets.ts";
import { readBbox } from "./linkedin/bbox.ts";
import { isLinkedInExport } from "./linkedin/detect.ts";
import { profileSource, replaceProfile } from "./resume-store.ts";
import type { StructuredSource } from "./types.ts";
import { safeName, saveConvertedResume, uploadProfileFile } from "./upload.ts";

vi.mock("../paths.ts", () => ({ paths: { profile: "/profile" } }));
vi.mock("./assets.ts", () => ({ MAX_ASSETS: 2, MAX_ASSET_BYTES: 64, profileAssets: vi.fn() }));
vi.mock("./resume-store.ts", () => ({ profileSource: vi.fn(), replaceProfile: vi.fn() }));
vi.mock("./linkedin/bbox.ts", () => ({ readBbox: vi.fn(async (path: string) => [{ path }]) }));
vi.mock("./linkedin/detect.ts", () => ({ isLinkedInExport: vi.fn() }));

const files = new Map<string, Buffer>();
const pdf = (text = "one") => Buffer.from(`%PDF-1.7 ${text}`);
const linkedin = (text = "export") => pdf(`linkedin ${text}`);
const body = (name: string, bytes: Buffer, replace?: boolean) => ({ name, base64: bytes.toString("base64"), ...(replace === undefined ? {} : { replace }) });
let source: StructuredSource | null;
beforeEach(() => {
  files.clear();
  source = null;
  vi.mocked(profileSource).mockImplementation(() => source);
  vi.mocked(replaceProfile).mockReset();
  vi.mocked(isLinkedInExport).mockImplementation(pages => files.get((pages[0] as unknown as { path: string }).path)!.includes("linkedin"));
  vi.mocked(profileAssets).mockImplementation(dir => ({ warnings: [], assets: [...files].filter(([path]) => path.startsWith(`${dir}/`) && path.endsWith(".pdf")).map(([path, bytes]) => ({ file: path.slice(dir.length + 1), path, sha256: createHash("sha256").update(bytes).digest("hex") })) }));
  vi.mocked(fs.existsSync).mockImplementation(path => files.has(String(path)));
  vi.mocked(fs.readFileSync).mockImplementation(((path: string) => files.get(String(path))!) as typeof fs.readFileSync);
  vi.mocked(fs.mkdirSync).mockReturnValue(undefined);
  vi.mocked(fs.rmSync).mockImplementation(path => { files.delete(String(path)); });
  vi.mocked(fs.writeFileSync).mockImplementation((path, bytes) => { files.set(String(path), Buffer.from(bytes as Buffer)); });
  vi.spyOn(fs, "renameSync").mockImplementation((from, to) => { files.set(String(to), files.get(String(from))!); files.delete(String(from)); });
});

test("keeps only a safe base name", () => {
  expect(safeName("../../etc/resume.pdf")).toBe("resume.pdf");
  expect(safeName("C:\\Users\\me\\cv.pdf")).toBe("cv.pdf");
  expect(safeName("..hidden\u0007.pdf")).toBe("hidden.pdf");
  for (const name of ["", "...", undefined, "a".repeat(201)]) expect(() => safeName(name)).toThrow("Choose a file with a valid name.");
});

test("creates the profile folder and copies a LinkedIn export into it atomically", async () => {
  expect(await uploadProfileFile(body("Profile.PDF", linkedin()))).toEqual({ dir: "/profile", result: { file: "Profile.pdf", kind: "pdf", status: "added" }, linkedin: true });
  expect(fs.mkdirSync).toHaveBeenCalledWith("/profile", { recursive: true, mode: 0o700 });
  expect([...files.keys()]).toEqual(["/profile/Profile.pdf"]);
  expect(fs.writeFileSync).toHaveBeenCalledWith(expect.stringMatching(/^\/profile\/\.upload-.+\.tmp$/), linkedin(), { mode: 0o600, flag: "wx" });
});

test("recognizes the same bytes, renames a different file with the same name and limits the count", async () => {
  await uploadProfileFile(body("profile.pdf", linkedin()));
  expect((await uploadProfileFile(body("copy.pdf", linkedin()))).result).toEqual({ file: "profile.pdf", kind: "pdf", status: "unchanged" });
  expect((await uploadProfileFile(body("profile.pdf", linkedin("two")))).result.file).toBe("profile (2).pdf");
  await expect(uploadProfileFile(body("third.pdf", linkedin("three")))).rejects.toThrow("The profile already has 2 PDFs.");
});

test("rejects a file that does not match the chosen source, fake PDFs, empty and oversized files", async () => {
  await expect(uploadProfileFile(body("resume.docx", pdf()))).rejects.toThrow("Choose your LinkedIn PDF (profile → More → Save to PDF).");
  await expect(uploadProfileFile({ ...body("resume.docx", pdf()), source: "resume" })).rejects.toThrow("Choose your resume as a PDF.");
  await expect(uploadProfileFile({ ...body("resume.pdf", pdf()), source: "data" })).rejects.toThrow("Choose a .json resume data file.");
  await expect(uploadProfileFile({ ...body("resume.pdf", pdf()), source: "word" })).rejects.toThrow("Choose LinkedIn PDF, resume data or resume PDF.");
  await expect(uploadProfileFile(body("resume.pdf", Buffer.from("hello")))).rejects.toThrow("resume.pdf is not a PDF.");
  await expect(uploadProfileFile({ name: "resume.pdf", base64: "" })).rejects.toThrow("The file is empty.");
  await expect(uploadProfileFile({ name: "resume.pdf", base64: "====" })).rejects.toThrow("The file is empty.");
  await expect(uploadProfileFile({ name: "resume.pdf", base64: 3 })).rejects.toThrow("The file is empty.");
  await expect(uploadProfileFile(body("resume.pdf", Buffer.alloc(65, 1)))).rejects.toThrow("Files must be 20 MB or smaller.");
  await expect(uploadProfileFile({ name: "resume.pdf", base64: "A".repeat(200) })).rejects.toThrow("Files must be 20 MB or smaller.");
  // Another resume chosen as the LinkedIn export is never kept as reference text.
  await expect(uploadProfileFile(body("cv.pdf", pdf()))).rejects.toThrow('cv.pdf is not a LinkedIn "Save to PDF" export. Choose Resume PDF to import any other resume.');
  expect(files.size).toBe(0);
});

test("validates resume data and saves it as the profile, without keeping the file", async () => {
  await expect(uploadProfileFile(body("data.json", Buffer.from("{")))).rejects.toThrow("Invalid resume data");
  await expect(uploadProfileFile(body("data.json", Buffer.from('{"work":{}}')))).rejects.toThrow("work must be an array.");
  expect(replaceProfile).not.toHaveBeenCalled();
  expect(await uploadProfileFile(body("mine.json", Buffer.from('{"skills":["ReactJs"]}')))).toEqual({ dir: "/profile", result: { file: "mine.json", kind: "data", status: "added" }, linkedin: false });
  expect(replaceProfile).toHaveBeenCalledWith({ skills: [{ name: "ReactJs", group: "Outros" }] }, { kind: "data", file: "mine.json" });
  expect(files.size).toBe(0);
});

test("a data file replaces the LinkedIn export, or other data, only when confirmed", async () => {
  files.set("/profile/export.pdf", linkedin());
  source = { kind: "linkedin", file: "export.pdf" };
  const data = Buffer.from('{"skills":["Rust"]}');
  expect((await uploadProfileFile(body("data.json", data))).result).toEqual({ file: "data.json", kind: "data", status: "replace_required", replaces: "export.pdf" });
  expect([...files.keys()]).toEqual(["/profile/export.pdf"]);
  expect(replaceProfile).not.toHaveBeenCalled();
  expect((await uploadProfileFile(body("data.json", data, true))).result.status).toBe("added");
  // The replaced export leaves the folder, so it is not kept as reference text.
  expect(files.size).toBe(0);
  source = { kind: "data", file: "data.json" };
  const next = Buffer.from('{"skills":["Go"]}');
  expect((await uploadProfileFile(body("next.json", next))).result).toEqual({ file: "next.json", kind: "data", status: "replace_required", replaces: "data.json" });
  expect((await uploadProfileFile(body("next.json", next, true))).result.status).toBe("added");
  expect(vi.mocked(replaceProfile).mock.calls.map(([, to]) => to.file)).toEqual(["data.json", "next.json"]);
});

test("a LinkedIn export replaces the current source only when confirmed", async () => {
  source = { kind: "data", file: "mine.json" };
  expect((await uploadProfileFile(body("Profile.pdf", linkedin()))).result).toEqual({ file: "Profile.pdf", kind: "pdf", status: "replace_required", replaces: "mine.json" });
  expect(files.size).toBe(0);
  expect(await uploadProfileFile(body("Profile.pdf", linkedin(), true))).toEqual({ dir: "/profile", result: { file: "Profile.pdf", kind: "pdf", status: "added" }, linkedin: true });
  // A newer export replaces the older one in the folder too.
  source = { kind: "linkedin", file: "Profile.pdf" };
  expect((await uploadProfileFile(body("Newer.pdf", linkedin("newer"), true))).linkedin).toBe(true);
  expect([...files.keys()]).toEqual(["/profile/Newer.pdf"]);
});

test("a resume PDF is handed to the agent after the replace is confirmed, without entering the folder", async () => {
  const resume = (name: string, bytes: Buffer, replace?: boolean) => ({ ...body(name, bytes, replace), source: "resume" });
  expect(await uploadProfileFile(resume("cv.pdf", pdf()))).toEqual({ dir: "/profile", result: { file: "cv.pdf", kind: "pdf", status: "converting" }, linkedin: false, convert: { file: "cv.pdf", bytes: pdf() } });
  source = { kind: "linkedin", file: "Profile.pdf" };
  expect((await uploadProfileFile(resume("cv.pdf", pdf()))).result).toEqual({ file: "cv.pdf", kind: "pdf", status: "replace_required", replaces: "Profile.pdf" });
  expect((await uploadProfileFile(resume("cv.pdf", pdf(), true))).result.status).toBe("converting");
  expect(files.size).toBe(0);
  // An unreadable PDF is converted too: the agent can read the PDF itself.
  vi.mocked(readBbox).mockRejectedValueOnce(new Error("pdftotext missing"));
  expect((await uploadProfileFile(resume("scan.pdf", pdf("scan"), true))).result.status).toBe("converting");
  // A LinkedIn export chosen as a resume is imported directly.
  expect(await uploadProfileFile(resume("Export.pdf", linkedin(), true))).toMatchObject({ result: { status: "added", warnings: ["This PDF is a LinkedIn export, so it was imported directly, without the agent."] }, linkedin: true });
  // The resume the profile already comes from is unchanged.
  files.set("/profile/cv.pdf", pdf());
  source = { kind: "resume", file: "cv.pdf" };
  expect((await uploadProfileFile(resume("again.pdf", pdf()))).result).toEqual({ file: "cv.pdf", kind: "pdf", status: "unchanged" });
});

test("the temporary file goes when the rename fails", async () => {
  vi.mocked(fs.renameSync).mockImplementation(() => { throw new Error("EXDEV"); });
  await expect(uploadProfileFile(body("Profile.pdf", linkedin()))).rejects.toThrow("EXDEV");
  expect(files.size).toBe(0);
});

test("saves a converted resume as the profile, replacing the previous source", async () => {
  files.set("/profile-imports/1/resume.pdf", pdf());
  files.set("/profile/Profile.pdf", linkedin());
  source = { kind: "linkedin", file: "Profile.pdf" };
  expect(await saveConvertedResume("/profile-imports/1/resume.pdf", "cv.pdf", { name: "Ana" })).toBe("cv.pdf");
  expect(replaceProfile).toHaveBeenCalledWith({ name: "Ana" }, { kind: "resume", file: "cv.pdf" });
  expect([...files.keys()].filter(path => path.startsWith("/profile/"))).toEqual(["/profile/cv.pdf"]);
  // The same PDF keeps its name; a failed save removes only a PDF it added.
  source = { kind: "resume", file: "cv.pdf" };
  expect(await saveConvertedResume("/profile-imports/1/resume.pdf", "other.pdf", { name: "Ana" })).toBe("cv.pdf");
  files.set("/profile-imports/2/resume.pdf", pdf("two"));
  vi.mocked(replaceProfile).mockImplementationOnce(() => { throw new Error("disk full"); });
  await expect(saveConvertedResume("/profile-imports/2/resume.pdf", "two.pdf", {})).rejects.toThrow("disk full");
  expect([...files.keys()].filter(path => path.startsWith("/profile/"))).toEqual(["/profile/cv.pdf"]);
});
