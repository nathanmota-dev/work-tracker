import { expect, it } from "vitest"
import {
  DEFAULT_DURATION_MINUTES, durationFrom, interviewColor, isResize, scheduledStart, startFromRange, timeRange, toCalendarEvents,
} from "./interview-calendar"

const NOW = new Date("2026-10-14T12:00:00.000Z").getTime()
const at = "2026-10-16T12:00:00.000Z"

it("reads only valid schedules", () => {
  expect(scheduledStart({ scheduled_at: at })).toEqual(new Date(at))
  expect(scheduledStart({ scheduled_at: "soon" })).toBeNull()
  expect(scheduledStart({})).toBeNull()
})

it("turns dated interviews into events that last an hour unless resized", () => {
  const events = toCalendarEvents([
    { id: 1, company: "Acme", stage: "final", scheduled_at: at, status: "scheduled" },
    { id: 2, company: "Beta", scheduled_at: at, status: "done", duration_minutes: 90 },
    { id: 3, company: "Gamma", scheduled_at: at, duration_minutes: 5 },
    { id: 4, company: "Undated" },
  ], {}, NOW)
  expect(events.map(event => event.title)).toEqual(["Acme · Final round", "Beta · Interview", "Gamma · Interview"])
  const minutes = events.map(event => (event.end.getTime() - event.start.getTime()) / 60_000)
  expect(minutes).toEqual([DEFAULT_DURATION_MINUTES, 90, DEFAULT_DURATION_MINUTES])
  expect(events[0]).toMatchObject({ id: "1", color: "blue", interview: { company: "Acme" } })
  expect(toCalendarEvents([{ id: 1, company: "Acme", scheduled_at: at }], { 1: 45 }, NOW)[0].end).toEqual(new Date("2026-10-16T12:45:00.000Z"))
})

it("colors interviews by where they stand", () => {
  expect(interviewColor({ scheduled_at: at, status: "scheduled" }, NOW)).toBe("blue")
  expect(interviewColor({ scheduled_at: "2026-10-01T12:00:00.000Z", status: "scheduled" }, NOW)).toBe("orange")
  expect(interviewColor({ scheduled_at: at, status: "done" }, NOW)).toBe("green")
  expect(interviewColor({ scheduled_at: at, status: "closed" }, NOW)).toBe("gray")
  expect(interviewColor({ scheduled_at: at, status: "cancelled" }, NOW)).toBe("gray")
})

it("measures a resized event inside the accepted bounds", () => {
  const start = new Date(at)
  const after = (minutes: number) => ({ start, end: new Date(start.getTime() + minutes * 60_000) })
  expect(durationFrom(after(90))).toBe(90)
  expect(durationFrom(after(5))).toBe(15)
  expect(durationFrom(after(3000))).toBe(1440)
})

it("tells a resize from a move", () => {
  const interview = { id: 1, scheduled_at: at }
  const start = new Date(at)
  expect(isResize({ id: "1", title: "", start, end: new Date(start.getTime() + 1), interview })).toBe(true)
  expect(isResize({ id: "1", title: "", start: new Date(start.getTime() + 1), end: new Date(start.getTime() + 2), interview })).toBe(false)
  expect(isResize({ id: "1", title: "", start, end: start, isAllDay: true, interview })).toBe(false)
})

it("starts a new interview from a slot, or at nine on a whole day", () => {
  const start = new Date(at)
  expect(startFromRange({ start, end: new Date(start.getTime() + 30 * 60_000) })).toEqual({ when: at, durationMinutes: 30 })
  const day = new Date(2026, 9, 20)
  const nine = new Date(2026, 9, 20, 9)
  expect(startFromRange({ start: day, end: day, isAllDay: true })).toEqual({ when: nine.toISOString(), durationMinutes: DEFAULT_DURATION_MINUTES })
})

it("formats a 24-hour time range", () => {
  expect(timeRange({ start: new Date(2026, 9, 20, 14, 0), end: new Date(2026, 9, 20, 15, 30) })).toBe("14:00 – 15:30")
})

