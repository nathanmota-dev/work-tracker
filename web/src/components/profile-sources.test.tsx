import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { ProfileSources } from "./profile-sources"
import { publish, request, subscribe, useApi } from "@/lib/api"
import type { ProfileSourcesState } from "@/lib/profile-sources"
vi.mock("@/lib/api", () => ({ useApi: vi.fn(), request: vi.fn(), publish: vi.fn(), subscribe: vi.fn() }))

const refresh = vi.fn()
const providers = { providers: [{ id: "claude-code", displayName: "Claude Code", models: ["sonnet"] }], default: "claude-code" }
let state: ProfileSourcesState
let agentReady: boolean
beforeEach(() => {
  state = {
    profileDir: "/profile", source: { kind: "data", file: "resume-data.json" }, resume: { experience: [], education: [], projects: [], skills: [] },
    assets: [
      { file: "resume-data.json", kind: "data", status: "imported", warnings: [] },
      { file: "linkedin.pdf", kind: "linkedin", status: "imported", warnings: [] },
      { file: "scan.pdf", kind: "reference", status: "failed", warnings: ["The PDF has no extractable text."] },
      { file: "new.pdf", kind: null, status: "pending", warnings: [] },
    ],
    personal: [], about: null,
    warnings: ["scan.pdf: The PDF has no extractable text.", "new.pdf has not been imported yet."],
  }
  agentReady = true
  vi.mocked(useApi).mockImplementation(path => ({ data: path === "acp/providers" ? providers : path === "onboarding/status" ? { steps: [], agentReady } : state, loading: false, error: "", refresh }) as ReturnType<typeof useApi>)
  vi.mocked(request).mockReset().mockResolvedValue(state)
  vi.mocked(subscribe).mockReturnValue(() => {})
  refresh.mockClear()
})

it("lists each file with its type and marks the profile source and the reference files", () => {
  render(<ProfileSources />)
  const files = within(screen.getByRole("list", { name: "Profile files" })).getAllByRole("listitem").map(item => item.textContent)
  expect(files).toEqual(["resume-data.jsonData fileProfile source", "linkedin.pdfLinkedIn exportReference", "scan.pdfReference resumeThe PDF has no extractable text.Could not be read", "new.pdfPDFNot imported yet"])
  expect(screen.getByText("new.pdf has not been imported yet.")).toBeInTheDocument()
  expect(screen.queryByText("scan.pdf: The PDF has no extractable text.")).toBeNull()
})

it("shows only the upload for an empty profile folder and refreshes after the sources change", () => {
  let listener: (event: { type: string }) => void = () => {}
  vi.mocked(subscribe).mockImplementation(fn => { listener = fn; return () => {} })
  state = { ...state, profileDir: "", assets: [], source: null, warnings: [] }
  render(<ProfileSources />)
  expect(screen.queryByRole("list", { name: "Profile files" })).toBeNull()
  expect(screen.getByRole("button", { name: "Upload your LinkedIn PDF" })).toHaveAttribute("aria-disabled", "false")
  listener({ type: "other" })
  expect(refresh).not.toHaveBeenCalled()
  listener({ type: "resume-sources-changed" })
  expect(refresh).toHaveBeenCalledOnce()
  expect(publish).not.toHaveBeenCalled()
})

it("shows that files are being imported in the background", () => {
  state = { ...state, importing: true }
  render(<ProfileSources />)
  expect(screen.getByRole("status")).toHaveTextContent("Importing your files…")
})

it("marks a converted resume as the profile source and follows its conversion", async () => {
  state = { ...state, source: { kind: "resume", file: "cv.pdf" }, assets: [{ file: "cv.pdf", kind: "resume", status: "imported", warnings: [] }], warnings: [],
    conversion: { id: "c1", file: "next.pdf", phase: "converting", error: null, warnings: [], startedAt: "2026-11-29T00:00:00.000Z" } }
  render(<ProfileSources />)
  expect(within(screen.getByRole("list", { name: "Profile files" })).getByRole("listitem")).toHaveTextContent("cv.pdfResume PDFProfile source")
  expect(screen.getByRole("status")).toHaveTextContent("Converting next.pdf into your profile…")
  // A running conversion holds the upload until it ends.
  expect(screen.getByRole("button", { name: "Upload your LinkedIn PDF" })).toHaveAttribute("aria-disabled", "true")
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(refresh).toHaveBeenCalled())
  expect(request).toHaveBeenCalledWith("profile-sources/conversion/cancel", {})
  vi.mocked(request).mockRejectedValueOnce(new Error("No resume is being converted."))
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(await screen.findByText("No resume is being converted.")).toBeInTheDocument()
})

it("sends a resume PDF to the default agent and needs an agent that passes its test", async () => {
  vi.mocked(request).mockResolvedValue({ ...state, upload: { file: "cv.pdf", kind: "pdf", status: "converting" } })
  const { unmount } = render(<ProfileSources />)
  fireEvent.mouseDown(screen.getByRole("tab", { name: "Resume PDF" }), { button: 0 })
  fireEvent.change(screen.getByLabelText("Choose profile file"), { target: { files: [new File(["%PDF-1.7"], "cv.pdf")] } })
  await waitFor(() => expect(request).toHaveBeenCalledWith("profile-sources/upload", { name: "cv.pdf", base64: btoa("%PDF-1.7"), source: "resume", provider: "claude-code" }))
  unmount()
  agentReady = false
  render(<ProfileSources />)
  expect(screen.getByRole("tab", { name: "Resume PDF" })).toBeDisabled()
})
