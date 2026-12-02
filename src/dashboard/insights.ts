import type { Submission } from "./submissions.ts";
import type { DashboardInsights, Insight, InsightGroup } from "./types.ts";

/** Submissions needed before any pattern is shown; fewer would read as noise. */
export const INSIGHT_MINIMUM = 15;
/** Each side of a comparison needs this many applications to be shown. */
export const GROUP_MINIMUM = 3;

function group(label: string, items: Submission[]): InsightGroup {
  const replied = items.filter((item) => item.replied).length;
  return { label, total: items.length, rate: items.length ? Math.round((replied / items.length) * 100) : 0 };
}

/** A two-sided comparison of reply rates, or nothing when either side is too small. */
function compare(key: Insight["key"], first: [string, Submission[]], second: [string, Submission[]]): Insight[] {
  if (first[1].length < GROUP_MINIMUM || second[1].length < GROUP_MINIMUM) return [];
  return [{ key, groups: [group(...first), group(...second)] }];
}

/**
 * Reply rates split by what the user controls: the ranking verdict of the role,
 * whether they also reached someone at the company, and the resume's ATS match.
 */
export function insights(items: Submission[]): DashboardInsights {
  const base = items.length;
  if (base < INSIGHT_MINIMUM) return { base, minimum: INSIGHT_MINIMUM, items: [] };
  const ranked = items.filter((item) => item.verdict);
  const scored = items.filter((item) => item.ats_band);
  return {
    base,
    minimum: INSIGHT_MINIMUM,
    items: [
      ...compare("fit",
        ["Strong Fit", ranked.filter((item) => item.verdict === "Strong Fit")],
        ["Other fits", ranked.filter((item) => item.verdict !== "Strong Fit")]),
      ...compare("contact",
        ["With a contact", items.filter((item) => item.contacted)],
        ["Without", items.filter((item) => !item.contacted)]),
      ...compare("ats",
        ["Strong ATS match", scored.filter((item) => item.ats_band === "strong")],
        ["Partial or weak", scored.filter((item) => item.ats_band !== "strong")]),
    ],
  };
}
