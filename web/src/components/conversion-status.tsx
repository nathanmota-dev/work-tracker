import { useState } from "react"
import { CircleAlert, CircleCheck, LoaderCircle, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { ResumeConversion } from "@/lib/profile-sources"

type Phase = ResumeConversion["phase"]
const STEPS: { phase: Phase; label: string }[] = [
  { phase: "extracting", label: "Reading the text" },
  { phase: "converting", label: "Structuring with your agent" },
  { phase: "fallback", label: "Reading the PDF itself" },
]
/** How far a running conversion is; the PDF step shows only once the text attempt failed or found no text. */
function Steps({ phase }: { phase: Phase }) {
  const at = STEPS.findIndex(step => step.phase === phase)
  const steps = phase === "fallback" ? STEPS : STEPS.slice(0, 2)
  return <ol className="mt-2 space-y-1 text-xs" aria-label="Conversion steps">
    {steps.map((step, index) => {
      const state = phase === "fallback" && step.phase === "converting" ? "fell back" : index < at ? "done" : index === at ? "active" : "next"
      return <li key={step.phase} className={cn("flex items-center gap-1.5", state === "next" || state === "fell back" ? "text-muted-foreground" : "text-foreground")} aria-current={state === "active" ? "step" : undefined}>
        {state === "done" ? <CircleCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" /> : state === "active" ? <LoaderCircle className="size-3.5 animate-spin" /> : state === "fell back" ? <CircleAlert className="size-3.5" /> : <span className="size-3.5 rounded-full border" />}
        {state === "fell back" ? "The text could not be used" : step.label}
      </li>
    })}
  </ol>
}

const SHOWN = 4
function Warnings({ warnings }: { warnings: string[] }) {
  const [all, setAll] = useState(false)
  if (!warnings.length) return null
  const shown = all ? warnings : warnings.slice(0, SHOWN)
  return <div className="mt-2 space-y-1 text-xs text-muted-foreground">
    <ul className="list-disc space-y-0.5 pl-4">{shown.map(warning => <li key={warning}>{warning}</li>)}</ul>
    {warnings.length > SHOWN && <button type="button" className="underline" onClick={() => setAll(value => !value)}>{all ? "Show less" : `Show ${warnings.length - SHOWN} more`}</button>}
  </div>
}

/**
 * The resume PDF the default agent is converting into the profile: its steps
 * and a Cancel button while it runs, then what it left out or why it failed.
 */
export function ConversionStatus({ conversion, busy, onCancel, onDismiss }: { conversion: ResumeConversion; busy: boolean; onCancel: () => void; onDismiss: () => void }) {
  const running = conversion.phase !== "done" && conversion.phase !== "failed"
  const tone = conversion.phase === "failed" ? "border-destructive/50 bg-destructive/5" : conversion.phase === "done" ? "border-emerald-500/50 bg-emerald-500/5" : "bg-card"
  return <section aria-label="Resume conversion" className={cn("rounded-lg border p-3 text-sm", tone)}>
    <div className="flex items-start gap-3">
      <div className="min-w-0 flex-1">
        {running && <p role="status" className="font-medium">Converting <span className="break-all">{conversion.file}</span> into your profile…</p>}
        {conversion.phase === "done" && <p role="status" className="flex items-start gap-1.5 font-medium text-emerald-700 dark:text-emerald-400"><CircleCheck className="mt-0.5 size-4 shrink-0" /><span>Your profile was imported from <span className="break-all">{conversion.file}</span>. Review it below.</span></p>}
        {conversion.phase === "failed" && <p role="alert" className="flex items-start gap-1.5 text-destructive"><CircleAlert className="mt-0.5 size-4 shrink-0" /><span>Could not convert <span className="break-all">{conversion.file}</span>: {conversion.error} Your profile was not changed.</span></p>}
        {running && <Steps phase={conversion.phase} />}
        <Warnings warnings={conversion.warnings} />
      </div>
      {running
        ? <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onCancel}>Cancel</Button>
        : <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label="Dismiss conversion result" disabled={busy} onClick={onDismiss}><X /></Button>}
    </div>
  </section>
}
