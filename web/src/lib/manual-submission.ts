import { useState } from "react"
import { boardAction } from "@/lib/application-board"
import { openApply } from "@/lib/preparation"
import { startUsing } from "@/lib/resume-choice"
import type { ApplyWorkspaceState } from "@/lib/apply-workspace"

export const SUBMISSION_CONFIRMED = "Submission confirmed. The application is now on the board in its initial stage."

/** Put the newly chosen base or saved resume in use, so the submission records it; returns its application. */
async function recordChosenResume(w: ApplyWorkspaceState, choice: string) {
  const used = await startUsing(choice, { jobId: w.search.jobId, applicationId: w.search.applicationId ?? w.run?.application_id ?? undefined })
  w.apply.context.update(previous => ({ ...previous, runId: used.id, resume: undefined }))
  openApply(w.search.jobId, used.application_id ?? undefined, used.id)
  return used.application_id ?? undefined
}

/**
 * Confirms a submission the fill agent did not make, for example a form the
 * candidate filled in their own signed-in browser. Like Advance on the board, it
 * only needs a prepared application, not a portal fill from this execution.
 * Batch reviews keep confirming through their own execution.
 */
export function useManualSubmission(w: ApplyWorkspaceState) {
  const [pending, setPending] = useState(false)
  const journey = w.details.data?.journey
  const prepared = !!journey && (journey.preparation_status === "ready" || ["filled", "needs_input"].includes(journey.fill_status))
  const available = !w.review && !w.archived && !w.submitted && journey?.submission_status !== "submitted" && (!!w.resume.replacement || prepared)
  async function confirm() {
    setPending(true); w.setError(""); w.setNotice("")
    try {
      const id = w.resume.replacement ? await recordChosenResume(w, w.resume.replacement) : journey?.id
      if (!id) throw new Error("Choose a resume before confirming the submission.")
      await boardAction("submit", { id })
      w.setNotice(SUBMISSION_CONFIRMED)
    } catch (e) { w.setError((e as Error).message) }
    finally { setPending(false); w.details.refresh() }
  }
  return { available, busy: pending || w.busy, confirm }
}
