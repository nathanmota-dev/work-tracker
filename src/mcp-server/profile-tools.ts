import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { listAnswerVariants } from "../answers/store.ts";
import type { Database } from "../db/sqlite.ts";
import { gateProfile } from "../gates/profile-store.ts";
import { loadConfig, paths } from "../paths.ts";
import { recordMetrics, type ProfileMetrics } from "../profile/metrics.ts";
import { readProfileData } from "../profile/resume-store.ts";
import { READ, read, run, WRITE, type Outcome } from "./tool.ts";

/** Entries of the experience bank, as paths: the agent opens only the ones it needs. */
function experienceFiles(): string[] {
  const dir = join(paths.home, "experience");
  return existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(".md")).sort().map((name) => join(dir, name)) : [];
}

/** The candidate's facts. Demographic answers are never included: only the user fills those in. */
export function candidateProfile(d: Database) {
  const { languages, eligibility } = gateProfile(d);
  return {
    linkedin_username: loadConfig().username ?? null,
    resume: readProfileData(),
    answers: listAnswerVariants(d).filter((answer) => answer.category !== "eeo" && answer.value?.trim()).map(({ key, value, language }) => ({ key, value, language })),
    deal_breakers: { languages: languages.map(({ language, level, notes }) => ({ language, level, notes })), eligibility },
    experience_files: experienceFiles(),
  };
}

type Breakdown = Record<string, string>;
export function saveMetrics(d: Database, { breakdown, ...values }: Omit<ProfileMetrics, "breakdown_json" | "captured_at"> & { breakdown?: Breakdown }): Outcome<{ id: number }> {
  if (!Object.values(values).some((value) => value !== undefined)) throw new Error("Provide at least one value that was actually retrieved.");
  return { value: { id: recordMetrics(d, { ...values, breakdown_json: breakdown && JSON.stringify(breakdown) }) }, changed: ["profile_metrics"] };
}

export function listMetrics(d: Database, limit: number) {
  const rows = d.query(`SELECT captured_at, search_appearances, profile_views, post_impressions, connections, score, breakdown_json
    FROM profile_metrics ORDER BY captured_at DESC, id DESC LIMIT ?`).all(limit) as (Record<string, unknown> & { breakdown_json: string | null })[];
  return rows.map(({ breakdown_json, ...row }) => ({ ...row, breakdown: parsed(breakdown_json) }));
}

/** The CLI accepts any text as a breakdown, so an invalid one is returned as it was saved. */
function parsed(json: string | null): unknown {
  if (json === null) return null;
  try { return JSON.parse(json); } catch { return json; }
}

const count = () => z.number().int().min(0).optional();

export function registerProfileTools(server: McpServer): void {
  server.registerTool("get_candidate_profile", {
    description: "Read the user's resume, saved answers, languages, work eligibility and experience files. Read it once before assessing or ranking jobs. A fact that is not here must not be assumed.",
    annotations: READ,
  }, () => read(candidateProfile));
  server.registerTool("list_profile_metrics", {
    description: "Read past LinkedIn profile snapshots, newest first.",
    inputSchema: { limit: z.number().int().min(1).max(100).default(10) },
    annotations: READ,
  }, ({ limit }) => read((d) => listMetrics(d, limit)));
  server.registerTool("record_profile_metrics", {
    description: "Save a LinkedIn profile snapshot for the progress chart. Pass only values you actually retrieved; never use zero for a missing one.",
    inputSchema: {
      search_appearances: count(), profile_views: count(), post_impressions: count(), connections: count(),
      score: z.number().int().min(0).max(100).optional().describe("Your audit score"),
      breakdown: z.record(z.string(), z.string()).optional().describe('Short status per audited signal, e.g. {"headline":"strong","languages":"empty"}'),
    },
    annotations: WRITE,
  }, (input) => run((d) => saveMetrics(d, input)));
}
