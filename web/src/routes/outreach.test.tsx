import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { OutreachPage, reasonText } from "./outreach"
import { request, useApi } from "@/lib/api"
import { runAgent } from "@/lib/agent"
import { resetSkillInputsCache } from "@/lib/skill-inputs"
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  useApi: vi.fn(),
  request: vi.fn(),
  useConnection: () => true,
}))
const agent = vi.hoisted(() => ({ running: false }))
vi.mock("@/lib/agent", () => ({ runAgent: vi.fn(), useAgent: () => agent, skills: [] }))
vi.mock("@/lib/default-agent", () => ({ useDefaultAgent: () => ({ selectedProvider: { id: "opencode", displayName: "OpenCode", models: [] }, effectiveModel: "", effectiveEffort: "" }) }))
vi.mock("@/components/agent-panel", () => ({ AgentExecution: () => <div>Agent conversation</div> }))
let data: {
  funnel: Record<string, number>
  due: Record<string, unknown>[]
  blocked: Record<string, unknown>[]
  budget: Record<string, unknown>
}
const refresh = vi.fn()
beforeEach(() => {
  data = {
    funnel: { invited: 3, engaged: 1 },
    due: [
      {
        id: 1,
        person_name: null,
        person_username: "ana-slug",
        company_name: null,
        company_urn: "urn:acme",
        state: "accepted",
        actionKind: "followup",
        actionReason: "due today",
      },
    ],
    blocked: [{ company_name: null, company_urn: "urn:blocked", count: 2 }],
    budget: {
      credits_remaining: 0,
      credits_used_this_cycle: 5,
      reserve_floor: 1,
      plan: "career",
      inmail_monthly_allotment: 5,
      inmail_rollover_cap: 15,
    },
  }
  refresh.mockClear()
  vi.mocked(runAgent).mockClear()
  localStorage.clear()
  resetSkillInputsCache()
  agent.running = false
  vi.mocked(useApi).mockImplementation((path: string) => ({
    data: path === "answers" ? [] : data,
    error: "",
    loading: false,
    refresh,
  }))
})
it("shows due actions first as cards, with credits, cooldowns and the funnel folded below", () => {
  render(<OutreachPage />)
  const card = within(screen.getByRole("article", { name: "ana-slug" }))
  expect(card.getByText("urn:acme")).toBeInTheDocument()
  expect(card.getByText("Send a follow-up")).toBeInTheDocument()
  expect(card.getByText("Accepted")).toBeInTheDocument()
  expect(card.getByText("Due today")).toBeInTheDocument()
  // Reviewing runs the agent in place, beside the actions.
  expect(screen.getByText("Agent conversation")).toBeInTheDocument()
  fireEvent.click(card.getByRole("button", { name: "Review" }))
  expect(runAgent).toHaveBeenCalledWith("opencode", "outreach-tracker", {}, undefined, undefined)
  expect(screen.getByText("Outreach health").nextElementSibling).toHaveTextContent("1 active · 3 invited · 0 InMail credits · 1 in cooldown")
  expect(screen.getByText("urn:blocked")).toBeInTheDocument()
  expect(screen.getByText("5 used this cycle")).toBeInTheDocument()
  expect(screen.getByText(/career plan/)).toHaveTextContent("15 rollover cap")
  const bar = (label: string) => screen.getByText(label).parentElement!.parentElement!.querySelector('[style*="width"]')
  expect(bar("Invited")).toHaveStyle({ width: "100%" })
  expect(bar("Engaged")).toHaveStyle({ width: "33.33333333333333%" })
  fireEvent.change(screen.getByLabelText("Additional context"), { target: { value: "Skip Acme" } })
  fireEvent.click(screen.getByRole("button", { name: "Review follow-ups" }))
  expect(runAgent).toHaveBeenLastCalledWith("opencode", "outreach-tracker", { extra: "Skip Acme" }, undefined, undefined)
})
it("keeps the review context and waits while the agent runs", () => {
  localStorage.setItem("work-tracker-skill-inputs-v1:outreach-tracker", JSON.stringify({ extra: "Be brief" }))
  agent.running = true
  render(<OutreachPage />)
  expect(screen.getByLabelText("Additional context")).toHaveValue("Be brief")
  expect(screen.getByRole("button", { name: "Agent is running…" })).toBeDisabled()
  expect(screen.queryByRole("button", { name: "Review" })).not.toBeInTheDocument()
})
it("handles a zero total and empty due/blocked queues", () => {
  data.funnel = { invited: 0 }
  data.due = []
  data.blocked = []
  render(<OutreachPage />)
  expect(screen.getByText("Nothing due today")).toBeInTheDocument()
  expect(screen.getByText("No company is in cooldown.")).toBeInTheDocument()
  expect(screen.getByText("Invited").parentElement!.parentElement!.querySelector('[style*="width"]')).toHaveStyle({ width: "0%" })
})
it("writes action reasons as sentences", () => {
  expect(reasonText("invite unaccepted for 30d (≥ 7d)")).toBe("Invite not accepted after 30 days")
  expect(reasonText("no reply 1d after follow-up (≥ 1d)")).toBe("No reply 1 day after follow-up")
  expect(reasonText(null)).toBe("")
})
it("reports errors and retries", () => {
  vi.mocked(useApi).mockImplementation((path: string) => ({
    data: path === "answers" ? [] : undefined,
    loading: false,
    error: path === "answers" ? "" : "outreach offline",
    refresh,
  }))
  render(<OutreachPage />)
  expect(screen.getByRole("alert")).toHaveTextContent("outreach offline")
  fireEvent.click(screen.getByRole("button", { name: "Try again" }))
  expect(refresh).toHaveBeenCalledOnce()
})

it("shows the follow-up the agent drafted, editable, and sends it through LinkedIn", async () => {
  data.due = [{ ...data.due[0], draft_message: "Oi Ana, tudo bem?" }, { ...data.due[0], id: 2, person_username: "bia", actionKind: "withdraw", state: "invited", draft_message: "ignored" }]
  vi.mocked(request).mockReset().mockRejectedValueOnce(new Error("Switch to Click Send")).mockResolvedValueOnce({ state: "followed_up" })
  render(<OutreachPage />)
  expect(screen.getAllByRole("form", { name: "Drafted follow-up" })).toHaveLength(1)
  const draft = within(screen.getByRole("form", { name: "Drafted follow-up" }))
  expect(draft.getByRole("textbox", { name: "Follow-up message" })).toHaveValue("Oi Ana, tudo bem?")
  fireEvent.change(draft.getByRole("textbox", { name: "Follow-up message" }), { target: { value: "Oi Ana!" } })
  fireEvent.click(draft.getByRole("button", { name: "Send follow-up" }))
  expect(await draft.findByRole("alert")).toHaveTextContent("Switch to Click Send")
  fireEvent.click(draft.getByRole("button", { name: "Send follow-up" }))
  await waitFor(() => expect(draft.queryByRole("alert")).not.toBeInTheDocument())
  expect(request).toHaveBeenLastCalledWith("outreach/send", { id: 1, message: "Oi Ana!" })
  const writeText = vi.fn().mockResolvedValue(undefined)
  Object.assign(navigator, { clipboard: { writeText } })
  fireEvent.click(draft.getByRole("button", { name: "Copy" }))
  expect(await draft.findByRole("button", { name: "Copied" })).toBeInTheDocument()
  expect(writeText).toHaveBeenCalledWith("Oi Ana!")
  fireEvent.change(draft.getByRole("textbox", { name: "Follow-up message" }), { target: { value: " " } })
  expect(draft.getByRole("button", { name: "Send follow-up" })).toBeDisabled()
})
