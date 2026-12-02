import { Bar, BarChart, XAxis, YAxis } from "recharts"
import { ChevronRight, Lightbulb } from "lucide-react"
import { Panel } from "@/components/workspace-ui"
import { ProgressBar } from "@/components/opportunity-card"
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart"
import {
  FUNNEL_LABELS, factItems, insightDetail, insightTitle, stepRate, weekLabel,
  type DashboardData, type DashboardInsights, type Insight, type WeekPoint,
} from "@/lib/dashboard"
import { cn } from "@/lib/utils"

/** Submitted → replied → interviewing → offer, with the conversion between each step. */
export function OutcomeFunnel({ outcomes }: { outcomes: DashboardData["outcomes"] }) {
  const steps = outcomes.funnel
  const top = steps[0].value
  return (
    <Panel fill title="Are applications turning into interviews?"
      action={<a href="#/applications?view=board" className="text-xs text-muted-foreground hover:underline">Open board</a>}>
      <div className="flex flex-1 flex-col gap-5">
        <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((step, index) => {
            const rate = stepRate(steps, index)
            const { label, hint } = FUNNEL_LABELS[step.key]
            return (
              <li key={step.key} className="relative flex">
                <div className="flex w-full min-w-0 flex-col gap-3 rounded-xl border bg-background p-4">
                  <span className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                    {label}
                    {rate !== null && <span className="tabular-nums text-foreground" title={`${rate}% of the previous step`}>{rate}%</span>}
                  </span>
                  <span className="text-2xl font-medium tabular-nums">{step.value}</span>
                  <span aria-hidden className="h-1.5 rounded-full bg-muted">
                    {step.value > 0 && <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(4, (step.value / top) * 100)}%` }} />}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">{hint}</span>
                </div>
                {index < steps.length - 1 && (
                  <ChevronRight aria-hidden className="absolute top-1/2 -right-2.5 z-10 hidden size-4 -translate-y-1/2 rounded-full bg-background text-muted-foreground xl:block" />
                )}
              </li>
            )
          })}
        </ol>
        <dl className="mt-auto grid gap-4 border-t pt-4 sm:grid-cols-3">
          {factItems(outcomes.facts).map((fact) => (
            <div key={fact.label}>
              <dt className="text-xs text-muted-foreground">{fact.label}</dt>
              <dd className="mt-1 text-lg font-medium tabular-nums">{fact.value}</dd>
              {fact.delta && (
                <dd className={cn("text-xs", fact.tone === "up" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground")}>{fact.delta}</dd>
              )}
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  )
}

/** Submitted applications and first replies per week, the last eight weeks. */
export function WeeklyTrend({ weeks }: { weeks: WeekPoint[] }) {
  const data = weeks.map((week) => ({ ...week, week: weekLabel(week.week_start) }))
  return (
    <Panel fill title="Last 8 weeks">
      <ChartContainer className="aspect-auto min-h-56 w-full flex-1"
        config={{
          submitted: { label: "Submitted", color: "var(--chart-4)" },
          replies: { label: "Replies", color: "var(--chart-1)" },
        }}>
        <BarChart data={data} margin={{ left: -20, right: 4, top: 8, bottom: 0 }} accessibilityLayer>
          <XAxis dataKey="week" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={11} />
          <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
          <Bar dataKey="submitted" fill="var(--color-submitted)" radius={3} />
          <Bar dataKey="replies" fill="var(--color-replies)" radius={3} />
        </BarChart>
      </ChartContainer>
      <div className="mt-2 flex gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--chart-4)]" />Submitted</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-[var(--chart-1)]" />Replies</span>
      </div>
    </Panel>
  )
}

function InsightCard({ insight }: { insight: Insight }) {
  const max = Math.max(1, ...insight.groups.map((group) => group.rate))
  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-background p-4">
      <div>
        <p className="text-sm font-medium">{insightTitle(insight)}</p>
        <p className="mt-1 text-xs text-muted-foreground">{insightDetail(insight)}</p>
      </div>
      <div className="mt-auto space-y-2">
        {insight.groups.map((group, index) => (
          <div key={group.label} className="space-y-1">
            <div className="flex justify-between gap-2 text-xs">
              <span className="text-muted-foreground">{group.label} <span className="tabular-nums">({group.total})</span></span>
              <span className="tabular-nums">{group.rate}% reply</span>
            </div>
            <span aria-hidden className="block h-1.5 rounded-full bg-muted">
              <span className={cn("block h-full rounded-full", index === 0 ? "bg-primary" : "bg-muted-foreground/40")}
                style={{ width: `${(group.rate / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** Patterns in the user's own results, shown only once there is enough volume. */
export function SearchInsights({ insights }: { insights: DashboardInsights }) {
  const locked = insights.base < insights.minimum
  return (
    <Panel title="What’s working" leading={<Lightbulb className="size-4 text-amber-500" />}
      action={!locked && <span className="text-xs text-muted-foreground">Based on your {insights.base} submitted applications</span>}>
      {locked ? (
        <div className="max-w-md space-y-3">
          <p className="text-sm text-muted-foreground">
            Patterns in what gets replies unlock after {insights.minimum} submitted applications, so they reflect your results rather than chance.
          </p>
          <ProgressBar label="Submitted so far" step={`${insights.minimum - insights.base} to go`} current={insights.base} total={insights.minimum} segments={insights.minimum} />
        </div>
      ) : insights.items.length ? (
        <div className="grid gap-3 md:grid-cols-3">
          {insights.items.map((insight) => <InsightCard key={insight.key} insight={insight} />)}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No clear pattern yet: each comparison needs at least three applications on both sides.</p>
      )}
    </Panel>
  )
}
