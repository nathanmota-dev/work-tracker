import type { CalendarEvent, EventColor } from "@/components/calendar-types"
import { interviewBucket, stageLabel } from "@/components/interview-card"
import { text, type Row } from "@/lib/api"

/** Length of an interview that was never resized on the calendar. */
export const DEFAULT_DURATION_MINUTES = 60
/** The bounds the interviews endpoint accepts for `duration_minutes`. */
const DURATION = { min: 15, max: 1440 }

/** An interview drawn on the calendar; it keeps its row for the details and actions. */
export type InterviewEvent = CalendarEvent & { interview: Row }
/** Where a new interview starts and how long it lasts, from a slot or a drawn range. */
export type InterviewStart = { when: string; durationMinutes: number }

/** The interview's start, or null when it has no valid date. */
export function scheduledStart(row: Row): Date | null {
  if (!row.scheduled_at) return null
  const start = new Date(String(row.scheduled_at))
  return Number.isNaN(start.getTime()) ? null : start
}

/** Upcoming in blue, done in green, closed in gray; a past one still marked scheduled asks for an update in orange. */
export function interviewColor(row: Row, now = Date.now()): EventColor {
  if (row.status === "done") return "green"
  const bucket = interviewBucket(row, now)
  return bucket === "closed" ? "gray" : bucket === "past" ? "orange" : "blue"
}

function storedDuration(row: Row) {
  const minutes = Number(row.duration_minutes)
  return Number.isInteger(minutes) && minutes >= DURATION.min && minutes <= DURATION.max ? minutes : DEFAULT_DURATION_MINUTES
}

/**
 * The dated interviews as calendar events. `durations` holds lengths just
 * resized on the calendar, shown before the saved row comes back.
 */
export function toCalendarEvents(rows: Row[], durations: Record<string, number> = {}, now = Date.now()): InterviewEvent[] {
  return rows.flatMap((row) => {
    const start = scheduledStart(row)
    if (!start) return []
    const id = String(row.id)
    const minutes = durations[id] ?? storedDuration(row)
    return [{
      id,
      title: `${text(row.company)} · ${stageLabel(row.stage)}`,
      start,
      end: new Date(start.getTime() + minutes * 60_000),
      color: interviewColor(row, now),
      interview: row,
    }]
  })
}

/** Whole minutes between an event's start and end, kept inside the accepted bounds. */
export function durationFrom({ start, end }: { start: Date; end: Date }): number {
  const minutes = Math.round((end.getTime() - start.getTime()) / 60_000)
  return Math.min(DURATION.max, Math.max(DURATION.min, minutes))
}

/** A changed event is a resize when it still starts when the interview is scheduled; anything else is a move. */
export function isResize(event: InterviewEvent): boolean {
  return !event.isAllDay && scheduledStart(event.interview)?.getTime() === event.start.getTime()
}

/** A new interview from a slot or a drawn range; a whole day starts at 09:00 with the default length. */
export function startFromRange(range: { start: Date; end: Date; isAllDay?: boolean }): InterviewStart {
  if (!range.isAllDay) return { when: range.start.toISOString(), durationMinutes: durationFrom(range) }
  const start = new Date(range.start)
  start.setHours(9, 0, 0, 0)
  return { when: start.toISOString(), durationMinutes: DEFAULT_DURATION_MINUTES }
}

/** "14:00 – 15:30" in 24-hour local time. */
export function timeRange({ start, end }: { start: Date; end: Date }): string {
  const format = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  return `${format(start)} – ${format(end)}`
}

/** The hours the day and week grids open on; the rest of the day is a scroll away. */
export const WORKING_HOURS = { start: 8, end: 18 } as const
