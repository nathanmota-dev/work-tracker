import { TodayActions } from "@/components/today-actions"
import { NextInterview, WeeklyPace } from "@/components/today-side"
import { OutcomeFunnel, SearchInsights, WeeklyTrend } from "@/components/today-outcomes"
import { LoadState } from "@/components/workspace-ui"
import { useApi } from "@/lib/api"
import type { DashboardData } from "@/lib/dashboard"

/** The dashboard: what needs the user now, and whether the search is working. */
export function DashboardToday() {
  const dashboard = useApi<DashboardData>("dashboard")
  const data = dashboard.data
  return (
    <div className="space-y-4">
      <LoadState {...dashboard} retry={dashboard.refresh} />
      {data && <>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <TodayActions actions={data.actions} dismissed={data.dismissed_today} onChange={dashboard.refresh} />
          <div className="flex flex-col gap-4">
            <div className="flex-1"><NextInterview interview={data.next_interview} /></div>
            <div className="flex-1"><WeeklyPace goals={data.goals} /></div>
          </div>
        </div>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <OutcomeFunnel outcomes={data.outcomes} />
          <WeeklyTrend weeks={data.outcomes.weeks} />
        </div>
        <SearchInsights insights={data.insights} />
      </>}
    </div>
  )
}
