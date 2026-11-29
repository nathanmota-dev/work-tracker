import { useEffect, useRef, useState, type ReactNode } from "react"
import { RefreshCw, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { LoadState, Panel } from "@/components/workspace-ui"
import { PdfViewer } from "@/components/pdf-viewer"
import { request, publish, useApi } from "@/lib/api"
import type { PdfArtifact, SourcesState } from "@/lib/preparation"

const KIND = { data: "resume data", linkedin: "LinkedIn export", resume: "resume PDF" } as const

/** Which profile file the base resume is built from, or how to add one. */
function SourceLine({ state }: { state: SourcesState }) {
  if (!state.source) return <p className="text-sm">Import your LinkedIn PDF, your resume data (.json) or any resume PDF in <a className="underline" href="#/profile">Profile</a>: your base resume is built from it.</p>
  return <p className="text-sm">Built from <span className="font-medium break-all">{state.source.file}</span> ({KIND[state.source.kind]}). It is generated again whenever your profile changes.</p>
}

/**
 * The base resume every tailored resume starts from: generated from the
 * profile, compiled with pdfLaTeX. `friendly` (Resumes → Base resume) also
 * shows `children` beside the PDF, `leading` before the PDF title, and compiles the PDF when missing.
 */
export function ResumeSources({ onPreview, friendly = false, fill = false, leading, children }: { onPreview?: (artifact: PdfArtifact) => void; friendly?: boolean; fill?: boolean; leading?: ReactNode; children?: ReactNode }) {
  const api = useApi<SourcesState>("resume-sources")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  async function preview() {
    setBusy(true); setError("")
    try { const artifact = await request<PdfArtifact>("resume-sources/preview", {}); onPreview?.(artifact); api.refresh(); publish({ type: "resume-sources-changed" }); setNotice(`Base PDF ready (${artifact.pages} pages).`) }
    catch (e) { setError((e as Error).message) }
    finally { setBusy(false) }
  }
  // Opening Base resume, or changing the profile while it is open, compiles the missing PDF.
  // The last PDF stays shown until the new one is ready.
  const compiled = useRef<string | null>(null)
  const shown = useRef<PdfArtifact | null>(null)
  const data = api.data
  if (data?.preview) shown.current = data.preview
  const ready = !!data?.source && !data.preview && !data.busy && data.dependencies.every(d => d.available)
  // Each profile version is compiled once: a failure is not retried until the profile changes again.
  useEffect(() => {
    const version = data?.version ?? null
    if (!friendly || !ready || busy || compiled.current === version) return
    compiled.current = version
    void preview()
  })
  const missing = data?.dependencies.filter(d => !d.available) ?? []
  const disabled = busy || !!data?.busy || !data?.source || missing.length > 0
  const cancel = () => void request("application-preparation/cancel", { runId: "preview" }).catch(e => setError(e.message))
  const dependencyHint = missing.length > 0 && <p className="text-sm text-muted-foreground">Install these tools and make them available on PATH: {missing.map(d => d.command).join(", ")}. The resume also needs the Roboto, titlesec, enumitem and fancyhdr LaTeX packages.</p>
  const errorLine = error && <p role="alert" className="text-sm text-destructive">{error}</p>
  if (friendly) {
    // Only problems are shown beside the PDF: a missing profile, missing tools or a failed compile.
    const hints = !!errorLine || !!dependencyHint || (!!data && !data.source)
    const actions = <>
      {busy && <Button type="button" size="icon-sm" variant="outline" aria-label="Cancel" title="Cancel" onClick={cancel}><X /></Button>}
      <Button type="button" size="icon-sm" variant="outline" aria-label="Update base PDF" title={busy ? "Compiling…" : "Update base PDF"} disabled={disabled} onClick={() => void preview()}><RefreshCw className={busy ? "animate-spin" : undefined} /></Button>
    </>
    return <>
      {(hints || children) && <div className="flex min-h-0 flex-col gap-4">{hints && <div className="space-y-2">{errorLine}{data && !data.source && <SourceLine state={data} />}{dependencyHint}</div>}{children}</div>}
      <div className={fill ? "flex h-[85dvh] min-h-0 flex-col xl:h-auto" : undefined}><PdfViewer title="Base resume PDF" artifact={data?.preview ?? shown.current} fill={fill} leading={leading} actions={actions} warnings={false} /></div>
    </>
  }
  return <Panel title="Base resume">
    <LoadState {...api} retry={api.refresh} />
    {data && <div className="space-y-3">
      <SourceLine state={data} />
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={disabled} onClick={() => void preview()}>{busy ? "Compiling…" : "Update base PDF"}</Button>
        {busy && <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>}
      </div>
      {dependencyHint}
      {data.warnings.map(warning => <p key={warning} className="text-xs text-muted-foreground">{warning}</p>)}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {errorLine}
    </div>}
  </Panel>
}
