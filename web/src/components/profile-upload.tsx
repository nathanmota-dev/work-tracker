import { useRef, useState, type DragEvent } from "react"
import { CircleAlert, CircleCheck, FileJson, FileText, LoaderCircle, Sparkles, Upload, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { agentConnectionLink } from "@/lib/integrations"
import { cn } from "@/lib/utils"
import { SOURCE_CHOICES, uploadProfileFile, type ProfileSourceChoice, type UploadAgent } from "@/lib/profile-sources"

type Status = "uploading" | "added" | "unchanged" | "converting" | "replace" | "failed"
/** One file the user chose, as the upload list shows it. */
interface Item { id: number; file: File; source: ProfileSourceChoice; status: Status; message: string; warnings: string[] }

export const fileSize = (bytes: number) => bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`
const DONE: Partial<Record<Status, string>> = { added: "Imported", unchanged: "Already your profile", converting: "Sent to your agent" }

function StatusLine({ item }: { item: Item }) {
  if (item.status === "uploading") return <span className="flex items-center gap-1.5 text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" />Uploading…</span>
  if (item.status === "failed") return <span className="flex items-center gap-1.5 text-destructive"><CircleAlert className="size-3.5" />{item.message}</span>
  if (item.status === "replace") return <span className="text-amber-600 dark:text-amber-400">{item.message}</span>
  return <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400"><CircleCheck className="size-3.5" />{DONE[item.status]}</span>
}

function UploadRow({ item, busy, replace, remove }: { item: Item; busy: boolean; replace: () => void; remove: () => void }) {
  const Icon = item.source === "data" ? FileJson : FileText
  return <li className={cn("rounded-lg border bg-card p-3 text-sm", item.status === "replace" && "border-amber-500/60 bg-amber-500/5")}>
    <div className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted"><Icon className="size-5 text-muted-foreground" /></span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium" title={item.file.name}>{item.file.name}</p>
        <div className="flex flex-wrap items-center gap-x-2 text-xs"><span className="text-muted-foreground">{fileSize(item.file.size)}</span><StatusLine item={item} /></div>
        {item.warnings.map(warning => <p key={warning} className="text-xs text-muted-foreground">{warning}</p>)}
      </div>
      {item.status !== "uploading" && <Button type="button" size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label={`Remove ${item.file.name} from the list`} onClick={remove}><X /></Button>}
    </div>
    {item.status === "replace" && <div role="alertdialog" aria-label="Replace profile source" className="mt-3 flex flex-wrap gap-2">
      <Button type="button" size="sm" disabled={busy} onClick={replace}>Replace</Button>
      <Button type="button" size="sm" variant="outline" disabled={busy} onClick={remove}>Keep current</Button>
    </div>}
  </li>
}

/** Which source the profile is imported from; a resume PDF needs an agent that passes its test. */
function SourceTabs({ choice, setChoice, agentReady }: { choice: ProfileSourceChoice; setChoice: (choice: ProfileSourceChoice) => void; agentReady: boolean }) {
  return <Tabs value={choice} onValueChange={value => setChoice(value as ProfileSourceChoice)} className="gap-2">
    <TabsList aria-label="Import your profile from" className="h-auto w-full flex-wrap justify-start sm:w-fit">
      {(Object.keys(SOURCE_CHOICES) as ProfileSourceChoice[]).map(key => <TabsTrigger key={key} value={key} disabled={key === "resume" && !agentReady} className="gap-1.5">
        {key === "data" ? <FileJson className="size-4" /> : key === "resume" ? <Sparkles className="size-4" /> : <FileText className="size-4" />}{SOURCE_CHOICES[key].label}
      </TabsTrigger>)}
    </TabsList>
    {!agentReady && <p className="text-xs text-muted-foreground">Importing any resume PDF needs your agent. <a className="underline" href={agentConnectionLink()}>Test your agent</a> to turn it on.</p>}
  </Tabs>
}

/**
 * Chooses where the profile comes from (the LinkedIn export, a resume data
 * file or any resume PDF the default `agent` converts) and uploads one file
 * from it. Each source replaces the profile only after the user confirms it
 * on the uploaded file.
 */
export function ProfileUpload({ disabled, agentReady, agent, onUploaded }: { disabled: boolean; agentReady: boolean; agent?: UploadAgent; onUploaded: () => void }) {
  const input = useRef<HTMLInputElement>(null)
  const next = useRef(0)
  const [choice, setChoice] = useState<ProfileSourceChoice>("linkedin")
  const [items, setItems] = useState<Item[]>([])
  const [dragging, setDragging] = useState(false)
  const busy = items.some(item => item.status === "uploading")
  const off = disabled || busy || (choice === "resume" && !agentReady)
  const source = SOURCE_CHOICES[choice]
  const update = (id: number, patch: Partial<Item>) => setItems(list => list.map(item => item.id === id ? { ...item, ...patch } : item))
  async function upload(item: Item, replace = false) {
    update(item.id, { status: "uploading", message: "" })
    try {
      const { upload: result } = await uploadProfileFile(item.file, item.source, { replace, agent })
      if (result.status === "replace_required") update(item.id, { status: "replace", message: `Your profile was imported from ${result.replaces || "another file"}. Replace it with this file? Your whole profile is replaced, including the changes you made in Profile, and your base resume is rebuilt.` })
      else { update(item.id, { status: result.status, warnings: result.warnings ?? [] }); onUploaded() }
    } catch (e) { update(item.id, { status: "failed", message: (e as Error).message }) }
  }
  function add(files: File[]) {
    const [file] = files
    if (!file) return
    const item: Item = { id: next.current++, file, source: choice, status: "uploading", message: "", warnings: [] }
    if (!source.pattern.test(file.name)) { setItems(list => [{ ...item, status: "failed", message: source.invalid }, ...list]); return }
    setItems(list => [item, ...list])
    void upload(item)
  }
  function drop(event: DragEvent) {
    event.preventDefault(); setDragging(false)
    if (!off) add(Array.from(event.dataTransfer.files))
  }
  const remove = (id: number) => setItems(list => list.filter(other => other.id !== id))
  const completed = items.filter(item => !!DONE[item.status]).length
  return <div className="space-y-4">
    <SourceTabs choice={choice} setChoice={setChoice} agentReady={agentReady} />
    <div role="button" tabIndex={off ? -1 : 0} aria-label={`Upload your ${source.label}`} aria-disabled={off}
      onClick={() => !off && input.current?.click()} onKeyDown={e => { if ((e.key === "Enter" || e.key === " ") && !off) { e.preventDefault(); input.current?.click() } }}
      onDragOver={e => { e.preventDefault(); setDragging(true) }} onDragLeave={() => setDragging(false)} onDrop={drop}
      className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center outline-none transition-colors hover:bg-accent/30 focus-visible:ring-2 focus-visible:ring-ring", dragging && "border-primary bg-accent/40", off && "pointer-events-none opacity-60")}>
      <span className="mb-1 flex size-12 items-center justify-center rounded-full bg-muted"><Upload className="size-5" /></span>
      <p className="font-medium">Upload your {source.label}</p>
      <p className="text-sm text-muted-foreground">Drag and drop it here or click to browse</p>
      <p className="text-xs text-muted-foreground">{source.hint} · up to 20 MB</p>
      <Button type="button" size="sm" variant="secondary" className="mt-2" tabIndex={-1}><Upload />Select file</Button>
      <input ref={input} type="file" accept={source.accept} className="hidden" aria-label="Choose profile file" onClick={e => e.stopPropagation()} onChange={e => {
        const files = Array.from(e.target.files ?? [])
        e.target.value = ""
        add(files)
      }} />
    </div>
    {items.length > 0 && <section aria-label="Upload progress" className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-medium">Upload progress<Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400">Completed: {completed}</Badge></p>
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setItems([])}>Clear all</Button>
      </div>
      <ul className="space-y-2">{items.map(item => <UploadRow key={item.id} item={item} busy={busy} replace={() => void upload(item, true)} remove={() => remove(item.id)} />)}</ul>
    </section>}
  </div>
}
