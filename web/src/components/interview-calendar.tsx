import { useLayoutEffect, useRef, useState } from "react"
import { CalendarClock, GraduationCap, Pencil } from "lucide-react"
import { Calendar } from "@/components/calendar"
import type { EventDetailsRenderProps } from "@/components/calendar-types"
import { Button } from "@/components/ui/button"
import { prepHref, stageLabel } from "@/components/interview-card"
import { text, type Row } from "@/lib/api"
import {
  DEFAULT_DURATION_MINUTES, durationFrom, isResize, scheduledStart, startFromRange, timeRange, toCalendarEvents, WORKING_HOURS,
  type InterviewEvent, type InterviewStart,
} from "@/lib/interview-calendar"

export type InterviewCalendarProps = {
  rows: Row[]
  /** Opens the interview's details sheet. */
  onOpen: (row: Row) => void
  onEdit: (row: Row) => void
  /** Starts a new interview at a double-clicked slot or a drawn range. */
  onCreate: (start: InterviewStart) => void
  /** Saves a length resized on the calendar; resolves false when the save failed. */
  onResize: (row: Row, minutes: number) => Promise<boolean>
  onDelete: (row: Row) => void
  onShowCards: () => void
}

/** The interview a selected event stands for, in place of the calendar's own editable details. */
function InterviewEventDetails({ event, close, onOpen, onEdit }: EventDetailsRenderProps<InterviewEvent> & Pick<InterviewCalendarProps, "onOpen" | "onEdit">) {
  const row = event.interview
  const then = (action: (row: Row) => void) => () => { close(); action(row) }
  return (
    <div className="space-y-3 p-4">
      <div>
        <p className="text-xs text-muted-foreground">{stageLabel(row.stage)}</p>
        <p className="truncate text-base font-medium">{text(row.company)}</p>
        <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
          <CalendarClock className="size-3.5" />
          {event.start.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })} · {timeRange(event)}
        </p>
      </div>
      {row.notes ? <p className="line-clamp-3 text-sm text-muted-foreground">{String(row.notes)}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" className="rounded-full" onClick={then(onOpen)}>Details</Button>
        <Button size="sm" variant="outline" className="rounded-full" onClick={then(onEdit)}><Pencil className="size-3.5" /> Edit</Button>
        <Button asChild size="sm" className="rounded-full"><a href={prepHref(row)}><GraduationCap className="size-3.5" /> Prep</a></Button>
      </div>
    </div>
  )
}

/** Toolbar, day headers and all-day row above the hours, in pixels. */
const GRID_CHROME = 118
/** Never smaller than the calendar's own minimum hour. */
const MIN_HOUR_HEIGHT = 48
/** Hour labels sit centered on their line: this much of an hour above 08:00 and below 18:00 keeps both whole. */
const LABEL_MARGIN_HOURS = 0.2

/**
 * The hour height that fits the working hours in the grid's first screen,
 * from the frame's measured height. Null until measured, or when the frame
 * has no height (tests), so the calendar keeps its own size.
 */
function useWorkingHoursHeight() {
  const frame = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState<number | null>(null)
  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => setHeight(element.clientHeight)
    measure()
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const hours = WORKING_HOURS.end - WORKING_HOURS.start + 2 * LABEL_MARGIN_HOURS
  const fit = height && height > GRID_CHROME ? Math.max(MIN_HOUR_HEIGHT, (height - GRID_CHROME) / hours) : null
  return { frame, measured: height !== null, fit }
}

/**
 * Interviews on a week, day, month, year or agenda calendar. A slot or a drawn
 * range opens the interview form; resizing an event saves its length. Moving
 * one does nothing: the date is edited in the form, so events snap back.
 */
export function InterviewCalendar({ rows, onOpen, onEdit, onCreate, onResize, onDelete, onShowCards }: InterviewCalendarProps) {
  // Lengths just resized, shown until the saved rows come back.
  const [resized, setResized] = useState<Record<string, number>>({})
  const [seen, setSeen] = useState(rows)
  if (seen !== rows) {
    setSeen(rows)
    setResized({})
  }
  // Zooming (Ctrl + / -) replaces the fitted hour height until reset.
  const [zoomed, setZoomed] = useState<number | null>(null)
  const { frame, measured, fit } = useWorkingHoursHeight()
  const undated = rows.filter((row) => !scheduledStart(row)).length
  async function resize(event: InterviewEvent) {
    if (!isResize(event)) return
    const minutes = durationFrom(event)
    setResized((previous) => ({ ...previous, [event.id]: minutes }))
    if (!(await onResize(event.interview, minutes))) {
      setResized(({ [event.id]: _failed, ...kept }) => kept)
    }
  }
  return (
    <section aria-label="Interview calendar" className="space-y-2">
      <div ref={frame} className="h-[calc(100svh-16rem)] min-h-[560px] overflow-hidden rounded-2xl border bg-card">
        {measured && <Calendar<InterviewEvent>
          events={toCalendarEvents(rows, resized)}
          defaultView="week"
          hourCycle={24}
          hourHeight={zoomed ?? fit}
          onHourHeightChange={setZoomed}
          scrollToHour={WORKING_HOURS.start - LABEL_MARGIN_HOURS}
          defaultEventDuration={DEFAULT_DURATION_MINUTES}
          createEvent={(range) => { onCreate(startFromRange(range)); return null }}
          onEventUpdate={(event) => void resize(event)}
          onEventDelete={(event) => onDelete(event.interview)}
          renderEventDetails={(props) => <InterviewEventDetails {...props} onOpen={onOpen} onEdit={onEdit} />}
        />}
      </div>
      {undated > 0 && (
        <p className="text-sm text-muted-foreground">
          {undated === 1 ? "1 interview has" : `${undated} interviews have`} no date yet.{" "}
          <button type="button" className="cursor-pointer text-foreground underline-offset-4 hover:underline" onClick={onShowCards}>Show in cards</button>
        </p>
      )}
    </section>
  )
}
