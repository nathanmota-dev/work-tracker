import { useState } from "react"
import { ArrowDown, ArrowUp, ChevronDown, Plus, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { InlineEditorForm, useSave } from "@/components/inline-editor"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileLink, profileMonth } from "@/components/profile-resume"
import { Field, pickerValue } from "@/components/resume-entry-editor"
import { cn } from "@/lib/utils"
import type { ProjectEntry } from "../../../src/profile/types"

const blank = (): ProjectEntry => ({ name: "", description: "", date: "", highlights: [], techStack: [], githubUrl: "", deployUrl: "" })
/** Drops the empty lines and tags the editing left behind. */
const tidy = (project: ProjectEntry): ProjectEntry => ({
  ...project, name: project.name.trim(), description: project.description.trim(), githubUrl: project.githubUrl.trim(), deployUrl: project.deployUrl.trim(),
  highlights: project.highlights.map(item => item.trim()).filter(Boolean), techStack: project.techStack.map(item => item.trim()).filter(Boolean),
})
const badLink = (url: string) => !!url.trim() && !/^https?:\/\/\S+$/i.test(url.trim())

/** The fields of one project. Highlights are one per line; the stack is comma separated. */
function ProjectFields({ project, disabled, onChange }: { project: ProjectEntry; disabled: boolean; onChange: (project: ProjectEntry) => void }) {
  const set = (patch: Partial<ProjectEntry>) => onChange({ ...project, ...patch })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label="Name"><Input value={project.name} disabled={disabled} onChange={e => set({ name: e.target.value })} /></Field>
      <div className="grid content-start gap-1.5 text-sm">
        <span className="font-medium">Date</span>
        <DatePicker aria-label="Date" value={pickerValue(project.date)} disabled={disabled} onChange={value => set({ date: value })} />
      </div>
      <Field label="Description" wide><Input value={project.description} disabled={disabled} placeholder="e.g. Full-stack app" onChange={e => set({ description: e.target.value })} /></Field>
      <Field label="What you built" wide>
        <Textarea rows={4} value={project.highlights.join("\n")} disabled={disabled} placeholder="One feature or result per line." onChange={e => set({ highlights: e.target.value.split("\n") })} />
      </Field>
      <Field label="Stack" wide>
        <Input value={project.techStack.join(", ")} disabled={disabled} placeholder="React, TypeScript, PostgreSQL" onChange={e => set({ techStack: e.target.value.split(",").map(item => item.trimStart()) })} />
      </Field>
      <Field label="GitHub link"><Input value={project.githubUrl} disabled={disabled} placeholder="https://github.com/…" aria-invalid={badLink(project.githubUrl)} onChange={e => set({ githubUrl: e.target.value })} /></Field>
      <Field label="Deploy link"><Input value={project.deployUrl} disabled={disabled} placeholder="https://…" aria-invalid={badLink(project.deployUrl)} onChange={e => set({ deployUrl: e.target.value })} /></Field>
    </div>
  )
}

function ProjectRow({ project, index, count, open, disabled, onToggle, onChange, onMove, onRemove }: {
  project: ProjectEntry; index: number; count: number; open: boolean; disabled: boolean
  onToggle: () => void; onChange: (project: ProjectEntry) => void; onMove: (offset: -1 | 1) => void; onRemove: () => void
}) {
  const detail = [project.description, profileMonth(project.date)].filter(Boolean).join(" · ")
  return (
    <li className="border-b last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full cursor-pointer items-center gap-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{project.name || "New project"}</span>
          {!open && detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 pb-4 animate-in fade-in-0">
          <ProjectFields project={project} disabled={disabled} onChange={onChange} />
          <div className="flex items-center gap-1">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Move up" disabled={disabled || index === 0} onClick={() => onMove(-1)}><ArrowUp /></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Move down" disabled={disabled || index === count - 1} onClick={() => onMove(1)}><ArrowDown /></Button>
            <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" disabled={disabled} onClick={onRemove}><Trash2 />Remove project</Button>
          </div>
        </div>
      )}
    </li>
  )
}

/** The profile's projects edited in place and saved together, in the order shown. */
export function ProjectEditor({ projects, onClose, onSave }: { projects: ProjectEntry[]; onClose: () => void; onSave: (projects: ProjectEntry[]) => Promise<void> | void }) {
  const [drafts, setDrafts] = useState(projects)
  const [open, setOpen] = useState<number | null>(null)
  const { busy, error, run } = useSave()
  const kept = drafts.map(tidy).filter(project => project.name)
  const changed = JSON.stringify(kept) !== JSON.stringify(projects.map(tidy))
  const invalid = drafts.some(project => badLink(project.githubUrl) || badLink(project.deployUrl)) ? "Links must start with http:// or https://." : ""
  const move = (index: number, offset: -1 | 1) => {
    setDrafts(list => { const copy = [...list]; [copy[index], copy[index + offset]] = [copy[index + offset]!, copy[index]!]; return copy })
    setOpen(index + offset)
  }
  return (
    <InlineEditorForm busy={busy} error={error || invalid} canSave={changed && !invalid} note="A project without a name is not saved." className="space-y-2"
      onSubmit={() => void run(() => onSave(kept))} onClose={onClose}>
      <ul aria-label="Project entries">
        {drafts.map((project, index) => (
          <ProjectRow key={index} project={project} index={index} count={drafts.length} open={open === index} disabled={busy}
            onToggle={() => setOpen(open === index ? null : index)} onChange={next => setDrafts(list => list.map((item, i) => (i === index ? next : item)))}
            onMove={offset => move(index, offset)} onRemove={() => { setDrafts(list => list.filter((_, i) => i !== index)); setOpen(null) }} />
        ))}
      </ul>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { setDrafts(list => [blank(), ...list]); setOpen(0) }}><Plus />Add project</Button>
    </InlineEditorForm>
  )
}

/** The projects as the resume reads them: name and date, description, highlights, stack and links. */
export function ProjectList({ projects }: { projects: ProjectEntry[] }) {
  return (
    <ul aria-label="Projects" className="space-y-5">
      {projects.map((project, index) => (
        <li key={project.id ?? index} className="space-y-1.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <h3 className="font-medium">{project.name}{project.hidden && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[11px] font-normal text-muted-foreground">Not on base resume</span>}</h3>
            <span className="text-xs text-muted-foreground tabular-nums">{profileMonth(project.date)}</span>
          </div>
          {project.description && <p className="text-sm text-muted-foreground">{project.description}</p>}
          {project.highlights.length > 0 && <ul className="space-y-1 text-sm leading-relaxed text-muted-foreground">{project.highlights.map((item, i) => <li key={i}>{item}</li>)}</ul>}
          {project.techStack.length > 0 && (
            <ul aria-label={`Stack of ${project.name}`} className="flex flex-wrap gap-1">
              {project.techStack.map(item => <li key={item} className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">{item}</li>)}
            </ul>
          )}
          <div className="flex gap-4 text-sm">
            <ProfileLink href={project.githubUrl}>Code</ProfileLink>
            <ProfileLink href={project.deployUrl}>Live</ProfileLink>
          </div>
        </li>
      ))}
    </ul>
  )
}
