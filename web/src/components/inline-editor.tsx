import { useState, type ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/** Runs a save once at a time, keeping its busy state and error message. */
export function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  async function run(save: () => Promise<void> | void) {
    setBusy(true); setError("")
    try { await save() }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return { busy, error, run }
}

/** The card a section turns into while it is edited; the form's footer closes it. */
export const EDIT_CARD = "rounded-2xl border bg-background px-5 pt-5 animate-in fade-in-0"

/**
 * A profile section opened in place, inside an `EDIT_CARD`: its fields, any
 * error, and a footer pinned to the bottom of the view with a note, Cancel
 * and Save. Escape cancels while nothing is saving.
 */
export function InlineEditorForm({ busy, error, canSave, note, onSubmit, onClose, className, children }: {
  busy: boolean; error: string; canSave: boolean; note: string; onSubmit: () => void; onClose: () => void; className?: string; children: ReactNode
}) {
  return (
    <form noValidate className="space-y-4" onSubmit={event => { event.preventDefault(); onSubmit() }}
      onKeyDown={event => { if (event.key === "Escape" && !busy) onClose() }}>
      <div className={cn("space-y-4", className)}>{children}</div>
      {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center justify-end gap-2 rounded-b-2xl border-t bg-background/95 px-5 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <p className="mr-auto text-xs text-muted-foreground">{note}</p>
        <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button variant="default" disabled={busy || !canSave}>{busy ? "Saving…" : "Save changes"}</Button>
      </div>
    </form>
  )
}
