import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { beforeEach, expect, it } from "vitest"
import { AgentConnection } from "./agent-connection"
import { desktopDouble } from "@/test/doubles"

const settings = { revision: "one", entries: [
  { target: "acp/opencode", command: "fixture-agent", args: ["[stored argument 1]"], env: {} },
  { target: "acp/claude-code", command: "fixture-claude", args: [], env: {} },
] }
let desktop: ReturnType<typeof desktopDouble>
let status: any
beforeEach(() => {
  window.location.hash = "#/launch?tab=connection"
  localStorage.clear()
  desktop = desktopDouble(); window.desktop = desktop
  status = { entries: [{ target: "acp/opencode", executable: true }, { target: "acp/claude-code", executable: false }], dependencies: [] }
  desktop.request.mockImplementation(async (path, body) => {
    if (path === "integrations") return body ? { ...settings, revision: "two" } : settings
    if (path === "integrations/status") return status
    if (path === "integrations/test") {
      status = { ...status, entries: [{ target: "acp/opencode", executable: true, diagnostic: { model: "", checkedAt: "2026-10-18T00:00:00Z", checks: [
        { stage: "launch", state: "ready", message: "Started." },
        { stage: "model", state: "unverified", message: "Default model." },
        { stage: "authentication", state: "authentication_required", message: "Sign in, then test again." },
      ] } }, status.entries[1]] }
      return status.entries[0].diagnostic
    }
  })
})

it("explains each field and saves edits before they can be tested", async () => {
  render(<AgentConnection />)
  expect(screen.getByText(/You usually don't need this page/)).toBeInTheDocument()
  const command = await screen.findByLabelText("Executable command")
  expect(command).toHaveValue("fixture-agent")
  expect(command).toHaveAccessibleDescription(/The program Work Tracker runs/)
  expect(screen.getByLabelText("Arguments")).toHaveAccessibleDescription(/Saved values are hidden/)
  expect(screen.getByLabelText("Environment variables")).toHaveValue("{}")
  expect(screen.getByText("Yes")).toBeInTheDocument()
  fireEvent.change(command, { target: { value: "new-agent" } })
  expect(screen.getByRole("button", { name: "Test opencode" })).toBeDisabled()
  expect(screen.getByRole("radio", { name: "Claude Code" })).toBeDisabled()
  expect(screen.getByText("Save your changes before testing.")).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  expect(await screen.findByRole("status")).toHaveTextContent("Integration saved")
  expect(desktop.request).toHaveBeenCalledWith("integrations", { ...settings.entries[0], command: "new-agent", revision: "one" })
})

it("reports invalid JSON and discards edits on reload", async () => {
  render(<AgentConnection />)
  await screen.findByLabelText("Executable command")
  fireEvent.change(screen.getByLabelText("Arguments"), { target: { value: "invalid" } })
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("valid JSON")
  fireEvent.click(screen.getByRole("button", { name: "Discard and reload" }))
  await waitFor(() => expect(screen.getByLabelText("Arguments")).toHaveValue(JSON.stringify(settings.entries[0].args, null, 2)))
})

it("tests the selected agent and lists each diagnostic check", async () => {
  render(<AgentConnection />)
  expect(await screen.findByText("Not tested yet with these settings.")).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText("Model to test"), { target: { value: "model-x" } })
  fireEvent.click(screen.getByRole("button", { name: "Test opencode" }))
  const results = await screen.findByLabelText("Diagnostic results")
  expect(results).toHaveTextContent("Started.")
  expect(results).toHaveTextContent("Sign in, then test again.")
  expect(screen.getByText(/provider default/)).toBeInTheDocument()
  expect(desktop.request).toHaveBeenCalledWith("integrations/test", expect.objectContaining({ model: "model-x" }))
})

it("switches agents and shows when the program is missing", async () => {
  render(<AgentConnection />)
  await screen.findByLabelText("Executable command")
  fireEvent.click(screen.getByRole("radio", { name: "Claude Code" }))
  expect(screen.getByRole("radio", { name: "Claude Code" })).toHaveAttribute("aria-checked", "true")
  expect(await screen.findByLabelText("Executable command")).toHaveValue("fixture-claude")
  expect(screen.getByText("No")).toBeInTheDocument()
  expect(screen.getByRole("button", { name: "Test Claude Code" })).toBeInTheDocument()
})
