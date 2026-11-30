import { useState } from "react"
import { Copy, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { DetailsSheet, FactList, humanize } from "@/components/entity-card"
import { Field, controlClass } from "@/components/workspace-ui"
import { date, openExternal, request, text, type Row } from "@/lib/api"
import { useAgent } from "@/lib/agent"

/** LinkedIn's limit for the note of a connection request. */
export const NOTE_LIMIT = 300

export const linkedinUrl = (row: Row) => row.username ? `https://www.linkedin.com/in/${encodeURIComponent(String(row.username))}/` : null
export const openProfile = (row: Row) => void openExternal(linkedinUrl(row)).catch(() => {})

export function mutualsLabel(value: unknown) {
  const count = typeof value === "number" ? value : Number.NaN
  return Number.isFinite(count) ? `${count} mutual ${count === 1 ? "connection" : "connections"}` : ""
}

/** The note the agent drafted, editable, and the request sent with it through the LinkedIn integration. */
function ConnectForm({ row }: { row: Row }) {
  const agent = useAgent()
  const [note, setNote] = useState(typeof row.connection_note === "string" ? row.connection_note : "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)
  const over = note.trim().length > NOTE_LIMIT
  async function send() {
    setBusy(true)
    setError("")
    try { await request("recruiters/connect", { id: Number(row.id), note }) }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return (
    <form className="space-y-3" onSubmit={event => { event.preventDefault(); void send() }}>
      <Field label="Connection note">
        <Textarea className={`${controlClass} h-32 resize-y py-2`} value={note} disabled={busy} aria-invalid={over}
          placeholder="Send without a note, or write one of up to 300 characters" onChange={event => setNote(event.target.value)} />
      </Field>
      <p className={`text-xs ${over ? "text-destructive" : "text-muted-foreground"}`}>{note.trim().length}/{NOTE_LIMIT} characters</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || over || agent.running}><Send /> {busy ? "Sending…" : "Send connection request"}</Button>
        <Button type="button" variant="outline" disabled={!note.trim()} onClick={() => void navigator.clipboard?.writeText(note.trim()).then(() => setCopied(true), () => {})}>
          <Copy /> {copied ? "Copied" : "Copy note"}
        </Button>
      </div>
      {agent.running && <p role="status" className="text-sm text-muted-foreground">Your agent is using LinkedIn. Send the request when it finishes.</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  )
}

/** A contact's details; a suggested one can be sent its connection request from here. */
export function ContactSheet({ row, onClose }: { row: Row | null; onClose: () => void }) {
  const suggested = row?.status === "suggested"
  return (
    <DetailsSheet
      open={!!row}
      title={text(row?.name)}
      description={row && [row.title, row.company].filter(Boolean).map(String).join(" · ")}
      onClose={onClose}
      actions={row && linkedinUrl(row) && <Button variant={suggested ? "outline" : "default"} onClick={() => openProfile(row)}>View LinkedIn</Button>}
    >
      {row && suggested && row.username ? <ConnectForm key={String(row.id)} row={row} /> : null}
      {row && <FactList facts={[
        ["Company", row.company], ["Role", row.title], ["Location", row.location], ["Mutuals", mutualsLabel(row.mutual_count)],
        ["Priority", row.priority && `#${text(row.priority)}`], ["Priority signal", row.priority_signal], ["Status", humanize(row.status)],
        ["Connection", row.degree], ["Contacted", row.date_contacted && date(row.date_contacted)],
        ["Accepted", row.accepted_at && date(row.accepted_at)], ["Replied", row.replied_at && date(row.replied_at)],
        ...(suggested ? [] : [["Connection note", row.connection_note] as [string, unknown]]),
        ["Note", row.note], ["Found by", row.source_skill],
      ]} />}
    </DetailsSheet>
  )
}
