---
name: work-tracker-outreach-tracker
description: >-
  Review open LinkedIn outreach and run the follow-up lifecycle: compute what's
  due today (gentle nudges, invitation withdrawals, close-outs), draft the text
  for each, and detect replies — all surfaced for explicit user approval. Never
  auto-sends. Updates Work Tracker's outreach memory and InMail-credit budget as
  actions are taken. Good for a scheduled daily run. Part of the Work Tracker job
  search toolkit.
---

Use the private Work Tracker workspace and `$WORK_TRACKER_HOME` for data. Read only the bundled `work-tracker-*` skills. Use the `linkedin` MCP server passed to this session (inspect its advertised tool schemas before calling it) and the `agent-browser` CLI for browser automation. `agent-browser` connects automatically to Work Tracker's managed Chrome browser; use `open`, `wait`, `snapshot -i`, `batch --json --omit-command`, `fill`, `select`, `click`, `upload`, `press`, `dialog accept`, and `screenshot`, and refresh `@eN` refs after page changes.


# Outreach Tracker

Drive the outreach follow-up lifecycle from Work Tracker's relationship memory: find
what needs action today, draft each message/withdrawal/close, and apply the
state change once the user approves. This is the companion to `work-tracker-recruiter-outreach`
(which *initiates* outreach and records attempts); the tracker *maintains* them.

## Core principle: draft + ask, never auto-send

`require_send_consent` is on by default. This skill **drafts** messages and
**proposes** actions; the human approves each one before anything is sent or
withdrawn on LinkedIn. Do not send, message, or withdraw without explicit
per-action consent.

## Prerequisites

- **Work Tracker CLI** — `work-tracker outreach due|update|draft|blocked|budget`
- **LinkedIn MCP** — `get_inbox`, `get_conversation` (reply detection),
  `send_message` (approved nudges)
- **`agent-browser` CLI** — for invitation withdrawal (no MCP withdraw tool exists)

## Workflow

### 1. Find what's due

```
work-tracker outreach due
```

Each line is one of three action kinds with the person, company, and reason:

- `[WITHDRAW]` — an invite has gone unaccepted past the threshold (~7d).
- `[FOLLOWUP]` — they accepted but haven't replied to your first message (~4d).
- `[CLOSE]` — your follow-up went unanswered past the grace window (~7d).

Also glance at the InMail budget so you can factor credit cost into any
InMail-based follow-ups:

```
work-tracker outreach budget
```

### 2. Detect replies FIRST (before acting on anything)

A reply rescues an attempt from any cadence — never nudge or close someone who
already responded. For each due item (and any `accepted`/`followed_up` attempt),
check the conversation:

```
get_conversation(linkedin_username = "{username}")   # or search_conversations / get_inbox
```

If they replied after your last message, mark it engaged and stop automation for
that person:

```
work-tracker outreach update --id {attemptId} --state engaged --reason "replied: {gist}"
```

> Marking `engaged` also **refunds an InMail credit** if one was spent within
> the 90-day window — the budget updates automatically.

### 3. Handle each remaining due action (with consent)

**[FOLLOWUP] — accepted, no reply:**
Draft a short, friendly nudge (≤ ~400 chars, specific, no guilt-trip) and save
it on the attempt, so it appears in Work Tracker's Follow-ups screen where the
user edits and sends it:

```
work-tracker outreach draft --id {attemptId} --message "{drafted nudge}"
```

When Work Tracker launched this run and says not to send, stop there. Otherwise,
show it to the user. On approval, send and record:

```
send_message(linkedin_username = "{username}", message = "{approved text}", confirm_send = true)
work-tracker outreach update --id {attemptId} --state followed_up --reason "gentle nudge sent"
```

**[WITHDRAW] — invite ignored:**
Explain you'll withdraw the pending invitation (recalling the note). The LinkedIn
MCP has **no withdraw tool**, so drive the browser with `agent-browser`:

```
agent-browser open "https://www.linkedin.com/mynetwork/invitation-manager/sent/"
agent-browser snapshot -i        # locate the row for {Name}
agent-browser click @eN          # click the person's "Withdraw" button
agent-browser dialog accept      # confirm if prompted
```

Then record the outcome (this also company-blocks them so they're skipped in
future `work-tracker-recruiter-outreach` runs):

```
work-tracker outreach update --id {attemptId} --state invite_ignored --reason "invite withdrawn after {N}d"
```

> Or use `work-tracker outreach withdraw --id {attemptId}` — it marks the block and,
> if the browser step couldn't be confirmed, degrades gracefully (the invite may
> still linger on LinkedIn; the block bookkeeping still happens).
>
> **Caveats to tell the user:** LinkedIn blocks re-inviting a withdrawn person
> for ~3 weeks; weekly invite limits still apply; sent notes can't be edited
> (only withdrawn).

**[CLOSE] — follow-up exhausted:**
No send needed. Mark unresponsive (company-blocks them):

```
work-tracker outreach update --id {attemptId} --state unresponsive --reason "no reply after follow-up"
```

### 4. Summarize

Present a short table of what was done and what's pending approval:

| Person | Company | Action | Status |
|---|---|---|---|
| Name | Company | FOLLOWUP / WITHDRAW / CLOSE / ENGAGED | sent / withdrawn / closed / awaiting approval |

Note the updated InMail budget (credits remaining vs reserve floor) if any
InMail action was taken or refunded.

## Notes

- A block is scoped to **(person, company URN)** and expires after the configured
  cooldown (default 9 months) — the tracker doesn't permanently burn a contact.
- Reply detection is best-effort; if the inbox tools can't confirm a reply, fall
  back to asking the user "did {Name} reply?" before nudging or closing.
- This skill is safe to run on a daily schedule: with consent gating on, the
  worst case is a list of drafts awaiting your approval.
