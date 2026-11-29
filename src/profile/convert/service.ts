import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { loadConfig } from "../../paths.ts";
import { runCommand } from "../../preparation/command.ts";
import type { ExecutionSlot } from "../../preparation/executor.ts";
import { PreparationError } from "../../preparation/resume-data.ts";
import type { ResumeConversion } from "../types.ts";
import { groundProfile } from "./ground.ts";
import { conversionFolder, readResult, removeConversionFolder, writeManifest } from "./manifest.ts";

type Data = Record<string, unknown>;
/** Text with fewer visible characters is treated as a scanned PDF: the agent reads the PDF itself. */
export const MIN_TEXT = 150;
const MAX_TEXT = 40000;

/** The agent the conversion runs with; the default agent when the request names none. */
export interface ConversionAgent { provider: string; model: string | null }
/** Saves a converted profile and its PDF; returns the name the PDF was saved under. */
export type SaveConversion = (pdfPath: string, file: string, data: Data) => Promise<string>;

/**
 * The agent the upload names, or the workspace default (`provider` in
 * config.json, else opencode) with the provider's default model.
 */
export function conversionAgent(body: Record<string, unknown>): ConversionAgent {
  const provider = typeof body.provider === "string" && body.provider.trim() ? body.provider.trim() : loadConfig().provider ?? "opencode";
  const model = typeof body.model === "string" && body.model.trim() ? body.model.trim() : null;
  return { provider, model };
}

/** The PDF text with its lines kept, so the agent sees the resume's structure. */
export function resumeText(raw: string): string {
  return raw.normalize("NFC").replace(/\f/g, "\n").split("\n").map(line => line.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT);
}
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error)).split("\n")[0]!.slice(0, 500);

/**
 * Turns any resume PDF into the profile with the agent. The text extracted
 * from the PDF goes first, as it is faster and cheaper; when that fails, or
 * the PDF has no text, the agent reads the PDF itself. Every value it writes
 * is checked against the resume text (`groundProfile`), so nothing it invents
 * reaches the profile. The saved profile changes only when a conversion
 * succeeds. It shares the single agent execution with Apply and variants.
 */
export class ResumeConversionService {
  private current: ResumeConversion | null = null;
  constructor(private slot: ExecutionSlot, private broadcast: (event: unknown) => void, private blocked: () => boolean = () => false) {}

  get state(): ResumeConversion | null { return this.current ? { ...this.current, warnings: [...this.current.warnings] } : null; }
  get running(): boolean { return !!this.current && this.current.phase !== "done" && this.current.phase !== "failed"; }

  /** Start converting `pdf`; resolves at once, the conversion goes on in the background. */
  start(file: string, pdf: Buffer, agent: ConversionAgent, save: SaveConversion): ResumeConversion {
    if (this.blocked()) throw new PreparationError("Finish or cancel the active execution or diagnostic first.", 409);
    this.slot.assertIdle();
    const id = randomUUID();
    const { root, pdfPath } = conversionFolder(id, pdf);
    this.current = { id, file, phase: "extracting", error: null, warnings: [], startedAt: new Date().toISOString() };
    this.slot.start(id, "conversion", async signal => {
      const { data, warnings } = await this.convert(id, root, pdfPath, agent, signal);
      signal.throwIfAborted();
      const saved = await save(pdfPath, file, data);
      this.update(id, { phase: "done", file: saved, warnings });
    }, (error, cancelled) => this.update(id, cancelled ? null : { phase: "failed", error: reason(error) }), () => {
      removeConversionFolder(root);
      this.changed();
    });
    this.changed();
    return this.state!;
  }

  /** Stop the active conversion; the saved profile stays as it was. */
  async cancel(): Promise<void> {
    if (!this.running || !this.slot.activeFor("conversion")) throw new PreparationError("No resume is being converted.", 409);
    await this.slot.cancel();
  }

  /** Clear the outcome of a finished conversion. */
  dismiss(): void {
    if (this.running) return;
    this.current = null;
    this.changed();
  }

  private async convert(id: string, root: string, pdfPath: string, agent: ConversionAgent, signal: AbortSignal): Promise<{ data: Data; warnings: string[] }> {
    const text = await this.extract(pdfPath, signal);
    const scanned = text.replace(/\s+/g, "").length < MIN_TEXT;
    const file = this.current!.file;
    let first = "";
    if (!scanned) {
      this.update(id, { phase: "converting" });
      const textPath = join(root, "source.txt");
      writeFileSync(textPath, text, { mode: 0o600 });
      try { return await this.attempt(id, root, { mode: "text", file, textPath, pdfPath }, text, agent, signal); }
      catch (error) {
        signal.throwIfAborted();
        first = reason(error);
      }
    }
    this.update(id, { phase: "fallback" });
    try {
      const result = await this.attempt(id, root, { mode: "pdf", file, pdfPath }, scanned ? null : text, agent, signal);
      const note = scanned ? ["The PDF has no readable text, so the agent read it directly. Review your profile before using it."] : [`Reading the text failed (${first}), so the agent read the PDF directly.`];
      return { data: result.data, warnings: [...note, ...result.warnings] };
    } catch (error) {
      signal.throwIfAborted();
      throw new Error(first ? `${first} Reading the PDF directly also failed: ${reason(error)}` : reason(error), { cause: error });
    }
  }

  /** The PDF's text in reading order; "" when it has none or cannot be read, so the agent reads the PDF instead. */
  private async extract(pdfPath: string, signal: AbortSignal): Promise<string> {
    try { return resumeText(await runCommand("pdftotext", ["-q", "-enc", "UTF-8", pdfPath, "-"], undefined, signal, 30000)); }
    catch { signal.throwIfAborted(); return ""; }
  }

  private async attempt(id: string, root: string, manifest: Parameters<typeof writeManifest>[1], text: string | null, agent: ConversionAgent, signal: AbortSignal) {
    const manifestPath = writeManifest(root, manifest);
    if (!await this.slot.runAgent(agent.provider, agent.model, "resume-import", { runId: id, manifestPath }, signal)) throw new Error("The agent is waiting for a sign-in.");
    return groundProfile(readResult(root), text);
  }

  private update(id: string, patch: Partial<ResumeConversion> | null): void {
    if (this.current?.id !== id) return;
    this.current = patch ? { ...this.current, ...patch } : null;
    this.changed();
  }
  private changed(): void { this.broadcast({ type: "changed", table: "profile_imports" }); }
}
