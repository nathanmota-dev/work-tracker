import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { ResumesPage } from "@/routes/resumes"
import { publish } from "@/lib/api"
import { desktopWith, variant } from "@/test/variants"
vi.mock("@/components/ui/select-control", () => ({ SelectControl: ({ children, ...props }: React.ComponentProps<"select">) => <select {...props}>{children}</select> }))
vi.mock("@/components/pdf-viewer", () => ({ PdfViewer: ({ title }: { title: string }) => <section aria-label={title} /> }))

let variants: ReturnType<typeof variant>[]
let desktop: ReturnType<typeof desktopWith>
beforeEach(() => {
  variants = []
  desktop = desktopWith({ "resume-variants": () => structuredClone(variants), "acp/providers": { providers: [{ id: "opencode", displayName: "OpenCode", models: ["large"] }], default: "opencode" } })
})

it("starts empty with a tile that explains generating once and reusing", async () => {
  render(<ResumesPage />)
  const tile = await screen.findByRole("button", { name: "New tailored resume" })
  expect(tile).toHaveTextContent(/Generate one for a role and its stacks/)
  expect(tile).toHaveTextContent(/reuse it for every matching job/)
  expect(within(screen.getByRole("list", { name: "Saved resumes" })).getAllByRole("link").map(link => link.getAttribute("aria-label"))).toEqual(["Base resume (default)"])
  expect(screen.getByRole("button", { name: "New resume" })).toBeEnabled()
  expect(screen.getByRole("button", { name: "Import PDF" })).toBeEnabled()
  fireEvent.click(tile)
  expect(await screen.findByRole("dialog", { name: "New resume" })).toBeInTheDocument()
})

it("lists the base resume first, then saved resumes by role as cards that open their page, and refreshes on a variant change", async () => {
  const source = { jobId: 7, applicationId: 3, documentVersionId: "d1", company: "Acme", title: "Full Stack .NET/Angular" }
  variants = [variant(), variant({ id: "v2", name: "Front-End · React", role: "frontend", stacks: ["React"], source, match: { score: 78, band: "strong" } })]
  render(<ResumesPage />)
  expect(await screen.findByRole("link", { name: "Back-End · C#, .NET" })).toHaveAttribute("href", "#/resume?id=v1")
  const tailored = screen.getByRole("link", { name: "Front-End · React" })
  expect(tailored).not.toHaveTextContent("Tailored for")
  // The role, and every stack in its own badge.
  expect(within(tailored).getByRole("list", { name: "Stacks of Front-End · React" })).toHaveTextContent("React")
  expect(within(screen.getByRole("link", { name: "Back-End · C#, .NET" })).getAllByRole("listitem").map(item => item.textContent)).toEqual(["C#", ".NET"])
  expect(within(tailored).getByRole("img", { name: "Match with its job: 78 · Strong match" })).toBeInTheDocument()
  const grid = screen.getByRole("list", { name: "Saved resumes" })
  expect([...grid.children].map(item => item.querySelector("a, button")?.getAttribute("aria-label"))).toEqual(["Base resume (default)", "Front-End · React", "Back-End · C#, .NET", "New tailored resume"])
  expect(within(grid).getByRole("button", { name: "New tailored resume" })).toHaveTextContent("For another role or stack.")
  expect(screen.getByRole("link", { name: "Base resume (default)" })).toHaveAttribute("href", "#/resume?id=base")
  variants.push(variant({ id: "v3", name: "Generating", status: "generating", pdf: null }))
  act(() => publish({ type: "changed", table: "resume_variants", variantId: "v3" }))
  expect(await screen.findByRole("link", { name: "Generating" })).toHaveTextContent("Generating")
  await waitFor(() => expect(screen.getByRole("button", { name: "New resume" })).toBeDisabled())
})

it("opens the generation and import forms", async () => {
  render(<ResumesPage />)
  fireEvent.click(await screen.findByRole("button", { name: "New resume" }))
  const dialog = await screen.findByRole("dialog", { name: "New resume" })
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  fireEvent.click(screen.getByRole("button", { name: "Import PDF" }))
  expect(await screen.findByRole("dialog", { name: "Import PDF" })).toBeInTheDocument()
  expect(desktop.request).toHaveBeenCalledWith("resume-variants", undefined)
})

it("renames and archives a saved resume from its tile menu, which a generating one does not have", async () => {
  variants = [variant(), variant({ id: "v3", name: "Generating", status: "generating", pdf: null })]
  desktop.request.mockImplementation(async (path: string) => {
    if (path === "resume-variants/archive") { variants = variants.filter(item => item.id !== "v1"); return { ok: true } }
    return path === "resume-variants" ? structuredClone(variants) : { providers: [], default: null }
  })
  render(<ResumesPage />)
  const menu = async () => fireEvent.pointerDown(await screen.findByRole("button", { name: "More actions for Back-End · C#, .NET" }), { button: 0, ctrlKey: false })
  expect(await screen.findByRole("link", { name: "Generating" })).toBeInTheDocument()
  expect(screen.queryByRole("button", { name: "More actions for Generating" })).not.toBeInTheDocument()
  await menu()
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit details" }))
  const dialog = await screen.findByRole("dialog", { name: "Edit details" })
  expect(within(dialog).getByPlaceholderText("Back-End · C#, .NET")).toBeInTheDocument()
  fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  await menu()
  fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }))
  await waitFor(() => expect(desktop.request).toHaveBeenCalledWith("resume-variants/archive", { id: "v1" }))
  await waitFor(() => expect(screen.queryByRole("link", { name: "Back-End · C#, .NET" })).not.toBeInTheDocument())
})

it("reports a failed archive", async () => {
  variants = [variant()]
  desktop.request.mockImplementation(async (path: string) => {
    if (path === "resume-variants/archive") throw new Error("Cancel this generation before archiving it.")
    return structuredClone(variants)
  })
  render(<ResumesPage />)
  fireEvent.pointerDown(await screen.findByRole("button", { name: "More actions for Back-End · C#, .NET" }), { button: 0, ctrlKey: false })
  fireEvent.click(await screen.findByRole("menuitem", { name: "Archive" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Cancel this generation before archiving it.")
})

it("deletes a saved resume from its tile menu after confirming, and keeps it on cancel or failure", async () => {
  variants = [variant()]
  let fail = true
  desktop.request.mockImplementation(async (path: string) => {
    if (path === "resume-variants/delete") {
      if (fail) throw new Error("Cancel this generation before deleting it.")
      variants = []
      return { ok: true }
    }
    return structuredClone(variants)
  })
  render(<ResumesPage />)
  const open = async () => {
    fireEvent.pointerDown(await screen.findByRole("button", { name: "More actions for Back-End · C#, .NET" }), { button: 0, ctrlKey: false })
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete" }))
    return screen.findByRole("dialog", { name: "Delete Back-End · C#, .NET?" })
  }
  fireEvent.click(within(await open()).getByRole("button", { name: "Cancel" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  expect(desktop.request).not.toHaveBeenCalledWith("resume-variants/delete", expect.anything())
  const dialog = await open()
  expect(dialog).toHaveTextContent("Applications that used it keep their own copy.")
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete resume" }))
  expect(await within(dialog).findByRole("alert")).toHaveTextContent("Cancel this generation before deleting it.")
  fail = false
  fireEvent.click(within(dialog).getByRole("button", { name: "Delete resume" }))
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument())
  expect(desktop.request).toHaveBeenCalledWith("resume-variants/delete", { id: "v1" })
  await waitFor(() => expect(screen.queryByRole("link", { name: "Back-End · C#, .NET" })).not.toBeInTheDocument())
})
