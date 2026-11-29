/**
 * Interview columns, kept apart so `schema.ts` stays within the file-size limit.
 * `duration_minutes` is the length shown on the Interviews calendar; NULL means
 * the default hour. See src/interviews/http.ts.
 */
export const INTERVIEW_COLUMNS: Record<string, Record<string, string>> = {
  interviews: { duration_minutes: "INTEGER" },
};
