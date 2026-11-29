import * as fs from "node:fs";
import { beforeEach, expect, test, vi } from "vitest";
import { conversionFolder, readResult, removeConversionFolder, writeManifest } from "./manifest.ts";

vi.mock("../../paths.ts", () => ({ paths: { profileImports: "/home/profile-imports" } }));

const files = new Map<string, string>();
beforeEach(() => {
  files.clear();
  vi.mocked(fs.mkdirSync).mockReturnValue(undefined);
  vi.mocked(fs.writeFileSync).mockImplementation((path, value) => { files.set(String(path), String(value)); });
  vi.mocked(fs.rmSync).mockImplementation(path => { files.delete(String(path)); });
  vi.mocked(fs.existsSync).mockImplementation(path => files.has(String(path)));
  vi.mocked(fs.readFileSync).mockImplementation(((path: string) => files.get(path)) as unknown as typeof fs.readFileSync);
});

test("creates a private working folder with the uploaded PDF and removes it", () => {
  expect(conversionFolder("c1", Buffer.from("%PDF"))).toEqual({ root: "/home/profile-imports/c1", pdfPath: "/home/profile-imports/c1/resume.pdf" });
  expect(fs.mkdirSync).toHaveBeenCalledWith("/home/profile-imports/c1", { recursive: true, mode: 0o700 });
  expect(fs.writeFileSync).toHaveBeenCalledWith("/home/profile-imports/c1/resume.pdf", Buffer.from("%PDF"), { mode: 0o600 });
  removeConversionFolder("/home/profile-imports/c1");
  expect(fs.rmSync).toHaveBeenCalledWith("/home/profile-imports/c1", { recursive: true, force: true });
});

test("writes each attempt's manifest after removing an earlier result", () => {
  files.set("/r/result.json", "{}");
  expect(writeManifest("/r", { mode: "pdf", file: "cv.pdf", pdfPath: "/r/resume.pdf" })).toBe("/r/manifest-pdf.json");
  expect(files.has("/r/result.json")).toBe(false);
  expect(JSON.parse(files.get("/r/manifest-pdf.json")!)).toEqual({ mode: "pdf", file: "cv.pdf", pdfPath: "/r/resume.pdf", resultPath: "/r/result.json" });
});

test("reads the agent's resume data, tolerating a Markdown fence, and rejects a missing or malformed one", () => {
  expect(() => readResult("/r")).toThrow("The agent did not write the profile.");
  files.set("/r/result.json", '```json\n{ "name": "Ana", "skills": ["Go"] }\n```');
  expect(readResult("/r")).toEqual({ name: "Ana", skills: [{ name: "Go", group: "Outros" }] });
  files.set("/r/result.json", "Here is the profile");
  expect(() => readResult("/r")).toThrow("Invalid resume data");
  files.set("/r/result.json", '{ "work": {} }');
  expect(() => readResult("/r")).toThrow("work must be an array.");
});
