import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, expect, it, vi } from "vitest"
import { ProfileOverview } from "./profile-overview"
import { useApi, type Row } from "@/lib/api"
import { prepareSkill } from "@/lib/agent"
import { resetProfileSync } from "@/lib/profile-details"
import { desktopDouble } from "@/test/doubles"
import type { ProfileSourcesState, ResumeEntry } from "../../../src/profile/types"
import { dragTo } from "@/test/dnd"

vi.mock("@/lib/api", async (original) => ({ ...(await original<typeof import("@/lib/api")>()), useApi: vi.fn() }))
vi.mock("@/lib/agent", async (original) => ({ ...(await original<typeof import("@/lib/agent")>()), prepareSkill: vi.fn() }))
vi.mock("@dnd-kit/react", () => import("@/test/dnd"))
vi.mock("@dnd-kit/react/sortable", () => import("@/test/dnd"))
vi.mock("@/components/profile-sources", () => ({ ProfileSources: () => <p>Profile sources panel</p> }))

const entry = (fields: Partial<ResumeEntry>): ResumeEntry => ({ title: "", organization: "", start: "", end: "", location: "", bullets: [], skills: [], ...fields })
const answer = (key: string, value: string, autofill_source: string | null = null): Row => ({ key, value, language: "default", category: "contact", autofill_source })
let answers: Row[]
let sources: ProfileSourcesState
const refresh = vi.fn()
beforeEach(() => {
  resetProfileSync()
  window.desktop = desktopDouble()
  answers = [
    answer("full_name", "Taylor Example", "linkedin"), answer("email", "taylor@example.test"), answer("phone", "+55 11 99999-0000"),
    answer("location", "São Paulo"), answer("linkedin_url", "https://www.linkedin.com/in/taylor/"), answer("desired_role", "Front-End, Full Stack"),
    { ...answer("summary", "Builds web apps."), language: "pt-BR" },
  ]
  sources = {
    profileDir: "/profile", assets: [], source: null, personal: [], warnings: [],
    about: { headline: "Software Engineer", summary: "From LinkedIn.", currentCompany: "", skills: ["React", "Angular", "Go"], languages: [{ name: "English", level: "Professional" }], certifications: ["AWS Cloud Practitioner"] },
    resume: {
      experience: [
        entry({ title: "Developer", organization: "Northwind", start: "2025-07", end: "Present", bullets: ["Shipped features", "Reviewed code", "Mentored", "Deployed"], skills: ["Angular"] }),
        entry({ title: "Intern", organization: "Contoso", start: "2023", end: "2024" }),
        entry({ title: "Assistant", organization: "Fabrikam", start: "2020-01", end: "2021-02" }),
        entry({ organization: "Freelance", start: "2019-01", end: "" }),
      ],
      education: [entry({ title: "BSc Information Systems", organization: "State University", start: "2019-08", end: "2025-08" })],
      projects: [{ id: 3, name: "Tracker", description: "Full-stack app", date: "2026-05", highlights: ["Imports bank data."], techStack: ["Next.js"], githubUrl: "https://github.com/taylor/tracker", deployUrl: "" }],
      skills: [{ name: "Front-End", items: ["React", "Angular"] }, { name: "Back-End", items: ["Go"] }],
    },
  }
  vi.mocked(useApi).mockImplementation(((path: string) => ({
    data: path === "answers/variants" ? answers : path === "profile-sources" ? sources : path === "resume-variants" ? [{ id: "v1" }, { id: "v2" }] : path === "applications" ? [{ id: 1 }] : [],
    loading: false, error: "", refresh,
  })) as typeof useApi)
  vi.mocked(prepareSkill).mockClear()
})

it("reads the profile like a resume: identity, counts, roles, about, timeline and chips", async () => {
  render(<ProfileOverview />)
  expect(screen.getByRole("heading", { level: 2, name: "Taylor Example" })).toBeInTheDocument()
  expect(screen.getByText("Software Engineer")).toBeInTheDocument()
  expect(screen.getAllByText("taylor@example.test").length).toBeGreaterThan(1)
  fireEvent.click(screen.getByRole("button", { name: "LinkedIn" }))
  await waitFor(() => expect(window.desktop!.openExternal).toHaveBeenCalledWith("https://www.linkedin.com/in/taylor/"))
  expect(screen.queryByRole("button", { name: "GitHub" })).not.toBeInTheDocument()
  expect(within(screen.getByRole("list", { name: "Roles of interest" })).getAllByRole("listitem").map(item => item.textContent)).toEqual(["Front-End", "Full Stack"])
  expect(screen.getByText("From LinkedIn.")).toBeInTheDocument()
  const timeline = screen.getByRole("list", { name: "Experience" })
  expect(within(timeline).getAllByRole("listitem").filter(item => item.parentElement === timeline)).toHaveLength(3)
  expect(within(timeline).getByText("07/2025 — Present")).toBeInTheDocument()
  expect(within(timeline).getByText("2023 — 2024")).toBeInTheDocument()
  fireEvent.click(within(timeline).getByRole("button", { name: /Read more/ }))
  expect(within(timeline).getByRole("button", { name: /Read less/ })).toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Show 1 more" }))
  expect(screen.getByText("Freelance")).toBeInTheDocument()
  expect(screen.getByText("01/2019")).toBeInTheDocument()
  const skills = screen.getByRole("region", { name: "Skills" })
  expect(within(skills).getByRole("heading", { name: "Front-End" })).toBeInTheDocument()
  expect(within(skills).getByRole("list", { name: "Front-End skills" })).toHaveTextContent("ReactAngular")
  expect(within(skills).getByRole("list", { name: "Back-End skills" })).toHaveTextContent("Go")
  expect(screen.getByRole("list", { name: "Languages" })).toHaveTextContent("English · Professional")
  expect(screen.getByRole("list", { name: "Certifications" })).toHaveTextContent("AWS Cloud Practitioner")
  expect(screen.getByText(/From LinkedIn\. Your own edits are never replaced/)).toBeInTheDocument()
  await waitFor(() => expect(window.desktop!.request).toHaveBeenCalledWith("profile-sources/import", {}))
})

it("lists what is missing and completes it with an answer or an import", async () => {
  answers = [answer("full_name", "Taylor Example")]
  sources = { ...sources, about: null, resume: { experience: [], education: [], projects: [], skills: [] } }
  render(<ProfileOverview />)
  const checklist = within(screen.getByRole("region", { name: "What's missing" }))
  expect(checklist.getByText("1 of 11 complete")).toBeInTheDocument()
  expect(screen.getByRole("link", { name: "1 of 11 complete" })).toBeInTheDocument()
  fireEvent.click(checklist.getByRole("button", { name: "Add phone" }))
  expect(screen.getByLabelText("Phone")).toHaveValue("")
  expect(screen.getByLabelText("Full name")).toHaveValue("Taylor Example")
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(screen.queryByLabelText("Phone")).not.toBeInTheDocument()
  fireEvent.click(checklist.getByRole("button", { name: "Import experience" }))
  expect(await screen.findByText("Profile sources panel")).toBeInTheDocument()
  expect(screen.getByRole("dialog", { name: "Resume files" })).toBeInTheDocument()
  expect(screen.getByText("No experience yet. Add it here or import your LinkedIn PDF or resume data.")).toBeInTheDocument()
})

it("edits sections in place: one at a time, validated, saving only what changed", async () => {
  window.desktop!.request = vi.fn().mockResolvedValue({ ok: true })
  render(<ProfileOverview />)
  expect(screen.getByText("Profile complete")).toBeInTheDocument()
  expect(screen.getByRole("list", { name: "Education" })).toHaveTextContent("08/2019 — 08/2025")
  fireEvent.click(screen.getByRole("button", { name: "Edit summary" }))
  expect(screen.getByLabelText("Professional summary")).toHaveValue("From LinkedIn.")
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Edit Email" }))
  expect(screen.queryByLabelText("Professional summary")).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "invalid" } })
  expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid email")
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "new@example.test" } })
  fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "" } })
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(window.desktop!.request).toHaveBeenCalledWith("answer", { key: "email", value: "new@example.test", category: "contact", language: "default" }))
  expect(window.desktop!.request).toHaveBeenCalledWith("answer/delete", { key: "phone", language: "default" })
  expect(window.desktop!.request).not.toHaveBeenCalledWith("answer", expect.objectContaining({ key: "full_name" }))
  expect(await screen.findByRole("status")).toHaveTextContent("Profile saved.")
  expect(screen.queryByLabelText("Email")).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Edit languages" }))
  expect(screen.getByRole("button", { name: "Remove English · Professional" })).toBeInTheDocument()
  fireEvent.keyDown(screen.getByRole("button", { name: "Save changes" }), { key: "Escape" })
  expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole("button", { name: "Update experiences" }))
  expect(prepareSkill).toHaveBeenCalledWith("experience-bank")
})

it("keeps a section open with the error when saving fails", async () => {
  window.desktop!.request = vi.fn(async (path: string) => { if (path === "answer") throw new Error("Could not save"); return { ok: true } }) as never
  render(<ProfileOverview />)
  fireEvent.click(screen.getByRole("button", { name: "Edit roles of interest" }))
  fireEvent.click(screen.getByRole("button", { name: "Remove Front-End" }))
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not save")
  expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled()
})

it("saves an edited experience list in the profile, so a removed role does not come back", async () => {
  render(<ProfileOverview />)
  fireEvent.click(screen.getByRole("button", { name: "Edit experience" }))
  const list = screen.getByRole("list", { name: "Experience entries" })
  fireEvent.click(within(list).getByRole("button", { name: /Assistant/, expanded: false }))
  fireEvent.click(screen.getByRole("button", { name: "Remove experience" }))
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(window.desktop!.request).toHaveBeenCalledWith("profile-resume/experience", expect.anything()))
  const { items } = vi.mocked(window.desktop!.request).mock.calls.find(([path]) => path === "profile-resume/experience")![1] as { items: ResumeEntry[] }
  expect(items.map(item => item.organization)).toEqual(["Northwind", "Contoso", "Freelance"])
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Profile saved."))
  expect(refresh).toHaveBeenCalled()
  expect(screen.queryByText(/not connected yet/)).not.toBeInTheDocument()
})

it("keeps the editor open with the error when the profile cannot be saved", async () => {
  vi.mocked(window.desktop!.request).mockImplementation(async (path: string) => {
    if (path === "profile-resume/certifications") throw new Error("Import your resume data or LinkedIn PDF before editing your profile.")
    return null
  })
  render(<ProfileOverview />)
  fireEvent.click(screen.getByRole("button", { name: "Edit certifications" }))
  fireEvent.click(screen.getByRole("button", { name: "Remove AWS Cloud Practitioner" }))
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  expect(await screen.findByRole("alert")).toHaveTextContent("Import your resume data or LinkedIn PDF before editing your profile.")
  expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument()
})

it("edits skills by group: a skill typed in another group moves there, and the groups are saved", async () => {
  render(<ProfileOverview />)
  fireEvent.click(screen.getByRole("button", { name: "Edit skills" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Add to Back-End" }), { target: { value: "react, Node.js" } })
  fireEvent.click(within(screen.getAllByRole("listitem").find(item => within(item).queryByRole("textbox", { name: "Add to Back-End" }))!).getByRole("button", { name: "Add" }))
  expect(screen.getByRole("list", { name: "Skills in Front-End" })).toHaveTextContent("Angular")
  expect(screen.getByRole("list", { name: "Skills in Back-End" })).toHaveTextContent("GoReactNode.js")
  fireEvent.click(screen.getByRole("button", { name: "Add group" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Add to group 3" }), { target: { value: "Docker" } })
  fireEvent.keyDown(screen.getByRole("textbox", { name: "Add to group 3" }), { key: "Enter" })
  expect(screen.getByRole("alert")).toHaveTextContent("Name every group that has skills.")
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
  fireEvent.change(screen.getByRole("textbox", { name: "Name of group 3" }), { target: { value: "back-end" } })
  expect(screen.getByRole("alert")).toHaveTextContent("There are two groups named back-end.")
  fireEvent.change(screen.getByRole("textbox", { name: "Name of back-end" }), { target: { value: "DevOps" } })
  expect(screen.getByRole("button", { name: "Drag to reorder DevOps" })).toBeInTheDocument()
  dragTo(2, 1)
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(window.desktop!.request).toHaveBeenCalledWith("profile-resume/skills", { items: [
    { name: "Angular", group: "Front-End" }, { name: "Docker", group: "DevOps" }, { name: "Go", group: "Back-End" }, { name: "React", group: "Back-End" }, { name: "Node.js", group: "Back-End" },
  ] }))
})

it("shows the projects and saves them edited, added, reordered and removed", async () => {
  render(<ProfileOverview />)
  const shown = screen.getByRole("list", { name: "Projects" })
  expect(shown).toHaveTextContent("Tracker")
  expect(within(shown).getByText("05/2026")).toBeInTheDocument()
  expect(within(shown).getByRole("button", { name: "Code" })).toHaveAttribute("title", "https://github.com/taylor/tracker")
  fireEvent.click(screen.getByRole("button", { name: "Edit projects" }))
  fireEvent.click(screen.getByRole("button", { name: "Add project" }))
  fireEvent.change(screen.getByRole("textbox", { name: "Name" }), { target: { value: "Portfolio" } })
  fireEvent.change(screen.getByRole("textbox", { name: "Deploy link" }), { target: { value: "portfolio.example" } })
  expect(screen.getByRole("alert")).toHaveTextContent("Links must start with http:// or https://.")
  expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled()
  fireEvent.change(screen.getByRole("textbox", { name: "Deploy link" }), { target: { value: "https://portfolio.example" } })
  fireEvent.change(screen.getByRole("textbox", { name: "Stack" }), { target: { value: "Astro, " } })
  dragTo(0, 1)
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }))
  await waitFor(() => expect(window.desktop!.request).toHaveBeenCalledWith("profile-resume/projects", { items: [
    { id: 3, name: "Tracker", description: "Full-stack app", date: "2026-05", highlights: ["Imports bank data."], techStack: ["Next.js"], githubUrl: "https://github.com/taylor/tracker", deployUrl: "" },
    { name: "Portfolio", description: "", date: "", highlights: [], techStack: ["Astro"], githubUrl: "", deployUrl: "https://portfolio.example" },
  ] }))
})
