import { act, fireEvent, render, screen } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import type { CalendarProps } from "@/components/week-view-types"
import type { InterviewEvent } from "@/lib/interview-calendar"
import type { Row } from "@/lib/api"
import { InterviewCalendar } from "./interview-calendar"

// The vendored calendar needs a browser layout; this stand-in records the props it gets.
let props: CalendarProps<InterviewEvent>
vi.mock("@/components/calendar", () => ({
  Calendar: (next: CalendarProps<InterviewEvent>) => {
    props = next
    return <div data-testid="calendar">{(next.events ?? []).map(event => <span key={event.id}>{event.title}</span>)}</div>
  },
}))

const acme: Row = { id: 1, company: "Acme", scheduled_at: "2026-10-16T12:00:00.000Z", status: "scheduled", stage: "technical", notes: "Bring the roadmap" }
const undated: Row = { id: 2, company: "Later", status: "scheduled" }
const handlers = { onOpen: vi.fn(), onEdit: vi.fn(), onCreate: vi.fn(), onResize: vi.fn(), onDelete: vi.fn(), onShowCards: vi.fn() }
beforeEach(() => {
  Object.values(handlers).forEach(handler => handler.mockReset())
  handlers.onResize.mockResolvedValue(true)
})
const view = (rows: Row[] = [acme, undated]) => render(<InterviewCalendar rows={rows} {...handlers} />)
const event = () => props.events![0]
const changed = (minutes: number, shift = 0): InterviewEvent => ({
  ...event(), start: new Date(event().start.getTime() + shift), end: new Date(event().start.getTime() + shift + minutes * 60_000),
})

it("draws the dated interviews on a 24-hour week and points to the undated ones", () => {
  view()
  expect(screen.getByText("Acme · Technical")).toBeInTheDocument()
  expect(props).toMatchObject({ defaultView: "week", hourCycle: 24, hourHeight: null, scrollToHour: 7.8, defaultEventDuration: 60 })
  expect(props.dayStartHour).toBeUndefined()
  expect(props.events).toHaveLength(1)
  expect(screen.getByText(/1 interview has no date yet/)).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Show in cards" }))
  expect(handlers.onShowCards).toHaveBeenCalledOnce()
})

it("counts several undated interviews and hides the note when all have a date", () => {
  const { rerender } = view([acme, undated, { ...undated, id: 3 }])
  expect(screen.getByText(/2 interviews have no date yet/)).toBeInTheDocument()
  rerender(<InterviewCalendar rows={[acme]} {...handlers} />)
  expect(screen.queryByText(/no date yet/)).not.toBeInTheDocument()
})

it("opens the interview form from a slot instead of drawing an event", () => {
  view()
  const start = new Date("2026-10-20T14:00:00.000Z")
  expect(props.createEvent!({ start, end: new Date(start.getTime() + 30 * 60_000) })).toBeNull()
  expect(handlers.onCreate).toHaveBeenCalledWith({ when: start.toISOString(), durationMinutes: 30 })
})

it("saves a resized length right away and keeps it shown while it saves", async () => {
  view()
  await act(async () => props.onEventUpdate!(changed(90)))
  expect(handlers.onResize).toHaveBeenCalledWith(acme, 90)
  expect(event().end.getTime() - event().start.getTime()).toBe(90 * 60_000)
})

it("drops a resized length when the save fails", async () => {
  handlers.onResize.mockResolvedValue(false)
  view()
  await act(async () => props.onEventUpdate!(changed(90)))
  expect(event().end.getTime() - event().start.getTime()).toBe(60 * 60_000)
})

it("ignores a move, so the event snaps back to its date", async () => {
  view()
  await act(async () => props.onEventUpdate!(changed(60, 3_600_000)))
  expect(handlers.onResize).not.toHaveBeenCalled()
})

it("asks before deleting and shows the interview in the event details", () => {
  view()
  props.onEventDelete!(event())
  expect(handlers.onDelete).toHaveBeenCalledWith(acme)
  const close = vi.fn()
  render(<>{props.renderEventDetails!({ event: event(), close, isNew: false })}</>)
  expect(screen.getByText("Bring the roadmap")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: /Prep/ })).toHaveAttribute("href", "#/interview-prep?q=Acme")
  fireEvent.click(screen.getByRole("button", { name: "Details" }))
  expect(close).toHaveBeenCalledOnce()
  expect(handlers.onOpen).toHaveBeenCalledWith(acme)
  fireEvent.click(screen.getByRole("button", { name: /Edit/ }))
  expect(handlers.onEdit).toHaveBeenCalledWith(acme)
})

it("clears pending lengths when the saved rows come back", async () => {
  const { rerender } = view()
  await act(async () => props.onEventUpdate!(changed(90)))
  rerender(<InterviewCalendar rows={[{ ...acme, duration_minutes: 30 }]} {...handlers} />)
  expect(event().end.getTime() - event().start.getTime()).toBe(30 * 60_000)
})
