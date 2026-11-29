import { CheckCircle2, CircleAlert, CircleDashed } from "lucide-react"
import { cn } from "@/lib/utils"
import { diagnosticBlocks, type Check } from "@/lib/integrations"

export type AgentState = "ready" | "failed" | "missing" | "untested"

/** The readiness badge of an agent, shared by onboarding and Agent › Preferences. */
export const agentBadges: Record<AgentState, { label: string; className: string }> = {
  ready: { label: "Ready", className: "border-transparent bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" },
  failed: { label: "Test failed", className: "border-transparent bg-destructive/10 text-destructive" },
  missing: { label: "Not installed", className: "text-muted-foreground" },
  untested: { label: "Not tested", className: "text-muted-foreground" },
}

const checkIcon = (check: Check) => check.state === "ready" ? CheckCircle2 : ["unverified", "skipped"].includes(check.state) ? CircleDashed : CircleAlert

/** Each stage of an agent diagnostic with a passed, skipped or blocking icon. */
export function DiagnosticChecks({ checks, className }: { checks: Check[]; className?: string }) {
  return (
    <ul aria-label="Diagnostic results" className={cn("space-y-1.5 text-xs", className)}>
      {checks.map((check, index) => {
        const Icon = checkIcon(check)
        return (
          <li key={index} className="flex gap-2">
            <Icon aria-hidden className={cn("mt-px size-3.5 shrink-0", check.state === "ready" ? "text-emerald-600 dark:text-emerald-400" : diagnosticBlocks(check) ? "text-destructive" : "text-muted-foreground")} />
            <span><span className="font-medium capitalize">{check.stage}</span> — {check.message}</span>
          </li>
        )
      })}
    </ul>
  )
}
