import { useState } from "react"
import { Copy, Send } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { controlClass } from "@/components/workspace-ui"
import { request, type Row } from "@/lib/api"
import { useAgent } from "@/lib/agent"

/** The follow-up the agent drafted for an accepted connection, editable and sent through the LinkedIn integration. */
export function FollowupDraft({ row }: { row: Row }) {
  const agent = useAgent()
  const [message, setMessage] = useState(typeof row.draft_message === "string" ? row.draft_message : "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [copied, setCopied] = useState(false)
  async function send() {
    setBusy(true)
    setError("")
    try { await request("outreach/send", { id: Number(row.id), message }) }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  return (
    <form className="space-y-2" aria-label="Drafted follow-up" onSubmit={event => { event.preventDefault(); void send() }}>
      <Textarea aria-label="Follow-up message" className={`${controlClass} h-28 resize-y py-2`} value={message} disabled={busy}
        onChange={event => setMessage(event.target.value)} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy || !message.trim() || agent.running}><Send /> {busy ? "Sending…" : "Send follow-up"}</Button>
        <Button type="button" size="sm" variant="outline" disabled={!message.trim()} onClick={() => void navigator.clipboard?.writeText(message.trim()).then(() => setCopied(true), () => {})}>
          <Copy /> {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </form>
  )
}
