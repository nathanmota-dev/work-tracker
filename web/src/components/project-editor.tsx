import { useState } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { InlineEditorForm, useSave } from "@/components/inline-editor"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { ProfileLink, profileMonth } from "@/components/profile-resume"
import { Field, pickerValue } from "@/components/resume-entry-editor"
import { ExpandableRow } from "@/components/expandable-row"
import { SortableList, keyed, moveItem, type Keyed } from "@/components/sortable-list"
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
        <Textarea rows={4} className="field-sizing-content min-h-24" value={project.highlights.join("\n")} disabled={disabled} placeholder="One feature or result per line." onChange={e => set({ highlights: e.target.value.split("\n") })} />
      </Field>
      <Field label="Stack" wide>
        <Input value={project.techStack.join(", ")} disabled={disabled} placeholder="React, TypeScript, PostgreSQL" onChange={e => set({ techStack: e.target.value.split(",").map(item => item.trimStart()) })} />
      </Field>
      <Field label="GitHub link"><Input value={project.githubUrl} disabled={disabled} placeholder="https://github.com/…" aria-invalid={badLink(project.githubUrl)} onChange={e => set({ githubUrl: e.target.value })} /></Field>
      <Field label="Deploy link"><Input value={project.deployUrl} disabled={disabled} placeholder="https://…" aria-invalid={badLink(project.deployUrl)} onChange={e => set({ deployUrl: e.target.value })} /></Field>
    </div>
  )
}

function ProjectRow({ item, index, open, disabled, onToggle, onChange, onRemove }: {
  item: Keyed<ProjectEntry>; index: number; open: boolean; disabled: boolean
  onToggle: () => void; onChange: (project: ProjectEntry) => void; onRemove: () => void
}) {
  const project = item.value
  const detail = [project.description, profileMonth(project.date)].filter(Boolean).join(" · ")
  return (
    <ExpandableRow id={item.key} heading={project.name || "New project"} detail={detail} index={index} open={open} disabled={disabled} removeLabel="Remove project" onToggle={onToggle} onRemove={onRemove}>
      <ProjectFields project={project} disabled={disabled} onChange={onChange} />
    </ExpandableRow>
  )
}

/** The profile's projects edited in place, dragged into order and saved together, in the order shown. */
export function ProjectEditor({ projects, onClose, onSave }: { projects: ProjectEntry[]; onClose: () => void; onSave: (projects: ProjectEntry[]) => Promise<void> | void }) {
  const [drafts, setDrafts] = useState(() => projects.map(keyed))
  const [open, setOpen] = useState<number | null>(null)
  const { busy, error, run } = useSave()
  const kept = drafts.map(item => tidy(item.value)).filter(project => project.name)
  const changed = JSON.stringify(kept) !== JSON.stringify(projects.map(tidy))
  const invalid = drafts.some(({ value }) => badLink(value.githubUrl) || badLink(value.deployUrl)) ? "Links must start with http:// or https://." : ""
  const add = () => { const item = keyed(blank()); setDrafts(list => [item, ...list]); setOpen(item.key) }
  return (
    <InlineEditorForm busy={busy} error={error || invalid} canSave={changed && !invalid} note="A project without a name is not saved." className="space-y-2"
      onSubmit={() => void run(() => onSave(kept))} onClose={onClose}>
      <SortableList label="Project entries" onMove={(from, to) => setDrafts(list => moveItem(list, from, to))}>
        {drafts.map((item, index) => (
          <ProjectRow key={item.key} item={item} index={index} open={open === item.key} disabled={busy}
            onToggle={() => setOpen(open === item.key ? null : item.key)} onChange={value => setDrafts(list => list.map(other => (other.key === item.key ? { key: item.key, value } : other)))}
            onRemove={() => { setDrafts(list => list.filter(other => other.key !== item.key)); setOpen(null) }} />
        ))}
      </SortableList>
      <Button type="button" variant="secondary" disabled={busy} onClick={add}><Plus />Add project</Button>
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
