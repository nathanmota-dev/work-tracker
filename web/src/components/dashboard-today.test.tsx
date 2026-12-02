import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it } from "vitest"
import { DashboardToday } from "@/components/dashboard-today"
import { desktopDouble } from "@/test/doubles"
import { dashboardData } from "@/test/dashboard"
import type { DashboardData } from "@/lib/dashboard"

let desktop: ReturnType<typeof desktopDouble>
let data: DashboardData
const soon = new Date(Date.now() + 2 * 86_400_000).toISOString()

beforeEach(() => {
  data = dashboardData()
  desktop = desktopDouble()
  desktop.request.mockImplementation(async (path: string) => path === "dashboard" ? data : { changed: true })
  window.desktop = desktop
})

const panel = (name: string) => screen.getByRole("heading", { name }).closest("[data-slot=card]") as HTMLElement

it("shows the empty states of a new workspace", async () => {
  render(<DashboardToday />)
  expect(await screen.findByText("You’re all caught up")).toBeInTheDocument()
  expect(screen.getByText("A clear calendar")).toBeInTheDocument()
  expect(screen.getByText("Hit your application goal this week to start a streak")).toBeInTheDocument()
  expect(screen.getByText(/unlock after 15 submitted applications/)).toBeInTheDocument()
  expect(within(panel("Are applications turning into interviews?")).getAllByText("—")).toHaveLength(2)
})

it("groups actions by urgency, links each one and hides one for today", async () => {
  data = dashboardData({
    actions: [
      { key: "submit", kind: "submit", urgency: "today", title: "1 application filled and waiting for you to submit", context: "Review it.", cta: "Review", href: "#/apply?applicationId=3" },
      { key: "triage", kind: "triage", urgency: "later", title: "2 new Strong Fit jobs to triage", context: "Including Acme.", cta: "Triage", href: "#/jobs?view=new" },
    ],
    dismissed_today: 1,
  })
  render(<DashboardToday />)
  const today = await screen.findByRole("region", { name: "Due today" })
  expect(within(today).getByRole("link", { name: "Review: 1 application filled and waiting for you to submit" })).toHaveAttribute("href", "#/apply?applicationId=3")
  expect(within(screen.getByRole("region", { name: "When you can" })).getByText("2 new Strong Fit jobs to triage")).toBeInTheDocument()
  expect(screen.queryByRole("region", { name: "This week" })).not.toBeInTheDocument()
  expect(screen.getByText("1 of 3 done")).toBeInTheDocument()
  data = dashboardData({ actions: [data.actions[1]], dismissed_today: 2 })
  fireEvent.click(screen.getByRole("button", { name: "Done for today: 1 application filled and waiting for you to submit" }))
  expect(desktop.request).toHaveBeenCalledWith("dashboard/dismiss", { key: "submit" })
  await waitFor(() => expect(screen.queryByRole("region", { name: "Due today" })).not.toBeInTheDocument())
  expect(screen.getByText("2 of 3 done")).toBeInTheDocument()
})

it("shows a dismissal error", async () => {
  data = dashboardData({ actions: [{ key: "stuck", kind: "stuck", urgency: "week", title: "Stuck", context: "", cta: "Continue", href: "#/applications" }] })
  desktop.request.mockImplementation(async (path: string) => {
    if (path === "dashboard") return data
    throw new Error("Backend unavailable.")
  })
  render(<DashboardToday />)
  fireEvent.click(await screen.findByRole("button", { name: "Done for today: Stuck" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Backend unavailable.")
})

it("shows the next interview with its checklist and a link to prepare", async () => {
  data = dashboardData({
    next_interview: {
      id: 1, company: "Stripe", role: "Payments Engineer", stage: "technical", scheduled_at: soon, application_id: 3,
      checklist: [{ label: "Company research", done: true }, { label: "Interview prep pack", done: false }, { label: "Tailored resume to review", done: false }],
    },
  })
  render(<DashboardToday />)
  expect(await screen.findByText("Stripe · Technical")).toBeInTheDocument()
  expect(screen.getByText("Payments Engineer")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: "Prepare now · 2 left" })).toHaveAttribute("href", "#/interview-prep?q=Stripe")
  expect(within(screen.getByRole("list", { name: "Preparation checklist" })).getAllByLabelText("To do")).toHaveLength(2)
})

it("shows weekly progress, the streak, the funnel with rates, and the insights", async () => {
  data = dashboardData({
    goals: { ...dashboardData().goals, progress: { applications: 5, connections: 3, follow_ups: 0 }, streak: 4 },
    outcomes: {
      ...dashboardData().outcomes,
      funnel: [{ key: "submitted", value: 20 }, { key: "replied", value: 5 }, { key: "interview", value: 2 }, { key: "offer", value: 1 }],
      facts: { median_reply_days: 9, reply_rate_month: 30, reply_rate_last_month: 20, waiting: 11 },
    },
    insights: { base: 20, minimum: 15, items: [{ key: "fit", groups: [{ label: "Strong Fit", rate: 40, total: 8 }, { label: "Other fits", rate: 10, total: 12 }] }] },
  })
  render(<DashboardToday />)
  expect(await screen.findByText("4 weeks in a row hitting your application goal")).toBeInTheDocument()
  expect(screen.getByRole("progressbar", { name: "Applications submitted" })).toHaveAttribute("aria-valuetext", "Done, step 5 of 5")
  expect(screen.getByRole("progressbar", { name: "Recruiter outreach sent" })).toHaveAttribute("aria-valuetext", "7 to go, step 3 of 10")
  expect(screen.getByTitle("25% of the previous step")).toBeInTheDocument()
  expect(screen.getByText("9 days")).toBeInTheDocument()
  expect(screen.getByText("+10 pts vs last month")).toBeInTheDocument()
  expect(screen.getByText("Strong Fit roles reply 4× more")).toBeInTheDocument()
  expect(screen.getByText("Based on your 20 submitted applications")).toBeInTheDocument()
})

it("explains when there are enough submissions but no comparison yet", async () => {
  data = dashboardData({ insights: { base: 16, minimum: 15, items: [] } })
  render(<DashboardToday />)
  expect(await screen.findByText(/No clear pattern yet/)).toBeInTheDocument()
})

it("edits the weekly goals", async () => {
  render(<DashboardToday />)
  fireEvent.click(await screen.findByRole("button", { name: "Edit goals" }))
  const dialog = await screen.findByRole("dialog", { name: "Weekly goals" })
  const input = within(dialog).getByRole("spinbutton", { name: "Applications submitted" })
  expect(input).toHaveValue(5)
  fireEvent.change(input, { target: { value: "0" } })
  expect(within(dialog).getByRole("button", { name: "Save goals" })).toBeDisabled()
  expect(within(dialog).getByText("Each goal is a whole number from 1 to 100.")).toBeInTheDocument()
  fireEvent.change(input, { target: { value: "8" } })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save goals" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  expect(desktop.request).toHaveBeenCalledWith("dashboard/goals", { applications: 8, connections: 10, follow_ups: 3 })
})

it("keeps the goals dialog open with the error when saving fails", async () => {
  desktop.request.mockImplementation(async (path: string) => {
    if (path === "dashboard") return data
    throw new Error("Goal \"applications\" must be a whole number from 1 to 100.")
  })
  render(<DashboardToday />)
  fireEvent.click(await screen.findByRole("button", { name: "Edit goals" }))
  const dialog = await screen.findByRole("dialog", { name: "Weekly goals" })
  fireEvent.click(within(dialog).getByRole("button", { name: "Save goals" }))
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("must be a whole number")
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
})
