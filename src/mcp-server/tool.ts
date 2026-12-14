import { z } from "zod";
import { closeDb, db } from "../db/index.ts";
import { notifyChange } from "../db/notify.ts";
import type { Database } from "../db/sqlite.ts";

/** Result of a call; `changed` lists the tables whose screens must refresh. */
export interface Outcome<T> { value: T; changed: string[] }

/** Annotations of a tool that only reads Work Tracker. */
export const READ = { readOnlyHint: true, openWorldHint: false };
/** Annotations of a tool that adds or edits records without deleting any. */
export const WRITE = { destructiveHint: false, openWorldHint: false };

export const keys = <T extends string>(choices: Record<T, string>) => Object.keys(choices) as [T, ...T[]];
export const text = () => z.string().trim().min(1);
export const recordId = (what: string) => z.number().int().positive().describe(what);

/**
 * Run one call on a fresh connection. An agent can keep this process open for
 * hours, while the app may migrate the database or restore a backup over it.
 */
export async function run<T>(call: (d: Database) => Outcome<T>) {
  let outcome: Outcome<T>;
  try { outcome = call(db()); } finally { closeDb(); }
  for (const table of outcome.changed) await notifyChange(table);
  return { content: [{ type: "text" as const, text: JSON.stringify(outcome.value, null, 2) }] };
}

/** Run a call that writes nothing. */
export const read = <T>(call: (d: Database) => T) => run((d) => ({ value: call(d), changed: [] }));
