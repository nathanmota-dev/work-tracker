import { useState, type ReactNode } from "react"
import { Plus, Trash2, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { InlineEditorForm, useSave } from "@/components/inline-editor"
import { Input } from "@/components/ui/input"
import { DragHandle, SortableList, moveItem, useSortableItem } from "@/components/sortable-list"
import { cn } from "@/lib/utils"
import type { SkillGroup } from "../../../src/profile/types"

/** The group a skill without one goes to, as the backend names it. */
export const DEFAULT_SKILL_GROUP = "Outros"
type Draft = SkillGroup & { key: number }
let keys = 0
const draft = (group: SkillGroup): Draft => ({ ...group, key: keys++ })
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()
/** What the profile saves: each skill with its group, groups without skills left out. */
export const flatten = (groups: SkillGroup[]) => groups.flatMap(group => group.items.map(name => ({ name, group: group.name.trim() })))

/** Why the groups cannot be saved yet, or "". */
function problem(groups: Draft[]): string {
  const named = groups.filter(group => group.items.length)
  if (named.some(group => !group.name.trim())) return "Name every group that has skills."
  const repeated = named.find((group, index) => named.findIndex(other => same(other.name, group.name)) !== index)
  return repeated ? `There are two groups named ${repeated.name.trim()}.` : ""
}

function GroupEditor({ group, index, busy, onChange, onAdd, onRemove }: {
  group: Draft; index: number; busy: boolean
  onChange: (group: Draft) => void; onAdd: (names: string[]) => void; onRemove: () => void
}) {
  const [text, setText] = useState("")
  const { ref, handleRef, dragging } = useSortableItem(group.key, index, busy)
  const label = group.name.trim() || `group ${index + 1}`
  const pending = text.split(",").map(item => item.trim()).filter(Boolean)
  const add = () => { onAdd(pending); setText("") }
  return (
    <li ref={ref} className={cn("space-y-3 rounded-xl border bg-background p-4 transition-shadow", dragging)}>
      <div className="flex items-center gap-1">
        <DragHandle handleRef={handleRef} label={label} disabled={busy} className="-ml-1.5" />
        <Input aria-label={`Name of ${label}`} value={group.name} disabled={busy} placeholder="e.g. Front-End" className="h-8 max-w-60 font-medium" onChange={e => onChange({ ...group, name: e.target.value })} />
        <Button type="button" size="icon-sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" aria-label={`Remove ${label}`} disabled={busy} onClick={onRemove}><Trash2 /></Button>
      </div>
      {group.items.length > 0 && (
        <ul aria-label={`Skills in ${label}`} className="flex flex-wrap gap-2">
          {group.items.map(item => (
            <li key={item} className="flex items-center gap-1 rounded-full border bg-background py-1 pr-1 pl-3 text-sm">
              {item}
              <button type="button" aria-label={`Remove ${item}`} disabled={busy} onClick={() => onChange({ ...group, items: group.items.filter(other => other !== item) })}
                className="cursor-pointer rounded-full p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input aria-label={`Add to ${label}`} value={text} disabled={busy} placeholder="e.g. TypeScript, React" onChange={e => setText(e.target.value)}
          onKeyDown={event => { if (event.key === "Enter" && pending.length) { event.preventDefault(); add() } }} />
        <Button type="button" size="sm" variant="outline" className="h-9" disabled={busy || !pending.length} onClick={add}><Plus />Add</Button>
      </div>
    </li>
  )
}

/**
 * The profile's skills edited by group: groups are named, added, reordered
 * and removed; a skill typed in a group is added there, or moved there when
 * another group has it. The groups are saved together.
 */
export function SkillGroupsEditor({ groups, onClose, onSave }: { groups: SkillGroup[]; onClose: () => void; onSave: (groups: SkillGroup[]) => Promise<void> | void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() => (groups.length ? groups : [{ name: DEFAULT_SKILL_GROUP, items: [] }]).map(draft))
  const { busy, error, run } = useSave()
  const invalid = problem(drafts)
  const changed = JSON.stringify(flatten(drafts)) !== JSON.stringify(flatten(groups))
  const update = (index: number, group: Draft) => setDrafts(list => list.map((item, i) => (i === index ? group : item)))
  // A name another group already has moves there, in the spelling it had.
  const add = (index: number, names: string[]) => setDrafts(list => {
    const existing = (name: string) => list.flatMap(group => group.items).find(item => same(item, name)) ?? name
    const moved = [...new Set(names.map(existing))]
    return list.map((group, i) => {
      const kept = group.items.filter(item => !moved.some(name => same(name, item)))
      return i === index ? { ...group, items: [...kept, ...moved] } : { ...group, items: kept }
    })
  })
  const save = () => run(() => onSave(drafts.filter(group => group.items.length).map(({ name, items }) => ({ name: name.trim(), items }))))
  return (
    <InlineEditorForm busy={busy} error={error || invalid} canSave={changed && !invalid} note="Type a skill another group has to move it here." onSubmit={() => void save()} onClose={onClose}>
      <SortableList label="Skill groups" className="space-y-3" onMove={(from, to) => setDrafts(list => moveItem(list, from, to))}>
        {drafts.map((group, index) => (
          <GroupEditor key={group.key} group={group} index={index} busy={busy}
            onChange={next => update(index, next)} onAdd={names => add(index, names)}
            onRemove={() => setDrafts(list => list.filter((_, i) => i !== index))} />
        ))}
      </SortableList>
      <Button type="button" variant="secondary" disabled={busy} onClick={() => setDrafts(list => [...list, draft({ name: "", items: [] })])}><Plus />Add group</Button>
    </InlineEditorForm>
  )
}

/** The skills by group, each group's name over its chips. */
export function SkillGroupsView({ groups, render }: { groups: SkillGroup[]; render: (group: SkillGroup) => ReactNode }) {
  return (
    <div className="space-y-4">
      {groups.map(group => (
        <div key={group.name} className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">{group.name}</h3>
          {render(group)}
        </div>
      ))}
    </div>
  )
}
