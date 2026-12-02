import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { request } from "@/lib/api"
import { GOAL_KEYS, GOAL_LABELS, type GoalTargets } from "@/lib/dashboard"

const MAX_GOAL = 100

/** Edits the three weekly targets; each is a whole number from 1 to 100. */
export function GoalsDialog({ targets }: { targets: GoalTargets }) {
  const [open, setOpen] = useState(false)
  const [values, setValues] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const parsed = Object.fromEntries(GOAL_KEYS.map((key) => [key, Number(values[key])])) as GoalTargets
  const valid = GOAL_KEYS.every((key) => Number.isInteger(parsed[key]) && parsed[key] >= 1 && parsed[key] <= MAX_GOAL)
  const change = (next: boolean) => {
    if (busy) return
    if (next) setValues(Object.fromEntries(GOAL_KEYS.map((key) => [key, String(targets[key])])))
    setError("")
    setOpen(next)
  }
  const save = () => {
    setBusy(true)
    setError("")
    request("dashboard/goals", parsed)
      .then(() => setOpen(false))
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false))
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogTrigger asChild>
        <button type="button" className="text-xs text-muted-foreground hover:underline">Edit goals</button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Weekly goals</DialogTitle>
          <DialogDescription>A steady pace beats bursts. Weeks start on Monday.</DialogDescription>
        </DialogHeader>
        <form id="weekly-goals" className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (valid) save() }}>
          {GOAL_KEYS.map((key) => (
            <label key={key} className="flex items-center justify-between gap-4 text-sm">
              {GOAL_LABELS[key]}
              <Input type="number" min={1} max={MAX_GOAL} step={1} inputMode="numeric" className="w-24 text-right tabular-nums"
                value={values[key] ?? ""} onChange={(event) => setValues((current) => ({ ...current, [key]: event.target.value }))} />
            </label>
          ))}
        </form>
        {!valid && <p className="text-xs text-muted-foreground">Each goal is a whole number from 1 to {MAX_GOAL}.</p>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" disabled={busy} onClick={() => change(false)}>Cancel</Button>
          <Button type="submit" form="weekly-goals" disabled={busy || !valid}>{busy ? "Saving…" : "Save goals"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
