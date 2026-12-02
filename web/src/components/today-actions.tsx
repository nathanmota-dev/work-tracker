import { useState } from "react"
import { Archive, ArrowRight, Check, CalendarX2, ClipboardCheck, Coins, GraduationCap, Hourglass, Mail, MessageSquareReply, PartyPopper, Star, TimerOff, type LucideIcon } from "lucide-react"
import { Panel } from "@/components/workspace-ui"
import { Button } from "@/components/ui/button"
import { CardBadge, type CardBadgeTone } from "@/components/opportunity-card"
import { request } from "@/lib/api"
import type { ActionKind, ActionUrgency, DashboardAction } from "@/lib/dashboard"

const ICONS: Record<ActionKind, LucideIcon> = {
  outreach: MessageSquareReply,
  "thank-you": Mail,
  deadline: CalendarX2,
  submit: ClipboardCheck,
  prep: GraduationCap,
  stuck: Hourglass,
  quiet: TimerOff,
  stale: Archive,
  triage: Star,
  inmail: Coins,
}

const GROUPS: { urgency: ActionUrgency; label: string; tone: CardBadgeTone }[] = [
  { urgency: "today", label: "Due today", tone: "danger" },
  { urgency: "week", label: "This week", tone: "warn" },
  { urgency: "later", label: "When you can", tone: "muted" },
]

function ActionRow({ action, busy, onDismiss }: { action: DashboardAction; busy: boolean; onDismiss: () => void }) {
  const Icon = ICONS[action.kind]
  return (
    <li className="group flex items-start gap-3 py-3 first:pt-0 last:pb-0">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg border text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{action.title}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{action.context}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <Button size="sm" variant="ghost" aria-label={`Done for today: ${action.title}`} title="Done for today" disabled={busy}
          className="text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100" onClick={onDismiss}>
          <Check />
        </Button>
        <Button size="sm" variant="outline" asChild>
          <a href={action.href} aria-label={`${action.cta}: ${action.title}`}>{action.cta}<ArrowRight /></a>
        </Button>
      </div>
    </li>
  )
}

function AllClear() {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <PartyPopper className="size-6 text-muted-foreground" />
      <p className="text-sm font-medium">You’re all caught up</p>
      <p className="max-w-xs text-xs text-muted-foreground">Nothing needs your attention right now. A good moment to discover new opportunities.</p>
    </div>
  )
}

/** What needs the user now, grouped by urgency, each item one click from where it is done. */
export function TodayActions({ actions, dismissed, onChange }: { actions: DashboardAction[]; dismissed: number; onChange: () => void }) {
  const [busy, setBusy] = useState("")
  const [error, setError] = useState("")
  const total = actions.length + dismissed
  const dismiss = (key: string) => {
    setBusy(key)
    setError("")
    request("dashboard/dismiss", { key })
      .then(onChange)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(""))
  }
  return (
    <Panel
      fill
      title="Today"
      leading={<span className="grid size-5 place-items-center rounded-full bg-primary text-[11px] font-medium text-primary-foreground tabular-nums">{actions.length}</span>}
      action={total > 0 && <span className="text-xs text-muted-foreground tabular-nums">{dismissed} of {total} done</span>}
    >
      {error && <p role="alert" className="mb-3 text-xs text-destructive">{error}</p>}
      {actions.length === 0 ? <AllClear /> : (
        <div className="space-y-5">
          {GROUPS.map((group) => {
            const items = actions.filter((action) => action.urgency === group.urgency)
            if (!items.length) return null
            return (
              <section key={group.urgency} aria-label={group.label} className="space-y-3">
                <div className="flex items-center gap-2">
                  <CardBadge tone={group.tone}>{group.label}</CardBadge>
                  <span className="h-px flex-1 bg-border" />
                </div>
                <ul className="divide-y">
                  {items.map((action) => (
                    <ActionRow key={action.key} action={action} busy={busy === action.key} onDismiss={() => dismiss(action.key)} />
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      )}
    </Panel>
  )
}
