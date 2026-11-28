import { useState, type ReactNode } from "react"
import { Plus } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InlineEditorForm, useSave } from "@/components/inline-editor"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { DatePicker } from "@/components/ui/date-picker"
import { period } from "@/components/profile-resume"
import { ExpandableRow } from "@/components/expandable-row"
import { SortableList, keyed, moveItem, type Keyed } from "@/components/sortable-list"
import { cn } from "@/lib/utils"
import type { ResumeEntry } from "../../../src/profile/types"

/** Field names of one entry, so the same editor serves roles and courses. */
export type EntryKind = "experience" | "education"
const COPY: Record<EntryKind, { title: string; organization: string; add: string; remove: string; hint: string; untitled: string }> = {
  experience: { title: "Title", organization: "Company", add: "Add experience", remove: "Remove experience", hint: "Start with the most recent.", untitled: "New experience" },
  education: { title: "Degree", organization: "School", add: "Add education", remove: "Remove education", hint: "Degrees, technical courses and bootcamps.", untitled: "New education" },
}
const blank = (): ResumeEntry => ({ title: "", organization: "", start: "", end: "", location: "", bullets: [], skills: [] })
/** The picker's `YYYY-MM-DD`; a month-only date opens on the 1st of that month. */
export const pickerValue = (value: string) => (/^\d{4}-\d{2}$/.test(value) ? `${value}-01` : /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "")

export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={cn("grid content-start gap-1.5 text-sm", wide && "sm:col-span-2")}><span className="font-medium">{label}</span>{children}</label>
}

/** The fields of one role or course. Bullets are one per line; the stack is comma separated. */
function EntryFields({ kind, entry, disabled, onChange }: { kind: EntryKind; entry: ResumeEntry; disabled: boolean; onChange: (entry: ResumeEntry) => void }) {
  const copy = COPY[kind]
  const current = entry.end === "Present"
  const set = (patch: Partial<ResumeEntry>) => onChange({ ...entry, ...patch })
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={copy.title}><Input value={entry.title} disabled={disabled} onChange={e => set({ title: e.target.value })} /></Field>
      <Field label={copy.organization}><Input value={entry.organization} disabled={disabled} onChange={e => set({ organization: e.target.value })} /></Field>
      <div className="grid content-start gap-1.5 text-sm">
        <span className="font-medium">Start</span>
        <DatePicker aria-label="Start" value={pickerValue(entry.start)} disabled={disabled} onChange={value => set({ start: value })} />
      </div>
      <div className="grid content-start gap-1.5 text-sm">
        <span className="font-medium">End</span>
        {current ? <Input aria-label="End" value={kind === "experience" ? "Present" : "In progress"} disabled />
          : <DatePicker aria-label="End" value={pickerValue(entry.end)} disabled={disabled} onChange={value => set({ end: value })} />}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <input type="checkbox" className="size-3.5 accent-primary" checked={current} disabled={disabled} onChange={e => set({ end: e.target.checked ? "Present" : "" })} />
          {kind === "experience" ? "I currently work here" : "In progress"}
        </label>
      </div>
      <Field label="Location" wide><Input value={entry.location} disabled={disabled} placeholder="City, country or Remote" onChange={e => set({ location: e.target.value })} /></Field>
      {kind === "experience" && <>
        <Field label="What you did" wide>
          <Textarea rows={5} className="field-sizing-content min-h-28" value={entry.bullets.join("\n")} disabled={disabled} placeholder="One achievement per line."
            onChange={e => set({ bullets: e.target.value.split("\n") })} />
        </Field>
        <Field label="Stack" wide>
          <Input value={entry.skills.join(", ")} disabled={disabled} placeholder="Angular, TypeScript, AWS"
            onChange={e => set({ skills: e.target.value.split(",").map(item => item.trimStart()) })} />
        </Field>
      </>}
    </div>
  )
}

/** Drops the empty lines and tags the editing left behind. */
const tidy = (entry: ResumeEntry): ResumeEntry => ({
  ...entry, title: entry.title.trim(), organization: entry.organization.trim(), location: entry.location.trim(),
  bullets: entry.bullets.map(item => item.trim()).filter(Boolean), skills: entry.skills.map(item => item.trim()).filter(Boolean),
})

function EntryRow({ kind, item, index, open, disabled, onToggle, onChange, onRemove }: {
  kind: EntryKind; item: Keyed<ResumeEntry>; index: number; open: boolean; disabled: boolean
  onToggle: () => void; onChange: (entry: ResumeEntry) => void; onRemove: () => void
}) {
  const entry = item.value
  const heading = entry.title || entry.organization || COPY[kind].untitled
  const detail = [entry.title ? entry.organization : "", period(entry)].filter(Boolean).join(" · ")
  return (
    <ExpandableRow id={item.key} heading={heading} detail={detail} index={index} open={open} disabled={disabled} removeLabel={COPY[kind].remove} onToggle={onToggle} onRemove={onRemove}>
      <EntryFields kind={kind} entry={entry} disabled={disabled} onChange={onChange} />
    </ExpandableRow>
  )
}

/**
 * Experience or education edited in place, like the resume reads it: each
 * entry opens its fields, entries are added, dragged into order and removed,
 * and the whole list is saved together.
 */
export function ResumeEntryEditor({ kind, entries, onClose, onSave }: {
  kind: EntryKind; entries: ResumeEntry[]; onClose: () => void; onSave: (entries: ResumeEntry[]) => Promise<void> | void
}) {
  const [drafts, setDrafts] = useState(() => entries.map(keyed))
  const [open, setOpen] = useState<number | null>(null)
  const { busy, error, run } = useSave()
  const values = drafts.map(item => tidy(item.value))
  const changed = JSON.stringify(values) !== JSON.stringify(entries.map(tidy))
  const update = (key: number, value: ResumeEntry) => setDrafts(list => list.map(item => (item.key === key ? { key, value } : item)))
  const add = () => { const item = keyed(blank()); setDrafts(list => [item, ...list]); setOpen(item.key) }
  const save = () => run(() => onSave(values.filter(entry => entry.title || entry.organization)))
  return (
    <InlineEditorForm busy={busy} error={error} canSave={changed} note="Your next resumes use these changes." className="space-y-2" onSubmit={() => void save()} onClose={onClose}>
      <p className="-mt-3 text-sm text-muted-foreground">{COPY[kind].hint}</p>
      <SortableList label={kind === "experience" ? "Experience entries" : "Education entries"} onMove={(from, to) => setDrafts(list => moveItem(list, from, to))}>
        {drafts.map((item, index) => (
          <EntryRow key={item.key} kind={kind} item={item} index={index} open={open === item.key} disabled={busy}
            onToggle={() => setOpen(open === item.key ? null : item.key)} onChange={next => update(item.key, next)}
            onRemove={() => { setDrafts(list => list.filter(other => other.key !== item.key)); setOpen(null) }} />
        ))}
      </SortableList>
      <Button type="button" variant="secondary" disabled={busy} onClick={add}><Plus />{COPY[kind].add}</Button>
    </InlineEditorForm>
  )
}
