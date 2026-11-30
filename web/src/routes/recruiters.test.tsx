import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { RecruitersPage } from "./recruiters"
import { openExternal, publish, request, useApi } from "@/lib/api"
import { prepareSkill } from "@/lib/agent"
import { deferred } from "@/test/doubles"
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  useApi: vi.fn(),
  request: vi.fn(),
  publish: vi.fn(),
  openExternal: vi.fn(),
}))
const agent = vi.hoisted(() => ({ state: { running: false, lastRun: null as { skill: string; startedAt: string } | null } }))
vi.mock("@/lib/agent", () => ({ prepareSkill: vi.fn(), useAgent: () => agent.state }))
const refresh = vi.fn()
afterEach(() => vi.useRealTimers())
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date("2026-10-14T12:00:00Z"))
  vi.mocked(openExternal).mockReset().mockResolvedValue(undefined)
  vi.mocked(useApi).mockImplementation((path) => ({
    data:
      path === "recruiters"
        ? [
            {
              id: 1,
              name: "Ana",
              username: "ana",
              company: "Acme",
              status: "pending",
              date_contacted: "2026-10-12T12:00:00Z",
            },
            { id: 3, name: "Bea", company: "Other", title: "Talent Partner", status: "interviewing" },
          ]
        : [{ id: 2, name: "Bruno", action: "followup", company: "Other" }],
    loading: false,
    error: "",
    refresh,
  }))
  vi.mocked(request)
    .mockReset()
    .mockResolvedValue({ changes: [{ name: "Accepted Ana" }] })
  vi.mocked(publish).mockClear()
  vi.mocked(prepareSkill).mockClear()
  refresh.mockClear()
  agent.state = { running: false, lastRun: null }
})
it("renders recruiters as cards with a status filter, details and skill actions", () => {
  render(<RecruitersPage />)
  expect(screen.queryByText("Bruno")).not.toBeInTheDocument()
  const card = within(screen.getByRole("article", { name: "Ana" }))
  expect(card.getByText("Acme")).toBeInTheDocument()
  expect(card.getByText("Pending")).toBeInTheDocument()
  expect(card.getByText("Contacted 2 days ago")).toBeInTheDocument()
  fireEvent.click(card.getByRole("button", { name: "LinkedIn" }))
  expect(openExternal).toHaveBeenCalledWith("https://www.linkedin.com/in/ana/")
  expect(screen.getByRole("article", { name: "Bea" })).toBeInTheDocument()
  fireEvent.pointerDown(screen.getByRole("button", { name: "Status: All · 2" }), { button: 0, ctrlKey: false })
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Replied · 1" }))
  expect(screen.getAllByRole("article").map(article => article.getAttribute("aria-label"))).toEqual(["Bea"])
  fireEvent.change(screen.getByRole("searchbox", { name: "Search recruiters" }), { target: { value: "nobody" } })
  expect(screen.getByText("No matching recruiters")).toBeInTheDocument()
  fireEvent.change(screen.getByRole("searchbox", { name: "Search recruiters" }), { target: { value: "" } })
  fireEvent.click(screen.getByRole("button", { name: "View details of Bea" }))
  const sheet = within(screen.getByRole("dialog"))
  expect(sheet.getByText("Talent Partner · Other")).toBeInTheDocument()
  expect(sheet.getByText("Interviewing")).toBeInTheDocument()
  expect(sheet.queryByRole("button", { name: "View LinkedIn" })).not.toBeInTheDocument()
  fireEvent.click(sheet.getByRole("button", { name: "Close" }))
  fireEvent.click(screen.getByRole("button", { name: "Find recruiters" }))
  expect(prepareSkill).toHaveBeenCalledWith("recruiter-outreach")
  expect(screen.queryByRole("button", { name: "Review follow-ups" })).not.toBeInTheDocument()
})
it("previews before applying and invalidates records only after successful apply", async () => {
  render(<RecruitersPage />)
  fireEvent.click(
    screen.getByRole("button", { name: "Preview connection sync" }),
  )
  expect(await screen.findByText(/Accepted Ana/)).toBeInTheDocument()
  expect(request).toHaveBeenCalledWith("recruiters/sync", { apply: false })
  expect(publish).not.toHaveBeenCalled()
  fireEvent.click(
    screen.getByRole("button", { name: "Apply accepted connections" }),
  )
  expect(await screen.findByRole("status")).toHaveTextContent(
    "1 connections updated",
  )
  expect(request).toHaveBeenLastCalledWith("recruiters/sync", { apply: true })
  expect(publish).toHaveBeenCalledWith({ type: "changed" })
  expect(screen.queryByText("Connection sync preview")).not.toBeInTheDocument()
})
it("shows no changes and allows dismissing the preview", async () => {
  vi.mocked(request).mockResolvedValue({ changes: [] })
  render(<RecruitersPage />)
  fireEvent.click(
    screen.getByRole("button", { name: "Preview connection sync" }),
  )
  expect(await screen.findByText("You’re up to date")).toBeInTheDocument()
  expect(
    screen.queryByRole("button", { name: "Apply accepted connections" }),
  ).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Dismiss" }))
  expect(screen.queryByText("Connection sync preview")).not.toBeInTheDocument()
})
it("disables repeated sync while pending and recovers from failure", async () => {
  const pending = deferred<unknown>()
  vi.mocked(request).mockReturnValueOnce(pending.promise)
  render(<RecruitersPage />)
  fireEvent.click(
    screen.getByRole("button", { name: "Preview connection sync" }),
  )
  expect(
    screen.getByRole("button", { name: "Checking LinkedIn…" }),
  ).toBeDisabled()
  pending.reject(new Error("offline"))
  expect(await screen.findByRole("alert")).toHaveTextContent("offline")
  expect(publish).not.toHaveBeenCalled()
  fireEvent.click(
    screen.getByRole("button", { name: "Preview connection sync" }),
  )
  await waitFor(() =>
    expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
  )
})

const suggested = {
  id: 7, name: "Vinicius", username: "vinicius", company: "Tractian", title: "Senior Technical Recruiter", location: "Ribeirão Preto, SP",
  status: "suggested", mutual_count: 15, priority: 1, priority_signal: "Hires software engineers in your city", connection_note: "Olá Vinicius",
  updated_at: "2026-10-14 12:00:05",
}
function showSuggested(rows: Record<string, unknown>[] = [suggested]) {
  vi.mocked(useApi).mockImplementation(() => ({ data: rows, loading: false, error: "", refresh }))
}
it("shows what the latest search found with its signal, mutuals and a Connect action", () => {
  showSuggested([suggested, { ...suggested, id: 8, name: "Older", username: "older", mutual_count: 1, priority: null, updated_at: "2026-10-13 09:00:00" }])
  agent.state = { running: false, lastRun: { skill: "recruiter-outreach", startedAt: "2026-10-14T12:00:05.400Z" } }
  render(<RecruitersPage />)
  expect(screen.getByRole("status")).toHaveTextContent("Your agent saved 1 person.")
  const card = within(screen.getByRole("article", { name: "Vinicius" }))
  for (const label of ["Just added", "#1", "Suggested", "Tractian", "Senior Technical Recruiter", "Ribeirão Preto, SP", "15 mutual connections", "Hires software engineers in your city"])
    expect(card.getByText(label)).toBeInTheDocument()
  expect(within(screen.getByRole("article", { name: "Older" })).queryByText("Just added")).not.toBeInTheDocument()
  expect(within(screen.getByRole("article", { name: "Older" })).getByText("1 mutual connection")).toBeInTheDocument()
  fireEvent.click(card.getByRole("button", { name: "LinkedIn" }))
  expect(openExternal).toHaveBeenCalledWith("https://www.linkedin.com/in/vinicius/")
  fireEvent.click(card.getByRole("button", { name: "Connect" }))
  const sheet = within(screen.getByRole("dialog"))
  expect(sheet.getByRole("textbox", { name: "Connection note" })).toHaveValue("Olá Vinicius")
  expect(sheet.getByText("Hires software engineers in your city")).toBeInTheDocument()
})
it("sends the reviewed note, keeps it within LinkedIn's limit and reports a refusal", async () => {
  showSuggested()
  render(<RecruitersPage />)
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  const sheet = within(screen.getByRole("dialog"))
  const note = sheet.getByRole("textbox", { name: "Connection note" })
  fireEvent.change(note, { target: { value: "x".repeat(301) } })
  expect(sheet.getByText("301/300 characters")).toBeInTheDocument()
  expect(sheet.getByRole("button", { name: "Send connection request" })).toBeDisabled()
  fireEvent.change(note, { target: { value: "Olá, edited" } })
  vi.mocked(request).mockRejectedValueOnce(new Error("LinkedIn offers only Follow for this person."))
  fireEvent.click(sheet.getByRole("button", { name: "Send connection request" }))
  expect(await sheet.findByRole("alert")).toHaveTextContent("only Follow")
  vi.mocked(request).mockResolvedValueOnce({ status: "pending" })
  fireEvent.click(sheet.getByRole("button", { name: "Send connection request" }))
  await waitFor(() => expect(sheet.queryByRole("alert")).not.toBeInTheDocument())
  expect(request).toHaveBeenLastCalledWith("recruiters/connect", { id: 7, note: "Olá, edited" })
})
it("waits for a running agent before sending and copies the note", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  showSuggested()
  agent.state = { running: true, lastRun: null }
  render(<RecruitersPage />)
  fireEvent.click(screen.getByRole("button", { name: "Connect" }))
  const sheet = within(screen.getByRole("dialog"))
  expect(sheet.getByRole("button", { name: "Send connection request" })).toBeDisabled()
  expect(sheet.getByText("Your agent is using LinkedIn. Send the request when it finishes.")).toBeInTheDocument()
  fireEvent.click(sheet.getByRole("button", { name: "Copy note" }))
  expect(await sheet.findByRole("button", { name: "Copied" })).toBeInTheDocument()
  expect(writeText).toHaveBeenCalledWith("Olá Vinicius")
})
it("shows a sent note among the details of a contacted person", () => {
  showSuggested([{ ...suggested, status: "pending", date_contacted: "2026-10-14T12:00:00Z" }])
  render(<RecruitersPage />)
  fireEvent.click(screen.getByRole("button", { name: "View details of Vinicius" }))
  const sheet = within(screen.getByRole("dialog"))
  expect(sheet.queryByRole("textbox", { name: "Connection note" })).not.toBeInTheDocument()
  expect(sheet.getByText("Olá Vinicius")).toBeInTheDocument()
})
