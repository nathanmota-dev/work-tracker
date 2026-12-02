import { CalendarClock, Check, Circle, Flame } from "lucide-react"
import { Empty, Panel } from "@/components/workspace-ui"
import { Button } from "@/components/ui/button"
import { CardAvatar, CardBadge, ProgressBar } from "@/components/opportunity-card"
import { relativeDay, whenLabel } from "@/components/entity-card"
import { stageLabel } from "@/components/interview-card"
import { GoalsDialog } from "@/components/goals-dialog"
import { GOAL_KEYS, GOAL_LABELS, type NextInterview as Interview, type WeeklyGoals } from "@/lib/dashboard"
import { cn } from "@/lib/utils"

/** The next interview with what is still missing to walk in prepared. */
export function NextInterview({ interview }: { interview: Interview | null }) {
  const pending = interview?.checklist.filter((step) => !step.done).length ?? 0
  return (
    <Panel fill title="Next interview" leading={<CalendarClock className="size-4 text-muted-foreground" />}
      action={<a href="#/interviews" className="text-xs text-muted-foreground hover:underline">View all</a>}>
      {!interview ? (
        <Empty title="A clear calendar" description="Your next scheduled interview will appear here with what to prepare." />
      ) : (
        <div className="flex flex-1 flex-col gap-4">
          <div className="flex items-center gap-3">
            <CardAvatar name={interview.company} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{interview.company} · {stageLabel(interview.stage)}</p>
              {interview.role && <p className="mt-0.5 truncate text-xs text-muted-foreground">{interview.role}</p>}
            </div>
            <CardBadge tone="primary">{relativeDay(interview.scheduled_at)}</CardBadge>
          </div>
          <p className="text-xs text-muted-foreground">{whenLabel(interview.scheduled_at)}</p>
          <ul className="space-y-2" aria-label="Preparation checklist">
            {interview.checklist.map((step) => (
              <li key={step.label} className="flex items-center gap-2 text-sm">
                {step.done
                  ? <Check aria-label="Done" className="size-4 text-emerald-500" />
                  : <Circle aria-label="To do" className="size-4 text-muted-foreground/60" />}
                <span className={cn(step.done && "text-muted-foreground line-through")}>{step.label}</span>
              </li>
            ))}
          </ul>
          <Button size="sm" className="mt-auto w-full" asChild>
            <a href={`#/interview-prep?q=${encodeURIComponent(interview.company)}`}>{pending ? `Prepare now · ${pending} left` : "Review prep"}</a>
          </Button>
        </div>
      )}
    </Panel>
  )
}

function streakLabel(weeks: number) {
  if (weeks === 0) return "Hit your application goal this week to start a streak"
  return `${weeks} ${weeks === 1 ? "week" : "weeks in a row"} hitting your application goal`
}

/** Weekly goals the user sets, to keep a steady pace over a long search. */
export function WeeklyPace({ goals }: { goals: WeeklyGoals }) {
  return (
    <Panel fill title="This week’s pace" action={<GoalsDialog targets={goals.targets} />}>
      <div className="flex flex-1 flex-col gap-4">
        {GOAL_KEYS.map((key) => {
          const current = goals.progress[key]
          const target = goals.targets[key]
          const done = current >= target
          return (
            <ProgressBar key={key} label={GOAL_LABELS[key]} step={done ? "Done" : `${target - current} to go`}
              current={Math.min(current, target)} total={target} tone={done ? "good" : "primary"} segments={Math.min(target * 2, 20)} />
          )
        })}
        <p className="mt-auto flex items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
          <Flame className={cn("size-4", goals.streak ? "text-amber-500" : "text-muted-foreground/60")} />
          {streakLabel(goals.streak)}
        </p>
      </div>
    </Panel>
  )
}
