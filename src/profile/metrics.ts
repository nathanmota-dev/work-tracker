import { now } from "../db/index.ts";
import type { Database } from "../db/sqlite.ts";

/** One LinkedIn profile snapshot; a value that was not retrieved is left out, never zero. */
export interface ProfileMetrics {
  search_appearances?: number;
  profile_views?: number;
  post_impressions?: number;
  connections?: number;
  score?: number;
  breakdown_json?: string;
  captured_at?: string;
}

export function recordMetrics(d: Database, input: ProfileMetrics): number {
  const row = d.query(`
    INSERT INTO profile_metrics (captured_at, search_appearances, profile_views, post_impressions, connections, score, breakdown_json)
    VALUES ($at, $sa, $pv, $pi, $conn, $score, $breakdown)
    RETURNING id
  `).get({
    $at: input.captured_at ?? now(),
    $sa: input.search_appearances ?? null,
    $pv: input.profile_views ?? null,
    $pi: input.post_impressions ?? null,
    $conn: input.connections ?? null,
    $score: input.score ?? null,
    $breakdown: input.breakdown_json ?? null,
  }) as { id: number };
  return row.id;
}
