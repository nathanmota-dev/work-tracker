import { act, renderHook } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { useApi } from "./api"
import { saveAgent, useDefaultAgent } from "./default-agent"

vi.mock("./api", async original => ({ ...(await original<typeof import("./api")>()), useApi: vi.fn() }))
const providers = { default: "opencode", providers: [
  { id: "opencode", displayName: "OpenCode", models: ["large"] },
  { id: "claude-code", displayName: "Claude Code", models: ["sonnet"], efforts: ["low", "high"] },
] }
const serve = (data: unknown) => vi.mocked(useApi).mockReturnValue({ data, error: "", loading: false, refresh: vi.fn() } as ReturnType<typeof useApi>)
const stored = () => ["provider", "model", "effort"].map(key => localStorage.getItem(`work-tracker-${key}`))
beforeEach(() => { localStorage.clear(); serve(providers) })

it("keeps the agent of the last run for the next ones, on open screens too", () => {
  const open = renderHook(() => useDefaultAgent())
  const form = renderHook(() => useDefaultAgent())
  expect(form.result.current.selectedProvider?.id).toBe("opencode")
  act(() => form.result.current.setProvider("claude-code"))
  act(() => { form.result.current.setModel("sonnet"); form.result.current.setEffort("high") })
  // Choosing without running changes nothing outside the form.
  expect(stored()).toEqual([null, null, null])
  expect(open.result.current.selectedProvider?.id).toBe("opencode")
  act(() => form.result.current.remember())
  expect(stored()).toEqual(["claude-code", "sonnet", "high"])
  for (const view of [open, form, renderHook(() => useDefaultAgent())]) {
    expect(view.result.current).toMatchObject({ selectedProvider: { id: "claude-code" }, effectiveModel: "sonnet", effectiveEffort: "high" })
  }
})

it("drops an unsaved choice when another agent is saved", () => {
  const form = renderHook(() => useDefaultAgent())
  act(() => form.result.current.setModel("large"))
  act(() => saveAgent({ provider: "claude-code", model: "", effort: "low" }))
  expect(form.result.current).toMatchObject({ selectedProvider: { id: "claude-code" }, effectiveModel: "", effectiveEffort: "low" })
})

it("keeps a saved model that the list does not offer now when nothing was changed", () => {
  saveAgent({ provider: "opencode", model: "large", effort: "" })
  serve({ ...providers, providers: [{ id: "opencode", displayName: "OpenCode", models: [] }] })
  const form = renderHook(() => useDefaultAgent())
  expect(form.result.current.effectiveModel).toBe("")
  act(() => form.result.current.remember())
  expect(stored()).toEqual(["opencode", "large", ""])
})
