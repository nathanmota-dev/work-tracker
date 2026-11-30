import { useState } from "react"
import { CircleDot, Clock, MapPin, UserPlus, Users } from "lucide-react"
import { Button } from "@/components/ui/button"
import { FilterBar, FilterSearch, FilterSelect } from "@/components/filter-bar"
import { CardBadge, CardLinkButton, type CardBadgeTone } from "@/components/opportunity-card"
import { CardGrid, CardMeta, CountLine, EntityCard, humanize, relativeDay } from "@/components/entity-card"
import { RecordPagination } from "@/components/records"
import { Empty } from "@/components/workspace-ui"
import { NextStepHint } from "@/components/get-started"
import { ContactSheet, linkedinUrl, mutualsLabel, openProfile } from "@/components/contact-sheet"
import { text, type Row } from "@/lib/api"

export { linkedinUrl } from "@/components/contact-sheet"

const PAGE_SIZE = 24
type View = "all" | "suggested" | "pending" | "accepted" | "replied"
const VIEWS: [View, string][] = [["all", "All"], ["suggested", "Suggested"], ["pending", "Pending"], ["accepted", "Accepted"], ["replied", "Replied"]]
const inView = (row: Row, view: View) => view === "all" || (view === "replied" ? ["replied", "interviewing"].includes(String(row.status)) : row.status === view)
const TONES: Record<string, CardBadgeTone> = { suggested: "warn", accepted: "primary", replied: "primary", interviewing: "primary", pending: "muted" }

/** SQLite's "YYYY-MM-DD HH:MM:SS" is UTC; seconds are its precision. */
function savedAt(value: unknown) {
  if (typeof value !== "string" || !value) return Number.NaN
  return Date.parse(value.includes("T") ? value : `${value.replace(" ", "T")}Z`)
}

/** Whether a run that started at `since` saved or updated this contact. */
export function savedSince(row: Row, since?: string | null) {
  if (!since) return false
  return savedAt(row.updated_at) >= Math.floor(Date.parse(since) / 1000) * 1000
}

function RecruiterCard({ row, fresh, onOpen }: { row: Row; fresh: boolean; onOpen: () => void }) {
  const contacted = relativeDay(row.date_contacted)
  const suggested = row.status === "suggested" && !!row.username
  const mutuals = mutualsLabel(row.mutual_count)
  return (
    <EntityCard
      name={text(row.name)}
      eyebrow={row.company ? String(row.company) : undefined}
      title={text(row.name)}
      badges={<>
        {fresh && <CardBadge tone="primary">Just added</CardBadge>}
        {!!row.priority && <CardBadge title="Priority">#{text(row.priority)}</CardBadge>}
        <CardBadge tone={TONES[String(row.status)] ?? "muted"}>{humanize(row.status) || "Unknown"}</CardBadge>
      </>}
      meta={[
        row.location ? <CardMeta key="where" icon={MapPin}>{String(row.location)}</CardMeta> : null,
        mutuals ? <CardMeta key="mutuals" icon={Users}>{mutuals}</CardMeta> : null,
        contacted ? <CardMeta key="when" icon={Clock}>Contacted {contacted.toLowerCase()}</CardMeta> : null,
      ]}
      menu={suggested && <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => openProfile(row)}>LinkedIn</Button>}
      action={suggested
        ? <Button size="sm" className="rounded-full" onClick={onOpen}><UserPlus /> Connect</Button>
        : linkedinUrl(row) && <CardLinkButton label="LinkedIn" onClick={() => openProfile(row)} />}
      onOpen={onOpen}
    >
      {row.title ? <p className="line-clamp-2 text-sm text-muted-foreground">{String(row.title)}</p> : null}
      {row.priority_signal ? <p className="line-clamp-3 text-sm">{String(row.priority_signal)}</p> : null}
    </EntityCard>
  )
}

/** Recruiters with a search, a status filter and a card grid, like the Jobs board. `since` marks what the latest search saved. */
export function RecruiterBoard({ rows, since }: { rows: Row[]; since?: string | null }) {
  const [view, setView] = useState<View>("all")
  const [query, setQuery] = useState("")
  const [page, setPage] = useState(0)
  const [selectedId, setSelectedId] = useState<unknown>(null)
  // The sheet follows the saved row, so it shows a sent request as soon as the list refreshes.
  const selected = rows.find(row => row.id === selectedId) ?? null
  const all = rows.filter(row => inView(row, view))
  const needle = query.toLowerCase()
  const shown = all.filter(row => !needle || [row.name, row.company, row.title, row.location, row.priority_signal].some(value => text(value).toLowerCase().includes(needle)))
  const lastPage = Math.max(0, Math.ceil(shown.length / PAGE_SIZE) - 1)
  const current = Math.min(page, lastPage)
  const options = VIEWS.filter(([key]) => key !== "all").map(([value, label]) => ({ value, label: `${label} · ${rows.filter(row => inView(row, value)).length}` }))
  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterSearch value={query} placeholder="Name, company or role" label="Search recruiters" onChange={q => { setQuery(q); setPage(0) }} />
        <FilterSelect icon={CircleDot} label="Status" anyLabel={`All · ${rows.length}`} value={view === "all" ? "" : view}
          options={options} onChange={value => { setView((value || "all") as View); setPage(0) }} />
      </FilterBar>
      <CountLine label={view === "all" ? "Recruiters" : `${VIEWS.find(([key]) => key === view)![1]} recruiters`} shown={shown.length} total={all.length} />
      {!shown.length ? (
        <Empty title={all.length ? "No matching recruiters" : "No recruiters yet"}
          description={all.length ? "Try a different search." : <NextStepHint fallback="People your agent finds, and the ones you reach out to, will appear here." />} />
      ) : (
        <>
          <CardGrid>{shown.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(row =>
            <RecruiterCard key={String(row.id)} row={row} fresh={savedSince(row, since)} onOpen={() => setSelectedId(row.id)} />)}</CardGrid>
          <RecordPagination current={current} lastPage={lastPage} onPage={setPage} />
        </>
      )}
      <ContactSheet row={selected} onClose={() => setSelectedId(null)} />
    </div>
  )
}
