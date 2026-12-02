import type { Database } from "../db/sqlite.ts";
import { dueAttempts } from "../outreach/store.ts";
import { followupCandidates } from "../followups/candidates.ts";
import { pendingDeadlines } from "../deadlines/queries.ts";
import { quietApplications } from "../applications/quiet.ts";
import { QUIET_STALE_DAYS } from "../applications/types.ts";
import type { UpcomingInterview } from "./interviews.ts";
import { DAY_MS, localDate, readTime } from "./time.ts";
import type { ActionUrgency, DashboardAction } from "./types.ts";

/** Days a prepared application may wait for its portal before it counts as stuck. */
export const STUCK_DAYS = 3;
/** Interviews this close without a prep pack become an action. */
export const PREP_WINDOW_DAYS = 7;
/** Due outreach shown one by one; more than this becomes a single summary. */
const OUTREACH_ITEMS = 3;
/** InMail refund windows ending within this many days are surfaced. */
const REFUND_WINDOW_DAYS = 7;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const board = (id: number) => `#/applications?view=board&highlight=${id}`;

/** "today", "tomorrow" or "in N days" for a whole number of days ahead. */
export function inDays(days: number): string {
  return days <= 0 ? "today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

const OUTREACH_CONTEXT = {
  followup: "No reply since your first message. A short nudge often gets an answer.",
  withdraw: "The invite has gone unanswered for a while. Withdrawing it keeps your invite count healthy.",
  close: "No reply after your follow-up. Close the conversation and move on.",
} as const;

function outreachActions(d: Database, iso: string): DashboardAction[] {
  const due = dueAttempts(d, undefined, iso);
  const href = "#/contacts?tab=follow-ups";
  if (due.length > OUTREACH_ITEMS)
    return [{ key: "outreach", kind: "outreach", urgency: "today", title: `${plural(due.length, "contact")} need a follow-up`,
      context: "Accepted invites without a reply and invites to withdraw, with drafts ready to review.", cta: "Review", href }];
  return due.map(({ attempt, action }) => {
    const who = attempt.person_name ?? attempt.person_username;
    const company = attempt.company_name ? ` · ${attempt.company_name}` : "";
    const title = action.kind === "followup" ? `Follow up with ${who}${company}`
      : action.kind === "withdraw" ? `Withdraw the invite to ${who}${company}` : `Close the conversation with ${who}${company}`;
    return { key: `outreach:${attempt.id}:${action.kind}`, kind: "outreach", urgency: "today", title, context: OUTREACH_CONTEXT[action.kind], cta: "Review", href };
  });
}

function followupActions(d: Database, iso: string): DashboardAction[] {
  const { days, follow_ups, thank_yous } = followupCandidates(d, { now: iso });
  const thanks: DashboardAction[] = thank_yous.map((item) => ({
    key: `thank-you:${item.stage_event_id}`, kind: "thank-you", urgency: "today",
    title: `Send a thank-you to ${item.company_name ?? "the team"}`,
    context: `${item.stage_name} on ${localDate(new Date(item.occurred_at))}. A short note soon after keeps you top of mind.`,
    cta: "Draft note", href: board(item.id),
  }));
  // Past the sweep threshold, closing is the next step instead of another follow-up.
  const stale = quietApplications(d, { now: iso }).items;
  const recent = follow_ups.filter((item) => item.days_quiet < QUIET_STALE_DAYS);
  const actions = [...thanks];
  if (recent.length)
    actions.push({
      key: "quiet", kind: "quiet", urgency: "week",
      title: `${plural(recent.length, "application")} without a reply for ${days}+ days`,
      context: "A short follow-up to the recruiter often gets an answer.",
      cta: "Review", href: recent.length === 1 ? board(recent[0].id) : "#/applications?view=board",
    });
  if (stale.length)
    actions.push({
      key: "stale", kind: "stale", urgency: "week",
      title: `${plural(stale.length, "application")} quiet for ${QUIET_STALE_DAYS}+ days`,
      context: "No answer in two months. Close them as No response to keep the board honest.",
      cta: "Review", href: "#/applications",
    });
  return actions;
}

function deadlineActions(d: Database, at: Date): DashboardAction[] {
  return pendingDeadlines(d, localDate(at)).map((item) => {
    const role = [item.title, item.company].filter(Boolean).join(" · ") || "a saved role";
    return {
      key: `deadline:${item.kind}:${item.id}`, kind: "deadline", urgency: item.days_left <= 1 ? "today" : "week",
      title: item.kind === "job" ? `Apply to ${role}` : `Finish the application to ${role}`,
      context: item.level === "overdue" ? `The deadline passed ${plural(-item.days_left, "day")} ago.` : `The deadline is ${inDays(item.days_left)}.`,
      cta: item.kind === "job" ? "Open job" : "Continue",
      href: item.kind === "job" ? `#/jobs?selected=${item.id}` : `#/apply?applicationId=${item.id}`,
    } satisfies DashboardAction;
  });
}

const OPEN = "a.submission_status = 'not_submitted' AND COALESCE(a.tracking_status, '') != 'archived'";

function pipelineActions(d: Database, at: Date): DashboardAction[] {
  const filled = d.query(`SELECT a.id, a.fill_status FROM applications a WHERE ${OPEN} AND a.fill_status IN ('filled', 'needs_input') ORDER BY a.id`)
    .all() as { id: number; fill_status: string }[];
  const prepared = d.query(`SELECT a.id, COALESCE((SELECT MAX(t.occurred_at) FROM application_transitions t WHERE t.application_id = a.id), a.updated_at, a.created_at) AS since
    FROM applications a WHERE ${OPEN} AND a.preparation_status = 'ready' AND a.fill_status NOT IN ('filled', 'needs_input')`)
    .all() as { id: number; since: string | null }[];
  const stuck = prepared.filter((row) => {
    const since = readTime(row.since);
    return since !== null && at.getTime() - since >= STUCK_DAYS * DAY_MS;
  });
  const actions: DashboardAction[] = [];
  if (filled.length) {
    const input = filled.filter((row) => row.fill_status === "needs_input").length;
    actions.push({ key: "submit", kind: "submit", urgency: "today",
      title: `${plural(filled.length, "application")} filled and waiting for you to submit`,
      context: input ? `${plural(input, "portal")} still ${input === 1 ? "needs" : "need"} an answer from you before sending.` : "The portal is filled; review it and press submit.",
      cta: "Review", href: filled.length === 1 ? `#/apply?applicationId=${filled[0].id}` : "#/applications?status=filled" });
  }
  if (stuck.length)
    actions.push({ key: "stuck", kind: "stuck", urgency: "week",
      title: `${plural(stuck.length, "application")} stuck in Prepared`,
      context: `The resume has been ready for ${STUCK_DAYS}+ days, but the portal was never filled.`,
      cta: "Continue", href: stuck.length === 1 ? `#/apply?applicationId=${stuck[0].id}` : "#/applications?status=prepared" });
  return actions;
}

/** Display names of the interview stages the Interviews form offers; anything else is shown capitalized. */
const STAGE_LABELS: Record<string, string> = {
  recruiter: "Recruiter screen", technical: "Technical", "hiring-manager": "Hiring manager",
  "take-home": "Take-home or case", final: "Final round", offer: "Offer discussion",
};
export const stageName = (stage: string) => STAGE_LABELS[stage] ?? stage.charAt(0).toUpperCase() + stage.slice(1);

function prepActions(interviews: UpcomingInterview[], at: Date): DashboardAction[] {
  return interviews.flatMap((item) => {
    const days = Math.floor((item.time - at.getTime()) / DAY_MS);
    if (item.has_prep || days >= PREP_WINDOW_DAYS) return [];
    const urgency: ActionUrgency = days <= 2 ? "today" : "week";
    return [{
      key: `prep:${item.id}`, kind: "prep", urgency,
      title: `Prepare for ${item.company}${item.stage ? ` · ${stageName(item.stage)}` : ""}`,
      context: `Interview ${inDays(days)} and no prep pack yet.`,
      cta: "Start prep", href: `#/interview-prep?q=${encodeURIComponent(item.company)}`,
    }];
  });
}

function opportunityActions(d: Database, at: Date): DashboardAction[] {
  const strong = d.query(`SELECT j.company_name FROM jobs j JOIN job_rankings r ON r.job_id = j.id
    WHERE j.archived_at IS NULL AND j.shortlisted_at IS NULL AND r.status = 'scored' AND r.verdict = 'Strong Fit'
      AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.job_id = j.id)
    ORDER BY r.overall DESC, j.id DESC`).all() as { company_name: string | null }[];
  const until = new Date(at.getTime() + REFUND_WINDOW_DAYS * DAY_MS).toISOString();
  const refunds = (d.query(`SELECT COUNT(*) AS n FROM outreach_attempts WHERE cost_credits = 1 AND credit_refunded = 0
    AND replied_at IS NULL AND state IN ('invited', 'accepted', 'followed_up')
    AND refund_eligible_until > ? AND refund_eligible_until <= ?`).get(at.toISOString(), until) as { n: number }).n;
  const actions: DashboardAction[] = [];
  if (strong.length) {
    const names = [...new Set(strong.map((row) => row.company_name).filter(Boolean))].slice(0, 4);
    actions.push({ key: "triage", kind: "triage", urgency: "later",
      title: `${plural(strong.length, "new Strong Fit job")} to triage`,
      context: names.length ? `Including ${names.join(", ")}.` : "Ranked as a strong match for your profile.",
      cta: "Triage", href: "#/jobs?view=new" });
  }
  if (refunds)
    actions.push({ key: "inmail", kind: "inmail", urgency: "later",
      title: `${plural(refunds, "InMail credit")} close${refunds === 1 ? "s" : ""} the refund window this week`,
      context: "A reply before then returns the credit. A gentle nudge may be worth it.",
      cta: "See contacts", href: "#/contacts?tab=follow-ups" });
  return actions;
}

const ORDER: Record<ActionUrgency, number> = { today: 0, week: 1, later: 2 };

/** Everything the user can act on now, most urgent first; order within a group follows the sources. */
export function dashboardActions(d: Database, at: Date, interviews: UpcomingInterview[]): DashboardAction[] {
  const iso = at.toISOString();
  return [
    ...outreachActions(d, iso),
    ...followupActions(d, iso),
    ...deadlineActions(d, at),
    ...pipelineActions(d, at),
    ...prepActions(interviews, at),
    ...opportunityActions(d, at),
  ].map((action, index) => ({ action, index }))
    .sort((a, b) => ORDER[a.action.urgency] - ORDER[b.action.urgency] || a.index - b.index)
    .map(({ action }) => action);
}
